# AgriMart Backend - Pipecat Real-Time Cascaded Voice Pipeline
# Flow:
#   transport.input()
#     -> stt (Groq whisper-large-v3)
#     -> TranscriptForwarder (emits live {"type": "transcript", ...} events)
#     -> ParallelPipeline(
#            [user_aggregator (SileroVADAnalyzer) -> llm (Groq LLaMA 3.3 70B / Ollama / Offline) -> SentenceAggregator -> tts (Kokoro-82M / pyttsx3) -> transport.output() -> assistant_aggregator],
#            [AuditLoggerProcessor]
#        )
import asyncio
import base64
import json
import os
import tempfile
from typing import Any, AsyncGenerator, Dict, List, Optional

import soundfile as sf
from fastapi import WebSocket

from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.frames.frames import (
    EndFrame,
    Frame,
    InputAudioRawFrame,
    InterimTranscriptionFrame,
    InterruptionFrame,
    LLMFullResponseEndFrame,
    LLMRunFrame,
    OutputAudioRawFrame,
    OutputTransportMessageFrame,
    OutputTransportMessageUrgentFrame,
    TextFrame,
    TranscriptionFrame,
    TTSAudioRawFrame,
    TTSStartedFrame,
    TTSStoppedFrame,
    UserStartedSpeakingFrame,
    UserStoppedSpeakingFrame,
)
from pipecat.pipeline.parallel_pipeline import ParallelPipeline
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    LLMContextAggregatorPair,
    LLMUserAggregatorParams,
)
from pipecat.processors.aggregators.sentence import SentenceAggregator
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.serializers.base_serializer import FrameSerializer
from pipecat.services.groq.llm import GroqLLMService
from pipecat.services.groq.stt import GroqSTTService
from pipecat.services.ollama.llm import OLLamaLLMService
from pipecat.services.tts_service import TTSService
from pipecat.transcriptions.language import Language
from pipecat.transports.websocket.fastapi import (
    FastAPIWebsocketParams,
    FastAPIWebsocketTransport,
)

from app.core.config import get_settings
from app.ai.voice_tools import KISANVANI_TOOLS, VoiceToolExecutor

settings = get_settings()

SYSTEM_PROMPT = (
    "You are KisanVani, AgriMart's real-time voice assistant for Indian farmers speaking English, Hindi, or Kannada. "
    "Keep responses concise (1-2 short sentences), natural, and conversational for spoken audio. "
    "Always end sentences with a period. "
    "When the farmer wants to list produce, call create_produce_listing immediately and convert units: "
    "1 quintal = 100 kg, 1 ton = 1000 kg. "
    "When the farmer asks for market prices, call check_market_price. "
    "If crop, quantity, or price is missing, call clarify_missing_fields. "
    "After a tool returns, speak a brief confirmation in the farmer's language."
)


def detect_language(text: str, hint: Optional[str] = None) -> str:
    """Detect Kannada, Hindi, or English from Unicode script ranges."""
    if text:
        if any("\u0c80" <= c <= "\u0cff" for c in text):
            return "kn"
        if any("\u0900" <= c <= "\u097f" for c in text):
            return "hi"
    if hint and hint[:2].lower() in ("kn", "hi", "en"):
        return hint[:2].lower()
    return "en"


