"""AgriGemini HTTP boundary. Both upstream services are mocked."""

from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app


client = TestClient(app)
endpoint = "/chatbot/assistant"
headers = {"Authorization": "Bearer test-session"}
question = {"query": "How do I track a delivery?"}


@pytest.fixture
def providers():
    with (
        patch("app.core.deps.get_supabase") as supabase,
        patch("app.ai.gemini_adapter.httpx.AsyncClient.post") as post,
        patch.object(get_settings(), "GEMINI_API_KEY", "test-provider-value"),
    ):
        yield supabase.return_value.auth.get_user, post


def test_assistant_requires_verified_session(providers):
    get_user, post = providers
    assert client.post(endpoint, json=question).status_code == 401
    get_user.assert_not_called()
    get_user.return_value.user = None
    assert client.post(endpoint, json=question, headers=headers).status_code == 401
    post.assert_not_awaited()


@pytest.mark.parametrize("query", ["   ", "x" * 2001])
def test_assistant_rejects_invalid_prompt(providers, query):
    _, post = providers
    response = client.post(endpoint, json={"query": query}, headers=headers)
    assert response.status_code == 422
    post.assert_not_awaited()


@pytest.mark.parametrize(("language", "expected"), [
    (None, None), ("en", "Indian English"), ("hi", "Hindi in Devanagari"), ("kn", "Kannada in Kannada script"),
])
def test_assistant_returns_only_answer(providers, language, expected):
    get_user, post = providers
    post.return_value = httpx.Response(
        200,
        request=httpx.Request("POST", "https://example.invalid"),
        json={"candidates": [{"content": {"parts": [{"text": "Check your orders."}]}}]},
    )
    body = {**question, "language": language} if language else question
    response = client.post(endpoint, json=body, headers=headers)
    assert response.status_code == 200
    if expected:
        assert expected in post.await_args.kwargs["json"]["system_instruction"]["parts"][0]["text"]
    assert response.json() == {"answer": "Check your orders."}
    get_user.assert_called_once_with("test-session")
    assert "test-provider-value" not in post.await_args.args[0]
    assert post.await_args.kwargs["headers"] == {"x-goog-api-key": "test-provider-value"}
    assert "test-session" not in str(post.await_args.kwargs["json"])


def test_assistant_hides_provider_failure(providers):
    _, post = providers
    post.side_effect = httpx.TimeoutException("private provider detail")
    response = client.post(endpoint, json=question, headers=headers)
    assert response.status_code == 503
    assert response.json() == {"detail": "Assistant unavailable"}


def test_assistant_skips_unconfigured_provider(providers):
    _, post = providers
    with patch.object(get_settings(), "GEMINI_API_KEY", None):
        assert client.post(endpoint, json=question, headers=headers).status_code == 503
    post.assert_not_awaited()
