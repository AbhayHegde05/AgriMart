import base64
import io
import wave
from array import array
from types import SimpleNamespace

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routers import voice


def test_local_voice_without_session_or_api_key():
    app = FastAPI()
    app.include_router(voice.router)
    client = TestClient(app)
    for text in ("ನಮಸ್ಕಾರ", "ಇಂದಿನ ಟೊಮೇಟೊ ಬೆಲೆ ಎಷ್ಟು?"):
        response = client.post("/kannada-speech/local", json={"text": text})
        assert response.status_code == 200
        with wave.open(io.BytesIO(response.content)) as wav:
            assert wav.getnchannels() == 1 and wav.getsampwidth() == 2
            assert wav.getnframes() > wav.getframerate() // 3
            samples = array("h", wav.readframes(wav.getnframes()))
            assert max(samples) > 500


def _fail_edge(monkeypatch):
    import edge_tts

    class FailingCommunicate:
        def __init__(self, *args, **kwargs):
            pass

        async def stream(self):
            raise RuntimeError("edge down")
            yield  # pragma: no cover

    monkeypatch.setattr(edge_tts, "Communicate", FailingCommunicate)


def test_speech_endpoint_hindi_fallback(monkeypatch):
    _fail_edge(monkeypatch)
    voice._audio_cache.clear()
    voice._gemini_unavailable_until = 0.0
    app = FastAPI()
    app.include_router(voice.router)
    app.dependency_overrides[voice.get_current_user] = lambda: "user"
    settings = SimpleNamespace(GEMINI_API_KEY=None, GEMINI_TTS_MODEL="test-model")
    app.dependency_overrides[voice.get_settings] = lambda: settings
    client = TestClient(app)
    response = client.post("/speech", json={"text": "नमस्ते किसान भाइयों", "language": "hi"})
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/wav"
    with wave.open(io.BytesIO(response.content)) as wav:
        assert wav.getnframes() > wav.getframerate() // 4


def test_kannada_speech(monkeypatch):
    _fail_edge(monkeypatch)
    voice._audio_cache.clear()
    voice._gemini_unavailable_until = 0.0
    app = FastAPI()
    app.include_router(voice.router)
    app.dependency_overrides[voice.get_current_user] = lambda: "user"
    settings = SimpleNamespace(GEMINI_API_KEY=None, GEMINI_TTS_MODEL="test-model")
    app.dependency_overrides[voice.get_settings] = lambda: settings
    client = TestClient(app)
    body = {"text": "ನಮಸ್ಕಾರ"}

    # No Gemini key + Edge down -> local eSpeak fallback still speaks.
    response = client.post("/kannada-speech", json=body)
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/wav"

    # With a key, Gemini generateContent PCM is wrapped as WAV.
    settings.GEMINI_API_KEY = "test"
    pcm = b"\x01\x00" * 4800
    result = {"candidates": []}

    gemini_calls = []

    async def post(self, url, headers, json):
        gemini_calls.append(url)
        assert "generateContent" in url
        assert json["contents"][0]["parts"][0]["text"] == body["text"]
        assert json["generationConfig"]["responseModalities"] == ["AUDIO"]
        return httpx.Response(200, json=result, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx.AsyncClient, "post", post)

    # Garbage Gemini response -> falls through Edge (mocked down) to eSpeak.
    assert client.post("/kannada-speech", json=body).status_code == 200

    voice._gemini_unavailable_until = 0.0  # clear the failure cooldown from above
    voice._audio_cache.clear()  # drop the eSpeak fallback cached above
    result["candidates"].append({"content": {"parts": [
        {"inlineData": {"mimeType": "audio/L24;rate=24000", "data": base64.b64encode(pcm).decode()}}
    ]}})
    response = client.post("/kannada-speech", json=body)
    assert response.headers["content-type"] == "audio/wav"
    with wave.open(io.BytesIO(response.content)) as wav:
        assert wav.getframerate() == 24000
        assert wav.getnframes() == len(pcm) // 2

    # Repeat utterance is served from the audio cache (no new Gemini call).
    calls_before = len(gemini_calls)
    cached = client.post("/kannada-speech", json=body)
    assert cached.status_code == 200
    assert cached.content == response.content
    assert len(gemini_calls) == calls_before