class KisanVaniFrameSerializer(FrameSerializer):
    """
    Bidirectional WebSocket FrameSerializer for KisanVani:
    - Incoming binary bytes -> InputAudioRawFrame (16kHz PCM16 mono)
    - Incoming JSON text_input -> TranscriptionFrame (for typed prompts / Web Speech fallback)
    - Outgoing OutputAudioRawFrame -> raw PCM16 binary bytes
    - Outgoing OutputTransportMessageFrame / Urgent -> JSON text
    - Outgoing InterruptionFrame -> {"type": "interruption", "reason": "barge_in"}
    """

    def __init__(self, farmer_id: str = "farmer", sample_rate: int = 16000):
        super().__init__()
        self.farmer_id = farmer_id
        self.sample_rate = sample_rate

    async def serialize(self, frame: Frame) -> list[str | bytes]:
        if isinstance(frame, OutputAudioRawFrame):
            return [frame.audio]
        if isinstance(frame, (OutputTransportMessageFrame, OutputTransportMessageUrgentFrame)):
            if isinstance(frame.message, dict) and frame.message.get("label") == "rtvi-ai":
                return []
            return [json.dumps(frame.message)]
        if isinstance(frame, InterruptionFrame):
            return [json.dumps({"type": "interruption", "reason": "barge_in"})]
        return []

    async def deserialize(self, data: str | bytes) -> list[Frame]:
        if isinstance(data, bytes):
            if not data:
                return []
            return [InputAudioRawFrame(audio=data, sample_rate=self.sample_rate, num_channels=1)]

        if isinstance(data, str):
            try:
                msg = json.loads(data)
            except json.JSONDecodeError:
                msg = {"type": "text_input", "text": data, "is_final": True}

            msg_type = msg.get("type")
            if msg_type == "audio_chunk" and msg.get("audio_base64"):
                raw = base64.b64decode(msg["audio_base64"])
                return [InputAudioRawFrame(audio=raw, sample_rate=self.sample_rate, num_channels=1)]

            if msg_type == "text_input" and msg.get("text"):
                text = str(msg["text"]).strip()
                if not text:
                    return []
                if msg.get("is_final", True):
                    return [TranscriptionFrame(text=text, user_id=self.farmer_id, timestamp="")]
                return [InterimTranscriptionFrame(text=text, user_id=self.farmer_id, timestamp="")]

        return []


class TranscriptForwarder(FrameProcessor):
    """
    Custom Pipecat FrameProcessor sitting right after STT.
    Forwards interim and final TranscriptionFrames as JSON `transcript` messages
    to the WebSocket client so the React screen updates live.
    """

    def __init__(self, emit_ws: Optional[Any] = None, default_language: str = "en"):
        super().__init__()
        self._emit_ws = emit_ws
        self._default_language = default_language

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)

        if isinstance(frame, (InterimTranscriptionFrame, TranscriptionFrame)):
            is_final = isinstance(frame, TranscriptionFrame)
            lang = detect_language(frame.text, getattr(frame, "language", None) or self._default_language)
            payload = {
                "type": "transcript",
                "text": frame.text,
                "language": lang,
                "is_final": is_final,
            }
            await self.push_frame(OutputTransportMessageUrgentFrame(message=payload), direction)

        await self.push_frame(frame, direction)


class AuditLoggerProcessor(FrameProcessor):
    """Non-speaking background branch inside ParallelPipeline for telemetry/audit logging."""

    def __init__(self, events_log: Optional[List[Dict[str, Any]]] = None):
        super().__init__()
        self.events_log = events_log if events_log is not None else []

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)
        if isinstance(frame, TranscriptionFrame):
            self.events_log.append({"event": "transcription", "text": frame.text})
        elif isinstance(frame, UserStartedSpeakingFrame):
            self.events_log.append({"event": "vad_speech_start"})
        elif isinstance(frame, UserStoppedSpeakingFrame):
            self.events_log.append({"event": "vad_speech_stop"})
        await self.push_frame(frame, direction)


class SentenceFlushingBridge(FrameProcessor):
    """Ensures any remaining text in SentenceAggregator flushes on LLMFullResponseEndFrame."""

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)
        if isinstance(frame, LLMFullResponseEndFrame):
            await self.push_frame(TextFrame(" "), direction)
        await self.push_frame(frame, direction)


class BrowserVoiceReply(FrameProcessor):
    """Send one complete turn so device speech synthesis doesn't cut off sentences."""

    def __init__(self, language: str):
        super().__init__()
        self.language = language
        self.parts = []

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)
        if isinstance(frame, InterruptionFrame):
            self.parts.clear()
        elif isinstance(frame, LLMFullResponseEndFrame):
            text = "".join(self.parts).strip()
            self.parts.clear()
            if text:
                await self.push_frame(OutputTransportMessageUrgentFrame(message={
                    "type": "tts_fallback", "text": text, "language": self.language,
                }), direction)
        elif isinstance(frame, TextFrame) and not isinstance(frame, (TranscriptionFrame, InterimTranscriptionFrame)):
            self.parts.append(frame.text)
        await self.push_frame(frame, direction)


