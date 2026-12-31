# AgriMart Backend - Transport Marketplace & Live Tracking Router
# Farmers post dispatch jobs (public.transport_jobs), transporters offer a
# vehicle/price (public.transport_offers), an accepted offer creates/reuses
# the order's public.transports row, and GPS pings land in
# public.transport_locations while also updating the transport's last fix.
# Migration: 20270116000002_transport_marketplace.sql.
from datetime import date, datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.deps import get_current_user, get_supabase
from app.services.notification_dispatch import notify_best_effort
from app.services.order_state_machine import can_transition, get_transport_next_statuses

router = APIRouter(prefix="/transport", tags=["Transport"])


def _require_client(supabase_client):
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="Transport unavailable")
    return supabase_client


def _execute(query):
    try:
        result = query.execute()
    except Exception:
        raise HTTPException(status_code=503, detail="Transport unavailable") from None
    return list(getattr(result, "data", None) or [])


def _one(client, table, column, value, select="*"):
    rows = _execute(client.table(table).select(select).eq(column, value).limit(1))
    return rows[0] if rows else None


def _order_parties(client, order):
    if not order:
        return None, None
    listing = _one(client, "produce_listings", "id", order.get("listing_id"), "farmer_id")
    return order.get("buyer_id"), (listing or {}).get("farmer_id")


