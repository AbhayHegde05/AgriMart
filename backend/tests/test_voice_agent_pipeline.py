# Tests for Pipecat Cascaded Voice Agent Pipeline (STT -> LLM w/ Function Calling -> TTS)
import asyncio
import json
import os
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from jose import jwt
from pipecat.frames.frames import (
    EndFrame,
    InterimTranscriptionFrame,
    InterruptionFrame,
    OutputAudioRawFrame,
    OutputTransportMessageUrgentFrame,
    TextFrame,
    TranscriptionFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineTask
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.services.llm_service import FunctionCallParams

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.core.config import get_settings
from app.main import app
from app.ai.voice_pipeline import (
    KisanVaniFrameSerializer,
    TranscriptForwarder,
    create_kisanvani_pipecat_pipeline,
)
from app.ai.voice_tools import VoiceToolExecutor, normalize_quantity_to_kg


def _make_jwt(user_id: str = "farmer-pipecat-001") -> str:
    # Sessions are verified through Supabase only (no local JWT fallback), so
    # the WebSocket test mocks the Supabase verifier; the token is opaque here.
    return f"verified-session-for-{user_id}"


# ===== Unit Tests: Unit Normalization & Two-Pass Function Calling =====

def test_unit_normalization():
    assert normalize_quantity_to_kg(30, "kg") == 30.0
    assert normalize_quantity_to_kg(5, "quintal") == 500.0
    assert normalize_quantity_to_kg(2, "ton") == 2000.0
    assert normalize_quantity_to_kg(1.5, "tonne") == 1500.0


@pytest.mark.asyncio
async def test_two_pass_function_calling_tomato_and_quintal_pyaaz():
    """
    Verify two-pass function calling for:
      1) "list 30kg of tomato, 25rs per kg"
      2) "5 quintal pyaaz, 30 rs/kg" (500 kg normalized)
    """
    emitted = []
    inserted_rows = []

    async def collect(evt):
        emitted.append(evt)

    async def mock_insert(row, farmer_jwt):
        inserted_rows.append((row, farmer_jwt))
        return {**row, "id": f"lst_{len(inserted_rows)}"}

    executor = VoiceToolExecutor(
        farmer_id="farmer-2pass",
        farmer_jwt="farmer.jwt.2pass",
        farmer_district="Bangalore Urban",
        emit_event=collect,
        insert_fn=mock_insert,
    )

    # Pass 1 -> Tool handler -> Pass 2 result_callback
    pass2_results = []

    async def result_cb(res):
        pass2_results.append(res)

    # Case 1: "list 30kg of tomato, 25rs per kg"
    params_1 = FunctionCallParams(
        function_name="create_produce_listing",
        tool_call_id="call_1",
        arguments={"crop_type": "tomato", "quantity_kg": 30, "price_per_kg": 25, "district": "Bangalore Urban"},
        llm=MagicMock(),
        pipeline_worker=MagicMock(),
        context=MagicMock(),
        result_callback=result_cb,
    )
    await executor.pipecat_tool_handler(params_1)

    assert pass2_results[0]["status"] == "created"
    assert pass2_results[0]["quantity_kg"] == 30.0
    assert pass2_results[0]["price_per_kg"] == 25.0
    assert "30 kg of Tomato" in pass2_results[0]["spoken_summary"]

    # Case 2: "5 quintal pyaaz, 30 rs/kg" via deterministic fallback / normalized args
    reply_2 = await executor.run_offline_fallback("5 quintal pyaaz, 30 rs/kg", language="hi")
    assert "500 किलो प्याज़" in reply_2 and "30 रुपये" in reply_2
    assert inserted_rows[1][0]["crop_type"] == "Onion"
    assert inserted_rows[1][0]["qty_avail"] == 500.0
    assert inserted_rows[1][0]["price"] == 30.0

    # Verify execution_status events emitted
    created_events = [e for e in emitted if e.get("type") == "execution_status" and e.get("status") == "created"]
    assert len(created_events) == 2


# ===== Unit Tests: Fraud Scoring & RLS-Enforced Supabase Insert =====

@pytest.mark.asyncio
async def test_fraud_scoring_and_rls_jwt_insert():
    settings = get_settings()
    captured = {}

    class MockResp:
        status_code = 201
        text = "created"

        def json(self):
            return [{"id": "uuid-rls-99", "crop_type": "Tomato"}]

    class MockAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            captured["url"] = url
            captured["headers"] = headers
            captured["json"] = json
            return MockResp()

    emitted = []

    async def collect(evt):
        emitted.append(evt)

    farmer_jwt = "eyJ.farmer.only.jwt"
    with patch("app.ai.voice_tools.httpx.AsyncClient", MockAsyncClient), \
         patch.object(settings, "SUPABASE_URL", "https://example.supabase.co"), \
         patch.object(settings, "SUPABASE_ANON_KEY", "public-anon-key"), \
         patch.object(settings, "SUPABASE_SERVICE_KEY", "never-use-service-key"):
        executor = VoiceToolExecutor(
            farmer_id="farmer-rls-1",
            farmer_jwt=farmer_jwt,
            farmer_district="Bangalore Urban",
            emit_event=collect,
        )
        res = await executor.execute_tool(
            "create_produce_listing",
            {"crop_type": "Tomato", "quantity_kg": 30, "price_per_kg": 25, "district": "Bangalore Urban"},
        )

    assert res["status"] == "created"
    assert res["listing_id"] == "uuid-rls-99"
    assert captured["url"].endswith("/rest/v1/produce_listings")
    assert captured["headers"]["Authorization"] == f"Bearer {farmer_jwt}"
    assert captured["headers"]["apikey"] == "public-anon-key"
    assert "never-use-service-key" not in str(captured["headers"])

    # High-risk anomaly should flag instead of inserting
    high_risk_fraud = MagicMock()
    high_risk_fraud.score_listing = AsyncMock(
        return_value=SimpleNamespace(score=90.0, risk_level="HIGH", reason_codes=["PRICE_BELOW_MEDIAN_40PCT"])
    )
    flagged_exec = VoiceToolExecutor(
        farmer_id="farmer-rls-1",
        farmer_jwt=farmer_jwt,
        fraud_service=high_risk_fraud,
        emit_event=collect,
        insert_fn=AsyncMock(side_effect=AssertionError("HIGH risk listing must not insert")),
    )
    flagged_res = await flagged_exec.execute_tool(
        "create_produce_listing",
        {"crop_type": "Tomato", "quantity_kg": 30, "price_per_kg": 1, "district": "Bangalore Urban"},
    )
    assert flagged_res["status"] == "flagged"
    assert flagged_res["fraud_score"] == 90.0


# ===== Unit Tests: Pipecat Pipeline, TranscriptForwarder, Serializer & Barge-in =====

@pytest.mark.asyncio
async def test_pipecat_serializer_and_barge_in():
    serializer = KisanVaniFrameSerializer(farmer_id="f-1")

    # Binary PCM -> InputAudioRawFrame
    pcm = b"\x00\x01" * 160
    frames_in = await serializer.deserialize(pcm)
    assert len(frames_in) == 1
    assert frames_in[0].audio == pcm

    # Text JSON -> TranscriptionFrame / InterimTranscriptionFrame
    interim = await serializer.deserialize(json.dumps({"type": "text_input", "text": "list 30", "is_final": False}))
    assert isinstance(interim[0], InterimTranscriptionFrame)
    final = await serializer.deserialize(json.dumps({"type": "text_input", "text": "list 30kg tomato", "is_final": True}))
    assert isinstance(final[0], TranscriptionFrame)

    # Outgoing audio, JSON message, and barge-in InterruptionFrame
    assert await serializer.serialize(OutputAudioRawFrame(audio=pcm, sample_rate=22050, num_channels=1)) == [pcm]
    msg_out = await serializer.serialize(OutputTransportMessageUrgentFrame(message={"type": "transcript", "text": "hi"}))
    assert json.loads(msg_out[0])["type"] == "transcript"
    barge_out = await serializer.serialize(InterruptionFrame())
    assert json.loads(barge_out[0])["type"] == "interruption"


@pytest.mark.asyncio
async def test_pipecat_pipeline_frames_and_tts():
    """Run Pipecat Pipeline end-to-end with mocked TTS & DB insert."""
    captured_frames = []

    class CaptureSink(FrameProcessor):
        async def process_frame(self, frame, direction):
            await super().process_frame(frame, direction)
            captured_frames.append(frame)
            await self.push_frame(frame, direction)

    emitted = []

    async def collect(evt):
        emitted.append(evt)

    async def mock_insert(row, farmer_jwt):
        return {**row, "id": "lst_pipe_1"}

    executor = VoiceToolExecutor(
        farmer_id="farmer-pipe",
        farmer_jwt="jwt-pipe",
        farmer_district="Bangalore Urban",
        emit_event=collect,
        insert_fn=mock_insert,
    )
    events_log = []

    with patch("app.ai.voice_pipeline._has_valid_groq_key", return_value=False), \
         patch("app.ai.voice_pipeline.settings.TTS_PROVIDER", "pyttsx3"), \
         patch("app.ai.voice_pipeline.Pyttsx3TTSService._synthesize_sync", return_value=(b"\x01\x02" * 512, 22050)):
        pipeline, _agg = create_kisanvani_pipecat_pipeline(
            transport=None,
            tool_executor=executor,
            events_log=events_log,
        )
        full_pipeline = Pipeline([pipeline, CaptureSink()])
        task = PipelineTask(full_pipeline)
        await task.queue_frames([
            TranscriptionFrame(text="list 30kg of tomato, 25rs per kg", user_id="farmer-pipe", timestamp=""),
            EndFrame(),
        ])
        runner = PipelineRunner(handle_sigint=False)
        await runner.run(task)

    # TranscriptForwarder emitted transcript transport message
    tx_msgs = [
        f.message
        for f in captured_frames
        if isinstance(f, OutputTransportMessageUrgentFrame) and f.message.get("type") == "transcript"
    ]
    assert len(tx_msgs) == 1
    assert tx_msgs[0]["is_final"] is True
    assert "30kg of tomato" in tx_msgs[0]["text"]

    # Audio frames generated by TTS
    audio_frames = [f for f in captured_frames if isinstance(f, OutputAudioRawFrame)]
    assert len(audio_frames) >= 1

    # ParallelPipeline audit branch recorded transcription
    assert any(e.get("event") == "transcription" for e in events_log)

    # Execution status created
    assert any(e.get("status") == "created" and e.get("listing_id") == "lst_pipe_1" for e in emitted)


# ===== WebSocket Integration Tests =====

@pytest.mark.parametrize("language", [None, "kn", "hi", "en"])
def test_websocket_auth_and_end_to_end_stream(language):
    client = TestClient(app)

    # Missing token must be rejected
    with pytest.raises(Exception):
        with client.websocket_connect("/voice/agent-stream"):
            pass

    token = _make_jwt("farmer-ws-1")

    async def mock_insert(row, farmer_jwt):
        assert farmer_jwt == token
        return {**row, "id": "lst_ws_42"}

    mock_supabase = MagicMock()
    mock_supabase.auth.get_user.return_value.user = SimpleNamespace(
        id="farmer-ws-1",
        email="farmer@example.invalid",
        user_metadata={"role": "farmer", "district": "Bangalore Urban"},
    )
    mock_supabase.table.return_value.select.return_value.eq.return_value.limit.return_value.execute.return_value.data = [
        {"role": "farmer", "district": "Bangalore Urban"}
    ]

    with patch("app.ai.voice_pipeline._has_valid_groq_key", return_value=False), \
         patch("app.ai.voice_pipeline.settings.TTS_PROVIDER", "pyttsx3"), \
         patch("app.ai.voice_pipeline.Pyttsx3TTSService._synthesize_sync", return_value=(b"\x05\x06" * 256, 22050)), \
         patch("app.ai.voice_tools.VoiceToolExecutor._insert_listing_rls", side_effect=mock_insert), \
         patch("app.core.deps.get_supabase", return_value=mock_supabase):
        suffix = f"&language={language}" if language else ""
        with client.websocket_connect(f"/voice/agent-stream?token={token}{suffix}") as ws:
            ready = ws.receive_json()
            assert ready["type"] == "session_ready"
            assert ready["farmer_id"] == "farmer-ws-1"

            ws.send_json({
                "type": "text_input",
                "text": {
                    "kn": "೩೦ ಕಿಲೋ ಟೊಮ್ಯಾಟೊ ೨೫ ರೂಪಾಯಿ",
                    "hi": "३० किलो टमाटर २५ रुपये",
                }.get(language, "list 30kg of tomato, 25rs per kg"),
                "is_final": True,
            })

            json_events = []
            audio_chunks = []
            for _ in range(8):
                msg = ws.receive()
                if msg.get("text"):
                    parsed = json.loads(msg["text"])
                    json_events.append(parsed)
                elif msg.get("bytes"):
                    audio_chunks.append(msg["bytes"])
                has_reply = audio_chunks or any(e.get("type") == "tts_fallback" for e in json_events)
                if has_reply and any(e.get("status") == "created" for e in json_events):
                    break

            assert any(e.get("type") == "transcript" and e.get("is_final") is True for e in json_events)
            assert any(
                e.get("type") == "execution_status"
                and e.get("status") == "created"
                and e.get("listing_id") == "lst_ws_42"
                for e in json_events
            )
            if language:
                reply = next(e for e in json_events if e.get("type") == "tts_fallback")
                assert reply["language"] == language
                assert {"hi": "25 रुपये", "kn": "25 ರೂಪಾಯಿ", "en": "25 rupees"}[language] in reply["text"]
                assert not audio_chunks
            else:
                assert len(audio_chunks) >= 1
