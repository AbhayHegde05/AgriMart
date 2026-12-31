# AgriMart Backend - Market Router
from datetime import date
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, model_validator

from app.core.config import get_settings
from app.core.deps import get_current_user, get_supabase, require_role
from app.services.market_service import MarketService
from app.services.notification_dispatch import notify_best_effort
from app.services.price_reference import (
    heuristic_median_price,
    normalize_crop,
    normalize_district,
    seasonal_factor,
)


router = APIRouter()


def get_market_service(supabase_client=Depends(get_supabase)) -> MarketService:
    return MarketService(supabase_client)


def _require_client(supabase_client):
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="Marketplace data unavailable")
    return supabase_client


def _execute(query):
    try:
        result = query.execute()
    except Exception:
        raise HTTPException(status_code=503, detail="Marketplace data unavailable") from None
    return list(getattr(result, "data", None) or [])


@router.get("/apmc-rates", response_model=List[dict])
async def get_apmc_rates(
    district: str = Query(..., description="District name"),
    crop: Optional[str] = Query(None, description="Crop type (optional)"),
    market_service: MarketService = Depends(get_market_service),
):
    """APMC benchmark rates for a district and optional crop."""
    try:
        rates = market_service.get_apmc_rates(district, crop)
        return [r.model_dump() for r in rates]
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch rates",
        ) from None


@router.get("/trends/{district}", response_model=List[dict])
async def get_district_trends(
    district: str,
    market_service: MarketService = Depends(get_market_service),
):
    try:
        trends = market_service.get_district_trends(district)
        return [t.model_dump() for t in trends]
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch trends",
        ) from None


@router.get("/arrivals/{district}/{crop}", response_model=dict)
async def get_crop_arrivals(
    district: str,
    crop: str,
    market_service: MarketService = Depends(get_market_service),
):
    try:
        return market_service.get_crop_arrivals(district, crop)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch arrivals",
        ) from None


@router.get("/districts")
async def get_districts():
    return {
        "districts": [
            "Bangalore Urban", "Bangalore Rural", "Mysore", "Hubli", "Dharwad",
            "Mangalore", "Belgaum", "Gulbarga", "Bidar", "Raichur", "Koppal",
            "Bellary", "Chitradurga", "Davangere", "Shimoga", "Tumkur", "Kolar"
        ]
    }


@router.get("/crops")
async def get_crops():
    return {
        "crops": [
            "Tomato", "Onion", "Potato", "Rice", "Wheat", "Maize", "Ragi",
            "Coconut", "Banana", "Mango", "Chilli", "Cabbage", "Cauliflower",
            "Brinjal", "Okra", "Pumpkin", "Carrot", "Beetroot", "Groundnut",
            "Soybean", "Cotton", "Sugarcane", "Chickpea", "Pigeon Pea",
            "Green Gram", "Black Gram", "Lentil", "Mustard", "Sesame"
        ]
    }


# --- Price discovery -------------------------------------------------------
# Median/min/max come from price_insights_cache when the service-role refresh
# has populated it; otherwise the shared deterministic reference table in
# app.services.price_reference (the same source fraud scoring uses).

