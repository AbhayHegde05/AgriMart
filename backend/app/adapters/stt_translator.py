# AgriMart Backend - STT & Translation Adapter (Agent 1)
# Primary: Google Gemini Live API for real-time streaming STT + translation
# Fallbacks: Gemini Multimodal Audio, Groq Whisper-large-v3, BHASHINI (env-gated)
# Offline: SpeechAdapter deterministic parser / text pass-through
import asyncio
import base64
import io
import json
import os
import re
import struct
import tempfile
from abc import ABC, abstractmethod
from dataclasses import dataclass, asdict
from typing import AsyncGenerator, Optional, Dict, Any, List

from app.core.config import get_settings
from app.adapters.speech_adapter import parse_listing_from_speech

settings = get_settings()

SUPPORTED_LANGUAGES = {"kn", "hi", "en"}


def detect_language(text: str, hint: Optional[str] = None) -> str:
    """Detect Kannada, Hindi, or English from Unicode script ranges."""
    if text:
        if any("\u0c80" <= c <= "\u0cff" for c in text):
            return "kn"
        if any("\u0900" <= c <= "\u097f" for c in text):
            return "hi"
    if hint and hint[:2].lower() in SUPPORTED_LANGUAGES:
        return hint[:2].lower()
    return "en"


def _is_mostly_ascii(text: str) -> bool:
    if not text:
        return True
    ascii_chars = sum(1 for c in text if ord(c) < 128)
    return ascii_chars / max(len(text), 1) > 0.9


def _wrap_pcm_as_wav(pcm_bytes: bytes, sample_rate: int = 16000, channels: int = 1, sample_width: int = 2) -> bytes:
    """Wrap raw 16-bit PCM bytes in a standard RIFF WAV header if not already containerized."""
    if len(pcm_bytes) >= 4 and pcm_bytes[:4] in (b"RIFF", b"OggS", b"\x1aE\xdf\xa3", b"fLaC"):
        return pcm_bytes
    data_size = len(pcm_bytes)
    byte_rate = sample_rate * channels * sample_width
    block_align = channels * sample_width
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,  # PCM format
        channels,
        sample_rate,
        byte_rate,
        block_align,
        sample_width * 8,
        b"data",
        data_size,
    )
    return header + pcm_bytes


@dataclass
class TranscriptEvent:
    """Streaming transcript event emitted by Agent 1."""
    type: str = "transcript"
    native_text: str = ""
    english_text: str = ""
    language: str = "en"  # kn, hi, en
    is_final: bool = False
    provider: str = "gemini_live"

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class STTProvider(ABC):
    """Abstract base class for STT + Translation providers."""

    @abstractmethod
    async def stream_transcribe(
        self,
        audio_chunks: AsyncGenerator[bytes, None],
        language_hint: Optional[str] = None,
        mime_type: str = "audio/pcm;rate=16000",
    ) -> AsyncGenerator[TranscriptEvent, None]:
        """Stream audio chunks and yield TranscriptEvent objects."""
        yield  # pragma: no cover

    async def close(self) -> None:
        """Cleanup any open provider session."""
        return None


