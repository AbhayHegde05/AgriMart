# AgriMart Backend - Market Router
from datetime import date
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, model_validator

from app.core.deps import get_current_user, get_supabase, require_role
from app.services.market_service import MarketService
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
    result = []
    for pool in pools:
        members = _execute(
            client.table("pool_members").select("farmer_id").eq("pool_id", pool["id"])
        )
        member_ids = [m["farmer_id"] for m in members if m.get("farmer_id")]
        if user["id"] not in member_ids:
            member_ids.append(user["id"])
        result.append({**pool, "member_farmer_ids": member_ids, "member_count": len(member_ids)})
    return result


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
        "issued_at": order.get("updated_at") or order.get("created_at") or "",
        "currency": "INR",
    }
