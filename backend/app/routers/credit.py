# AgriMart Backend - Credit Router
# Live score computed from marketplace signals (app.services.credit_scoring);
# POST .../recompute persists a snapshot in public.credit_scores
# (migration 20270116000004_credit_scores.sql) for history/audits.
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException

from app.core.deps import get_current_user, get_supabase
from app.services.credit_scoring import compute_credit_score

router = APIRouter(prefix="/credit", tags=["Credit"])


def _require_client(supabase_client):
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="Credit scoring unavailable")
    return supabase_client


def _rows(query):
    try:
        result = query.execute()
        data = getattr(result, "data", None)
        return list(data) if isinstance(data, list) else []
    except Exception:
        raise HTTPException(status_code=503, detail="Credit scoring unavailable") from None


def _parse_dt(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def collect_signals(client, user_id: str) -> dict:
    user_rows = _rows(client.table("users").select("*").eq("id", user_id).limit(1))
    user = user_rows[0] if user_rows else {}
    role = user.get("role") or "farmer"
    created = _parse_dt(user.get("created_at"))
    age_days = max(0, (datetime.now(timezone.utc) - created).days) if created else 0

    completed = cancelled = disputed = 0
    volume = 0.0

    def _tally_orders(orders):
        nonlocal completed, cancelled, disputed, volume
        for order in orders:
            status = str(order.get("status") or "")
            if status == "Completed":
                completed += 1
                volume += float(order.get("total_cost") or 0)
            elif status == "Disputed":
                disputed += 1
            elif status in ("Cancelled", "Rejected"):
                cancelled += 1

    trust_score = 50.0
    is_verified = False
    if role == "buyer":
        profile = _rows(client.table("buyers").select("*").eq("buyer_id", user_id).limit(1))
        _tally_orders(_rows(client.table("orders").select("*").eq("buyer_id", user_id)))
        bookings = _rows(client.table("forward_bookings").select("*").eq("buyer_id", user_id))
    else:
        profile = _rows(client.table("farmers").select("*").eq("farmer_id", user_id).limit(1))
        listings = _rows(client.table("produce_listings").select("id").eq("farmer_id", user_id))
        listing_ids = [row["id"] for row in listings if row.get("id")]
        if listing_ids:
            _tally_orders(_rows(client.table("orders").select("*").in_("listing_id", listing_ids)))
        bookings = _rows(client.table("forward_bookings").select("*").eq("farmer_id", user_id))

    if profile:
        trust_score = float(profile[0].get("trust_score") or 50)
        is_verified = bool(profile[0].get("is_verified"))

    for booking in bookings:
        status = str(booking.get("status") or "").lower()
        if status == "fulfilled":
            completed += 1
            volume += float(booking.get("quantity") or 0) * float(booking.get("price_per_unit") or 0)
        elif status == "cancelled":
            cancelled += 1

    # Failed payments are read from the payment-event audit trail when the
    # table is populated; there is no other payment-failure ledger.
    failed = 0
    try:
        failed = len(_rows(client.table("payment_events").select("id").eq("event_type", "payment.failed")))
    except HTTPException:
        failed = 0

    return {
        "role": role,
        "trust_score": trust_score,
        "is_verified": is_verified,
        "account_age_days": age_days,
        "completed_orders": completed,
        "cancelled_orders": cancelled,
        "disputed_orders": disputed,
        "total_volume_inr": volume,
        "failed_payments": failed,
    }


def _score_payload(client, user_id):
    signals = collect_signals(client, user_id)
    role = signals.pop("role")
    result = compute_credit_score(signals)
    expires = datetime.now(timezone.utc) + timedelta(days=90)
    return {
        "user_id": user_id,
        "role": role,
        **result,
        "expires_at": expires.isoformat(),
    }


def _authorize(user, user_id):
    if user.get("role") != "admin" and user["id"] != user_id:
        raise HTTPException(status_code=403, detail="Insufficient permissions")


@router.get("/me")
async def my_credit_score(
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    return _score_payload(client, user["id"])


@router.get("/me/history")
async def my_credit_history(
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    return _rows(
        client.table("credit_scores").select("*").eq("user_id", user["id"]).order("computed_at", desc=True).limit(24)
    )


@router.post("/me/recompute")
async def recompute_my_credit_score(
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    payload = _score_payload(client, user["id"])
    rows = _rows(client.table("credit_scores").insert(payload).select())
    return rows[0] if rows else payload


@router.get("/{user_id}")
async def credit_score_for_user(
    user_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    _authorize(user, user_id)
    client = _require_client(supabase_client)
    return _score_payload(client, user_id)


@router.post("/{user_id}/recompute")
async def recompute_credit_score_for_user(
    user_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    _authorize(user, user_id)
    client = _require_client(supabase_client)
    payload = _score_payload(client, user_id)
    rows = _rows(client.table("credit_scores").insert(payload).select())
    return rows[0] if rows else payload