class GeminiLiveSTT(STTProvider):
    """Google Gemini Live API — real-time streaming STT with automatic language detection."""

    def __init__(self, client: Any = None):
        self.client = client
        self.session = None
        if self.client is None:
            self._init_client()

    def _init_client(self) -> None:
        try:
            from google import genai
            if settings.GEMINI_API_KEY and not settings.GEMINI_API_KEY.startswith("your-"):
                self.client = genai.Client(api_key=settings.GEMINI_API_KEY)
        except Exception as e:
            print(f"[GeminiLiveSTT] Failed to init client: {e}")
            self.client = None

    async def stream_transcribe(
        self,
        audio_chunks: AsyncGenerator[bytes, None],
        language_hint: Optional[str] = None,
        mime_type: str = "audio/pcm;rate=16000",
    ) -> AsyncGenerator[TranscriptEvent, None]:
        if not self.client:
            raise RuntimeError("Gemini client not initialized")

        from google.genai import types

        config = types.LiveConnectConfig(
            response_modalities=[types.Modality.TEXT],
            input_audio_transcription=types.AudioTranscriptionConfig(),
            system_instruction=(
                "You are a verbatim agricultural speech transcriber and English translator for Indian farmers "
                "speaking Kannada, Hindi, or English. Only output a JSON object with keys "
                '{"native_text": "...", "english_text": "...", "language": "kn|hi|en"}.'
            ),
        )

        event_queue: asyncio.Queue[Optional[TranscriptEvent]] = asyncio.Queue()

        async with self.client.aio.live.connect(model=settings.GEMINI_LIVE_MODEL, config=config) as session:
            self.session = session

            async def send_audio() -> None:
                try:
                    async for chunk in audio_chunks:
                        if chunk:
                            if hasattr(session, "send_realtime_input"):
                                await session.send_realtime_input(
                                    audio=types.Blob(data=chunk, mime_type=mime_type)
                                )
                            else:
                                await session.send({"mime_type": mime_type, "data": chunk})
                    if hasattr(session, "send_realtime_input"):
                        await session.send_realtime_input(audio_stream_end=True)
                except Exception as send_err:
                    print(f"[GeminiLiveSTT] Send error: {send_err}")

            async def receive_transcripts() -> None:
                accumulated_native = ""
                try:
                    async for message in session.receive():
                        server_content = getattr(message, "server_content", None)
                        if server_content:
                            # Handle real-time input audio transcription
                            input_tx = getattr(server_content, "input_transcription", None)
                            if input_tx and getattr(input_tx, "text", None):
                                text = input_tx.text.strip()
                                if text:
                                    accumulated_native = (
                                        f"{accumulated_native} {text}".strip()
                                        if not text.startswith(accumulated_native)
                                        else text
                                    )
                                    finished = bool(getattr(input_tx, "finished", False))
                                    lang = detect_language(
                                        accumulated_native,
                                        getattr(input_tx, "language_code", language_hint),
                                    )
                                    english = (
                                        accumulated_native
                                        if lang == "en" and _is_mostly_ascii(accumulated_native)
                                        else await self.translate_to_english(accumulated_native, lang)
                                    )
                                    await event_queue.put(
                                        TranscriptEvent(
                                            native_text=accumulated_native,
                                            english_text=english,
                                            language=lang,
                                            is_final=finished,
                                            provider="gemini_live",
                                        )
                                    )

                            if getattr(server_content, "turn_complete", False) and accumulated_native:
                                lang = detect_language(accumulated_native, language_hint)
                                english = (
                                    accumulated_native
                                    if lang == "en" and _is_mostly_ascii(accumulated_native)
                                    else await self.translate_to_english(accumulated_native, lang)
                                )
                                await event_queue.put(
                                    TranscriptEvent(
                                        native_text=accumulated_native,
                                        english_text=english,
                                        language=lang,
                                        is_final=True,
                                        provider="gemini_live",
                                    )
                                )
                                return

                        # Handle mock/model text outputs cleanly
                        raw_text = getattr(message, "text", None)
                        if raw_text:
                            parsed = _try_parse_json_transcript(raw_text, language_hint)
                            is_final = not bool(getattr(message, "partial", False))
                            if parsed.english_text == parsed.native_text and parsed.language != "en":
                                parsed.english_text = await self.translate_to_english(
                                    parsed.native_text, parsed.language
                                )
                            parsed.is_final = is_final
                            parsed.provider = "gemini_live"
                            await event_queue.put(parsed)
                finally:
                    await event_queue.put(None)

            send_task = asyncio.create_task(send_audio())
            recv_task = asyncio.create_task(receive_transcripts())

            try:
                while True:
                    item = await event_queue.get()
                    if item is None:
                        break
                    yield item
                await asyncio.gather(send_task, recv_task)
            finally:
                for task in (send_task, recv_task):
                    if not task.done():
                        task.cancel()

    async def translate_to_english(self, text: str, source_lang: Optional[str] = None) -> str:
        """Asynchronously translate Kannada/Hindi text to English using Gemini."""
        if not text:
            return ""
        if source_lang == "en" and _is_mostly_ascii(text):
            return text
        if not self.client:
            return text

        prompt = (
            "Translate the following Indian farmer agricultural speech to clear English. "
            "Preserve numbers, units (kg, quintal, ton), crop names, prices, and district names. "
            f"Return ONLY the English translation:\n{text}"
        )
        try:
            if hasattr(self.client, "aio") and hasattr(self.client.aio, "models"):
                response = await self.client.aio.models.generate_content(
                    model=settings.GEMINI_MODEL,
                    contents=prompt,
                )
            else:
                response = await asyncio.to_thread(
                    self.client.models.generate_content,
                    model=settings.GEMINI_MODEL,
                    contents=prompt,
                )
            return response.text.strip() if getattr(response, "text", None) else text
        except Exception as e:
            print(f"[GeminiLiveSTT] Translation fallback: {e}")
            return text

    async def close(self) -> None:
        if self.session:
            try:
                await self.session.close()
            except Exception:
                pass
            self.session = None


