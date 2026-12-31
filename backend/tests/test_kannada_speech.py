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


def test_kannada_speech(monkeypatch):
    app = FastAPI()
    app.include_router(voice.router)
    app.dependency_overrides[voice.get_current_user] = lambda: "user"
    settings = SimpleNamespace(GEMINI_API_KEY=None, GEMINI_TTS_MODEL="test")
    app.dependency_overrides[voice.get_settings] = lambda: settings
    client = TestClient(app)
    body = {"text": "ನಮಸ್ಕಾರ"}
    assert client.post("/kannada-speech", json=body).status_code == 503
    settings.GEMINI_API_KEY = "test"
    wav = b"RIFF" + bytes(4) + b"WAVE" + bytes(48)
    result = {"steps": []}

    async def post(self, url, headers, json):
        assert json["input"][0]["content"][0]["text"] == body["text"]
        assert json["store"] is False
        return httpx.Response(200, json=result, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    assert client.post("/kannada-speech", json=body).status_code == 502
    result["steps"].append({"type": "model_output", "content": [
        {"type": "audio", "data": base64.b64encode(wav).decode()}
    ]})
    response = client.post("/kannada-speech", json=body)
    assert response.headers["content-type"] == "audio/wav"
    assert response.content == wav
