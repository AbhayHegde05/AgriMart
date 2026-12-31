# AgriMart Backend - ONDC Protocol REST Endpoints
# Open Network for Digital Commerce (ONDC) specification adapter
#
# Implemented actions: search (catalog), select (quote), init (create order +
# escrow lock), confirm (accept pending order), status, cancel. All data comes
# from Supabase; when the database is unavailable or has no match the adapter
# returns an honest empty/error response instead of fabricated demo records.
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.deps import get_supabase

router = APIRouter(prefix="/ondc", tags=["ONDC Protocol Adapter"])


def _context(action: str) -> dict:
    return {
        "domain": "nic2004:52110",
        "action": action,
        "version": "1.2.0",
        "bap_id": "agrimart.ondc.in",
        "bpp_id": "agrimart.provider.in",
    }


def _execute(query):
    try:
        result = query.execute()
    except Exception:
        raise HTTPException(status_code=503, detail="ONDC data unavailable") from None
    return list(getattr(result, "data", None) or [])


class ONDCSearchRequest(BaseModel):
    crop_type: Optional[str] = Field(default=None, max_length=100)
    district: Optional[str] = Field(default=None, max_length=100)
    min_price: Optional[float] = Field(default=None, ge=0)
    max_price: Optional[float] = Field(default=None, ge=0)


class ONDCItemRequest(BaseModel):
    listing_id: str = Field(min_length=1, max_length=100)
    quantity: float = Field(gt=0, le=1_000_000)


class ONDCInitRequest(BaseModel):
    buyer_id: str = Field(min_length=1, max_length=100)
    items: List[ONDCItemRequest] = Field(min_length=1, max_length=50)


def _fetch_listings(supabase_client, listing_ids: Optional[List[str]] = None):
    if supabase_client is None:
        return []
    query = (
        supabase_client.table("produce_listings")
        .select("*, farmers(full_name, district, trust_score)")
        .eq("is_active", True)
    )
    if listing_ids is not None:
        query = query.in_("id", listing_ids)
    return _execute(query)


def _catalog_item(item: dict) -> dict:
    farmers = item.get("farmers") if isinstance(item.get("farmers"), dict) else {}
    return {
        "id": item["id"],
        "descriptor": {
            "name": item["crop_type"],
            "code": f"CROP-{str(item['crop_type']).upper()}",
            "grade": item.get("ai_grade", "A"),
        },
        "price": {"currency": "INR", "value": str(item["price"])},
        "quantity": {"available": item["qty_avail"], "unit": "kg"},
        "provider": {
            "id": item["farmer_id"],
            "descriptor": {"name": farmers.get("full_name", "Verified Kisan")},
            "location": farmers.get("district") or item.get("district", "Karnataka"),
        },
        "ondc_features": {
            "group_buying_supported": bool(item.get("pooling_enabled", False)),
            "escrow_protected": True,
        },
    }


@router.post("/search")
async def ondc_search(req: ONDCSearchRequest, supabase_client=Depends(get_supabase)):
    """ONDC Protocol: /search (Catalog Discovery). Empty catalog when no listings match."""
    items = _fetch_listings(supabase_client)
    catalog_items = []
    for item in items:
        if req.crop_type and str(item.get("crop_type", "")).lower() != req.crop_type.lower():
            continue
        if req.min_price is not None and float(item.get("price") or 0) < req.min_price:
            continue
        if req.max_price is not None and float(item.get("price") or 0) > req.max_price:
            continue
        catalog_items.append(_catalog_item(item))

    return {
        "context": _context("on_search"),
        "message": {"catalog": {"bpp/providers": catalog_items}},
    }


@router.post("/select")
async def ondc_select(req: ONDCInitRequest, supabase_client=Depends(get_supabase)):
    """ONDC Protocol: /select (Quote). Validates stock and prices the cart."""
    listings = {row["id"]: row for row in _fetch_listings(supabase_client, [i.listing_id for i in req.items])}
    quote_items = []
    total = 0.0
    for item in req.items:
        listing = listings.get(item.listing_id)
        if listing is None:
            raise HTTPException(status_code=404, detail=f"Listing {item.listing_id} not found")
        if float(item.quantity) > float(listing.get("qty_avail") or 0):
            raise HTTPException(status_code=409, detail=f"Insufficient quantity for {item.listing_id}")
        amount = round(float(listing["price"]) * item.quantity, 2)
        total += amount
        quote_items.append(
            {
                "id": item.listing_id,
                "price": {"currency": "INR", "value": str(listing["price"])},
                "quantity": item.quantity,
                "amount": amount,
            }
        )
    return {
        "context": _context("on_select"),
        "message": {"quote": {"price": {"currency": "INR", "value": str(round(total, 2))}, "items": quote_items}},
    }


