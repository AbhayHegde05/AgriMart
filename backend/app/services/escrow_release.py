# AgriMart Backend - Escrow Auto-Release Service
# Neither party is trusted to solely control escrow release:
#   - the farmer marks dispatch (orders.dispatched_at anchors the window),
#   - the buyer may confirm receipt (order -> Completed) or raise a dispute,
#   - captured escrow auto-releases once the order completes or the dispute
#     window (ESCROW_DISPUTE_WINDOW_HOURS) elapses,
#   - admins can still release/refund manually via /admin/escrow.
#
# The sweep is lazy: it runs when payments config or the admin escrow list
# is fetched, so no background worker is required. It is strictly
# best-effort — callers must never let it break their endpoint.
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from app.services.notification_dispatch import notify_best_effort

RELEASEABLE_ORDER_STATUSES = ("Dispatched", "Completed")


def _parse_ts(value: Any) -> Optional[datetime]:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def auto_release_due(
    order: Optional[Dict[str, Any]],
    txn: Optional[Dict[str, Any]],
    has_open_dispute: bool,
    now: datetime,
    window_hours: float,
) -> bool:
    """Pure decision: should this locked transaction auto-release now?

    Rules:
      - transaction must be Locked with money actually captured (paid_at);
        unpaid/awaiting-capture rows are never touched.
      - an unresolved dispute freezes escrow.
      - order Completed (buyer confirmed, or transport arrived) releases.
      - order still Dispatched releases only after the dispute window,
        anchored at dispatched_at (fallback updated_at/created_at).
    """
    if not order or not txn:
        return False
    if txn.get("status") != "Locked" or not txn.get("paid_at"):
        return False
    if has_open_dispute:
        return False
    status = order.get("status")
    if status not in RELEASEABLE_ORDER_STATUSES:
        return False
    if status == "Completed":
        return True
    anchor = (
        _parse_ts(order.get("dispatched_at"))
        or _parse_ts(order.get("updated_at"))
        or _parse_ts(order.get("created_at"))
    )
    if anchor is None:
        return False
    return now - anchor >= timedelta(hours=window_hours)


def _safe_rows(client, build_query, limit_note=""):
    try:
        result = build_query().execute()
    except Exception:
        return []
    return list(getattr(result, "data", None) or [])


def sweep_auto_releases(client, settings) -> Dict[str, Any]:
    """Release every captured escrow that is due. Returns a small report.

    Never raises: any Supabase failure aborts the sweep quietly so the
    calling endpoint keeps working.
    """
    window_hours = float(getattr(settings, "ESCROW_DISPUTE_WINDOW_HOURS", 72) or 72)
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    locked = _safe_rows(
        client,
        lambda: client.table("transactions").select("*").eq("status", "Locked").limit(500),
    )
    # Only captured payments hold real money; skip unpaid gateway orders.
    locked = [t for t in locked if t.get("paid_at")]
    if not locked:
        return {"checked": 0, "released": 0}

    order_ids = [t.get("order_id") for t in locked if t.get("order_id")]
    orders = _safe_rows(
        client,
        lambda: client.table("orders")
        .select("id, status, buyer_id, farmer_id, dispatched_at, updated_at, created_at")
        .in_("id", order_ids),
    ) if order_ids else []
    order_by_id = {o.get("id"): o for o in orders}

    disputes = _safe_rows(
        client,
        lambda: client.table("disputes")
        .select("order_id")
        .in_("order_id", order_ids)
        .neq("status", "Resolved"),
    ) if order_ids else []
    disputed_order_ids = {d.get("order_id") for d in disputes}

    released = 0
    for txn in locked:
        order = order_by_id.get(txn.get("order_id"))
        if not auto_release_due(
            order, txn, txn.get("order_id") in disputed_order_ids, now, window_hours
        ):
            continue
        try:
            client.table("transactions").update(
                {"status": "Released", "updated_at": now_iso}
            ).eq("id", txn["id"]).eq("status", "Locked").execute()
        except Exception:
            continue
        released += 1
        # A still-Dispatched order is auto-confirmed on release; a
        # Completed order is left untouched.
        if order.get("status") == "Dispatched":
            try:
                client.table("orders").update(
                    {"status": "Completed", "updated_at": now_iso}
                ).eq("id", order["id"]).execute()
            except Exception:
                pass
        for recipient in (order.get("buyer_id"), order.get("farmer_id")):
            if recipient:
                notify_best_effort(
                    client, settings, recipient_id=recipient,
                    title="Escrow released",
                    body=f"Escrow for order {order.get('id')} was released after the dispute window.",
                )
    return {"checked": len(locked), "released": released}
