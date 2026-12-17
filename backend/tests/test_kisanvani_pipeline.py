# Unit & WebSocket Integration Tests for KisanVani 4-Agent Voice Pipeline
import asyncio
import base64
import os
import sys
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from jose import jwt

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.adapters.stt_translator import STTManager, detect_language
from app.adapters.tts_adapter import TTSAdapter, build_reply_text
from app.core.config import get_settings
from app.main import app
from app.services.execution_agent import ExecutionAgent
from app.services.intent_agent import IntentAgent, normalize_quantity_to_kg
from app.services.kisanvani_pipeline import KisanVaniPipeline


# ===== Unit Tests: Unit Normalization & Multilingual Recognition =====

def test_unit_normalization_quintal_to_kg():
    assert normalize_quantity_to_kg(5, "quintal") == 500.0
    assert normalize_quantity_to_kg(2.5, "qtl") == 250.0
    assert normalize_quantity_to_kg(10, "क्विंटल") == 1000.0
    assert normalize_quantity_to_kg(3, "ಕ್ವಿಂಟಲ್") == 300.0


def test_unit_normalization_ton_to_kg():
    assert normalize_quantity_to_kg(2, "ton") == 2000.0
    assert normalize_quantity_to_kg(1.5, "tonne") == 1500.0
    assert normalize_quantity_to_kg(1, "टन") == 1000.0
    assert normalize_quantity_to_kg(2, "ಟನ್") == 2000.0


@pytest.mark.asyncio
async def test_kannada_hindi_english_crop_recognition():
    agent = IntentAgent(client=None)

    en_res = await agent._parse_offline("I want to sell 20 kg of tomatoes, 20 rs per kg in Bangalore", "en")
    assert en_res.action == "create_produce_listing"
    assert en_res.payload["crop_type"] == "Tomato"
    assert en_res.payload["quantity_kg"] == 20.0
    assert en_res.payload["price_per_kg"] == 20.0

    hi_res = await agent._parse_offline("मेरे पास 5 क्विंटल प्याज 30 रुपये प्रति किलो मैसूर में है", "hi")
    assert hi_res.action == "create_produce_listing"
    assert hi_res.payload["crop_type"] == "Onion"
    assert hi_res.payload["quantity_kg"] == 500.0
    assert hi_res.payload["price_per_kg"] == 30.0
    assert hi_res.payload["district"] == "Mysore"

    kn_res = await agent._parse_offline("ನನ್ನ ಬಳಿ 200 ಕಿಲೋ ಟೊಮ್ಯಾಟೊ 28 ರೂಪಾಯಿ ಬೆಂಗಳೂರಿನಲ್ಲಿ ಇದೆ", "kn")
    assert kn_res.action == "create_produce_listing"
    assert kn_res.payload["crop_type"] == "Tomato"
    assert kn_res.payload["quantity_kg"] == 200.0
    assert kn_res.payload["price_per_kg"] == 28.0
    assert kn_res.payload["district"] == "Bangalore Urban"

    # Missing price triggers clarify instead of guessing
    partial_res = await agent._parse_offline("5 quintal pyaaz", "hi")
    assert partial_res.action == "clarify"
    assert "price_per_kg" in partial_res.payload["missing_fields"]


def test_language_script_detection():
    assert detect_language("ಟೊಮ್ಯಾಟೊ ಬೆಲೆ") == "kn"
    assert detect_language("प्याज बेचनी है") == "hi"
    assert detect_language("20 kg tomato") == "en"


# ===== Unit Tests: Intent Agent Gemini Function Calling (Mocked) =====

@pytest.mark.asyncio
async def test_intent_agent_tool_calling():
    mock_func_call = SimpleNamespace(
        name="create_produce_listing",
        args={
            "crop_type": "Onion",
            "quantity_kg": 500,
            "price_per_kg": 32,
            "district": "Hubli",
        },
    )
    mock_response = SimpleNamespace(
        candidates=[
            SimpleNamespace(
                content=SimpleNamespace(parts=[SimpleNamespace(function_call=mock_func_call)])
            )
        ]
    )

    mock_client = MagicMock()
    mock_client.aio.models.generate_content = AsyncMock(return_value=mock_response)

    agent = IntentAgent(client=mock_client)
    result = await agent.parse_intent("5 quintal pyaaz 32 rupees Hubli", language="hi")

    assert result.action == "create_produce_listing"
    assert result.payload["crop_type"] == "Onion"
    assert result.payload["quantity_kg"] == 500.0
    assert result.payload["price_per_kg"] == 32.0
    assert result.payload["district"] == "Hubli"