class Pyttsx3TTSService(TTSService):
    """Zero-setup offline CPU TTS using pyttsx3 + soundfile, with browser fallback event."""

    def __init__(self, sample_rate: int = 22050, emit_ws: Optional[Any] = None, **kwargs):
        super().__init__(sample_rate=sample_rate, push_start_frame=True, push_stop_frames=True, **kwargs)
        self._emit_ws = emit_ws

    async def run_tts(self, text: str, context_id: str) -> AsyncGenerator[Frame, None]:
        cleaned = (text or "").strip()
        if not cleaned:
            return

        yield TTSStartedFrame(context_id=context_id)
        try:
            pcm_bytes, sr = await asyncio.to_thread(self._synthesize_sync, cleaned)
            if pcm_bytes:
                chunk_size = 4096
                for idx in range(0, len(pcm_bytes), chunk_size):
                    yield TTSAudioRawFrame(
                        audio=pcm_bytes[idx : idx + chunk_size],
                        sample_rate=sr,
                        num_channels=1,
                        context_id=context_id,
                    )
            else:
                await self._send_browser_fallback(cleaned)
        except Exception:
            await self._send_browser_fallback(cleaned)
        finally:
            yield TTSStoppedFrame(context_id=context_id)

    async def _send_browser_fallback(self, text: str) -> None:
        payload = {
            "type": "tts_fallback",
            "text": text,
            "language": detect_language(text),
        }
        await self.push_frame(OutputTransportMessageUrgentFrame(message=payload))

    @staticmethod
    def _synthesize_sync(text: str) -> tuple[bytes, int]:
        import pyttsx3

        try:
            import pythoncom
            pythoncom.CoInitialize()
        except Exception:
            pass

        temp_path = None
        try:
            engine = pyttsx3.init()
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                temp_path = tmp.name
            engine.save_to_file(text, temp_path)
            engine.runAndWait()
            data, sr = sf.read(temp_path, dtype="int16")
            if data.ndim > 1:
                data = data[:, 0]
            return data.tobytes(), int(sr)
        finally:
            if temp_path and os.path.exists(temp_path):
                try:
                    os.unlink(temp_path)
                except OSError:
                    pass


class OfflineCascadedProcessor(FrameProcessor):
    """
    Deterministic LLM fallback processor when GROQ_API_KEY and local Ollama are unavailable.
    Converts TranscriptionFrame -> VoiceToolExecutor -> TextFrame for SentenceAggregator -> TTS.
    """

    def __init__(self, tool_executor: VoiceToolExecutor, language: Optional[str] = None):
        super().__init__()
        self.tool_executor = tool_executor
        self.language = language

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)
        if isinstance(frame, TranscriptionFrame) and frame.text.strip():
            lang = self.language or detect_language(frame.text)
            reply = await self.tool_executor.run_offline_fallback(frame.text, language=lang)
            if not reply.endswith((".", "!", "?", "।")):
                reply = f"{reply}."
            await self.push_frame(TextFrame(reply), direction)
            await self.push_frame(LLMFullResponseEndFrame(), direction)
            return
        await self.push_frame(frame, direction)


class PassthroughSTTService(FrameProcessor):
    """Offline/hybrid STT placeholder that passes audio/TranscriptionFrames straight through."""

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)
        await self.push_frame(frame, direction)


def _has_valid_groq_key() -> bool:
    key = settings.GROQ_API_KEY or ""
    return bool(key.strip() and not key.startswith("your-"))


