# AgriMart Backend - Notifications Router
# Per-user in-app notifications (table: public.notifications). Recipients can
# only list and mark-read their own rows; creation is server-side (triggers /
# service role), so there is deliberately no POST endpoint here.
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator

from app.core.config import get_settings
from app.core.deps import get_current_user, get_supabase, require_role
from app.services.notification_dispatch import dispatch_notification

router = APIRouter(prefix="/notifications", tags=["Notifications"])


class NotificationReadUpdate(BaseModel):
    read: bool = True


def _require_client(supabase_client):
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="Notifications unavailable")
    return supabase_client


def _execute(query):
    try:
        result = query.execute()
    except Exception:
        raise HTTPException(status_code=503, detail="Notifications unavailable") from None
    return list(getattr(result, "data", None) or [])


@router.get("")
async def list_notifications(
    limit: int = Query(default=100, ge=1, le=500),
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    return _execute(
        client.table("notifications")
        .select("*")
        .eq("recipient", user["id"])
        .order("created_at", desc=True)
        .limit(limit)
    )


class NotificationPreferencesUpdate(BaseModel):
    push_enabled: Optional[bool] = None
    sms_enabled: Optional[bool] = None
    email_enabled: Optional[bool] = None
    phone: Optional[str] = Field(default=None, max_length=30)
    email: Optional[str] = Field(default=None, max_length=254)


def _preferences_payload(row):
    row = row or {}
    return {
        "user_id": row.get("user_id"),
        "push_enabled": bool(row.get("push_enabled", True)),
        "sms_enabled": bool(row.get("sms_enabled", False)),
        "email_enabled": bool(row.get("email_enabled", True)),
        "phone": row.get("phone"),
        "email": row.get("email"),
    }


@router.get("/preferences")
async def get_notification_preferences(
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows = _execute(
        client.table("notification_preferences").select("*").eq("user_id", user["id"]).limit(1)
    )
    if rows:
        return _preferences_payload(rows[0])
    return {
        **_preferences_payload(None),
        "user_id": user["id"],
        "phone": user.get("phone"),
        "email": user.get("email"),
    }


@router.put("/preferences")
async def update_notification_preferences(
    body: NotificationPreferencesUpdate,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    if body.phone is not None:
        digits = "".join(ch for ch in body.phone if ch.isdigit())
        if body.phone.strip() and not (10 <= len(digits) <= 15):
            raise HTTPException(status_code=422, detail="Enter a valid phone number")
    if body.email is not None and body.email.strip() and "@" not in body.email:
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    payload = {k: v for k, v in body.model_dump().items() if v is not None}
    existing = _execute(
        client.table("notification_preferences").select("*").eq("user_id", user["id"]).limit(1)
    )
    if existing:
        updated = _execute(
            client.table("notification_preferences").update(payload).eq("user_id", user["id"]).select()
        )
        return _preferences_payload(updated[0] if updated else {**existing[0], **payload})
    created = _execute(
        client.table("notification_preferences").insert({"user_id": user["id"], **payload}).select()
    )
    return _preferences_payload(created[0] if created else {"user_id": user["id"], **payload})


class PushSubscriptionCreate(BaseModel):
    endpoint: str = Field(min_length=10, max_length=2000)
    p256dh: str = Field(min_length=10, max_length=500)
    auth: str = Field(min_length=5, max_length=500)
    user_agent: Optional[str] = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _endpoint_is_https(self):
        if not self.endpoint.startswith("https://"):
            raise ValueError("push endpoint must be an https URL")
        return self


@router.post("/push-subscriptions", status_code=201)
async def register_push_subscription(
    body: PushSubscriptionCreate,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    payload = {**body.model_dump(), "user_id": user["id"]}
    existing = _execute(client.table("push_subscriptions").select("*").eq("endpoint", body.endpoint).limit(1))
    if existing:
        updated = _execute(
            client.table("push_subscriptions").update(payload).eq("endpoint", body.endpoint).select()
        )
        return updated[0] if updated else {**existing[0], **payload}
    created = _execute(client.table("push_subscriptions").insert(payload).select())
    if not created:
        raise HTTPException(status_code=503, detail="Notifications unavailable")
    return created[0]


@router.delete("/push-subscriptions")
async def unregister_push_subscription(
    endpoint: str = Query(..., min_length=10),
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    try:
        client.table("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", user["id"]).execute()
    except Exception:
        raise HTTPException(status_code=503, detail="Notifications unavailable") from None
    return {"removed": True}


class NotificationDispatchCreate(BaseModel):
    recipient_id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=300)
    body: Optional[str] = Field(default=None, max_length=2000)
    type: Optional[str] = Field(default=None, max_length=100)
    link: Optional[str] = Field(default=None, max_length=1000)
    channels: Optional[List[Literal["in_app", "push", "sms", "email"]]] = None


@router.post("/dispatch")
async def dispatch_notification_endpoint(
    body: NotificationDispatchCreate,
    user: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    try:
        result = dispatch_notification(
            client, get_settings(),
            recipient_id=body.recipient_id, title=body.title, body=body.body,
            notification_type=body.type, link=body.link, channels=body.channels,
        )
    except Exception:
        raise HTTPException(status_code=503, detail="Notifications unavailable") from None
    return result


@router.patch("/{notification_id}")
async def mark_notification_read(
    notification_id: str,
    body: NotificationReadUpdate,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    updated = _execute(
        client.table("notifications")
        .update({"read": body.read})
        .eq("id", notification_id)
        .eq("recipient", user["id"])
        .select()
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Notification not found")
    return updated[0]