# ===== Unit Tests: Fraud Scoring & RLS Authenticated Insert =====

@pytest.mark.asyncio
async def test_fraud_scoring_integration():
    async def mock_insert(row, jwt_token):
        return {**row, "id": "lst_ok_1"}

    executor = ExecutionAgent(insert_fn=mock_insert)

    # Normal listing passes guardrail
    ok_res = await executor.execute_create_listing(
        payload={"crop_type": "Tomato", "quantity_kg": 20, "price_per_kg": 26, "district": "Bangalore Urban"},
        farmer_id="farmer-123",
        farmer_jwt="farmer.jwt.token",
    )
    assert ok_res.status == "created"
    assert ok_res.listing_id == "lst_ok_1"
    assert ok_res.risk_level in ("MINIMAL", "LOW")

    # High-risk anomaly gets flagged and blocked from live insert
    high_risk_fraud = MagicMock()
    high_risk_fraud.score_listing = AsyncMock(
        return_value=SimpleNamespace(
            score=85.0,
            risk_level="HIGH",
            reason_codes=["PRICE_BELOW_MEDIAN_40PCT", "UNUSUALLY_HIGH_QUANTITY"],
        )
    )
    flagged_exec = ExecutionAgent(fraud_service=high_risk_fraud, insert_fn=mock_insert)
    flagged_res = await flagged_exec.execute_create_listing(
        payload={"crop_type": "Tomato", "quantity_kg": 25000, "price_per_kg": 2, "district": "Bangalore Urban"},
        farmer_id="farmer-123",
        farmer_jwt="farmer.jwt.token",
    )
    assert flagged_res.status == "flagged"
    assert flagged_res.fraud_score == 85.0


@pytest.mark.asyncio
async def test_rls_authenticated_insert():
    settings = get_settings()
    captured = {}

    class MockResponse:
        status_code = 201
        text = "created"

        def json(self):
            return [{"id": "uuid-rls-123", "crop_type": "Tomato"}]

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
            return MockResponse()

    farmer_jwt = "eyJ.farmer.access.token"
    with patch("app.services.execution_agent.httpx.AsyncClient", MockAsyncClient), \
         patch.object(settings, "SUPABASE_URL", "https://demo-project.supabase.co"), \
         patch.object(settings, "SUPABASE_ANON_KEY", "anon-public-key"), \
         patch.object(settings, "SUPABASE_SERVICE_KEY", "secret-service-role-key"):
        executor = ExecutionAgent()
        res = await executor.execute_create_listing(
            payload={"crop_type": "Tomato", "quantity_kg": 20, "price_per_kg": 20, "district": "Bangalore Urban"},
            farmer_id="farmer-uuid-1",
            farmer_jwt=farmer_jwt,
        )

    assert res.status == "created"
    assert res.rls_enforced is True
    assert captured["url"].endswith("/rest/v1/produce_listings")
    assert captured["headers"]["Authorization"] == f"Bearer {farmer_jwt}"
    assert captured["headers"]["apikey"] == "anon-public-key"
    assert settings.SUPABASE_SERVICE_KEY not in str(captured["headers"])


# ===== Unit Tests: TTS Adapter =====

@pytest.mark.asyncio
async def test_tts_adapter_voices_and_fallback():
    async def mock_synth(text, voice):
        return f"MP3:{voice}:{text}".encode("utf-8")

    tts = TTSAdapter(synthesize_fn=mock_synth)
    assert tts.get_voice("kn") == "kn-IN-SapnaNeural"
    assert tts.get_voice("hi") == "hi-IN-SwaraNeural"
    assert tts.get_voice("en") == "en-IN-NeerjaNeural"

    reply = await tts.synthesize_reply("Tomato listed", "kn")
    assert reply.fallback_tts is False
    assert base64.b64decode(reply.audio_base64).startswith(b"MP3:kn-IN-SapnaNeural:")

    # Fallback when edge-tts raises
    async def fail_synth(text, voice):
        raise RuntimeError("offline")

    failing_tts = TTSAdapter(synthesize_fn=fail_synth)
    fb_reply = await failing_tts.synthesize_reply("Hello", "en")
    assert fb_reply.fallback_tts is True
    assert fb_reply.audio_base64 is None


