# AgriMart Backend - Analytics Router
# Role-scoped marketplace summaries computed from orders/listings/transactions.
# Response shape: {"metrics": {...}, "series": [{"name": ..., "points":
# [{"label": "YYYY-MM", "value": number}]}], "generated_at": iso8601}
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException

from app.core.deps import get_current_user, get_supabase, require_role

router = APIRouter(prefix="/analytics", tags=["Analytics"])

COMPLETED = "Completed"


def _require_client(supabase_client):
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="Analytics unavailable")
    return supabase_client


def _rows(client, table: str, query_fn) -> List[Dict[str, Any]]:
    try:
        result = query_fn(client.table(table)).execute()
    except Exception:
        raise HTTPException(status_code=503, detail="Analytics unavailable") from None
    return list(getattr(result, "data", None) or [])


def _amount(row: Dict[str, Any]) -> float:
    try:
        return float(row.get("total_cost") or row.get("amount") or 0)
    except (TypeError, ValueError):
        return 0.0


def summarize_orders(orders: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Pure aggregation over order rows (unit-tested without a database)."""
    completed = [o for o in orders if o.get("status") == COMPLETED]
    income = round(sum(_amount(o) for o in completed), 2)
    monthly: Dict[str, float] = defaultdict(float)
    for order in completed:
        month = str(order.get("created_at") or "")[:7]
        if len(month) == 7:
            monthly[month] += _amount(order)
    points = [
        {"label": month, "value": round(monthly[month], 2)}
        for month in sorted(monthly)[-6:]
    ]
    return {
        "total_orders": len(orders),
        "completed_orders": len(completed),
        "income": income,
        "avg_order_value": round(income / len(completed), 2) if completed else 0,
        "series_points": points,
    }


def _summary(metrics: Dict[str, Any], series_name: str, points: List[Dict[str, Any]]):
    return {
        "metrics": metrics,
        "series": [{"name": series_name, "points": points}] if points else [],
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/farmer/summary")
async def farmer_summary(
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    listings = _rows(
        client,
        "produce_listings",
        lambda q: q.select("id, is_active").eq("farmer_id", user["id"]),
    )
    listing_ids = [row["id"] for row in listings if row.get("id") is not None]
    orders: List[Dict[str, Any]] = []
    if listing_ids:
        orders = _rows(
            client,
            "orders",
            lambda q: q.select("*").in_("listing_id", listing_ids),
        )
    agg = summarize_orders(orders)
    metrics = {
        "income": agg["income"],
        "total_orders": agg["total_orders"],
        "completed_orders": agg["completed_orders"],
        "avg_order_value": agg["avg_order_value"],
        "active_listings": sum(1 for row in listings if row.get("is_active")),
    }
    return _summary(metrics, "monthly_income", agg["series_points"])


@router.get("/buyer/summary")
async def buyer_summary(
    user: dict = Depends(require_role("buyer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    orders = _rows(
        client,
        "orders",
        lambda q: q.select("*").eq("buyer_id", user["id"]),
    )
    agg = summarize_orders(orders)
    metrics = {
        "total_spend": agg["income"],
        "total_orders": agg["total_orders"],
        "completed_orders": agg["completed_orders"],
        "avg_order_value": agg["avg_order_value"],
    }
    return _summary(metrics, "monthly_spend", agg["series_points"])


@router.get("/admin/overview")
async def admin_overview(
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    orders = _rows(client, "orders", lambda q: q.select("*").limit(5000))
    disputes = _rows(client, "disputes", lambda q: q.select("id", count="exact"))
    transactions = _rows(
        client,
        "transactions",
        lambda q: q.select("amount, status").eq("status", "Locked"),
    )
    farmers = _rows(client, "farmers", lambda q: q.select("farmer_id, is_verified"))
    buyers = _rows(client, "buyers", lambda q: q.select("buyer_id"))
    listings = _rows(
        client,
        "produce_listings",
        lambda q: q.select("id").eq("is_active", True),
    )
    agg = summarize_orders(orders)
    metrics = {
        "gmv": agg["income"],
        "total_orders": agg["total_orders"],
        "disputes": len(disputes),
        "escrow_locked": round(sum(_amount(t) for t in transactions), 2),
        "verified_farmers": sum(1 for f in farmers if f.get("is_verified")),
        "registered_buyers": len(buyers),
        "active_listings": len(listings),
        "active_users": len(farmers) + len(buyers),
    }
    return _summary(metrics, "monthly_gmv", agg["series_points"])