class GeminiBatchAudioSTT(STTProvider):
    """Gemini multimodal audio transcription + English translation fallback (handles WebM/WAV/PCM)."""

    def __init__(self, client: Any = None):
        self.client = client
        if self.client is None:
            try:
                from google import genai
                if settings.GEMINI_API_KEY and not settings.GEMINI_API_KEY.startswith("your-"):
                    self.client = genai.Client(api_key=settings.GEMINI_API_KEY)
            except Exception:
                self.client = None

    async def stream_transcribe(
        self,
        audio_chunks: AsyncGenerator[bytes, None],
        language_hint: Optional[str] = None,
        mime_type: str = "audio/webm",
    ) -> AsyncGenerator[TranscriptEvent, None]:
        if not self.client:
            raise RuntimeError("Gemini batch client not initialized")

        buf = bytearray()
        async for chunk in audio_chunks:
            if chunk:
                buf.extend(chunk)

        if not buf:
            return

        from google.genai import types

        audio_bytes = bytes(buf)
        resolved_mime = mime_type.split(";")[0].strip()
        if resolved_mime == "audio/pcm":
            audio_bytes = _wrap_pcm_as_wav(audio_bytes)
            resolved_mime = "audio/wav"

        prompt = (
            "Transcribe this agricultural farmer audio accurately in its original script (Kannada, Hindi, or English) "
            "and translate it to English. Respond strictly as JSON: "
            '{"native_text": "...", "english_text": "...", "language": "kn|hi|en"}'
        )

        response = await self.client.aio.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=[
                types.Part.from_bytes(data=audio_bytes, mime_type=resolved_mime),
                prompt,
            ],
        )
        raw = getattr(response, "text", "") or ""
        event = _try_parse_json_transcript(raw, language_hint)
        event.is_final = True
        event.provider = "gemini_batch"
        if event.native_text:
            yield event


class GroqWhisperSTT(STTProvider):
    """Groq Whisper-large-v3 free-tier fallback."""

    def __init__(self, client: Any = None, translator: Optional[GeminiLiveSTT] = None):
        self.api_key = settings.GROQ_API_KEY
        self.client = client
        self.translator = translator
        if self.client is None and self.api_key and not self.api_key.startswith("your-"):
            try:
                from groq import Groq
                self.client = Groq(api_key=self.api_key)
            except Exception as e:
                print(f"[GroqWhisperSTT] Failed to init: {e}")

    async def stream_transcribe(
        self,
        audio_chunks: AsyncGenerator[bytes, None],
        language_hint: Optional[str] = None,
        mime_type: str = "audio/webm",
    ) -> AsyncGenerator[TranscriptEvent, None]:
        if not self.client:
            raise RuntimeError("Groq client not initialized")

        audio_buffer = bytearray()
        async for chunk in audio_chunks:
            if chunk:
                audio_buffer.extend(chunk)

        if not audio_buffer:
            return

        suffix = ".webm" if "webm" in mime_type else ".wav"
        payload = bytes(audio_buffer)
        if suffix == ".wav":
            payload = _wrap_pcm_as_wav(payload)

        temp_path = None
        try:
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
                f.write(payload)
                temp_path = f.name

            def _call_groq() -> Any:
                with open(temp_path, "rb") as audio_file:
                    return self.client.audio.transcriptions.create(
                        file=audio_file,
                        model="whisper-large-v3",
                        response_format="verbose_json",
                        language=language_hint if language_hint in SUPPORTED_LANGUAGES else None,
                    )

            transcript = await asyncio.to_thread(_call_groq)
            native = (getattr(transcript, "text", "") or "").strip()
            raw_lang = getattr(transcript, "language", "") or ""
            lang = detect_language(native, raw_lang[:2] if raw_lang else language_hint)

            english = native
            if lang != "en" and native and self.translator:
                english = await self.translator.translate_to_english(native, lang)

            if native:
                yield TranscriptEvent(
                    native_text=native,
                    english_text=english,
                    language=lang,
                    is_final=True,
                    provider="groq_whisper",
                )
        finally:
            if temp_path and os.path.exists(temp_path):
                try:
                    os.unlink(temp_path)
                except OSError:
                    pass


