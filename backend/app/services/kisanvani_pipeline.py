# AgriMart Backend - KisanVani 4-Agent Async Pipeline Orchestrator
# Coordinates:
#   Agent 1 (STT & Translation) -> Agent 2 (Intent Planner)
#   -> Parallel: Agent 3 (Fraud + RLS Supabase Insert) & Agent 4 (edge-tts Voice Reply)
import asyncio
import base64
import json
from typing import Any, Awaitable, Callable, Dict, Optional

from fastapi import WebSocket, WebSocketDisconnect

from app.adapters.stt_translator import STTManager, TranscriptEvent, stt_manager
from app.adapters.tts_adapter import TTSAdapter, build_reply_text, tts_adapter
from app.services.execution_agent import ExecutionAgent, execution_agent
from app.services.intent_agent import IntentAgent, IntentResult, intent_agent


class KisanVaniPipeline:
    """Orchestrates the 4-agent real-time voice pipeline over a single WebSocket session."""

    def __init__(
        self,
        farmer_id: str,
        farmer_jwt: str,
        farmer_district: Optional[str] = None,
        stt: Optional[STTManager] = None,
        intent: Optional[IntentAgent] = None,
        executor: Optional[ExecutionAgent] = None,
        tts: Optional[TTSAdapter] = None,
    ):
        self.farmer_id = farmer_id
        self.farmer_jwt = farmer_jwt
        self.farmer_district = farmer_district or "Bangalore Urban"
        self.stt = stt or stt_manager
        self.intent = intent or intent_agent
        self.executor = executor or execution_agent
        self.tts = tts or tts_adapter

        self._send_lock = asyncio.Lock()
        self._audio_queue: Optional[asyncio.Queue[Optional[bytes]]] = None
        self._audio_task: Optional[asyncio.Task] = None
        self._audio_mime_type: str = "audio/pcm;rate=16000"
        self._language_hint: Optional[str] = None

    async def send_event(self, websocket: WebSocket, payload: Dict[str, Any]) -> None:
        """Thread/task-safe JSON event emitter over WebSocket."""
        async with self._send_lock:
            await websocket.send_json(payload)

    async def process_transcript(
        self,
        native_text: str,
        english_text: str,
        language: str,
        emit: Callable[[Dict[str, Any]], Awaitable[None]],
    ) -> Dict[str, Any]:
        """
        Run Agent 2 (Intent), then run Agent 3 (Execution) and Agent 4 (TTS) IN PARALLEL.
        Returns summary dict for observability and testing.
        """
        # Agent 2: Parse executable intent
        intent_result: IntentResult = await self.intent.parse_intent(
            transcript=native_text,
            language=language,
            english_text=english_text,
            farmer_district=self.farmer_district,
        )
        await emit(intent_result.to_dict())

        action = intent_result.action
        payload = intent_result.payload

        if action == "create_produce_listing":
            reply_text = build_reply_text(action, payload, language=language)

            # Agent 3 & Agent 4 execute concurrently via asyncio.create_task
            exec_task = asyncio.create_task(
                self.executor.execute_create_listing(
                    payload=payload,
                    farmer_id=self.farmer_id,
                    farmer_jwt=self.farmer_jwt,
                    emit=emit,
                )
            )
            tts_task = asyncio.create_task(
                self._emit_tts_reply(reply_text, language, emit)
            )
            exec_res, audio_res = await asyncio.gather(exec_task, tts_task)
            return {
                "intent": intent_result.to_dict(),
                "execution": exec_res.to_dict(),
                "audio": audio_res,
            }

        if action == "check_market_price":
            exec_res = await self.executor.execute_check_market_price(payload=payload, emit=emit)
            reply_text = build_reply_text(
                action,
                payload,
                language=language,
                market_rates=exec_res.market_rates,
            )
            audio_res = await self._emit_tts_reply(reply_text, language, emit)
            return {
                "intent": intent_result.to_dict(),
                "execution": exec_res.to_dict(),
                "audio": audio_res,
            }

        # Clarify missing fields
        reply_text = build_reply_text("clarify", payload, language=language)
        clarify_status = {
            "type": "execution_status",
            "status": "clarify",
            "missing_fields": payload.get("missing_fields", []),
            "message": reply_text,
        }
        await emit(clarify_status)
        audio_res = await self._emit_tts_reply(reply_text, language, emit)
        return {
            "intent": intent_result.to_dict(),
            "execution": clarify_status,
            "audio": audio_res,
        }

    async def _emit_tts_reply(
        self,
        reply_text: str,
        language: str,
        emit: Callable[[Dict[str, Any]], Awaitable[None]],
    ) -> Dict[str, Any]:
        audio_event = await self.tts.synthesize_reply(reply_text, language=language)
        data = audio_event.to_dict()
        await emit(data)
        return data

    async def _start_audio_stream(
        self,
        websocket: WebSocket,
        language_hint: Optional[str] = None,
        mime_type: str = "audio/pcm;rate=16000",
    ) -> None:
        await self._stop_audio_stream()
        self._language_hint = language_hint
        self._audio_mime_type = mime_type
        self._audio_queue = asyncio.Queue()

        async def chunk_generator():
            assert self._audio_queue is not None
            while True:
                chunk = await self._audio_queue.get()
                if chunk is None:
                    break
                yield chunk

        async def _run_stt() -> None:
            final_event: Optional[TranscriptEvent] = None
            try:
                async for tx_event in self.stt.stream_transcribe(
                    chunk_generator(),
                    language_hint=self._language_hint,
                    mime_type=self._audio_mime_type,
                ):
                    await self.send_event(websocket, tx_event.to_dict())
                    if tx_event.is_final and tx_event.native_text:
                        final_event = tx_event

                if final_event and final_event.native_text:
                    await self.process_transcript(
                        native_text=final_event.native_text,
                        english_text=final_event.english_text or final_event.native_text,
                        language=final_event.language,
                        emit=lambda p: self.send_event(websocket, p),
                    )
            except Exception as exc:
                await self.send_event(
                    websocket,
                    {
                        "type": "stt_fallback",
                        "message": f"Cloud audio stream unavailable ({exc}); using browser speech recognition.",
                    },
                )

        self._audio_task = asyncio.create_task(_run_stt())

    async def _stop_audio_stream(self) -> None:
        if self._audio_queue is not None:
            await self._audio_queue.put(None)
        if self._audio_task is not None:
            try:
                await self._audio_task
            except Exception:
                pass
            self._audio_task = None
        self._audio_queue = None

    async def run_websocket(self, websocket: WebSocket) -> None:
        """Main WebSocket message loop for a connected farmer session."""
        await self.send_event(
            websocket,
            {
                "type": "session_ready",
                "farmer_id": self.farmer_id,
                "district": self.farmer_district,
            },
        )

        try:
            while True:
                message = await websocket.receive()
                if message.get("type") == "websocket.disconnect":
                    break

                if message.get("bytes") is not None:
                    if self._audio_queue is None:
                        await self._start_audio_stream(websocket)
                    if self._audio_queue is not None:
                        await self._audio_queue.put(message["bytes"])
                    continue

                raw_text = message.get("text")
                if not raw_text:
                    continue

                try:
                    data = json.loads(raw_text)
                except json.JSONDecodeError:
                    data = {"type": "text_input", "text": raw_text, "is_final": True}

                msg_type = data.get("type")

                if msg_type == "ping":
                    await self.send_event(websocket, {"type": "pong"})
                elif msg_type == "start_audio":
                    await self._start_audio_stream(
                        websocket,
                        language_hint=data.get("language"),
                        mime_type=data.get("mime_type", "audio/pcm;rate=16000"),
                    )
                elif msg_type == "audio_chunk":
                    b64 = data.get("audio_base64")
                    if b64:
                        if self._audio_queue is None:
                            await self._start_audio_stream(
                                websocket,
                                language_hint=data.get("language"),
                                mime_type=data.get("mime_type", "audio/webm"),
                            )
                        if self._audio_queue is not None:
                            await self._audio_queue.put(base64.b64decode(b64))
                elif msg_type == "stop_audio":
                    await self._stop_audio_stream()
                elif msg_type == "text_input":
                    spoken = (data.get("text") or "").strip()
                    lang_hint = data.get("language")
                    is_final = bool(data.get("is_final", True))
                    if not spoken:
                        continue

                    tx_event = await self.stt.translate_text(
                        spoken, language_hint=lang_hint, is_final=is_final
                    )
                    await self.send_event(websocket, tx_event.to_dict())

                    if is_final:
                        await self.process_transcript(
                            native_text=tx_event.native_text,
                            english_text=tx_event.english_text or tx_event.native_text,
                            language=tx_event.language,
                            emit=lambda p: self.send_event(websocket, p),
                        )
        except WebSocketDisconnect:
            pass
        finally:
            await self._stop_audio_stream()
