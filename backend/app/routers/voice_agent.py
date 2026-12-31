# AgriMart Backend - Authenticated WebSocket Router for Pipecat Voice Agent
from typing import Any, Dict, Optional

from fastapi import APIRouter, Query, WebSocket, status

from app.core import deps
from app.ai.voice_pipeline import run_voice_agent_session

router = APIRouter()


def _extract_bearer_token(websocket: WebSocket, token_param: Optional[str]) -> Optional[str]:
    if token_param:
        return token_param.strip()
    auth_header = websocket.headers.get("authorization") or websocket.headers.get("Authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header.split(" ", 1)[1].strip()
    return None


async def authenticate_websocket_user(token: str) -> Optional[Dict[str, Any]]:
    """
    Validate a Supabase session via `supabase.auth.get_user(token)`.

    There is no local/JWT fallback: tokens that Supabase does not verify are
    rejected, and when no Supabase client is configured nobody is let in.
    Returns user info dict (`id`, `district`, `role`) or None if unauthenticated.
    """
    if not token:
        return None

    client = deps.get_supabase()
    if client is None:
        return None
    try:
        user_response = client.auth.get_user(token)
    except Exception:
        return None
    user = getattr(user_response, "user", None)
    if not user:
        return None

    # Role comes from the saved users row; user_metadata is only a fallback
    # for accounts whose profile row has not been written yet. Both sources
    # are read from the server-verified Supabase user/record, never from the
    # token payload itself.
    role = None
    try:
        rows = client.table("users").select("role").eq("id", user.id).limit(1).execute().data
        if rows:
            role = rows[0].get("role")
    except Exception:
        role = None
    meta = getattr(user, "user_metadata", None) or {}
    if not role:
        role = meta.get("role")
    if role is not None and role != "farmer":
        return None

    district = meta.get("district") or "Bangalore Urban"
    try:
        farmer_rows = (
            client.table("farmers").select("district").eq("farmer_id", user.id).limit(1).execute().data
        )
        if farmer_rows and farmer_rows[0].get("district"):
            district = farmer_rows[0]["district"]
    except Exception:
        pass

    return {
        "id": user.id,
        "email": user.email,
        "role": role or "farmer",
        "district": district,
    }


@router.websocket("/agent-stream")
async def voice_agent_stream(
    websocket: WebSocket,
    token: Optional[str] = Query(default=None),
    language: Optional[str] = Query(default=None, pattern="^(en|hi|kn)$"),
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
        language=language,
    )
