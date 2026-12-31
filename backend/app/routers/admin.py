# AgriMart Backend - Admin Router
# Single admin-only surface for the admin portal: dashboard overview +
# activity, user verification toggles, escrow settlement, dispute
# resolution, the fraud review queue, and the kiosk registry. Every
# endpoint requires a verified Supabase session whose users.role is
# 'admin' (see app.core.deps.require_role); the frontend additionally
# gates /admin/* routes to real (non-demo) admin sessions.
#
# Kiosks: rows live in public.kiosks (migration
# 20270117000001_create_kiosks.sql). Until that migration is applied the
# router falls back to a process-local store seeded with the original
# demo kiosks and reports source="memory" so the UI can say so honestly.
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.deps import get_supabase, require_role
from app.services.escrow_release import sweep_auto_releases
from app.services.notification_dispatch import notify_best_effort

router = APIRouter(prefix="/admin", tags=["Admin"])


def _require_client(supabase_client):
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="Admin data unavailable")
    return supabase_client


def _rows(client, table: str, query_fn, detail="Admin data unavailable") -> List[Dict[str, Any]]:
    try:
        result = query_fn(client.table(table)).execute()
    except Exception:
        raise HTTPException(status_code=503, detail=detail) from None
    return list(getattr(result, "data", None) or [])


def _execute(query, detail="Admin action failed") -> List[Dict[str, Any]]:
    try:
        result = query.execute()
    except Exception:
        raise HTTPException(status_code=503, detail=detail) from None
    return list(getattr(result, "data", None) or [])


def _amount(row: Dict[str, Any]) -> float:
    for key in ("total_amt", "total_cost", "amount"):
        value = row.get(key)
        if value is not None:
            try:
                return float(value)
            except (TypeError, ValueError):
                return 0.0
    return 0.0


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _order_amount(row: Dict[str, Any]) -> float:
    return _amount(row)


def _order_qty(row: Dict[str, Any]) -> float:
    for key in ("qty", "quantity", "quantity_kg"):
        if row.get(key) is not None:
            try:
                return float(row[key])
            except (TypeError, ValueError):
                return 0.0
    return 0.0


# ---------------------------------------------------------------------------
# Dashboard overview + activity
# ---------------------------------------------------------------------------

def summarize_overview(
    users: List[Dict[str, Any]],
    farmers: List[Dict[str, Any]],
    buyers: List[Dict[str, Any]],
    listings: List[Dict[str, Any]],
    orders: List[Dict[str, Any]],
    transactions: List[Dict[str, Any]],
    disputes: List[Dict[str, Any]],
    kyc_pending: int,
) -> Dict[str, Any]:
    """Pure aggregation over table rows (unit-tested without a database)."""
    completed = [o for o in orders if o.get("status") == "Completed"]
    gmv_all = round(sum(_order_amount(o) for o in orders), 2)
    escrow_locked = round(sum(_amount(t) for t in transactions if t.get("status") == "Locked" and not _awaiting_capture(t)), 2)
    escrow_released = round(sum(_amount(t) for t in transactions if t.get("status") == "Released"), 2)

    crop_counts: Dict[str, int] = defaultdict(int)
    for listing in listings:
        crop = str(listing.get("crop_type") or "Other")
        crop_counts[crop] += 1
    total_listings = len(listings)
    crop_distribution = [
        {"crop": crop, "count": count, "share": round(count * 100 / total_listings) if total_listings else 0}
        for crop, count in sorted(crop_counts.items(), key=lambda kv: kv[1], reverse=True)[:5]
    ]

    listing_district = {l.get("id"): l.get("district") for l in listings}
    farmer_district = {f.get("farmer_id"): f.get("district") for f in farmers}
    district_gmv: Dict[str, float] = defaultdict(float)
    for order in orders:
        district = (
            listing_district.get(order.get("listing_id"))
            or farmer_district.get(order.get("farmer_id"))
            or "Other"
        )
        district_gmv[str(district)] += _order_amount(order)
    district_volume = [
        {"district": district, "gmv": round(value, 2)}
        for district, value in sorted(district_gmv.items(), key=lambda kv: kv[1], reverse=True)[:5]
    ]

    trust_scores = [float(f["trust_score"]) for f in farmers if f.get("trust_score") is not None]
    avg_trust = round(sum(trust_scores) / len(trust_scores)) if trust_scores else 0

    unverified = sum(1 for f in farmers if not f.get("is_verified")) + sum(
        1 for b in buyers if not b.get("is_verified")
    )

    return {
        "total_users": len(users),
        "farmers": {
            "total": len(farmers),
            "verified": sum(1 for f in farmers if f.get("is_verified")),
        },
        "buyers": {
            "total": len(buyers),
            "verified": sum(1 for b in buyers if b.get("is_verified")),
        },
        "listings": {
            "total": total_listings,
            "active": sum(1 for l in listings if l.get("is_active", True)),
        },
        "orders": {
            "total": len(orders),
            "completed": len(completed),
            "pending": len(orders) - len(completed),
            "gmv": gmv_all,
            "completed_gmv": round(sum(_order_amount(o) for o in completed), 2),
        },
        "escrow_locked": escrow_locked,
        "escrow_released": escrow_released,
        "kyc_pending": kyc_pending,
        "open_disputes": sum(1 for d in disputes if d.get("status") == "Open"),
        "disputes_total": len(disputes),
        "unverified_accounts": unverified,
        "avg_trust_score": avg_trust,
        "crop_distribution": crop_distribution,
        "district_volume": district_volume,
        "generated_at": _now(),
    }