@router.get("/price-insights")
async def price_insights(
    crop_type: str = Query(..., min_length=1, max_length=100),
    district: Optional[str] = Query(default=None, max_length=100),
    listed_price: Optional[float] = Query(default=None, gt=0),
    supabase_client=Depends(get_supabase),
):
    crop = normalize_crop(crop_type)
    district_name = normalize_district(district or "")
    median = None
    minimum = maximum = None
    sample_count = None

    if supabase_client is not None:
        try:
            cached = _execute(
                supabase_client.table("price_insights_cache")
                .select("*")
                .eq("crop_type", crop)
                .eq("district", district_name)
                .limit(1)
            )
            if cached and cached[0].get("median_price") is not None:
                median = float(cached[0]["median_price"])
                minimum = float(cached[0]["min_price"]) if cached[0].get("min_price") is not None else None
                maximum = float(cached[0]["max_price"]) if cached[0].get("max_price") is not None else None
            sample_count = len(
                _execute(
                    supabase_client.table("produce_listings")
                    .select("id")
                    .eq("crop_type", crop)
                    .eq("is_active", True)
                )
            )
        except Exception:
            median = None  # fall through to the reference table below

    if median is None:
        median = heuristic_median_price(district_name, crop)
    if minimum is None:
        minimum = round(median * 0.85, 2)
    if maximum is None:
        maximum = round(median * 1.18, 2)

    payload = {
        "crop_type": crop,
        "district": district_name,
        "median_price": round(median, 2),
        "min_price": round(minimum, 2),
        "max_price": round(maximum, 2),
        "suggestion_low": round(median * 0.9, 2),
        "suggestion_high": round(median * 1.1, 2),
        "sample_count": sample_count,
        "currency": "INR",
    }
    if listed_price is not None:
        payload["listed_price"] = listed_price
        payload["vs_median_pct"] = round((listed_price - median) / median * 100, 1) if median else None
    return payload


class PriceInsightsRefresh(BaseModel):
    crop_type: str = Field(min_length=1, max_length=100)
    district: Optional[str] = Field(default=None, max_length=100)


