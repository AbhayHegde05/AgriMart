# AgriMart Backend - Notification dispatch across in-app, push, SMS and email
# The in-app row (public.notifications) is always written first. Push/SMS/
# email attempts are recorded in public.notification_deliveries; an
# unconfigured channel is recorded as "skipped", never reported as sent.
import logging
from typing import Callable, Iterable, Optional

import httpx

logger = logging.getLogger("agrimart.notifications")

CHANNELS = ("in_app", "push", "sms", "email")


def _rows(query):
    try:
        result = query.execute()
        data = getattr(result, "data", None)
        return list(data) if isinstance(data, list) else []
    except Exception:
        return []


def _one(query):
    rows = _rows(query)
    return rows[0] if rows else None


def resolve_channels(preferences: Optional[dict], contact: dict, requested: Optional[Iterable[str]] = None):
    """Return {channel: (enabled, skip_reason)} based on stored preferences.

    Defaults (no preference row): push/email on, SMS off until the user opts
    in with a phone number on file. SMS also needs a destination.
    """
    prefs = preferences or {}
    wanted = {c for c in (requested or CHANNELS) if c in CHANNELS} | {"in_app"}
    plan = {"in_app": (True, None)}
    if "push" in wanted:
        plan["push"] = (bool(prefs.get("push_enabled", True)), None if prefs.get("push_enabled", True) else "push_disabled")
    if "sms" in wanted:
        if not contact.get("phone"):
            plan["sms"] = (False, "no_phone_on_file")
        elif not prefs.get("sms_enabled", False):
            plan["sms"] = (False, "sms_not_opted_in")
        else:
            plan["sms"] = (True, None)
    if "email" in wanted:
        if not contact.get("email"):
            plan["email"] = (False, "no_email_on_file")
        elif not prefs.get("email_enabled", True):
            plan["email"] = (False, "email_disabled")
        else:
            plan["email"] = (True, None)
    return plan


class SmsSender:
    """MSG91/Twilio SMS via httpx; `mock` records instead of sending."""

    def __init__(self, settings, transport=None):
        self.settings = settings
        self.transport = transport

    def send(self, phone: str, text: str) -> str:
        provider = (self.settings.SMS_PROVIDER or "none").lower()
        digits = "".join(ch for ch in (phone or "") if ch.isdigit())
        if provider == "mock":
            return f"mock-{digits[-4:]}"
        if provider == "msg91":
            if not self.settings.SMS_API_KEY:
                raise RuntimeError("SMS_API_KEY is not configured")
            client = httpx.Client(timeout=10.0, transport=self.transport)
            resp = client.post(
                "https://api.msg91.com/api/v2/sendsms",
                params={
                    "sender": self.settings.SMS_SENDER_ID or "AGRIMT",
                    "route": self.settings.SMS_ROUTE,
                    "country": "91",
                    "mobiles": digits,
                    "message": text,
                },
                headers={"authkey": self.settings.SMS_API_KEY},
            )
            resp.raise_for_status()
            return str(resp.json().get("request_id") or "msg91")
        if provider == "twilio":
            if not (self.settings.TWILIO_ACCOUNT_SID and self.settings.TWILIO_AUTH_TOKEN and self.settings.TWILIO_FROM_NUMBER):
                raise RuntimeError("Twilio settings are not configured")
            client = httpx.Client(timeout=10.0, transport=self.transport)
            resp = client.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{self.settings.TWILIO_ACCOUNT_SID}/Messages.json",
                data={"From": self.settings.TWILIO_FROM_NUMBER, "To": f"+{digits}", "Body": text},
                auth=(self.settings.TWILIO_ACCOUNT_SID, self.settings.TWILIO_AUTH_TOKEN),
            )
            resp.raise_for_status()
            return str(resp.json().get("sid") or "twilio")
        raise RuntimeError("SMS provider is not configured")


def send_email_via_resend(settings, *, to: str, subject: str, text: str, transport=None) -> str:
    if not settings.RESEND_API_KEY:
        raise RuntimeError("RESEND_API_KEY is not configured")
    client = httpx.Client(timeout=10.0, transport=transport)
    resp = client.post(
        "https://api.resend.com/emails",
        json={
            "from": settings.RESEND_FROM_EMAIL or "AgriMart <onboarding@resend.dev>",
            "to": [to],
            "subject": subject,
            "text": text,
        },
        headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
    )
    resp.raise_for_status()
    return str(resp.json().get("id") or "resend")