def _load_job(client, job_id):
    job = _one(client, "transport_jobs", "id", job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Transport job not found")
    return job


def _load_transport(client, transport_id):
    transport = _one(client, "transports", "id", transport_id)
    if not transport:
        raise HTTPException(status_code=404, detail="Transport not found")
    return transport


def _job_parties(client, job):
    buyer_id, farmer_id = _order_parties(client, _one(client, "orders", "id", job.get("order_id")) if job.get("order_id") else None)
    return {
        "posted_by": job.get("posted_by"),
        "assigned": job.get("assigned_transporter_id"),
        "buyer": buyer_id,
        "farmer": farmer_id,
    }


def _is_party(user, parties) -> bool:
    return user.get("role") == "admin" or user["id"] in {v for v in parties.values() if v}


class JobCreate(BaseModel):
    origin: str = Field(min_length=1, max_length=300)
    destination: str = Field(min_length=1, max_length=300)
    vehicle_type: Optional[str] = Field(default=None, max_length=100)
    capacity_kg: Optional[float] = Field(default=None, gt=0, le=100_000_000)
    scheduled_for: Optional[date] = None
    expected_price: Optional[float] = Field(default=None, ge=0, le=100_000_000)
    order_id: Optional[str] = Field(default=None, max_length=100)
    notes: Optional[str] = Field(default=None, max_length=1000)


@router.post("/jobs", status_code=201)
async def create_job(
    body: JobCreate,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    if body.order_id:
        order = _one(client, "orders", "id", body.order_id)
        if not order:
            raise HTTPException(status_code=404, detail="Order not found")
        buyer_id, farmer_id = _order_parties(client, order)
        if user.get("role") != "admin" and user["id"] not in {buyer_id, farmer_id}:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
    elif user.get("role") not in ("farmer", "admin"):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    row = body.model_dump()
    row["scheduled_for"] = body.scheduled_for.isoformat() if body.scheduled_for else None
    row.update({"posted_by": user["id"], "status": "open"})
    rows = _execute(client.table("transport_jobs").insert(row).select())
    if not rows:
        raise HTTPException(status_code=503, detail="Transport unavailable")
    return rows[0]


@router.get("/jobs")
async def list_jobs(
    scope: Literal["mine", "open", "all"] = Query(default="mine"),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    if scope == "all":
        if user.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        query = client.table("transport_jobs").select("*")
    elif scope == "open":
        query = client.table("transport_jobs").select("*").eq("status", "open")
    else:
        posted = _execute(client.table("transport_jobs").select("*").eq("posted_by", user["id"]).order("created_at", desc=True).limit(200))
        assigned = _execute(
            client.table("transport_jobs").select("*").eq("assigned_transporter_id", user["id"]).order("created_at", desc=True).limit(200)
        )
        seen = {row["id"] for row in posted}
        jobs = posted + [row for row in assigned if row.get("id") not in seen]
        if status_filter:
            jobs = [j for j in jobs if j.get("status") == status_filter]
        return jobs
    rows = _execute(query.order("created_at", desc=True).limit(200))
    if status_filter:
        rows = [r for r in rows if r.get("status") == status_filter]
    return rows


@router.get("/jobs/{job_id}")
async def get_job(
    job_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    job = _load_job(client, job_id)
    if job.get("status") != "open" and not _is_party(user, _job_parties(client, job)):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    offers = _execute(
        client.table("transport_offers").select("*").eq("job_id", job_id).order("created_at", desc=True).limit(100)
    )
    if not _is_party(user, _job_parties(client, job)):
        offers = [o for o in offers if o.get("transporter_id") == user["id"]]
    return {**job, "offers": offers}


class OfferCreate(BaseModel):
    price: float = Field(ge=0, le=100_000_000)
    vehicle_type: Optional[str] = Field(default=None, max_length=100)
    plate_num: Optional[str] = Field(default=None, max_length=30)
    driver_name: Optional[str] = Field(default=None, max_length=200)
    driver_phone: Optional[str] = Field(default=None, max_length=30)
    eta_hours: Optional[float] = Field(default=None, ge=0, le=24 * 30)
    message: Optional[str] = Field(default=None, max_length=1000)


@router.post("/jobs/{job_id}/offers", status_code=201)
async def create_offer(
    job_id: str,
    body: OfferCreate,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    job = _load_job(client, job_id)
    if job.get("status") != "open":
        raise HTTPException(status_code=409, detail="Job is no longer open")
    if job.get("posted_by") == user["id"]:
        raise HTTPException(status_code=403, detail="You cannot bid on your own job")
    existing = _execute(
        client.table("transport_offers").select("id,status").eq("job_id", job_id).eq("transporter_id", user["id"])
    )
    if any(o.get("status") == "pending" for o in existing):
        raise HTTPException(status_code=409, detail="You already have a pending offer on this job")
    row = body.model_dump()
    row.update({"job_id": job_id, "transporter_id": user["id"], "status": "pending"})
    rows = _execute(client.table("transport_offers").insert(row).select())
    if not rows:
        raise HTTPException(status_code=503, detail="Transport unavailable")
    settings = get_settings()
    notify_best_effort(client, settings, recipient_id=job["posted_by"], title="New transport offer",
                       body=f"A transporter offered ₹{body.price:g} for your job.", notification_type="transport",
                       channels=["in_app"])
    return rows[0]


@router.get("/jobs/{job_id}/offers")
async def list_offers(
    job_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    job = _load_job(client, job_id)
    offers = _execute(
        client.table("transport_offers").select("*").eq("job_id", job_id).order("created_at", desc=True).limit(100)
    )
    if _is_party(user, _job_parties(client, job)):
        return offers
    return [o for o in offers if o.get("transporter_id") == user["id"]]


@router.post("/offers/{offer_id}/withdraw")
async def withdraw_offer(
    offer_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    offer = _one(client, "transport_offers", "id", offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.get("transporter_id") != user["id"] and user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    if offer.get("status") != "pending":
        raise HTTPException(status_code=409, detail="Only pending offers can be withdrawn")
    updated = _execute(
        client.table("transport_offers").update({"status": "withdrawn"}).eq("id", offer_id).select()
    )
    return updated[0] if updated else offer


@router.post("/offers/{offer_id}/accept")
async def accept_offer(
    offer_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    offer = _one(client, "transport_offers", "id", offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    job = _load_job(client, offer.get("job_id"))
    if user.get("role") != "admin" and job.get("posted_by") != user["id"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    if job.get("status") != "open" or offer.get("status") != "pending":
        raise HTTPException(status_code=409, detail="Job or offer is no longer open")

    _execute(client.table("transport_offers").update({"status": "accepted"}).eq("id", offer_id).select())
    pending = _execute(
        client.table("transport_offers").select("id").eq("job_id", job["id"]).eq("status", "pending")
    )
    for other in pending:
        _execute(client.table("transport_offers").update({"status": "rejected"}).eq("id", other["id"]).select())

    transport = None
    if job.get("order_id"):
        existing = _one(client, "transports", "order_id", job["order_id"])
        payload = {
            "driver": offer.get("driver_name"),
            "plate_num": offer.get("plate_num"),
            "dispatch": "Picked Up",
            "job_id": job["id"],
            "transporter_id": offer.get("transporter_id"),
            "origin": job.get("origin"),
            "destination": job.get("destination"),
        }
        if existing:
            updated = _execute(client.table("transports").update(payload).eq("id", existing["id"]).select())
            transport = updated[0] if updated else existing
        else:
            payload["order_id"] = job["order_id"]
            rows = _execute(client.table("transports").insert(payload).select())
            transport = rows[0] if rows else None

    job_update = {
        "status": "assigned",
        "assigned_transporter_id": offer.get("transporter_id"),
        "assigned_offer_id": offer_id,
    }
    if transport:
        job_update["transport_id"] = transport["id"]
    updated_job = _execute(client.table("transport_jobs").update(job_update).eq("id", job["id"]).select())

    settings = get_settings()
    notify_best_effort(client, settings, recipient_id=offer["transporter_id"], title="Transport offer accepted",
                       body=f"Your ₹{float(offer.get('price') or 0):g} offer was accepted for the {job.get('origin')} → {job.get('destination')} job.",
                       notification_type="transport", channels=["in_app"])
    return {"job": updated_job[0] if updated_job else job, "offer": {**offer, "status": "accepted"}, "transport": transport}


class TransporterProfileUpsert(BaseModel):
    vehicle_type: Optional[str] = Field(default=None, max_length=100)
    plate_num: Optional[str] = Field(default=None, max_length=30)
    capacity_kg: Optional[float] = Field(default=None, gt=0, le=100_000_000)
    phone: Optional[str] = Field(default=None, max_length=30)
    service_area: Optional[str] = Field(default=None, max_length=300)


@router.get("/transporters")
async def list_transporters(
    vehicle_type: Optional[str] = Query(default=None),
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    query = client.table("transporter_profiles").select("*")
    if vehicle_type:
        query = query.eq("vehicle_type", vehicle_type)
    return _execute(query.order("created_at", desc=True).limit(100))


@router.post("/transporters/profile")
async def upsert_transporter_profile(
    body: TransporterProfileUpsert,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    payload = {**body.model_dump(), "user_id": user["id"]}
    existing = _one(client, "transporter_profiles", "user_id", user["id"])
    if existing:
        updated = _execute(
            client.table("transporter_profiles").update(body.model_dump()).eq("user_id", user["id"]).select()
        )
        return updated[0] if updated else {**existing, **body.model_dump()}
    rows = _execute(client.table("transporter_profiles").insert(payload).select())
    if not rows:
        raise HTTPException(status_code=503, detail="Transport unavailable")
    return rows[0]


class LocationPing(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    speed_kmh: Optional[float] = Field(default=None, ge=0, le=500)
    heading: Optional[float] = Field(default=None, ge=0, lt=360)
    source: Literal["driver_app", "manual", "browser"] = "browser"


def _transport_parties(client, transport):
    job = _one(client, "transport_jobs", "id", transport.get("job_id")) if transport.get("job_id") else None
    if job:
        parties = _job_parties(client, job)
    else:
        buyer_id, farmer_id = _order_parties(client, _one(client, "orders", "id", transport.get("order_id")))
        parties = {"posted_by": farmer_id, "assigned": transport.get("transporter_id"), "buyer": buyer_id, "farmer": farmer_id}
    return parties


def _tracking_payload(client, transport):
    locations = _execute(
        client.table("transport_locations").select("*").eq("transport_id", transport["id"])
        .order("recorded_at", desc=True).limit(50)
    )
    latest = locations[0] if locations else None
    if not latest and transport.get("current_lat") is not None:
        latest = {"lat": transport.get("current_lat"), "lng": transport.get("current_lng"), "recorded_at": transport.get("last_location_at")}
    return {**transport, "latest_location": latest, "locations": locations}


@router.get("/transports/{transport_id}")
async def get_transport(
    transport_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    transport = _load_transport(client, transport_id)
    if not _is_party(user, _transport_parties(client, transport)):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return _tracking_payload(client, transport)


@router.get("/jobs/{job_id}/tracking")
async def get_job_tracking(
    job_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    job = _load_job(client, job_id)
    if not _is_party(user, _job_parties(client, job)):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    transport = None
    if job.get("transport_id"):
        transport = _one(client, "transports", "id", job["transport_id"])
    if transport is None and job.get("order_id"):
        transport = _one(client, "transports", "order_id", job["order_id"])
    if transport is None:
        return {"job": job, "transport": None, "latest_location": None, "locations": []}
    return {"job": job, **_tracking_payload(client, transport)}


@router.get("/my-deliveries")
async def my_deliveries(
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    """Active deliveries for the signed-in farmer/buyer (delivery tracker).

    AgriMart does not recruit transporters: tracking only. Returns the
    caller's in-transit orders (Accepted/Dispatched/Disputed), each with
    its transport row + GPS trail when one exists.
    """
    client = _require_client(supabase_client)
    role = user.get("role")
    query = (
        client.table("orders")
        .select("*")
        .in_("status", ["Accepted", "Dispatched", "Disputed"])
        .order("created_at", desc=True)
        .limit(50)
    )
    if role == "farmer":
        orders = _execute(query.eq("farmer_id", user["id"]))
    elif role == "buyer":
        orders = _execute(query.eq("buyer_id", user["id"]))
    elif role == "admin":
        orders = _execute(query)
    else:
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    if not orders:
        return []

    order_ids = [o["id"] for o in orders if o.get("id")]
    transports = _execute(
        client.table("transports").select("*").in_("order_id", order_ids)
    )
    transport_by_order = {t.get("order_id"): t for t in transports}
    listings = _execute(
        client.table("produce_listings")
        .select("id, crop_type, district")
        .in_("id", [o.get("listing_id") for o in orders if o.get("listing_id")])
    ) if any(o.get("listing_id") for o in orders) else []
    listing_by_id = {l.get("id"): l for l in listings}

    deliveries = []
    for order in orders:
        listing = listing_by_id.get(order.get("listing_id")) or {}
        transport = transport_by_order.get(order.get("id"))
        deliveries.append(
            {
                "id": order.get("id"),
                "order_id": order.get("id"),
                "status": order.get("status"),
                "created_at": order.get("created_at"),
                "total_amt": order.get("total_amt") if order.get("total_amt") is not None else order.get("total_cost"),
                "qty": order.get("qty") if order.get("qty") is not None else (order.get("quantity") or order.get("quantity_kg")),
                "crop_type": listing.get("crop_type"),
                "district": listing.get("district"),
                "farmer_id": order.get("farmer_id"),
                "buyer_id": order.get("buyer_id"),
                "transport": _tracking_payload(client, transport) if transport else None,
            }
        )
    return deliveries


@router.get("/by-order/{order_id}")
async def get_transport_by_order(
    order_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    """Tracking payload for an order's transport row (buyer tracking page)."""
    client = _require_client(supabase_client)
    order = _one(client, "orders", "id", order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    transport = _one(client, "transports", "order_id", order_id)
    if transport is None:
        return {"transport": None, "latest_location": None, "locations": []}
    if not _is_party(user, _transport_parties(client, transport)):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return _tracking_payload(client, transport)


@router.post("/transports/{transport_id}/location", status_code=201)
async def record_location(
    transport_id: str,
    body: LocationPing,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    transport = _load_transport(client, transport_id)
    parties = _transport_parties(client, transport)
    if user.get("role") != "admin" and user["id"] not in {parties.get("assigned"), parties.get("posted_by"), parties.get("farmer")}:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    now = datetime.now(timezone.utc).isoformat()
    rows = _execute(
        client.table("transport_locations").insert({
            "transport_id": transport_id,
            "job_id": transport.get("job_id"),
            "lat": body.lat,
            "lng": body.lng,
            "speed_kmh": body.speed_kmh,
            "heading": body.heading,
            "source": body.source,
            "recorded_by": user["id"],
            "recorded_at": now,
        }).select()
    )
    _execute(
        client.table("transports")
        .update({"current_lat": body.lat, "current_lng": body.lng, "last_location_at": now})
        .eq("id", transport_id).select()
    )
    if not rows:
        raise HTTPException(status_code=503, detail="Transport unavailable")
    return rows[0]


class TransportStatusUpdate(BaseModel):
    status: Literal["Picked Up", "In Transit", "Arrived"]


@router.patch("/transports/{transport_id}/status")
async def update_transport_status(
    transport_id: str,
    body: TransportStatusUpdate,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    transport = _load_transport(client, transport_id)
    parties = _transport_parties(client, transport)
    if user.get("role") != "admin" and user["id"] not in {parties.get("assigned"), parties.get("posted_by"), parties.get("farmer")}:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    current = str(transport.get("dispatch") or "Picked Up")
    if body.status != current and body.status not in get_transport_next_statuses(current):
        raise HTTPException(status_code=409, detail=f"Cannot move transport from '{current}' to '{body.status}'")
    updated = _execute(
        client.table("transports").update({"dispatch": body.status}).eq("id", transport_id).select()
    )
    result = updated[0] if updated else transport

    job = _one(client, "transport_jobs", "id", transport.get("job_id")) if transport.get("job_id") else None
    if job:
        job_status = {"Picked Up": "assigned", "In Transit": "in_transit", "Arrived": "delivered"}[body.status]
        _execute(client.table("transport_jobs").update({"status": job_status}).eq("id", job["id"]).select())

    if transport.get("order_id"):
        order = _one(client, "orders", "id", transport["order_id"])
        if order:
            # Walk the order forward step-by-step: leaving the farm means at
            # least Dispatched; arrival means Completed. can_transition
            # forbids skipping Accepted -> Completed, so advance in steps.
            desired = "Completed" if body.status == "Arrived" else "Dispatched"
            steps = {"Accepted": ["Dispatched", "Completed"], "Dispatched": ["Completed"]}
            for target in steps.get(str(order.get("status")), []):
                if target == desired or desired == "Completed":
                    if can_transition(str(order.get("status")), target).valid:
                        _execute(client.table("orders").update({"status": target}).eq("id", order["id"]).select())
                        order = {**order, "status": target}
                    if target == desired:
                        break
            if parties.get("buyer"):
                notify_best_effort(
                    client, get_settings(), recipient_id=parties["buyer"], title="Shipment update",
                    body=f"Your shipment is now '{body.status}'.", notification_type="transport", channels=["in_app"],
                )
    return result