# ===== Parallelism Verification Test =====

@pytest.mark.asyncio
async def test_parallel_execution_and_voice_reply():
    """Verify Agent 3 (DB insert) and Agent 4 (TTS) execute concurrently, not serially."""
    delay = 0.25

    async def slow_insert(row, jwt_token):
        await asyncio.sleep(delay)
        return {**row, "id": "lst_parallel_1"}

    async def slow_tts(text, voice):
        await asyncio.sleep(delay)
        return b"fake-mp3-bytes"

    pipeline = KisanVaniPipeline(
        farmer_id="farmer-parallel",
        farmer_jwt="jwt-token",
        intent=IntentAgent(client=None),
        executor=ExecutionAgent(insert_fn=slow_insert),
        tts=TTSAdapter(synthesize_fn=slow_tts),
    )

    emitted = []

    async def collect(event):
        emitted.append(event)

    t0 = time.perf_counter()
    await pipeline.process_transcript(
        native_text="I want to sell 20 kg of tomatoes, 20 rs per kg in Bangalore",
        english_text="I want to sell 20 kg of tomatoes, 20 rs per kg in Bangalore",
        language="en",
        emit=collect,
    )
    elapsed = time.perf_counter() - t0

    # Serial execution would take >= 2 * delay (0.50s); parallel takes ~0.25s
    assert elapsed < delay * 1.75
    event_types = [e["type"] for e in emitted]
    assert "intent" in event_types
    assert "execution_status" in event_types
    assert "audio_reply" in event_types


# ===== WebSocket Integration Tests =====

def _make_test_jwt(user_id: str = "farmer-ws-001") -> str:
    settings = get_settings()
    return jwt.encode(
        {"sub": user_id, "role": "farmer", "user_metadata": {"role": "farmer", "district": "Mysore"}},
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM,
    )


def test_voice_agent_stream_connect_auth():
    client = TestClient(app)

    # Missing token must be rejected
    with pytest.raises(Exception):
        with client.websocket_connect("/voice/agent-stream"):
            pass

    # Valid JWT connects and receives session_ready
    token = _make_test_jwt("farmer-ws-auth")
    with client.websocket_connect(f"/voice/agent-stream?token={token}") as ws:
        ready = ws.receive_json()
        assert ready["type"] == "session_ready"
        assert ready["farmer_id"] == "farmer-ws-auth"
        assert ready["district"] == "Mysore"

        ws.send_json({"type": "ping"})
        pong = ws.receive_json()
        assert pong["type"] == "pong"


def test_end_to_end_pipeline_mocked():
    client = TestClient(app)
    token = _make_test_jwt("farmer-e2e-001")

    async def mock_insert(row, jwt_token):
        assert jwt_token == token
        return {**row, "id": "lst_e2e_999"}

    async def mock_synth(text, voice):
        return b"mock-mp3-audio"

    with patch("app.services.kisanvani_pipeline.intent_agent.client", None), \
         patch("app.services.kisanvani_pipeline.stt_manager._gemini_translator", None), \
         patch("app.services.kisanvani_pipeline.execution_agent._custom_insert_fn", mock_insert), \
         patch("app.services.kisanvani_pipeline.tts_adapter._custom_synthesize_fn", mock_synth):
        with client.websocket_connect(f"/voice/agent-stream?token={token}") as ws:
            ready = ws.receive_json()
            assert ready["type"] == "session_ready"

            ws.send_json({
                "type": "text_input",
                "text": "I want to sell 20 kg of tomatoes, 20 rs per kg in Mysore",
                "language": "en",
                "is_final": True,
            })

            received = [ws.receive_json() for _ in range(5)]
            by_type = {}
            for msg in received:
                by_type.setdefault(msg["type"], []).append(msg)

            assert by_type["transcript"][0]["native_text"].startswith("I want to sell 20 kg")
            assert by_type["intent"][0]["action"] == "create_produce_listing"
            assert by_type["intent"][0]["payload"]["quantity_kg"] == 20.0
            assert any(s.get("status") == "created" and s.get("listing_id") == "lst_e2e_999" for s in by_type["execution_status"])
            assert by_type["audio_reply"][0]["audio_base64"] == base64.b64encode(b"mock-mp3-audio").decode("ascii")