def send_web_push(settings, subscription: dict, payload: dict) -> str:
    if not settings.push_enabled:
        raise RuntimeError("VAPID keys are not configured")
    from pywebpush import WebPushException, webpush  # optional at import time

    try:
        result = webpush(
            subscription_info={
                "endpoint": subscription["endpoint"],
                "keys": {"p256dh": subscription["p256dh"], "auth": subscription["auth"]},
            },
            data=payload,
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            timeout=10,
        )
    except WebPushException as exc:  # keep provider status for the delivery row
        raise RuntimeError(str(getattr(exc, "message", exc))) from exc
    return f"webpush-{getattr(result, 'status_code', 'ok')}"


def dispatch_notification(supabase_client, settings, *, recipient_id: str, title: str, body: Optional[str] = None,
                          notification_type: Optional[str] = None, link: Optional[str] = None,
                          channels: Optional[Iterable[str]] = None,
                          push_sender: Optional[Callable] = None,
                          sms_sender=None, email_sender: Optional[Callable] = None) -> dict:
    """Write the in-app notification, then attempt the enabled channels."""
    if supabase_client is None:
        raise RuntimeError("Supabase client unavailable")
    created = _one(
        supabase_client.table("notifications")
        .insert({
            "recipient": recipient_id,
            "title": title,
            "body": body,
            "type": notification_type,
            "link": link,
        })
        .select()
    )
    notification = created or {"recipient": recipient_id, "title": title, "body": body}
    notification_id = notification.get("id")

    preferences = _one(
        supabase_client.table("notification_preferences").select("*").eq("user_id", recipient_id).limit(1)
    )
    contact_row = _one(supabase_client.table("users").select("email, phone").eq("id", recipient_id).limit(1)) or {}
    contact = {
        "email": (preferences or {}).get("email") or contact_row.get("email"),
        "phone": (preferences or {}).get("phone") or contact_row.get("phone"),
    }
    plan = resolve_channels(preferences, contact, channels)
    deliveries = []

    def record(channel, status, provider_id=None, error=None):
        row = {
            "notification_id": notification_id,
            "recipient": recipient_id,
            "channel": channel,
            "status": status,
            "provider_id": provider_id,
            "error": (str(error)[:500] if error else None),
        }
        deliveries.append(row)
        if notification_id:
            _rows(supabase_client.table("notification_deliveries").insert(row).select())

    record("in_app", "sent")

    # Push: one delivery row per subscribed device.
    enabled, reason = plan.get("push", (False, "not_requested"))
    if not enabled:
        record("push", "skipped", error=reason)
    else:
        subscriptions = _rows(
            supabase_client.table("push_subscriptions").select("*").eq("user_id", recipient_id)
        )
        if not subscriptions:
            record("push", "skipped", error="no_subscriptions")
        for sub in subscriptions:
            try:
                provider_id = (push_sender or (lambda s: send_web_push(settings, s, {"title": title, "body": body or "", "url": link})))(sub)
                record("push", "sent", provider_id=provider_id)
            except Exception as exc:  # a dead endpoint must not block other channels
                record("push", "failed", error=exc)

    enabled, reason = plan.get("sms", (False, "not_requested"))
    if not enabled:
        record("sms", "skipped", error=reason)
    else:
        sender = sms_sender or SmsSender(settings)
        try:
            record("sms", "sent", provider_id=sender.send(contact["phone"], f"{title}: {body or ''}".strip(" :")))
        except Exception as exc:
            record("sms", "failed", error=exc)

    enabled, reason = plan.get("email", (False, "not_requested"))
    if not enabled:
        record("email", "skipped", error=reason)
    else:
        sender = email_sender or (lambda: send_email_via_resend(settings, to=contact["email"], subject=title, text=body or ""))
        try:
            record("email", "sent", provider_id=sender())
        except Exception as exc:
            record("email", "failed", error=exc)

    return {"notification": notification, "deliveries": deliveries}


def notify_best_effort(supabase_client, settings, **kwargs) -> Optional[dict]:
    """Fire-and-forget variant for hooks inside other flows."""
    try:
        return dispatch_notification(supabase_client, settings, **kwargs)
    except Exception:
        logger.exception("notification dispatch failed for recipient %s", kwargs.get("recipient_id"))
        return None