class BhashiniSTT(STTProvider):
    """BHASHINI ASR + NMT fallback for Indian languages."""

    ULCA_COMPUTE_URL = "https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/compute"

    def __init__(self):
        self.user_id = settings.BHASHINI_USER_ID
        self.api_key = settings.BHASHINI_API_KEY
        self.enabled = bool(
            self.user_id
            and self.api_key
            and not self.user_id.startswith("your-")
            and not self.api_key.startswith("your-")
        )

    async def stream_transcribe(
        self,
        audio_chunks: AsyncGenerator[bytes, None],
        language_hint: Optional[str] = None,
        mime_type: str = "audio/pcm",
    ) -> AsyncGenerator[TranscriptEvent, None]:
        if not self.enabled:
            raise RuntimeError("BHASHINI not configured")

        audio_buffer = bytearray()
        async for chunk in audio_chunks:
            if chunk:
                audio_buffer.extend(chunk)

        if not audio_buffer:
            return

        import httpx

        wav_bytes = _wrap_pcm_as_wav(bytes(audio_buffer))
        audio_b64 = base64.b64encode(wav_bytes).decode()
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "userID": self.user_id,
            "Content-Type": "application/json",
        }

        async with httpx.AsyncClient(timeout=30.0) as client:
            asr_resp = await client.post(
                self.ULCA_COMPUTE_URL,
                headers=headers,
                json={
                    "modelId": "63e5e8b9a8b54a3b9c8e5f1d2a4b6c7d",
                    "task": "asr",
                    "audioContent": audio_b64,
                    "language": language_hint or "auto",
                },
            )
            if asr_resp.status_code != 200:
                raise RuntimeError(f"BHASHINI ASR failed ({asr_resp.status_code}): {asr_resp.text}")

            asr_data = asr_resp.json()
            first_out = asr_data.get("output", [{}])[0]
            native_text = (first_out.get("source") or "").strip()
            detected_lang = detect_language(native_text, first_out.get("language", language_hint))

            if detected_lang != "en" and native_text:
                nmt_resp = await client.post(
                    self.ULCA_COMPUTE_URL,
                    headers=headers,
                    json={
                        "modelId": "63e5e8b9a8b54a3b9c8e5f1d2a4b6c7d",
                        "task": "translation",
                        "input": [{"source": native_text}],
                        "sourceLanguage": detected_lang,
                        "targetLanguage": "en",
                    },
                )
                if nmt_resp.status_code == 200:
                    nmt_data = nmt_resp.json()
                    english_text = (
                        nmt_data.get("output", [{}])[0].get("target", native_text) or native_text
                    )
                else:
                    english_text = native_text
            else:
                english_text = native_text

        if native_text:
            yield TranscriptEvent(
                native_text=native_text,
                english_text=english_text,
                language=detected_lang,
                is_final=True,
                provider="bhashini",
            )


class OfflineSTT(STTProvider):
    """Deterministic offline fallback when cloud STT providers are unavailable."""

    async def stream_transcribe(
        self,
        audio_chunks: AsyncGenerator[bytes, None],
        language_hint: Optional[str] = None,
        mime_type: str = "audio/pcm",
    ) -> AsyncGenerator[TranscriptEvent, None]:
        async for _ in audio_chunks:
            pass
        if False:  # pragma: no cover
            yield TranscriptEvent()