def build_tts_service(emit_ws: Optional[Any] = None) -> TTSService:
    """Select Kokoro-82M ONNX primary TTS when configured, falling back cleanly to pyttsx3."""
    provider = (settings.TTS_PROVIDER or "kokoro").lower().strip()
    if provider == "kokoro":
        try:
            from pipecat.services.kokoro.tts import KokoroTTSService

            return KokoroTTSService(
                settings=KokoroTTSService.Settings(voice=settings.KOKORO_VOICE or "af_heart")
            )
        except Exception as exc:
            print(f"[VoicePipeline] Kokoro-82M unavailable ({exc}); falling back to pyttsx3.")
    return Pyttsx3TTSService(emit_ws=emit_ws)


def build_stt_service(language: Optional[str] = None) -> FrameProcessor:
    """Select Groq Whisper-large-v3 primary STT or passthrough fallback."""
    if _has_valid_groq_key():
        return GroqSTTService(
            api_key=settings.GROQ_API_KEY,
            settings=GroqSTTService.Settings(
                model=settings.GROQ_STT_MODEL or "whisper-large-v3",
                language=Language(language or "en"),
                prompt={
                    "en": "Indian farm produce, Mysuru, Bengaluru, Kolar, kilograms, quintals, rupees per kg.",
                    "hi": "टमाटर, प्याज, आलू, किलो, क्विंटल, रुपये प्रति किलो।",
                    "kn": "ಟೊಮ್ಯಾಟೊ, ಈರುಳ್ಳಿ, ಆಲೂಗಡ್ಡೆ, ಮೈಸೂರು, ಬೆಂಗಳೂರು, ಕಿಲೋ, ಕ್ವಿಂಟಲ್, ರೂಪಾಯಿ.",
                }.get(language),
            ),
        )
    return PassthroughSTTService()


def build_llm_or_fallback(
    tool_executor: VoiceToolExecutor,
    use_ollama: bool = False,
    language: Optional[str] = None,
) -> tuple[FrameProcessor, Optional[LLMContext], Optional[LLMContextAggregatorPair]]:
    """
    Create Groq LLaMA 3.3 70B (or Ollama llama3:8b) with structured tools & SileroVAD turn aggregator,
    or deterministic OfflineCascadedProcessor if no LLM backend is configured.
    """
    if _has_valid_groq_key():
        llm = GroqLLMService(
            api_key=settings.GROQ_API_KEY,
            settings=GroqLLMService.Settings(model=settings.GROQ_LLM_MODEL or "llama-3.3-70b-versatile"),
        )
    elif use_ollama:
        llm = OLLamaLLMService(
            base_url=settings.OLLAMA_BASE_URL or "http://localhost:11434/v1",
            settings=OLLamaLLMService.Settings(model=settings.OLLAMA_MODEL or "llama3:8b"),
        )
    else:
        return OfflineCascadedProcessor(tool_executor=tool_executor, language=language), None, None

    llm.register_function("create_produce_listing", tool_executor.pipecat_tool_handler)
    llm.register_function("check_market_price", tool_executor.pipecat_tool_handler)
    llm.register_function("clarify_missing_fields", tool_executor.pipecat_tool_handler)

    prompt = SYSTEM_PROMPT
    if language:
        target = {"en": "Indian English", "hi": "Hindi in Devanagari", "kn": "Kannada in Kannada script"}[language]
        prompt += f" Always speak and ask clarifying questions in {target}, even for mixed-language input. Keep tool field names unchanged."
    context = LLMContext(
        messages=[{"role": "system", "content": prompt}],
        tools=KISANVANI_TOOLS,
    )
    user_params = LLMUserAggregatorParams(
        vad_analyzer=SileroVADAnalyzer(params=VADParams(stop_secs=1.0))
    )
    aggregators = LLMContextAggregatorPair(context, user_params=user_params)
    return llm, context, aggregators


