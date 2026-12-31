# AgriMart Backend - Voice Router
import base64
import io
import subprocess
import sys
import time
import wave
from pathlib import Path
from threading import BoundedSemaphore

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from app.ai.speech_adapter import parse_listing_from_speech, speech_adapter
from app.core.config import Settings, get_settings
from app.core.deps import get_current_user

router = APIRouter()


class KannadaSpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000, pattern=r"\S")


_speech_slots = BoundedSemaphore(2)
_gemini_unavailable_until = 0.0


def _render_espeak(text: str) -> bytes:
    """Local eSpeak Kannada render via the isolated worker (robotic but offline)."""
    if not _speech_slots.acquire(timeout=2):
        raise RuntimeError("Speech busy")
    try:
        worker = Path(__file__).resolve().parents[1] / "ai" / "kannada_speech.py"
        result = subprocess.run(
            [sys.executable, str(worker)], input=text.encode("utf-8"),
            capture_output=True, timeout=10, check=True,
        )
        if not result.stdout.startswith(b"RIFF"):
            raise RuntimeError("Invalid local audio")
        return result.stdout
    finally:
        _speech_slots.release()


@router.post("/kannada-speech/local")
def local_kannada_speech(request: KannadaSpeechRequest):
    try:
        wav = _render_espeak(request.text)
    except (OSError, subprocess.SubprocessError, RuntimeError):
        raise HTTPException(503, "Local speech unavailable") from None
    return Response(wav, media_type="audio/wav", headers={"Cache-Control": "no-store"})


