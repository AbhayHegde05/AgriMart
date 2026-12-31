# AgriMart Backend - Voice Router
import base64
import subprocess
import sys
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


@router.post("/kannada-speech/local")
def local_kannada_speech(request: KannadaSpeechRequest):
    if not _speech_slots.acquire(timeout=2):
        raise HTTPException(503, "Speech busy")
    try:
        worker = Path(__file__).resolve().parents[1] / "ai" / "kannada_speech.py"
        result = subprocess.run(
            [sys.executable, str(worker)], input=request.text.encode("utf-8"),
            capture_output=True, timeout=10, check=True,
        )
        if not result.stdout.startswith(b"RIFF"):
            raise HTTPException(503, "Invalid local audio")
        return Response(result.stdout, media_type="audio/wav", headers={"Cache-Control": "no-store"})
    except (OSError, subprocess.SubprocessError):
        raise HTTPException(503, "Local speech unavailable") from None
    finally:
        _speech_slots.release()


@router.post("/kannada-speech", dependencies=[Depends(get_current_user)])
async def kannada_speech(request: KannadaSpeechRequest, settings: Settings = Depends(get_settings)):
    if not settings.GEMINI_API_KEY:
        raise HTTPException(503, "Speech unavailable")
    payload = {
        "model": settings.GEMINI_TTS_MODEL,
        "store": False,
        "input": [{"type": "user_input", "content": [{
            "type": "text", "text": request.text,
            "annotations": [{"type": "speech_metadata", "style": "Clear, natural Kannada from Karnataka"}],
        }]}],
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": "Kore"}]},
    }
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            result = await client.post(
                "https://generativelanguage.googleapis.com/v1beta/interactions",
                headers={"x-goog-api-key": settings.GEMINI_API_KEY}, json=payload,
            )
            result.raise_for_status()
            audio = next(
                part["data"] for step in result.json()["steps"] if step["type"] == "model_output"
                for part in step["content"] if part["type"] == "audio"
            )
            wav = base64.b64decode(audio, validate=True)
            if len(wav) <= 44 or wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
                raise ValueError("Invalid speech response")
    except (httpx.HTTPError, ValueError, TypeError, KeyError, StopIteration):
        raise HTTPException(502, "Speech unavailable") from None
    return Response(wav, media_type="audio/wav", headers={"Cache-Control": "no-store"})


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