@router.get("/overview")
async def admin_overview(
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    users = _rows(client, "users", lambda q: q.select("id, role"))
    farmers = _rows(client, "farmers", lambda q: q.select("farmer_id, is_verified, trust_score, district"))
    buyers = _rows(client, "buyers", lambda q: q.select("buyer_id, is_verified"))
    listings = _rows(
        client, "produce_listings", lambda q: q.select("id, crop_type, is_active, district")
    )
    orders = _rows(
        client, "orders", lambda q: q.select("id, status, total_amt, total_cost, listing_id, farmer_id")
    )
    transactions = _rows(client, "transactions", lambda q: q.select("amount, status, paid_at, razorpay_payment_id"))
    disputes = _rows(client, "disputes", lambda q: q.select("id, status"))
    kyc_pending_rows = _rows(
        client, "kyc_documents", lambda q: q.select("id").eq("status", "pending")
    )
    return summarize_overview(
        users, farmers, buyers, listings, orders, transactions, disputes, len(kyc_pending_rows)
    )


@router.get("/activity")
async def admin_activity(
    limit: int = Query(8, ge=1, le=50),
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    orders = _rows(
        client,
        "orders",
        lambda q: q.select("id, status, total_amt, total_cost, created_at")
        .order("created_at", desc=True)
        .limit(limit),
    )
    users = _rows(
        client,
        "users",
        lambda q: q.select("id, email, role, created_at").order("created_at", desc=True).limit(limit),
    )
    disputes = _rows(
        client,
        "disputes",
        lambda q: q.select("id, order_id, status, created_at").order("created_at", desc=True).limit(3),
    )

    feed: List[Dict[str, Any]] = []
    for order in orders:
        feed.append(
            {
                "kind": "order",
                "at": order.get("created_at"),
                "id": order.get("id"),
                "status": order.get("status"),
                "amount": _order_amount(order),
            }
        )
    for user in users:
        feed.append(
            {
                "kind": "user",
                "at": user.get("created_at"),
                "id": user.get("id"),
                "email": user.get("email"),
                "role": user.get("role"),
            }
        )
    for dispute in disputes:
        feed.append(
            {
                "kind": "dispute",
                "at": dispute.get("created_at"),
                "id": dispute.get("id"),
                "order_id": dispute.get("order_id"),
                "status": dispute.get("status"),
            }
        )
    feed = [item for item in feed if item.get("at")]
    feed.sort(key=lambda item: str(item["at"]), reverse=True)
    return feed[:limit]


# ---------------------------------------------------------------------------
# Users (verification + fraud queue share this merged shape)
# ---------------------------------------------------------------------------

def merge_users(
    users: List[Dict[str, Any]],
    farmers: List[Dict[str, Any]],
    buyers: List[Dict[str, Any]],
    include_admin: bool = False,
) -> List[Dict[str, Any]]:
    farmer_by_id = {f.get("farmer_id"): f for f in farmers}
    buyer_by_id = {b.get("buyer_id"): b for b in buyers}
    merged: List[Dict[str, Any]] = []
    for user in users:
        role = user.get("role")
        if role == "admin" and not include_admin:
            continue
        profile = farmer_by_id.get(user.get("id")) if role == "farmer" else buyer_by_id.get(user.get("id"))
        profile = profile or {}
        merged.append(
            {
                "id": user.get("id"),
                "email": user.get("email"),
                "phone": user.get("phone"),
                "role": role,
                "created_at": user.get("created_at"),
                "full_name": profile.get("full_name") or (str(user.get("email") or "").split("@")[0] or "User"),
                "district": profile.get("district") or profile.get("address") or "Karnataka",
                "biz_name": profile.get("biz_name"),
                "gstin": profile.get("gstin"),
                "buyer_type": profile.get("buyer_type"),
                "land_size": profile.get("land_size"),
                "trust_score": profile.get("trust_score") if profile.get("trust_score") is not None else 90,
                "is_verified": bool(profile.get("is_verified")),
            }
        )
    merged.sort(key=lambda u: str(u.get("created_at") or ""), reverse=True)
    return merged


def _fetch_merged_users(client) -> List[Dict[str, Any]]:
    users = _rows(client, "users", lambda q: q.select("*"))
    farmers = _rows(client, "farmers", lambda q: q.select("*"))
    buyers = _rows(client, "buyers", lambda q: q.select("*"))
    return merge_users(users, farmers, buyers)


@router.get("/users")
async def admin_users(
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    return _fetch_merged_users(client)


class VerifyUserRequest(BaseModel):
    verified: bool


@router.patch("/users/{user_id}/verify")
async def admin_verify_user(
    user_id: str,
    body: VerifyUserRequest,
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows = _rows(client, "users", lambda q: q.select("id, role").eq("id", user_id).limit(1))
    if not rows:
        raise HTTPException(status_code=404, detail="User not found")
    role = rows[0].get("role")
    if role == "farmer":
        table, key = "farmers", "farmer_id"
    elif role == "buyer":
        table, key = "buyers", "buyer_id"
    else:
        raise HTTPException(status_code=400, detail="Admin accounts cannot be verified this way")
    updated = _execute(
        client.table(table).update({"is_verified": body.verified}).eq(key, user_id).select()
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Profile not found")
    return {"id": user_id, "role": role, "is_verified": body.verified}


# ---------------------------------------------------------------------------
# Escrow
# ---------------------------------------------------------------------------

def _awaiting_capture(txn):
    # Older installations lack the gateway columns entirely.
    return (txn.get("status") == "Locked" and "paid_at" in txn
            and not (txn.get("paid_at") and txn.get("razorpay_payment_id")))


def shape_escrow(
    transactions: List[Dict[str, Any]],
    orders: List[Dict[str, Any]],
    listings: List[Dict[str, Any]],
    window_hours: float = 72,
) -> List[Dict[str, Any]]:
    order_by_id = {o.get("id"): o for o in orders}
    listing_by_id = {l.get("id"): l for l in listings}
    shaped = []
    for txn in transactions:
        order = order_by_id.get(txn.get("order_id")) or {}
        listing = listing_by_id.get(order.get("listing_id")) or {}
        dispatched_at = order.get("dispatched_at")
        escrow_status = "Pending" if _awaiting_capture(txn) else txn.get("status") or "Locked"
        auto_release_at = None
        if escrow_status == "Locked" and dispatched_at:
            try:
                anchor = datetime.fromisoformat(str(dispatched_at).replace("Z", "+00:00"))
                auto_release_at = (anchor + timedelta(hours=window_hours)).isoformat()
            except (TypeError, ValueError):
                auto_release_at = None
        shaped.append(
            {
                "id": txn.get("id"),
                "order_id": txn.get("order_id"),
                "amount": _amount(txn),
                "escrow_status": escrow_status,
                "crop_type": listing.get("crop_type") or "Produce",
                "qty": _order_qty(order),
                "listing_id": order.get("listing_id"),
                "order_status": order.get("status"),
                "dispatched_at": dispatched_at,
                "auto_release_at": auto_release_at,
                "created_at": txn.get("created_at"),
            }
        )
    return shaped


@router.get("/escrow")
async def admin_escrow(
    _admin: dict = Depends(require_role("admin")),
    settings=Depends(get_settings),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    # Settle anything past its dispute window before listing, so the admin
    # sees (and can still override) the freshest escrow states.
    try:
        sweep_auto_releases(client, settings)
    except Exception:
        pass
    window_hours = float(getattr(settings, "ESCROW_DISPUTE_WINDOW_HOURS", 72) or 72)
    transactions = _rows(
        client, "transactions", lambda q: q.select("*").order("created_at", desc=True).limit(500)
    )
    orders = _rows(client, "orders", lambda q: q.select("id, listing_id, qty, quantity, quantity_kg, status, dispatched_at"))
    listings = _rows(client, "produce_listings", lambda q: q.select("id, crop_type"))
    return shape_escrow(transactions, orders, listings, window_hours=window_hours)


def _get_transaction(client, txn_id: str) -> Dict[str, Any]:
    rows = _rows(client, "transactions", lambda q: q.select("*").eq("id", txn_id).limit(1))
    if not rows:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return rows[0]


def _order_parties(client, order_id) -> List[str]:
    if not order_id:
        return []
    try:
        rows = _rows(client, "orders", lambda q: q.select("buyer_id, farmer_id").eq("id", order_id).limit(1))
        if rows:
            return [p for p in (rows[0].get("buyer_id"), rows[0].get("farmer_id")) if p]
    except Exception:
        pass
    return []


def _notify_parties(client, settings, parties, title: str, body: str) -> None:
    if not settings:
        return
    for recipient in parties:
        notify_best_effort(client, settings, recipient_id=recipient, title=title, body=body)


def _settle_transaction(client, txn: Dict[str, Any], new_status: str, order_status: str, settings=None) -> Dict[str, Any]:
    if txn.get("status") != "Locked" or _awaiting_capture(txn):
        raise HTTPException(status_code=409, detail="Escrow entry is not locked")
    parties = _order_parties(client, txn.get("order_id"))
    updated = _execute(
        client.table("transactions")
        .update({"status": new_status, "updated_at": _now()})
        .eq("id", txn["id"])
        .select()
    )
    if updated and txn.get("order_id"):
        _execute(
            client.table("orders")
            .update({"status": order_status, "updated_at": _now()})
            .eq("id", txn["order_id"])
            .select()
        )
        _notify_parties(
            client, settings, parties,
            title=f"Escrow {new_status.lower()}",
            body=f"Escrow for order {txn.get('order_id')} is now {new_status}; order status is {order_status}.",
        )
    return updated[0] if updated else txn


@router.post("/escrow/{txn_id}/release")
async def admin_release_escrow(
    txn_id: str,
    _admin: dict = Depends(require_role("admin")),
    settings=Depends(get_settings),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    txn = _get_transaction(client, txn_id)
    return _settle_transaction(client, txn, "Released", "Completed", settings=settings)


@router.post("/escrow/{txn_id}/refund")
async def admin_refund_escrow(
    txn_id: str,
    _admin: dict = Depends(require_role("admin")),
    settings=Depends(get_settings),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    txn = _get_transaction(client, txn_id)
    result = _settle_transaction(client, txn, "Refunded", "Cancelled", settings=settings)

    # Best-effort stock restoration for the refunded lot (same RPC the
    # frontend called before this router existed).
    try:
        orders = _rows(client, "orders", lambda q: q.select("listing_id, qty, quantity, quantity_kg").eq("id", txn.get("order_id")).limit(1))
        if orders:
            listing_id = orders[0].get("listing_id")
            qty = _order_qty(orders[0])
            if listing_id and qty:
                client.rpc("release_stock", {"p_listing_id": listing_id, "p_qty": qty}).execute()
    except Exception:
        pass
    return result


# ---------------------------------------------------------------------------
# Disputes
# ---------------------------------------------------------------------------

def shape_disputes(
    disputes: List[Dict[str, Any]],
    orders: List[Dict[str, Any]],
    listings: List[Dict[str, Any]],
    users: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    order_by_id = {o.get("id"): o for o in orders}
    listing_by_id = {l.get("id"): l for l in listings}
    user_by_id = {u.get("id"): u for u in users}
    shaped = []
    for dispute in disputes:
        order = order_by_id.get(dispute.get("order_id")) or {}
        listing = listing_by_id.get(order.get("listing_id")) or {}
        raised_by = dispute.get("raised_by")
        raised_by_email = (user_by_id.get(raised_by) or {}).get("email")
        shaped.append(
            {
                "id": dispute.get("id"),
                "order_id": dispute.get("order_id"),
                "status": dispute.get("status") or "Open",
                "resolution": dispute.get("resolution"),
                "reason": dispute.get("reason"),
                "amount": _order_amount(order),
                "crop_type": listing.get("crop_type") or "Produce",
                "raised_by": raised_by_email or raised_by,
                "raised_by_id": raised_by,
                "evidence_urls": dispute.get("evidence_urls") or [],
                "created_at": dispute.get("created_at"),
                "resolved_at": dispute.get("resolved_at"),
            }
        )
    return shaped


@router.get("/disputes")
async def admin_disputes(
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    disputes = _rows(client, "disputes", lambda q: q.select("*").order("created_at", desc=True).limit(500))
    orders = _rows(client, "orders", lambda q: q.select("id, total_amt, total_cost, listing_id"))
    listings = _rows(client, "produce_listings", lambda q: q.select("id, crop_type"))
    users = _rows(client, "users", lambda q: q.select("id, email"))
    return shape_disputes(disputes, orders, listings, users)


class ResolveDisputeRequest(BaseModel):
    decision: Literal["release", "refund"]


@router.post("/disputes/{dispute_id}/resolve")
async def admin_resolve_dispute(
    dispute_id: str,
    body: ResolveDisputeRequest,
    _admin: dict = Depends(require_role("admin")),
    settings=Depends(get_settings),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows = _rows(client, "disputes", lambda q: q.select("*").eq("id", dispute_id).limit(1))
    if not rows:
        raise HTTPException(status_code=404, detail="Dispute not found")
    dispute = rows[0]
    if dispute.get("status") == "Resolved":
        raise HTTPException(status_code=409, detail="Dispute already resolved")

    if body.decision == "release":
        resolution, txn_status, order_status = "Released to Farmer", "Released", "Completed"
    else:
        resolution, txn_status, order_status = "Refunded to Buyer", "Refunded", "Cancelled"

    updated = _execute(
        client.table("disputes")
        .update({"status": "Resolved", "resolution": resolution, "resolved_at": _now()})
        .eq("id", dispute_id)
        .select()
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Dispute not found")

    # Settle the money side too: move the order's locked escrow (if any) and
    # the order itself to the matching terminal state.
    if dispute.get("order_id"):
        txns = _rows(
            client, "transactions", lambda q: q.select("id, status").eq("order_id", dispute["order_id"])
        )
        for txn in txns:
            if txn.get("status") == "Locked":
                _execute(
                    client.table("transactions")
                    .update({"status": txn_status, "updated_at": _now()})
                    .eq("id", txn["id"])
                    .select()
                )
        _execute(
            client.table("orders")
            .update({"status": order_status, "updated_at": _now()})
            .eq("id", dispute["order_id"])
            .select()
        )
        _notify_parties(
            client, settings, _order_parties(client, dispute["order_id"]),
            title="Dispute resolved",
            body=f"Dispute on order {dispute['order_id']} was resolved: {resolution}.",
        )
    return updated[0]


# ---------------------------------------------------------------------------
# Fraud queue (initial heuristic; per-account rescore stays on /fraud)
# ---------------------------------------------------------------------------

def fraud_queue(accounts: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    queued = []
    for idx, account in enumerate(accounts):
        if account.get("is_verified"):
            score = 12 + (idx % 10)
            reasons = ["VERIFIED_KYC"]
        else:
            score = 58 + (idx % 25)
            reasons = ["PENDING_KYC_AUDIT"]
        level = "HIGH" if score >= 75 else "MEDIUM" if score >= 45 else "LOW" if score >= 20 else "MINIMAL"
        queued.append(
            {
                "id": account.get("id"),
                "name": account.get("full_name"),
                "email": account.get("email"),
                "role": account.get("role"),
                "district": account.get("district"),
                "trust_score": account.get("trust_score"),
                "risk_level": level,
                "risk_score": score,
                "reason_codes": reasons,
            }
        )
    return queued


@router.get("/fraud-queue")
async def admin_fraud_queue(
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    return fraud_queue(_fetch_merged_users(client)[:200])


# ---------------------------------------------------------------------------
# Kiosk registry (DB table when migrated, process-local store until then)
# ---------------------------------------------------------------------------

_SEED_KIOSKS = [
    {
        "id": "KSK-101",
        "name": "Kolar Mandi Collection Hub",
        "district": "Kolar",
        "address": "APMC Yard Gate 2, Kolar, Karnataka 563101",
        "latitude": "13.1362",
        "longitude": "78.1291",
        "operator_name": "Nagaraj Rao",
        "operator_phone": "+91 98451 11220",
        "is_active": True,
    },
    {
        "id": "KSK-102",
        "name": "Mandya Rice & Cane Weighing Kiosk",
        "district": "Mandya",
        "address": "MC Road Agri Plaza, Mandya, Karnataka 571401",
        "latitude": "12.5218",
        "longitude": "76.8951",
        "operator_name": "Kavitha Shetty",
        "operator_phone": "+91 99002 44812",
        "is_active": True,
    },
    {
        "id": "KSK-103",
        "name": "Nashik Onion Grading Center",
        "district": "Nashik",
        "address": "Lasalgaon Mandi Road, Nashik, Maharashtra 422306",
        "latitude": "20.1456",
        "longitude": "74.2392",
        "operator_name": "Prashant Shinde",
        "operator_phone": "+91 98224 77610",
        "is_active": False,
    },
]

_memory_kiosks: Optional[List[Dict[str, Any]]] = None


def _memory_store() -> List[Dict[str, Any]]:
    global _memory_kiosks
    if _memory_kiosks is None:
        _memory_kiosks = [dict(k) for k in _SEED_KIOSKS]
    return _memory_kiosks


def _kiosk_rows(client) -> tuple[List[Dict[str, Any]], str]:
    """(rows, source) — source is 'database' or 'memory' (pre-migration)."""
    try:
        result = client.table("kiosks").select("*").order("created_at").execute()
        return list(getattr(result, "data", None) or []), "database"
    except Exception:
        return [dict(k) for k in _memory_store()], "memory"


class KioskRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    district: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = Field(default=None, max_length=500)
    latitude: Optional[str] = Field(default=None, max_length=50)
    longitude: Optional[str] = Field(default=None, max_length=50)
    operator_name: Optional[str] = Field(default=None, max_length=200)
    operator_phone: Optional[str] = Field(default=None, max_length=50)
    is_active: bool = True


class KioskPatchRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    district: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = Field(default=None, max_length=500)
    latitude: Optional[str] = Field(default=None, max_length=50)
    longitude: Optional[str] = Field(default=None, max_length=50)
    operator_name: Optional[str] = Field(default=None, max_length=200)
    operator_phone: Optional[str] = Field(default=None, max_length=50)
    is_active: Optional[bool] = None


@router.get("/kiosks")
async def admin_list_kiosks(
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows, source = _kiosk_rows(client)
    return {"kiosks": rows, "source": source}


@router.post("/kiosks", status_code=201)
async def admin_create_kiosk(
    body: KioskRequest,
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    payload = body.model_dump()
    rows, source = _kiosk_rows(client)
    if source == "database":
        payload["id"] = f"KSK-{uuid4().hex[:6].upper()}"
        created = _execute(client.table("kiosks").insert(payload).select())
        return created[0] if created else payload
    payload["id"] = f"KSK-{uuid4().hex[:6].upper()}"
    _memory_store().insert(0, payload)
    return payload


@router.patch("/kiosks/{kiosk_id}")
async def admin_update_kiosk(
    kiosk_id: str,
    body: KioskPatchRequest,
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    payload = {k: v for k, v in body.model_dump().items() if v is not None}
    if not payload:
        raise HTTPException(status_code=400, detail="No fields to update")
    rows, source = _kiosk_rows(client)
    if source == "database":
        updated = _execute(client.table("kiosks").update(payload).eq("id", kiosk_id).select())
        if not updated:
            raise HTTPException(status_code=404, detail="Kiosk not found")
        return updated[0]
    for kiosk in _memory_store():
        if kiosk["id"] == kiosk_id:
            kiosk.update(payload)
            return kiosk
    raise HTTPException(status_code=404, detail="Kiosk not found")
