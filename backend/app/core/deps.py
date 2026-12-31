# AgriMart Backend - Shared FastAPI dependencies
# Routers must resolve the Supabase client and the current user from here
# instead of importing globals from app.main.
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client

security = HTTPBearer(auto_error=False)

# Process-wide Supabase client, set once during app lifespan (app/main.py).
_supabase_client: Optional[Client] = None


def set_supabase(client: Optional[Client]) -> None:
    global _supabase_client
    _supabase_client = client


def reset_supabase() -> None:
    set_supabase(None)


def get_supabase() -> Optional[Client]:
    return _supabase_client


def _verify_session(credentials: Optional[HTTPAuthorizationCredentials]) -> dict:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in required")
    client = get_supabase()
    if client is None:
        raise HTTPException(status_code=503, detail="Session verification unavailable")

    try:
        result = client.auth.get_user(credentials.credentials)
    except Exception as exc:
        if getattr(exc, "status", None) in (400, 401, 403, 404):
            raise HTTPException(status_code=401, detail="Invalid session") from None
        raise HTTPException(status_code=503, detail="Session verification unavailable") from None
    if not result or not result.user:
        raise HTTPException(status_code=401, detail="Invalid session")

    user = result.user
    try:
        rows = client.table("users").select("role").eq("id", user.id).limit(1).execute().data
    except Exception:
        raise HTTPException(status_code=503, detail="Account lookup unavailable") from None
    return {
        "id": user.id,
        "email": user.email,
        "phone": user.phone,
        "role": rows[0]["role"] if rows else None,
    }


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> dict:
    """Resolve a Supabase session and its saved AgriMart role for any provider."""
    return _verify_session(credentials)


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Optional[dict]:
    """Same as get_current_user but returns None when no session is presented."""
    if not credentials or not credentials.credentials:
        return None
    return _verify_session(credentials)


def require_role(required_role: str):
    """Dependency factory enforcing a single AgriMart role."""

    def dependency(user: dict = Depends(get_current_user)) -> dict:
        if user.get("role") != required_role:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        return user

    return dependency
