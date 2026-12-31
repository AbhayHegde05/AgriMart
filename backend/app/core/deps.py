# AgriMart Backend - Shared FastAPI dependencies
# Routers must resolve the Supabase client and the current user from here
# instead of importing globals from app.main.
import hashlib
import time
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client

security = HTTPBearer(auto_error=False)

# Process-wide Supabase client, set once during app lifespan (app/main.py).
_supabase_client: Optional[Client] = None

# Session verification does two sequential Supabase HTTP calls
# (auth.get_user + users role lookup) — at ~1-3s each from some networks
# that dominated every authenticated endpoint. Cache verified results
# briefly, keyed by (client identity, token hash). TTL is short so role
# changes and revocations propagate within a minute.
_AUTH_CACHE_TTL_SECONDS = 300
_AUTH_CACHE_MAX = 512
_auth_cache: dict = {}


def set_supabase(client: Optional[Client]) -> None:
    global _supabase_client
    _supabase_client = client
    _auth_cache.clear()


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

    cache_key = (id(client), hashlib.sha256(credentials.credentials.encode()).hexdigest())
    now = time.time()
    hit = _auth_cache.get(cache_key)
    if hit and hit[0] > now:
        return dict(hit[1])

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
    verified = {
        "id": user.id,
        "email": user.email,
        "phone": user.phone,
        "role": rows[0]["role"] if rows else None,
    }
    if len(_auth_cache) >= _AUTH_CACHE_MAX:
        _auth_cache.clear()
    _auth_cache[cache_key] = (now + _AUTH_CACHE_TTL_SECONDS, verified)
    return dict(verified)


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