@router.post("/price-insights/refresh")
async def refresh_price_insights_endpoint(
    body: PriceInsightsRefresh,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    """Recompute the insights cache via the service-role-only DB function.

    Call after listing changes (the create-listing flow does this
    best-effort). Farmers/admins may trigger a recompute through the API;
    the database function itself additionally refuses to run outside the
    service role that the backend client uses.
    """
    if user.get("role") not in ("farmer", "admin"):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    client = _require_client(supabase_client)
    crop = normalize_crop(body.crop_type)
    district_name = normalize_district(body.district or "")
    try:
        client.rpc("refresh_price_insights", {"p_crop": crop, "p_district": district_name}).execute()
    except Exception:
        raise HTTPException(status_code=503, detail="Price insights refresh unavailable") from None
    return {"refreshed": True, "crop_type": crop, "district": district_name}


# --- Price alerts & trends --------------------------------------------------
# Alerts live in public.price_alerts (migration 20270117000003); until that
# migration is applied the router falls back to a process-local store so
# the feature works end-to-end in the meantime (source="memory").

_price_alerts_memory: list = []


def _median_price(client, crop: str, district_name: str) -> float:
    if client is not None:
        try:
            cached = _execute(
                client.table("price_insights_cache")
                .select("median_price")
                .eq("crop_type", crop)
                .eq("district", district_name)
                .limit(1)
            )
            if cached and cached[0].get("median_price") is not None:
                return float(cached[0]["median_price"])
        except Exception:
            pass
    return heuristic_median_price(district_name, crop)


def _alerts_store(client):
    try:
        rows = _execute(client.table("price_alerts").select("*"))
        return rows, "database"
    except Exception:
        return list(_price_alerts_memory), "memory"


class PriceAlertCreate(BaseModel):
    crop_type: str = Field(min_length=1, max_length=100)
    district: Optional[str] = Field(default=None, max_length=100)
    target_price: float = Field(gt=0, le=1_000_000)


@router.post("/price-alerts", status_code=201)
async def create_price_alert(
    body: PriceAlertCreate,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    if user.get("role") not in ("farmer", "buyer"):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    client = _require_client(supabase_client)
    row = {
        "user_id": user["id"],
        "crop_type": normalize_crop(body.crop_type),
        "district": normalize_district(body.district or "") or None,
        "target_price": body.target_price,
        "is_active": True,
    }
    _, source = _alerts_store(client)
    if source == "database":
        rows = _execute(client.table("price_alerts").insert(row).select())
        return rows[0] if rows else row
    import uuid

    row = {**row, "id": str(uuid.uuid4()), "triggered_at": None, "created_at": None}
    _price_alerts_memory.append(row)
    return row


@router.get("/price-alerts/mine")
async def my_price_alerts(
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows, source = _alerts_store(client)
    mine = [r for r in rows if r.get("user_id") == user["id"]]
    mine.sort(key=lambda r: str(r.get("created_at") or ""), reverse=True)
    return {"alerts": mine, "source": source}


@router.delete("/price-alerts/{alert_id}")
async def delete_price_alert(
    alert_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows, source = _alerts_store(client)
    target = next((r for r in rows if str(r.get("id")) == alert_id and r.get("user_id") == user["id"]), None)
    if not target:
        raise HTTPException(status_code=404, detail="Price alert not found")
    if source == "database":
        _execute(client.table("price_alerts").update({"is_active": False}).eq("id", target["id"]).select())
    else:
        _price_alerts_memory[:] = [r for r in _price_alerts_memory if r.get("id") != target["id"]]
    return {"deleted": True}


@router.post("/price-alerts/check")
async def check_price_alerts(
    user: dict = Depends(get_current_user),
    settings=Depends(get_settings),
    supabase_client=Depends(get_supabase),
):
    """Evaluate active alerts against current medians; notify owners once
    per crossing (re-arms when the price rises back above the target)."""
    client = _require_client(supabase_client)
    rows, source = _alerts_store(client)
    if user.get("role") != "admin":
        rows = [r for r in rows if r.get("user_id") == user["id"]]
    triggered = []
    for alert in rows:
        if not alert.get("is_active", True):
            continue
        median = _median_price(client, alert.get("crop_type") or "", alert.get("district") or "")
        hit = median <= float(alert.get("target_price") or 0)
        was_triggered = bool(alert.get("triggered_at"))
        now_iso = None
        if hit and not was_triggered:
            from datetime import datetime, timezone

            now_iso = datetime.now(timezone.utc).isoformat()
            notify_best_effort(
                client, settings, recipient_id=alert["user_id"],
                title=f"Price alert: {alert.get('crop_type')}",
                body=f"Median price is now ₹{median:.2f} in {alert.get('district') or 'your district'}, at or below your target ₹{float(alert.get('target_price')):.2f}.",
            )
            triggered.append(alert.get("id"))
        elif not hit and was_triggered:
            now_iso = ""  # re-arm
        if now_iso is not None:
            if source == "database":
                _execute(
                    client.table("price_alerts")
                    .update({"triggered_at": now_iso or None})
                    .eq("id", alert["id"]).select()
                )
            else:
                alert["triggered_at"] = now_iso or None
    return {"checked": len(rows), "triggered": triggered, "source": source}


@router.get("/price-trends")
async def price_trends(
    crop_type: str = Query(..., min_length=1, max_length=100),
    district: Optional[str] = Query(default=None, max_length=100),
    weeks: int = Query(12, ge=4, le=52),
    supabase_client=Depends(get_supabase),
):
    """Weekly median listing prices for the last N weeks (trend chart)."""
    from collections import defaultdict
    from datetime import datetime, timedelta, timezone

    crop = normalize_crop(crop_type)
    district_name = normalize_district(district or "")
    points = []
    source = "listings"
    if supabase_client is not None:
        try:
            since = (datetime.now(timezone.utc) - timedelta(weeks=weeks)).isoformat()
            query = (
                supabase_client.table("produce_listings")
                .select("price, created_at")
                .eq("crop_type", crop)
                .gte("created_at", since)
                .limit(1000)
            )
            if district_name:
                query = query.eq("district", district_name)
            rows = _execute(query)
            buckets: dict = defaultdict(list)
            for row in rows:
                price = row.get("price")
                created = str(row.get("created_at") or "")
                if price is None or len(created) < 10:
                    continue
                try:
                    day = datetime.fromisoformat(created.replace("Z", "+00:00")).date()
                except ValueError:
                    continue
                monday = day - timedelta(days=day.weekday())
                buckets[monday.isoformat()].append(float(price))
            for label in sorted(buckets):
                values = sorted(buckets[label])
                median = values[len(values) // 2] if len(values) % 2 else (values[len(values) // 2 - 1] + values[len(values) // 2]) / 2
                points.append({"label": label, "median_price": round(median, 2), "samples": len(values)})
        except Exception:
            points = []
    if len(points) < 2:
        source = "reference"
        points = []
        now = datetime.now(timezone.utc)
        for back in range(weeks - 1, -1, -1):
            moment = now - timedelta(weeks=back)
            monday = (moment.date() - timedelta(days=moment.weekday())).isoformat()
            points.append({
                "label": monday,
                "median_price": round(heuristic_median_price(district_name, crop, month=moment.month), 2),
                "samples": 0,
            })
    return {"crop_type": crop, "district": district_name, "points": points, "source": source}


# --- Farmer inventory (produce listings CRUD) -------------------------------
# Ownership-checked endpoints used by the inventory manager, the create
# listing form and the voice agent. Deletes soft-deactivate listings that
# orders still reference, hard-delete the rest.

class ListingCreate(BaseModel):
    crop_type: str = Field(min_length=1, max_length=100)
    qty_avail: float = Field(gt=0, le=100_000_000)
    price: float = Field(gt=0, le=1_000_000)
    district: Optional[str] = Field(default=None, max_length=100)
    pooling_enabled: bool = False
    pooling_threshold: Optional[float] = Field(default=None, ge=0, le=100_000_000)
    ai_grade: Optional[str] = Field(default=None, max_length=20)


class ListingUpdate(BaseModel):
    crop_type: Optional[str] = Field(default=None, min_length=1, max_length=100)
    qty_avail: Optional[float] = Field(default=None, ge=0, le=100_000_000)
    price: Optional[float] = Field(default=None, gt=0, le=1_000_000)
    district: Optional[str] = Field(default=None, max_length=100)
    pooling_enabled: Optional[bool] = None
    pooling_threshold: Optional[float] = Field(default=None, ge=0, le=100_000_000)
    ai_grade: Optional[str] = Field(default=None, max_length=20)
    is_active: Optional[bool] = None


def _owned_listing(client, listing_id: str, farmer_id: str):
    rows = _execute(
        client.table("produce_listings").select("*").eq("id", listing_id).eq("farmer_id", farmer_id).limit(1)
    )
    return rows[0] if rows else None


@router.post("/listings", status_code=201)
async def create_listing(
    body: ListingCreate,
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    district = body.district
    if not district:
        farmer_rows = _execute(
            client.table("farmers").select("district").eq("farmer_id", user["id"]).limit(1)
        )
        district = (farmer_rows[0].get("district") if farmer_rows else None) or "Bangalore Urban"
    row = {
        **body.model_dump(),
        "farmer_id": user["id"],
        "district": district,
        "qty_reserved": 0,
        "is_active": True,
    }
    rows = _execute(client.table("produce_listings").insert(row).select())
    if not rows:
        raise HTTPException(status_code=503, detail="Marketplace data unavailable")
    return rows[0]


@router.get("/listings/mine")
async def my_listings(
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    return _execute(
        client.table("produce_listings").select("*").eq("farmer_id", user["id"])
        .order("created_at", desc=True).limit(200)
    )


@router.patch("/listings/{listing_id}")
async def update_listing(
    listing_id: str,
    body: ListingUpdate,
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    if not _owned_listing(client, listing_id, user["id"]):
        raise HTTPException(status_code=404, detail="Listing not found")
    payload = {k: v for k, v in body.model_dump().items() if v is not None}
    if not payload:
        raise HTTPException(status_code=422, detail="No fields to update")
    if body.crop_type:
        payload["crop_type"] = normalize_crop(body.crop_type)
    updated = _execute(
        client.table("produce_listings").update(payload).eq("id", listing_id).select()
    )
    if not updated:
        raise HTTPException(status_code=503, detail="Marketplace data unavailable")
    return updated[0]


@router.delete("/listings/{listing_id}")
async def delete_listing(
    listing_id: str,
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    listing = _owned_listing(client, listing_id, user["id"])
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    referencing = _execute(
        client.table("orders").select("id").eq("listing_id", listing_id).limit(1)
    )
    if referencing:
        _execute(
            client.table("produce_listings").update({"is_active": False}).eq("id", listing_id).select()
        )
        return {"deleted": True, "mode": "soft", "id": listing_id}
    _execute(client.table("produce_listings").delete().eq("id", listing_id).select())
    return {"deleted": True, "mode": "hard", "id": listing_id}


# --- Forward bookings (contract farming) -----------------------------------
# Escrow is handled by DB triggers (lock on accept, release on fulfil, refund
# on cancel) into forward_booking_escrow; this router only moves the booking
# status and enforces who may move it.

class ForwardBookingCreate(BaseModel):
    crop_type: str = Field(min_length=1, max_length=100)
    quantity: float = Field(gt=0, le=1_000_000)
    unit: str = Field(default="kg", min_length=1, max_length=20)
    price_per_unit: float = Field(ge=0, le=1_000_000)
    listing_id: Optional[str] = None
    farmer_id: Optional[str] = None
    delivery_window_start: Optional[date] = None
    delivery_window_end: Optional[date] = None
    notes: Optional[str] = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _window_in_order(self):
        if (
            self.delivery_window_start
            and self.delivery_window_end
            and self.delivery_window_end < self.delivery_window_start
        ):
            raise ValueError("delivery_window_end must be on or after delivery_window_start")
        return self


class ForwardBookingAction(BaseModel):
    action: Literal["accept", "reject", "fulfill", "cancel"]


# action -> (roles allowed, {from_status: to_status})
_BOOKING_TRANSITIONS = {
    "accept": ({"farmer"}, {"requested": "accepted"}),
    "reject": ({"farmer"}, {"requested": "rejected", "accepted": "rejected"}),
    "fulfill": ({"farmer"}, {"accepted": "fulfilled"}),
    "cancel": ({"buyer"}, {"requested": "cancelled", "accepted": "cancelled"}),
}


@router.post("/forward-bookings", status_code=201)
async def create_forward_booking(
    body: ForwardBookingCreate,
    user: dict = Depends(require_role("buyer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    row = body.model_dump()
    row["delivery_window_start"] = (
        body.delivery_window_start.isoformat() if body.delivery_window_start else None
    )
    row["delivery_window_end"] = (
        body.delivery_window_end.isoformat() if body.delivery_window_end else None
    )
    row.update({"buyer_id": user["id"], "status": "requested"})
    rows = _execute(client.table("forward_bookings").insert(row).select())
    if not rows:
        raise HTTPException(status_code=503, detail="Marketplace data unavailable")
    return rows[0]


@router.get("/forward-bookings/mine")
async def my_forward_bookings(
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    role = user.get("role")
    if role == "buyer":
        return _execute(
            client.table("forward_bookings").select("*").eq("buyer_id", user["id"])
            .order("created_at", desc=True).limit(200)
        )
    if role == "farmer":
        mine = _execute(
            client.table("forward_bookings").select("*").eq("farmer_id", user["id"])
            .order("created_at", desc=True).limit(200)
        )
        # Open (unassigned) requests are claimable by any farmer on accept.
        open_rows = _execute(
            client.table("forward_bookings").select("*").is_("farmer_id", None)
            .eq("status", "requested").order("created_at", desc=True).limit(200)
        )
        seen = {row["id"] for row in mine}
        return mine + [row for row in open_rows if row.get("id") not in seen]
    if role == "admin":
        return _execute(
            client.table("forward_bookings").select("*")
            .order("created_at", desc=True).limit(200)
        )
    raise HTTPException(status_code=403, detail="Insufficient permissions")


@router.patch("/forward-bookings/{booking_id}")
async def act_on_forward_booking(
    booking_id: str,
    body: ForwardBookingAction,
    user: dict = Depends(get_current_user),
    settings=Depends(get_settings),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows = _execute(
        client.table("forward_bookings").select("*").eq("id", booking_id).limit(1)
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Booking not found")
    booking = rows[0]
    role = user.get("role")
    allowed_roles, transitions = _BOOKING_TRANSITIONS[body.action]

    if role != "admin":
        if role not in allowed_roles:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        if role == "buyer" and booking.get("buyer_id") != user["id"]:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        if role == "farmer":
            assigned = booking.get("farmer_id")
            # Only the assigned farmer may act; an unassigned open request may
            # be claimed (accept) by any farmer.
            if assigned is not None and assigned != user["id"]:
                raise HTTPException(status_code=403, detail="Insufficient permissions")
            if assigned is None and body.action != "accept":
                raise HTTPException(status_code=403, detail="Insufficient permissions")

    target = transitions.get(str(booking.get("status")))
    if target is None:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot {body.action} a booking in status '{booking.get('status')}'",
        )

    update = {"status": target}
    if role == "farmer" and not booking.get("farmer_id"):
        update["farmer_id"] = user["id"]
    updated = _execute(
        client.table("forward_bookings").update(update).eq("id", booking_id).select()
    )
    if not updated:
        raise HTTPException(status_code=503, detail="Marketplace data unavailable")

    # Mirror the escrow bridge ledger (DB triggers also maintain it when
    # applied; this keeps the rows correct either way) and notify the
    # counterpart. Best-effort: never fail the booking action.
    try:
        escrow_rows = _execute(
            client.table("forward_booking_escrow").select("id, status").eq("booking_id", booking_id).limit(1)
        )
        amount = round(float(booking.get("quantity") or 0) * float(booking.get("price_per_unit") or 0), 2)
        if target == "accepted" and not escrow_rows:
            client.table("forward_booking_escrow").insert(
                {"booking_id": booking_id, "amount": amount, "status": "Locked"}
            ).execute()
        elif target == "fulfilled" and escrow_rows:
            client.table("forward_booking_escrow").update({"status": "Released"}).eq("booking_id", booking_id).execute()
        elif target in ("cancelled", "rejected") and escrow_rows:
            client.table("forward_booking_escrow").update({"status": "Refunded"}).eq("booking_id", booking_id).execute()
    except Exception:
        pass
    try:
        counterpart = (
            booking.get("buyer_id") if role == "farmer"
            else (updated[0].get("farmer_id") or booking.get("farmer_id"))
        )
        if counterpart and counterpart != user["id"]:
            notify_best_effort(
                client, settings, recipient_id=counterpart,
                title=f"Forward booking {target}",
                body=f"{booking.get('crop_type')} booking is now {target}.",
            )
    except Exception:
        pass
    return updated[0]


# --- Group pooling (farmer supply pools) -----------------------------------

class PoolCreate(BaseModel):
    crop_type: str = Field(min_length=1, max_length=100)
    quantity: float = Field(gt=0, le=1_000_000)
    unit: str = Field(default="kg", min_length=1, max_length=20)
    target_price: float = Field(ge=0, le=1_000_000)
    member_farmer_ids: List[str] = Field(default_factory=list, max_length=100)


@router.post("/pool", status_code=201)
async def create_pool(
    body: PoolCreate,
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows = _execute(
        client.table("pooled_listings")
        .insert(
            {
                "crop_type": body.crop_type,
                "quantity": body.quantity,
                "unit": body.unit,
                "target_price": body.target_price,
                "status": "open",
                "created_by": user["id"],
            }
        )
        .select()
    )
    if not rows:
        raise HTTPException(status_code=503, detail="Marketplace data unavailable")
    pool = rows[0]
    member_ids: List[str] = []
    for farmer_id in body.member_farmer_ids:
        if farmer_id == user["id"] or farmer_id in member_ids:
            continue
        try:
            _execute(
                client.table("pool_members").insert(
                    {"pool_id": pool["id"], "farmer_id": farmer_id, "committed_quantity": 0}
                )
            )
            member_ids.append(farmer_id)
        except HTTPException:
            continue  # unknown farmer id etc.: skip, pool itself is created
    return {**pool, "member_farmer_ids": member_ids, "member_count": len(member_ids) + 1}


@router.get("/pool/mine")
async def my_pools(
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    pools = _execute(
        client.table("pooled_listings").select("*").eq("created_by", user["id"])
        .order("created_at", desc=True).limit(200)
    )
    return [_pool_shape(client, pool, user["id"]) for pool in pools]


def _pool_shape(client, pool, viewer_id: Optional[str] = None):
    members = _execute(
        client.table("pool_members").select("*").eq("pool_id", pool["id"])
    )
    member_ids = [m["farmer_id"] for m in members if m.get("farmer_id")]
    if viewer_id and pool.get("created_by") == viewer_id and viewer_id not in member_ids:
        member_ids.append(viewer_id)
    total_committed = sum(float(m.get("committed_quantity") or 0) for m in members)
    return {
        **pool,
        "member_farmer_ids": member_ids,
        "member_count": len(member_ids),
        "members": members,
        "total_committed_quantity": total_committed,
    }


@router.get("/pool/open")
async def open_pools(
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    """Open farmer supply pools anyone signed in can browse."""
    client = _require_client(supabase_client)
    pools = _execute(
        client.table("pooled_listings").select("*").eq("status", "open")
        .order("created_at", desc=True).limit(50)
    )
    return [_pool_shape(client, pool, user["id"]) for pool in pools]


@router.get("/pool/{pool_id}")
async def pool_detail(
    pool_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows = _execute(
        client.table("pooled_listings").select("*").eq("id", pool_id).limit(1)
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Pool not found")
    shaped = _pool_shape(client, rows[0], user["id"])
    # Attach member farmer names for the detail page (best effort).
    names = {}
    if shaped["member_farmer_ids"]:
        farmers = _execute(
            client.table("farmers").select("farmer_id, full_name, district")
            .in_("farmer_id", shaped["member_farmer_ids"])
        )
        names = {f["farmer_id"]: f for f in farmers}
    shaped["members"] = [
        {**m, "full_name": (names.get(m.get("farmer_id")) or {}).get("full_name"),
         "district": (names.get(m.get("farmer_id")) or {}).get("district")}
        for m in shaped["members"]
    ]
    return shaped


# --- Yield forecast ---------------------------------------------------------
# Deterministic heuristic: baseline quintals/acre by crop, scaled by the
# farmer's land size (when known) and the seasonal price factor for the month.

YIELD_QUINTALS_PER_ACRE = {
    "Tomato": 100.0, "Onion": 80.0, "Potato": 80.0, "Rice": 25.0, "Wheat": 18.0,
    "Maize": 22.0, "Ragi": 9.0, "Coconut": 60.0, "Banana": 140.0, "Mango": 45.0,
    "Chilli": 12.0, "Cabbage": 110.0, "Cauliflower": 90.0, "Brinjal": 85.0,
    "Okra": 60.0, "Cotton": 10.0, "Sugarcane": 320.0, "Soybean": 9.0, "Groundnut": 11.0,
}


@router.get("/yield-forecast")
async def yield_forecast(
    farm_id: Optional[str] = Query(default=None, max_length=100),
    crop_type: Optional[str] = Query(default=None, max_length=100),
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    crop = normalize_crop(crop_type or "Tomato")
    land_size = None
    district = None
    if supabase_client is not None and farm_id:
        try:
            rows = _execute(
                supabase_client.table("farmers").select("land_size, district")
                .eq("farmer_id", farm_id).limit(1)
            )
            if rows:
                land_size = rows[0].get("land_size")
                district = rows[0].get("district")
        except Exception:
            land_size = None
    acres = float(land_size) if land_size else 1.0
    base = YIELD_QUINTALS_PER_ACRE.get(crop, 40.0)
    expected = round(base * acres * (0.9 + 0.1 * seasonal_factor()), 2)
    return {
        "crop_type": crop,
        "farm_id": farm_id,
        "district": district,
        "expected_yield": expected,
        "unit": "quintals",
        "confidence": 75 if land_size else 55,
        "notes": "Heuristic baseline by crop and season; not a field measurement.",
    }


# --- Invoices ---------------------------------------------------------------

@router.get("/invoices/{order_id}")
async def order_invoice(
    order_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
    settings=Depends(get_settings),
):
    client = _require_client(supabase_client)
    orders = _execute(client.table("orders").select("*").eq("id", order_id).limit(1))
    if not orders:
        raise HTTPException(status_code=404, detail="Order not found")
    order = orders[0]
    listings = _execute(
        client.table("produce_listings").select("*").eq("id", order.get("listing_id")).limit(1)
    )
    listing = listings[0] if listings else {}

    is_party = (
        user.get("role") == "admin"
        or order.get("buyer_id") == user["id"]
        or listing.get("farmer_id") == user["id"]
    )
    if not is_party:
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    def _name(table, key_column, key_value, fallback):
        if not key_value:
            return fallback
        rows = _execute(
            client.table(table).select("full_name").eq(key_column, key_value).limit(1)
        )
        return (rows[0].get("full_name") if rows else None) or fallback

    quantity = float(order.get("quantity") or 0)
    total = round(float(order.get("total_cost") or 0), 2)

    # Fetch transaction for payment reference.
    # is_test is derived exclusively from the server's key ID prefix
    # (rzp_test_* = test mode, rzp_live_* = live). This is the only
    # trustworthy signal: payment IDs and status can be absent or
    # intermediate and must not influence the flag.
    key_id = settings.RAZORPAY_KEY_ID or ""
    is_test: bool = key_id.startswith("rzp_test_") or not key_id

    txns = _execute(
        client.table("transactions").select("*").eq("order_id", order_id).limit(1)
    )
    txn = txns[0] if txns else {}
    razorpay_payment_id = txn.get("razorpay_payment_id") or ""
    razorpay_order_id = txn.get("razorpay_order_id") or ""
    escrow_status = txn.get("status") or ""
    paid_at = txn.get("paid_at") or ""

    # Only attach payment block when there is verified payment data.
    # Fail closed: omit the block rather than guess at Locked/Released.
    payment_block = None
    if razorpay_payment_id and paid_at:
        payment_block = {
            "razorpay_payment_id": razorpay_payment_id,
            "razorpay_order_id": razorpay_order_id,
            "paid_at": paid_at,
            "escrow_status": escrow_status or "Locked",
        }

    issued_at = paid_at or order.get("updated_at") or order.get("created_at") or ""

    return {
        "invoice_number": f"INV-{str(order_id)[:8].upper()}",
        "order_id": order_id,
        "buyer_name": _name("buyers", "buyer_id", order.get("buyer_id"), "Buyer"),
        "farmer_name": _name("farmers", "farmer_id", listing.get("farmer_id"), "Farmer"),
        "line_items": [
            {
                "description": listing.get("crop_type") or "Produce",
                "qty": quantity,
                "unit": "kg",
                "price_per_unit": round(total / quantity, 2) if quantity else 0,
                "amount": total,
            }
        ],
        "subtotal": total,
        "taxes": 0,
        "total": total,
        "issued_at": issued_at,
        "currency": "INR",
        "payment": payment_block,
        "order_status": order.get("status") or "",
        "district": listing.get("district") or "",
        "is_test": is_test,
    }