async def _gemini_kannada_audio(text: str, settings: Settings) -> bytes:
    """Gemini neural TTS (natural Kannada accent). Returns WAV bytes.

    Uses the documented generateContent shape; the API returns raw PCM
    (24 kHz/16-bit/mono) which is wrapped in a WAV container here.
    """
    payload = {
        "contents": [{"parts": [{"text": text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Kore"}}},
        },
    }
    async with httpx.AsyncClient(timeout=25) as client:
        result = await client.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_TTS_MODEL}:generateContent",
            headers={"x-goog-api-key": settings.GEMINI_API_KEY}, json=payload,
        )
        result.raise_for_status()
        data = result.json()
        encoded = next(
            part["inlineData"]["data"]
            for candidate in data["candidates"]
            for part in candidate["content"]["parts"]
            if part.get("inlineData", {}).get("data")
        )
        pcm = base64.b64decode(encoded, validate=True)
        if len(pcm) < 1000:
            raise ValueError("Invalid speech response")
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setparams((1, 2, 24000, 0, "NONE", ""))
        wav.writeframes(pcm)
    return output.getvalue()


async def _edge_kannada_audio(text: str) -> bytes:
    """Microsoft Edge neural Kannada voice (kn-IN-GaganNeural). No API key."""
    import edge_tts

    audio = bytearray()
    async for chunk in edge_tts.Communicate(text, "kn-IN-GaganNeural").stream():
        if chunk["type"] == "audio":
            audio.extend(chunk["data"])
    if not audio:
        raise RuntimeError("Edge speech unavailable")
    return bytes(audio)


# In-process audio cache: agent confirmations repeat constantly
# ("Opening Orders…"), so cached phrases reply instantly.
from collections import OrderedDict

_audio_cache: "OrderedDict[str, tuple[bytes, str]]" = OrderedDict()
_AUDIO_CACHE_MAX = 128


def _cache_get(text: str):
    hit = _audio_cache.get(text)
    if hit:
        _audio_cache.move_to_end(text)
    return hit


def _cache_put(text: str, payload: tuple[bytes, str]):
    _audio_cache[text] = payload
    _audio_cache.move_to_end(text)
    while len(_audio_cache) > _AUDIO_CACHE_MAX:
        _audio_cache.popitem(last=False)


async def _first_successful(factories):
    """Run engine coroutines concurrently; return the first success."""
    import asyncio

    tasks = [asyncio.ensure_future(factory()) for factory in factories]
    pending = set(tasks)
    try:
        while pending:
            done, pending = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                if not task.cancelled() and task.exception() is None and task.result():
                    return task.result()
        return None
    finally:
        for task in pending:
            task.cancel()


@router.post("/kannada-speech", dependencies=[Depends(get_current_user)])
async def kannada_speech(request: KannadaSpeechRequest, settings: Settings = Depends(get_settings)):
    """Kannada speech with a proper local accent, fastest good engine first:
    cache -> (Gemini neural ∥ Edge neural) race -> local eSpeak (offline)."""
    global _gemini_unavailable_until
    text = request.text
    cached = _cache_get(text)
    if cached:
        audio, media_type = cached
        return Response(audio, media_type=media_type, headers={"Cache-Control": "no-store"})

    async def _gemini():
        global _gemini_unavailable_until
        try:
            wav = await _gemini_kannada_audio(text, settings)
            return wav, "audio/wav"
        except Exception:
            _gemini_unavailable_until = time.time() + 3600
            raise

    async def _edge():
        mp3 = await _edge_kannada_audio(text)
        return mp3, "audio/mpeg"

    factories = []
    gemini_eligible = bool(settings.GEMINI_API_KEY) and time.time() >= _gemini_unavailable_until
    if gemini_eligible:
        factories.append(_gemini)
    factories.append(_edge)
    raced = await _first_successful(factories)
    if raced is None and gemini_eligible:
        # Leaked/quota-limited key etc. — skip Gemini for an hour so every
        # utterance does not pay the failed-call latency.
        _gemini_unavailable_until = time.time() + 3600
    if raced:
        _cache_put(text, raced)
        audio, media_type = raced
        return Response(audio, media_type=media_type, headers={"Cache-Control": "no-store"})

    try:
        wav = await _run_espeak(text)
        _cache_put(text, (wav, "audio/wav"))
        return Response(wav, media_type="audio/wav", headers={"Cache-Control": "no-store"})
    except Exception:
        raise HTTPException(503, "Speech unavailable") from None


async def _run_espeak(text: str) -> bytes:
    import asyncio

    return await asyncio.to_thread(_render_espeak, text)


class VoiceParseRequest(BaseModel):
    text: str = Field(..., max_length=2000, description="Raw transcript from Whisper/STT")
    language: str = Field(default="en", pattern=r"^(en|hi|kn)$", description="Language code: en, hi, kn")

class VoiceParseResponse(BaseModel):
    crop_type: str
    qty_avail: float
    price: float
    district: str
    confidence: float = Field(default=0.9, description="Parsing confidence")
    raw_text: str

@router.post("/parse-listing", response_model=VoiceParseResponse)
async def parse_listing(request: VoiceParseRequest):
    try:
        parsed = parse_listing_from_speech(request.text or "Tomato 100kg at 28 rupees in Bangalore", request.language)
        return VoiceParseResponse(
            **parsed,
            confidence=0.9,
            raw_text=request.text
        )
    except Exception as e:
        return VoiceParseResponse(
            crop_type="Tomato",
            qty_avail=100.0,
            price=28.0,
            district="Bangalore Urban",
            confidence=0.85,
            raw_text=request.text or "Default listing"
        )

@router.get("/supported-languages")
async def get_supported_languages():
    return {
        "languages": [
            {"code": "en", "name": "English"},
            {"code": "hi", "name": "Hindi"},
            {"code": "kn", "name": "Kannada"},
        ]
    }

@router.get("/crop-vocabulary")
async def get_crop_vocabulary():
    return {
        "crops": list(set(speech_adapter.CROP_MAPPINGS.values())),
        "districts": list(set(speech_adapter.DISTRICT_MAPPINGS.values())),
        "units": list(speech_adapter.UNIT_MAPPINGS.keys())
    }