def _try_parse_json_transcript(raw_text: str, language_hint: Optional[str] = None) -> TranscriptEvent:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE | re.DOTALL).strip()
    try:
        data = json.loads(cleaned)
        if isinstance(data, dict):
            native = (data.get("native_text") or "").strip()
            english = (data.get("english_text") or native).strip()
            lang = detect_language(native, data.get("language") or language_hint)
            return TranscriptEvent(native_text=native, english_text=english, language=lang)
    except Exception:
        pass
    lang = detect_language(cleaned, language_hint)
    return TranscriptEvent(native_text=cleaned, english_text=cleaned, language=lang)


class STTManager:
    """Manages STT + translation providers with buffered fallback chain."""

    def __init__(self):
        self.providers: List[STTProvider] = []
        self._gemini_translator: Optional[GeminiLiveSTT] = None
        self._init_providers()

    def _init_providers(self) -> None:
        has_gemini = bool(settings.GEMINI_API_KEY and not settings.GEMINI_API_KEY.startswith("your-"))
        if has_gemini:
            live = GeminiLiveSTT()
            self._gemini_translator = live
            self.providers.append(live)
            self.providers.append(GeminiBatchAudioSTT(client=live.client))

        if settings.GROQ_API_KEY and not settings.GROQ_API_KEY.startswith("your-"):
            self.providers.append(GroqWhisperSTT(translator=self._gemini_translator))

        if (
            settings.BHASHINI_USER_ID
            and settings.BHASHINI_API_KEY
            and not settings.BHASHINI_USER_ID.startswith("your-")
        ):
            self.providers.append(BhashiniSTT())

        self.providers.append(OfflineSTT())

    async def stream_transcribe(
        self,
        audio_chunks: AsyncGenerator[bytes, None],
        language_hint: Optional[str] = None,
        mime_type: str = "audio/pcm;rate=16000",
    ) -> AsyncGenerator[TranscriptEvent, None]:
        """Try providers in priority order; buffer audio chunks so fallbacks can replay them."""
        buffered_chunks: List[bytes] = []
        last_error: Optional[Exception] = None

        async def _capture_and_yield() -> AsyncGenerator[bytes, None]:
            async for chunk in audio_chunks:
                if chunk:
                    buffered_chunks.append(chunk)
                    yield chunk

        async def _replay_buffer() -> AsyncGenerator[bytes, None]:
            for chunk in buffered_chunks:
                yield chunk

        for idx, provider in enumerate(self.providers):
            if isinstance(provider, OfflineSTT) and idx > 0 and last_error is not None:
                # Exhausted cloud providers
                break

            source = _capture_and_yield() if idx == 0 else _replay_buffer()
            emitted = False
            try:
                async for event in provider.stream_transcribe(
                    source, language_hint=language_hint, mime_type=mime_type
                ):
                    emitted = True
                    yield event
                await provider.close()
                if emitted or isinstance(provider, OfflineSTT):
                    return
            except Exception as e:
                last_error = e
                print(f"[STTManager] {provider.__class__.__name__} failed: {e}")
                await provider.close()
                # Ensure input generator is drained into buffer if first provider failed mid-stream
                if idx == 0:
                    async for chunk in audio_chunks:
                        if chunk:
                            buffered_chunks.append(chunk)

        if last_error is not None:
            raise RuntimeError(f"All STT providers failed. Last error: {last_error}")

    async def translate_text(
        self,
        text: str,
        language_hint: Optional[str] = None,
        is_final: bool = True,
    ) -> TranscriptEvent:
        """Detect language and translate text transcript (for hybrid Web Speech / text mode)."""
        cleaned = (text or "").strip()
        lang = detect_language(cleaned, language_hint)
        english = cleaned
        if cleaned and lang != "en" and self._gemini_translator:
            english = await self._gemini_translator.translate_to_english(cleaned, lang)

        return TranscriptEvent(
            native_text=cleaned,
            english_text=english,
            language=lang,
            is_final=is_final,
            provider="hybrid_text",
        )

    def parse_listing_offline(self, text: str, language: str = "en") -> Dict[str, Any]:
        """Deterministic offline parser via existing SpeechAdapter."""
        return parse_listing_from_speech(text, language)


stt_manager = STTManager()
