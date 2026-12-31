"""Backend auth boundary. All identity and database calls are local doubles."""

from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
import pytest

from app.main import app


client = TestClient(app)
headers = {"Authorization": "Bearer fixture-session"}


@pytest.fixture
def provider():
    with patch("app.core.deps.get_supabase") as get_client:
        service = get_client.return_value
        service.auth.get_user.return_value.user = SimpleNamespace(
            id="account-id",
            email="admin.farmer@example.invalid",
            phone=None,
            app_metadata={"provider": "google"},
            user_metadata={"role": "admin"},
        )
        yield service


@pytest.mark.parametrize("role", ["farmer", "buyer", "admin", None])
def test_me_uses_verified_id_and_saved_role(provider, role):
    query = provider.table.return_value.select.return_value.eq.return_value
    query.limit.return_value.execute.return_value.data = [{"role": role}] if role else []
    response = client.get("/auth/me", headers=headers)
    assert response.status_code == 200
    assert response.json() == {
        "id": "account-id", "email": "admin.farmer@example.invalid", "phone": None, "role": role
    }
    provider.auth.get_user.assert_called_once_with("fixture-session")
    provider.table.assert_called_once_with("users")
    provider.table.return_value.select.return_value.eq.assert_called_once_with("id", "account-id")


def test_me_requires_bearer(provider):
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Basic invalid"}).status_code == 401
    provider.auth.get_user.assert_not_called()


def test_me_rejects_invalid_session(provider):
    provider.auth.get_user.return_value = None
    assert client.get("/auth/me", headers=headers).status_code == 401
    error = Exception("private verification detail")
    error.status = 403
    provider.auth.get_user.side_effect = error
    response = client.get("/auth/me", headers=headers)
    assert response.status_code == 401
    assert "private" not in response.text
    provider.table.assert_not_called()


def test_me_fails_closed_on_outages(provider):
    provider.table.side_effect = RuntimeError("private database detail")
    response = client.get("/auth/me", headers=headers)
    assert response.status_code == 503
    assert "private" not in response.text
    provider.auth.get_user.side_effect = TimeoutError()
    assert client.get("/auth/me", headers=headers).status_code == 503
    with patch("app.core.deps.get_supabase", return_value=None):
        assert client.get("/auth/me", headers=headers).status_code == 503