@router.post("/init", status_code=201)
async def ondc_init(req: ONDCInitRequest, supabase_client=Depends(get_supabase)):
    """ONDC Protocol: /init (Create order + lock escrow) for the first item."""
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="ONDC data unavailable")
    await ondc_select(req, supabase_client)  # re-validate stock/prices

    listings = {row["id"]: row for row in _fetch_listings(supabase_client, [req.items[0].listing_id])}
    listing = listings[req.items[0].listing_id]
    item = req.items[0]
    total = round(float(listing["price"]) * item.quantity, 2)

    orders = _execute(
        supabase_client.table("orders").insert(
            {
                "buyer_id": req.buyer_id,
                "listing_id": item.listing_id,
                "quantity": item.quantity,
                "total_cost": total,
                "status": "Pending",
            }
        ).select()
    )
    if not orders:
        raise HTTPException(status_code=503, detail="ONDC data unavailable")
    order = orders[0]
    _execute(
        supabase_client.table("transactions").insert(
            {"order_id": order["id"], "amount": total, "status": "Locked"}
        )
    )
    return {
        "context": _context("on_init"),
        "message": {
            "order": {
                "id": order["id"],
                "state": "Pending",
                "payment": {"type": "ONDC_ESCROW", "status": "Locked", "amount": total},
            }
        },
    }


@router.post("/confirm/{order_id}")
async def ondc_confirm(order_id: str, supabase_client=Depends(get_supabase)):
    """ONDC Protocol: /confirm (Pending -> Accepted)."""
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="ONDC data unavailable")
    orders = _execute(supabase_client.table("orders").select("*").eq("id", order_id).limit(1))
    if not orders:
        raise HTTPException(status_code=404, detail="Order not found")
    if orders[0].get("status") != "Pending":
        raise HTTPException(status_code=409, detail="Only a Pending order can be confirmed")
    updated = _execute(
        supabase_client.table("orders").update({"status": "Accepted"}).eq("id", order_id).select()
    )
    return {
        "context": _context("on_confirm"),
        "message": {"order": {"id": order_id, "state": (updated[0].get("status") if updated else "Accepted")}},
    }


@router.post("/cancel/{order_id}")
async def ondc_cancel(order_id: str, supabase_client=Depends(get_supabase)):
    """ONDC Protocol: /cancel (Pending/Accepted -> Disputed with escrow refund).

    The orders status vocabulary has no Cancelled value, so a cancelled ONDC
    order is surfaced as Disputed for admin resolution and its escrow is
    refunded when still Locked.
    """
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="ONDC data unavailable")
    orders = _execute(supabase_client.table("orders").select("*").eq("id", order_id).limit(1))
    if not orders:
        raise HTTPException(status_code=404, detail="Order not found")
    if orders[0].get("status") not in ("Pending", "Accepted"):
        raise HTTPException(status_code=409, detail="Order can no longer be cancelled")
    _execute(supabase_client.table("orders").update({"status": "Disputed"}).eq("id", order_id).select())
    _execute(
        supabase_client.table("transactions").update({"status": "Refunded"})
        .eq("order_id", order_id).eq("status", "Locked")
    )
    return {
        "context": _context("on_cancel"),
        "message": {"order": {"id": order_id, "state": "Disputed", "cancellation_reason": "buyer_cancelled_abort"}},
    }


@router.get("/status/{order_id}")
async def ondc_status(order_id: str, supabase_client=Depends(get_supabase)):
    """ONDC Protocol: /status (Track Order & Escrow Status). 404 for unknown orders."""
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="ONDC data unavailable")
    rows = _execute(
        supabase_client.table("orders")
        .select("*, produce_listings(crop_type, price), transports(*)")
        .eq("id", order_id)
        .limit(1)
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Order not found")
    order_data = rows[0]
    return {
        "context": _context("on_status"),
        "message": {
            "order": {
                "id": order_data["id"],
                "state": order_data.get("status", "Pending"),
                "fulfillment": {
                    "tracking": True,
                    "transport_details": order_data.get("transports"),
                },
                "payment": {
                    "type": "ONDC_ESCROW",
                    "status": "PAID" if order_data.get("status") in ["Accepted", "Dispatched", "Completed"] else "UNPAID",
                },
            }
        },
    }
