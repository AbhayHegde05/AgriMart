import base64
import io
import json
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from app.ai import crop_doctor as doctor
from app.routers.vision import router

app = FastAPI()
app.include_router(router, prefix="/vision")
client = TestClient(app)
url = "/vision/diagnose-crop"


@pytest.fixture
def photo(monkeypatch):
    monkeypatch.setattr(doctor, "get_settings", lambda: SimpleNamespace(
        GEMINI_API_KEY="fixture", GEMINI_VISION_MODEL="test-model"))
    monkeypatch.setattr(doctor, "get_realtime_weather", lambda district: None)
    buffer = io.BytesIO()
    Image.new("RGB", (90, 65), "green").save(buffer, format="PNG")
    return buffer.getvalue()


def reply(content):
    return httpx.Response(200, request=httpx.Request("POST", "https://example.invalid"),
                          json={"candidates": [{"finishReason": "STOP", "content": {
                              "parts": [{"text": json.dumps(content)}]}}]})


@pytest.mark.parametrize("issue,score", [("No visible disease", 0.87), ("Unclear", 0)])
def test_real_image_and_exact_response(monkeypatch, photo, issue, score):
    assessment = {"likely_issue": issue, "confidence": score, "possible_causes": [],
                  "recommended_action": "Photograph the underside of the leaf."}

    def post(endpoint, headers, json, timeout):
        assert endpoint.endswith("test-model:generateContent")
        assert headers["x-goog-api-key"] == "fixture"
        prompt, image = json["contents"][0]["parts"]
        assert "Kannada" in prompt["text"] and "Guava" in prompt["text"]
        sent = Image.open(io.BytesIO(base64.b64decode(image["inline_data"]["data"])))
        assert sent.size == (90, 65) and sent.format == "JPEG"
        return reply(assessment)

    monkeypatch.setattr(doctor.httpx, "post", post)
    result = client.post(url, files={"image": ("photo.png", photo, "image/png")},
                         data={"crop_type": "Guava", "language": "kn"})
    assert result.status_code == 200
    assert result.json() == {**assessment, "provider": "gemini", "weather_context": None}


@pytest.mark.parametrize("failure", ["missing_key", "timeout", "invalid_response"])
def test_no_fallback(monkeypatch, photo, failure):
    def post(*args, **kwargs):
        if failure == "timeout":
            raise httpx.ReadTimeout("private upstream details")
        if failure == "missing_key":
            pytest.fail("No request should be sent")
        return reply({"likely_issue": "No assessment", "confidence": 2})

    monkeypatch.setattr(doctor.httpx, "post", post)
    if failure == "missing_key":
        monkeypatch.setattr(doctor, "get_settings", lambda: SimpleNamespace(GEMINI_API_KEY=""))
    result = client.post(url + "-base64", json={
        "crop_type": "Tomato", "image_base64": base64.b64encode(photo).decode()})
    assert result.status_code == 503
    assert set(result.json()) == {"detail"}
    assert "private" not in result.text


def test_invalid_file_is_rejected():
    result = client.post(url, files={"image": ("photo.jpg", b"invalid", "image/jpeg")},
                         data={"crop_type": "Tomato"})
    assert result.status_code == 422


def test_crop_options():
    result = client.get("/vision/supported-crops").json()
    assert result["diagnosis_provider"] == "gemini"
    crops = result["diagnosis_crops"]
    assert len(set(crops)) == 32
    assert {"Tomato", "Guava", "Cucumber", "Papaya"}.issubset(crops)
