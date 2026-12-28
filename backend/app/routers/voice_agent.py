# AgriMart Backend - Authenticated WebSocket Router for Pipecat Voice Agent
from typing import Any, Dict, Optional

from fastapi import APIRouter, Query, WebSocket, status
from jose import jwt

from app.core.config import get_settings
from app.services.voice_pipeline import run_voice_agent_session

router = APIRouter()
settings = get_settings()


def _extract_bearer_token(websocket: WebSocket, token_param: Optional[str]) -> Optional[str]:
    if token_param:
        return token_param.strip()
    auth_header = websocket.headers.get("authorization") or websocket.headers.get("Authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header.split(" ", 1)[1].strip()
    return None


async def authenticate_websocket_user(token: str) -> Optional[Dict[str, Any]]:
    """
    Validate farmer Supabase JWT via `supabase.auth.get_user(token)` with dev JWT fallback.
    Returns user info dict (`id`, `district`, `role`) or None if unauthenticated.
    """
    if not token:
        return None

    from app.main import supabase as global_supabase

    if global_supabase is not None:
        try:
            user_response = global_supabase.auth.get_user(token)
            if user_response and user_response.user:
                meta = user_response.user.user_metadata or {}
                return {
                    "id": user_response.user.id,
                    "email": user_response.user.email,
                    "role": meta.get("role", "farmer"),
                    "district": meta.get("district", "Bangalore Urban"),
                }
        except Exception:
            pass

    # Dev / offline JWT fallback (must still carry a valid `sub` claim)
    try:
        decoded = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            options={"verify_signature": False},
        )
        sub = decoded.get("sub")
        if not sub:
            return None
        meta = decoded.get("user_metadata") or {}
        return {
            "id": sub,
            "email": decoded.get("email"),
            "role": meta.get("role") or decoded.get("role", "farmer"),
            "district": meta.get("district", "Bangalore Urban"),
        }
    except Exception:
        return None


@router.websocket("/agent-stream")
async def voice_agent_stream(
    websocket: WebSocket,
    token: Optional[str] = Query(default=None),
):
    """
    Real-time Pipecat WebSocket endpoint: `WS /voice/agent-stream`.
    Authenticates via `?token=<supabase_jwt>` or `Authorization: Bearer <supabase_jwt>`.
    """
    jwt_token = _extract_bearer_token(websocket, token)
    user = await authenticate_websocket_user(jwt_token) if jwt_token else None

    if not user:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Authentication required")
        return

    await websocket.accept()
    await run_voice_agent_session(
        websocket=websocket,
        farmer_id=user["id"],
        farmer_jwt=jwt_token,
        farmer_district=user.get("district", "Bangalore Urban"),
    )