def create_kisanvani_pipecat_pipeline(
    transport: Optional[FastAPIWebsocketTransport],
    tool_executor: VoiceToolExecutor,
    emit_ws: Optional[Any] = None,
    use_ollama: bool = False,
    events_log: Optional[List[Dict[str, Any]]] = None,
    language: Optional[str] = None,
) -> tuple[Pipeline, Optional[LLMContextAggregatorPair]]:
    """
    Assemble the cascaded Pipecat Pipeline:
      transport.input()
        -> stt (Groq whisper-large-v3)
        -> TranscriptForwarder
        -> ParallelPipeline(
               [user_aggregator (SileroVAD) -> llm -> SentenceAggregator -> tts -> transport.output() -> assistant_aggregator],
               [AuditLoggerProcessor]
           )
    """
    stt = build_stt_service(language)
    transcript_forwarder = TranscriptForwarder(emit_ws=emit_ws, default_language=language or "en")
    llm_or_fallback, _context, aggregators = build_llm_or_fallback(
        tool_executor=tool_executor,
        use_ollama=use_ollama,
        language=language,
    )
    audit_logger = AuditLoggerProcessor(events_log=events_log)

    stages: List[FrameProcessor] = []
    if transport is not None:
        stages.append(transport.input())
    stages.append(stt)
    stages.append(transcript_forwarder)

    conversation_branch: List[FrameProcessor] = []
    if aggregators is not None:
        conversation_branch.append(aggregators.user())
    conversation_branch.append(llm_or_fallback)
    if language:
        conversation_branch.append(BrowserVoiceReply(language))
    else:
        conversation_branch.extend([SentenceFlushingBridge(), SentenceAggregator(), build_tts_service(emit_ws=emit_ws)])
    if transport is not None:
        conversation_branch.append(transport.output())
    if aggregators is not None:
        conversation_branch.append(aggregators.assistant())

    stages.append(ParallelPipeline(conversation_branch, [audit_logger]))

    return Pipeline(stages), aggregators


async def run_voice_agent_session(
    websocket: WebSocket,
    farmer_id: str,
    farmer_jwt: str,
    farmer_district: str = "Bangalore Urban",
    language: Optional[str] = None,
) -> None:
    """Run an authenticated KisanVani Pipecat voice pipeline for a WebSocket client."""
    serializer = KisanVaniFrameSerializer(farmer_id=farmer_id, sample_rate=16000)

    transport = FastAPIWebsocketTransport(
        websocket=websocket,
        params=FastAPIWebsocketParams(
            audio_in_enabled=True,
            audio_in_sample_rate=16000,
            audio_out_enabled=True,
            audio_out_sample_rate=22050,
            add_wav_header=False,
            serializer=serializer,
        ),
    )

    task_holder: Dict[str, Optional[PipelineTask]] = {"task": None}

    async def emit_ws_json(payload: Dict[str, Any]) -> None:
        if task_holder["task"] is not None:
            await task_holder["task"].queue_frame(
                OutputTransportMessageUrgentFrame(message=payload)
            )
        else:
            await websocket.send_text(json.dumps(payload))

    tool_executor = VoiceToolExecutor(
        farmer_id=farmer_id,
        farmer_jwt=farmer_jwt,
        farmer_district=farmer_district,
        emit_event=emit_ws_json,
    )

    pipeline, aggregators = create_kisanvani_pipecat_pipeline(
        transport=transport,
        tool_executor=tool_executor,
        emit_ws=emit_ws_json,
        language=language,
    )

    task = PipelineTask(
        pipeline,
        params=PipelineParams(
            audio_in_sample_rate=16000,
            audio_out_sample_rate=22050,
        ),
    )
    task_holder["task"] = task

    @transport.event_handler("on_client_connected")
    async def on_client_connected(_transport, _ws):
        await emit_ws_json(
            {
                "type": "session_ready",
                "farmer_id": farmer_id,
                "district": farmer_district,
                "audio_out_sample_rate": 22050,
                "stt_provider": "groq" if _has_valid_groq_key() else "offline",
                "llm_provider": "groq" if _has_valid_groq_key() else "offline",
            }
        )
        if aggregators is not None and not language:
            await task.queue_frames([LLMRunFrame()])

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(_transport, _ws):
        await task.cancel()

    runner = PipelineRunner(handle_sigint=False)
    await runner.run(task)
