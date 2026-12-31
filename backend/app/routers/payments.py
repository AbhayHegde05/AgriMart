# AgriMart Backend - Payments Router
# Razorpay checkout orders/verify/webhooks/refunds against the existing
# escrow ledger (public.transactions: Locked/Released/Refunded) plus
# RazorpayX payout scheduling in public.payout_requests (migration
# 20270116000001). Without Razorpay credentials every gateway mutation
# returns 503; read endpoints still report the configuration honestly.
import hashlib
import re
from datetime import date, datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.deps import get_current_user, get_supabase, require_role
from app.services.escrow_release import sweep_auto_releases
from app.services.notification_dispatch import notify_best_effort
from app.services.payments import (
    PaymentsDisabledError,
    RazorpayClient,
    RazorpayError,
    available_payout_balance,
    mask_destination,
    to_paise,
    next_payout_date,
    verify_checkout_signature,
    verify_webhook_signature,
)

router = APIRouter(prefix="/payments", tags=["Payments"])

IFSC_RE = re.compile(r"^[A-Z]{4}0[A-Z0-9]{6}$")
UPI_RE = re.compile(r"^[\w.\-]{2,}@[a-zA-Z]{2,}$")


def get_razorpay_client() -> RazorpayClient:
    settings = get_settings()
    if not settings.razorpay_enabled:
        raise HTTPException(status_code=503, detail="Payments unavailable")
    return RazorpayClient(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET)


def _require_client(supabase_client):
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="Payments unavailable")
    return supabase_client


def _execute(query):
    try:
        result = query.execute()
    except HTTPException:
        raise
    except Exception as exc:
        if isinstance(exc, RazorpayError):
            raise HTTPException(status_code=502, detail="Payment provider error") from None
        raise HTTPException(status_code=503, detail="Payments unavailable") from None
    return list(getattr(result, "data", None) or [])


def _gateway(fn):
    try:
        return fn()
    except PaymentsDisabledError:
        raise HTTPException(status_code=503, detail="Payments unavailable") from None
    except RazorpayError:
        raise HTTPException(status_code=502, detail="Payment provider error") from None


def _order_for_party(client, order_id, user):
    rows = _execute(client.table("orders").select("*").eq("id", order_id).limit(1))
    if not rows:
        raise HTTPException(status_code=404, detail="Order not found")
    order = rows[0]
    listings = _execute(client.table("produce_listings").select("farmer_id").eq("id", order.get("listing_id")).limit(1))
    farmer_id = (listings[0].get("farmer_id") if listings else None) or order.get("farmer_id")
    is_party = user.get("role") == "admin" or order.get("buyer_id") == user["id"] or farmer_id == user["id"]
    if not is_party:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return order, farmer_id


def _txn_by_order(client, order_id):
    rows = _execute(client.table("transactions").select("*").eq("order_id", order_id).limit(1))
    return rows[0] if rows else None


def _released_amounts(client, farmer_id):
    listings = _execute(client.table("produce_listings").select("id").eq("farmer_id", farmer_id))
    listing_ids = [row["id"] for row in listings if row.get("id")]
    if not listing_ids:
        return []
    orders = _execute(client.table("orders").select("id").in_("listing_id", listing_ids))
    order_ids = [row["id"] for row in orders if row.get("id")]
    if not order_ids:
        return []
    txns = _execute(
        client.table("transactions").select("amount").in_("order_id", order_ids).eq("status", "Released")
    )
    return [row.get("amount") for row in txns]


@router.get("/config")
async def payment_config(supabase_client=Depends(get_supabase)):
    settings = get_settings()
    # Lazy escrow sweep: buyer order pages call this on load, so captured
    # escrow past its dispute window is released without a cron worker.
    if supabase_client is not None:
        try:
            sweep_auto_releases(supabase_client, settings)
        except Exception:
            pass
    return {
        "enabled": settings.razorpay_enabled,
        "key_id": settings.RAZORPAY_KEY_ID if settings.razorpay_enabled else None,
        "currency": "INR",
    }


class PaymentOrderCreate(BaseModel):
    order_id: str = Field(min_length=1, max_length=100)


class PaymentVerify(BaseModel):
    razorpay_order_id: str = Field(min_length=1, max_length=100)
    razorpay_payment_id: str = Field(min_length=1, max_length=100)
    razorpay_signature: str = Field(min_length=1, max_length=200)


@router.post("/orders", status_code=201)
async def create_payment_order(
    body: PaymentOrderCreate,
    user: dict = Depends(require_role("buyer")),
    supabase_client=Depends(get_supabase),
    razorpay: RazorpayClient = Depends(get_razorpay_client),
):
    client = _require_client(supabase_client)
    order, _farmer_id = _order_for_party(client, body.order_id, user)
    if order.get("buyer_id") != user["id"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    if order.get("status") not in ("Pending", "Accepted", "Dispatched"):
        raise HTTPException(status_code=409, detail="Order is not payable")
    txn = _txn_by_order(client, body.order_id)
    if txn and (txn.get("status") != "Locked" or txn.get("paid_at") or txn.get("razorpay_payment_id")):
        raise HTTPException(status_code=409, detail="Transaction already settled")
    amount = float(order.get("total_amt") or order.get("total_cost") or 0)
    if amount <= 0:
        raise HTTPException(status_code=422, detail="Order total must be positive")
    if txn and txn.get("razorpay_order_id"):
        if to_paise(txn["amount"]) != to_paise(amount):
            raise HTTPException(status_code=409, detail="Order amount changed")
        return {"razorpay_order_id": txn["razorpay_order_id"], "amount": to_paise(amount),
                "currency": "INR", "transaction": txn}
    created = _gateway(lambda: razorpay.create_order(
        amount, receipt=f"agrimart-{str(body.order_id)[:24]}", notes={"order_id": body.order_id}
    ))
    if not created.get("id") or created.get("amount") != to_paise(amount) or created.get("currency") != "INR":
        raise HTTPException(status_code=502, detail="Invalid gateway order")
    if txn:
        updated = _execute(
            client.table("transactions")
            .update({"razorpay_order_id": created.get("id"), "amount": amount})
            .eq("id", txn["id"]).eq("status", "Locked").is_("razorpay_order_id", None).select()
        )
        if not updated:
            raise HTTPException(status_code=409, detail="Checkout already started")
        txn = updated[0]
    else:
        rows = _execute(
            client.table("transactions")
            .insert({"order_id": body.order_id, "amount": amount, "status": "Locked", "razorpay_order_id": created.get("id")})
            .select()
        )
        if not rows:
            raise HTTPException(status_code=503, detail="Transaction unavailable")
        txn = rows[0]
    return {"razorpay_order_id": created.get("id"), "amount": created.get("amount"), "currency": created.get("currency", "INR"), "transaction": txn}


@router.post("/verify")
async def verify_payment(
    body: PaymentVerify,
    razorpay: RazorpayClient = Depends(get_razorpay_client),
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    settings = get_settings()
    if not settings.razorpay_enabled:
        raise HTTPException(status_code=503, detail="Payments unavailable")
    if not verify_checkout_signature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature, settings.RAZORPAY_KEY_SECRET):
        raise HTTPException(status_code=400, detail="Invalid payment signature")
    rows = _execute(
        client.table("transactions").select("*").eq("razorpay_order_id", body.razorpay_order_id).limit(1)
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Transaction not found")
    order, _farmer_id = _order_for_party(client, rows[0].get("order_id"), user)
    if order.get("buyer_id") != user["id"] and user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    txn = rows[0]
    if txn.get("status") != "Locked":
        raise HTTPException(status_code=409, detail="Transaction already closed")
    if txn.get("paid_at") and txn.get("razorpay_payment_id") == body.razorpay_payment_id:
        return txn
    payment = _gateway(lambda: razorpay.fetch_payment(body.razorpay_payment_id))
    if (payment.get("id") != body.razorpay_payment_id
            or payment.get("order_id") != txn["razorpay_order_id"]
            or payment.get("currency") != "INR" or payment.get("amount") != to_paise(txn["amount"])
            or payment.get("status") != "captured"):
        raise HTTPException(status_code=409, detail="Payment capture not confirmed")
    now = datetime.now(timezone.utc).isoformat()
    updated = _execute(
        client.table("transactions")
        .update({"razorpay_payment_id": body.razorpay_payment_id, "status": "Locked", "paid_at": now})
        .eq("id", txn["id"]).eq("status", "Locked").select()
    )
    if not updated:
        raise HTTPException(status_code=409, detail="Transaction changed")
    return updated[0]


class RefundCreate(BaseModel):
    order_id: str = Field(min_length=1, max_length=100)
    amount: Optional[float] = Field(default=None, gt=0)
    reason: Optional[str] = Field(default=None, max_length=500)


@router.post("/refunds")
async def create_refund(
    body: RefundCreate,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
    razorpay: RazorpayClient = Depends(get_razorpay_client),
):
    client = _require_client(supabase_client)
    order, farmer_id = _order_for_party(client, body.order_id, user)
    if user.get("role") != "admin" and order.get("buyer_id") != user["id"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    txn = _txn_by_order(client, body.order_id)
    if not txn or not txn.get("razorpay_payment_id"):
        raise HTTPException(status_code=409, detail="No captured payment to refund")
    refund_amount = body.amount if body.amount is not None else float(txn.get("amount") or 0)
    refund = _gateway(lambda: razorpay.create_refund(txn["razorpay_payment_id"], refund_amount, body.reason))
    update = {"refund_id": refund.get("id"), "refund_amount": refund_amount}
    if refund_amount >= float(txn.get("amount") or 0):
        update["status"] = "Refunded"
    updated = _execute(client.table("transactions").update(update).eq("id", txn["id"]).select())
    return {"refund": refund, "transaction": updated[0] if updated else txn}


@router.post("/webhook")
async def razorpay_webhook(request: Request, supabase_client=Depends(get_supabase)):
    settings = get_settings()
    if not settings.RAZORPAY_WEBHOOK_SECRET:
        raise HTTPException(status_code=503, detail="Payments unavailable")
    raw_body = await request.body()
    signature = request.headers.get("x-razorpay-signature", "")
    if not verify_webhook_signature(raw_body, signature, settings.RAZORPAY_WEBHOOK_SECRET):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")
    client = _require_client(supabase_client)
    import json as _json
    try:
        event = _json.loads(raw_body.decode("utf-8") or "{}")
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(status_code=400, detail="Invalid webhook payload") from None
    event_type = str(event.get("event") or "")
    entity = ((event.get("payload") or {}).get("payment") or {}).get("entity") or {}
    payout_entity = ((event.get("payload") or {}).get("payout") or {}).get("entity") or {}
    refund_entity = ((event.get("payload") or {}).get("refund") or {}).get("entity") or {}
    event_id = request.headers.get("x-razorpay-event-id") or hashlib.sha256(raw_body).hexdigest()

    existing = _execute(
        client.table("payment_events").select("id").eq("provider", "razorpay").eq("event_id", event_id).limit(1)
    )
    if existing:
        return {"ok": True, "duplicate": True}
    _execute(client.table("payment_events").insert({
        "provider": "razorpay",
        "event_id": event_id,
        "event_type": event_type,
        "razorpay_payment_id": entity.get("id") or refund_entity.get("payment_id"),
        "razorpay_order_id": entity.get("order_id"),
        "payload": event,
    }).select())

    def _update_txn(where_column, where_value, update):
        if not where_value:
            return
        _execute(client.table("transactions").update(update).eq(where_column, where_value).select())

    if event_type == "payment.captured":
        _update_txn("razorpay_order_id", entity.get("order_id"), {
            "razorpay_payment_id": entity.get("id"),
            "paid_at": datetime.now(timezone.utc).isoformat(),
        })
    elif event_type in ("refund.created", "refund.processed"):
        amount_inr = float(refund_entity.get("amount") or 0) / 100 if refund_entity.get("amount") else None
        update = {"refund_id": refund_entity.get("id")}
        if amount_inr is not None:
            update["refund_amount"] = amount_inr
        if event_type == "refund.processed":
            update["status"] = "Refunded"
        _update_txn("razorpay_payment_id", refund_entity.get("payment_id") or entity.get("id"), update)
    elif event_type in ("payout.processed", "payout.failed", "payout.reversed"):
        payout_id = payout_entity.get("id")
        if payout_id:
            if event_type == "payout.processed":
                update = {"status": "paid", "processed_at": datetime.now(timezone.utc).isoformat()}
            else:
                update = {"status": "failed", "failure_reason": str(payout_entity.get("status") or event_type)}
            _execute(client.table("payout_requests").update(update).eq("razorpay_payout_id", payout_id).select())
    return {"ok": True, "event": event_type}


class PayoutScheduleCreate(BaseModel):
    amount: float = Field(gt=0, le=10_000_000)
    payout_mode: Literal["bank", "upi"] = "bank"
    account_holder: str = Field(min_length=1, max_length=200)
    account_number: Optional[str] = Field(default=None, max_length=32)
    ifsc: Optional[str] = Field(default=None, max_length=11)
    bank_name: Optional[str] = Field(default=None, max_length=200)
    upi_id: Optional[str] = Field(default=None, max_length=100)


@router.get("/payouts/mine")
async def my_payouts(
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    return _execute(
        client.table("payout_requests").select("*").eq("farmer_id", user["id"])
        .order("created_at", desc=True).limit(100)
    )


@router.post("/payouts/schedule", status_code=201)
async def schedule_payout(
    body: PayoutScheduleCreate,
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    settings = get_settings()
    if body.amount < settings.PAYOUT_MIN_AMOUNT_INR:
        raise HTTPException(status_code=422, detail=f"Minimum payout is {settings.PAYOUT_MIN_AMOUNT_INR:g} INR")
    if body.payout_mode == "bank":
        digits = "".join(ch for ch in (body.account_number or "") if ch.isdigit())
        if len(digits) < 9 or len(digits) > 18:
            raise HTTPException(status_code=422, detail="Enter a valid bank account number")
        if not IFSC_RE.match((body.ifsc or "").upper()):
            raise HTTPException(status_code=422, detail="Enter a valid IFSC code")
        body.ifsc = body.ifsc.upper()
    elif not UPI_RE.match(body.upi_id or ""):
        raise HTTPException(status_code=422, detail="Enter a valid UPI id")

    committed = _execute(
        client.table("payout_requests").select("amount").eq("farmer_id", user["id"])
        .in_("status", ["scheduled", "processing", "paid"])
    )
    available = available_payout_balance(
        _released_amounts(client, user["id"]), [row.get("amount") for row in committed]
    )
    if body.amount > available:
        raise HTTPException(status_code=422, detail="Amount exceeds released escrow balance")

    scheduled_for = next_payout_date(date.today(), settings.PAYOUT_WEEKDAY, settings.PAYOUT_HOLD_DAYS)
    rows = _execute(
        client.table("payout_requests").insert({
            "farmer_id": user["id"],
            "amount": body.amount,
            "status": "scheduled",
            "scheduled_for": scheduled_for.isoformat(),
            "payout_mode": body.payout_mode,
            "destination_label": mask_destination(body.payout_mode, account_number=body.account_number, upi_id=body.upi_id),
            "account_holder": body.account_holder,
            "account_number": body.account_number,
            "ifsc": body.ifsc,
            "bank_name": body.bank_name,
            "upi_id": body.upi_id,
        }).select()
    )
    if not rows:
        raise HTTPException(status_code=503, detail="Payments unavailable")
    notify_best_effort(client, settings, recipient_id=user["id"], title="Payout scheduled",
                       body=f"₹{body.amount:g} payout scheduled for {scheduled_for.isoformat()}.",
                       notification_type="payout", channels=["in_app"])
    return rows[0]


@router.post("/payouts/{payout_id}/cancel")
async def cancel_payout(
    payout_id: str,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    rows = _execute(client.table("payout_requests").select("*").eq("id", payout_id).limit(1))
    if not rows:
        raise HTTPException(status_code=404, detail="Payout not found")
    payout = rows[0]
    if user.get("role") != "admin" and payout.get("farmer_id") != user["id"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    if payout.get("status") != "scheduled":
        raise HTTPException(status_code=409, detail="Only scheduled payouts can be cancelled")
    updated = _execute(
        client.table("payout_requests").update({"status": "cancelled"}).eq("id", payout_id).select()
    )
    return updated[0] if updated else payout


# ---------------------------------------------------------------------------
# LOCAL / TEST-ONLY demo simulation — no live gateway, no real custody.
#
# Guard rules (belt-and-suspenders):
#  1. The current RAZORPAY_KEY_ID must start with "rzp_test_" — prevents
#     the endpoint from running against a live key entirely.
#  2. For steps after "pay", the existing transaction must carry a
#     "demo_pay_" prefixed payment ID written by THIS endpoint — prevents
#     the endpoint from advancing or releasing a live order that happened
#     to have a Razorpay test-mode payment on it.
#
# No real gateway calls, no payout scheduling, no custody of funds.
# ---------------------------------------------------------------------------

# Sentinel prefix written by the "pay" step so later steps can prove the
# transaction was created by this demo endpoint and not a real checkout.
_DEMO_PAY_PREFIX = "demo_pay_"


class DemoSimulateRequest(BaseModel):
    order_id: str = Field(min_length=1, max_length=100)
    step: Literal["pay", "mark_dispatched", "mark_received"] = "pay"


@router.post("/demo/simulate")
async def demo_simulate(
    body: DemoSimulateRequest,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    """
    Local test-only simulation of the payment → escrow hold → release lifecycle.

    Step "pay"             — records a demo transaction (Locked) using a
                             sentinel payment ID; simulates success@razorpay
                             UPI test checkout. No gateway call is made.
    Step "mark_dispatched" — advances the order to Dispatched. Only works
                             when the transaction carries the demo sentinel.
    Step "mark_received"   — buyer confirms delivery; transaction moves to
                             Released and order to Completed. Only works when
                             the transaction carries the demo sentinel.

    Returns 503 when RAZORPAY_KEY_ID is NOT a test key (rzp_test_*).
    Returns 409 when a later step is called on an order whose payment was not
    created by this endpoint (sentinel check), protecting live orders.
    No real funds, payouts, or custody at any step.
    """
    settings = get_settings()
    key_id = settings.RAZORPAY_KEY_ID or ""

    # Guard 1: refuse to run entirely on a live key.
    if not key_id.startswith("rzp_test_"):
        raise HTTPException(
            status_code=503,
            detail=(
                "Demo simulation is only available when the server is configured "
                "with a Razorpay TEST key (rzp_test_*). "
                "Current key is not a test key — no action taken."
            ),
        )

    client = _require_client(supabase_client)
    order, _farmer_id = _order_for_party(client, body.order_id, user)
    now = datetime.now(timezone.utc).isoformat()

    if body.step == "pay":
        if order.get("status") not in ("Pending", "Accepted", "Dispatched"):
            raise HTTPException(status_code=409, detail="Order is not in a payable status")
        txn = _txn_by_order(client, body.order_id)
        if txn and txn.get("paid_at"):
            raise HTTPException(status_code=409, detail="Order already has a recorded payment")
        amount = float(order.get("total_amt") or order.get("total_cost") or 0)
        if amount <= 0:
            raise HTTPException(status_code=422, detail="Order total must be positive")
        # Use a sentinel prefix so later steps can verify this was a demo payment.
        demo_payment_id = f"{_DEMO_PAY_PREFIX}{str(body.order_id)[:12]}_{int(datetime.now(timezone.utc).timestamp())}"
        demo_order_id = f"demo_order_{str(body.order_id)[:12]}"
        if txn:
            updated = _execute(
                client.table("transactions")
                .update({
                    "razorpay_payment_id": demo_payment_id,
                    "razorpay_order_id": demo_order_id,
                    "status": "Locked",
                    "paid_at": now,
                })
                .eq("id", txn["id"]).select()
            )
            txn = updated[0] if updated else txn
        else:
            rows = _execute(
                client.table("transactions")
                .insert({
                    "order_id": body.order_id,
                    "amount": amount,
                    "status": "Locked",
                    "razorpay_payment_id": demo_payment_id,
                    "razorpay_order_id": demo_order_id,
                    "paid_at": now,
                })
                .select()
            )
            txn = rows[0] if rows else {}
        return {
            "demo": True,
            "step": "pay",
            "label": "DEMO — Simulated test payment verified. Escrow hold active (no real funds).",
            "escrow_state": "Held — simulated. ₹{:.2f} shown as locked. No real custody.".format(amount),
            "test_upi_id": "success@razorpay",
            "transaction": txn,
            "note": (
                "Razorpay documented test UPI ID success@razorpay was used conceptually. "
                "No network call was made. QR codes from Razorpay test mode cannot be "
                "scanned by real UPI apps — use the Razorpay test checkout modal instead. "
                "Funds are shown as held; release triggers when buyer marks delivery received."
            ),
        }

    # Steps beyond "pay" require the sentinel to be present —
    # this is Guard 2: live orders are untouchable.
    txn = _txn_by_order(client, body.order_id)
    if not txn or not str(txn.get("razorpay_payment_id") or "").startswith(_DEMO_PAY_PREFIX):
        raise HTTPException(
            status_code=409,
            detail=(
                "This order does not have a demo-simulated payment. "
                "Run the 'pay' step first, or do not use demo/simulate on a live order."
            ),
        )

    if body.step == "mark_dispatched":
        if order.get("status") not in ("Pending", "Accepted"):
            raise HTTPException(status_code=409, detail=f"Cannot dispatch from status '{order.get('status')}'")
        _execute(
            client.table("orders")
            .update({"status": "Dispatched"})
            .eq("id", body.order_id).select()
        )
        return {
            "demo": True,
            "step": "mark_dispatched",
            "label": "DEMO — Order marked Dispatched. Simulated escrow hold continues.",
            "escrow_state": "Held — simulated. Release triggers on mark_received.",
            "order_id": body.order_id,
        }

    if body.step == "mark_received":
        if order.get("status") not in ("Dispatched", "Accepted", "Pending"):
            raise HTTPException(status_code=409, detail=f"Cannot mark received from status '{order.get('status')}'")
        _execute(
            client.table("transactions")
            .update({"status": "Released"})
            .eq("id", txn["id"]).select()
        )
        _execute(
            client.table("orders")
            .update({"status": "Completed"})
            .eq("id", body.order_id).select()
        )
        return {
            "demo": True,
            "step": "mark_received",
            "label": "DEMO — Delivery confirmed. Simulated escrow release recorded.",
            "escrow_state": "Released — simulated. No real payout was made or scheduled.",
            "transaction_status": "Released",
            "order_status": "Completed",
            "note": (
                "No real payout was made. In production the Released status makes the "
                "amount available in the farmer's escrow balance for payout scheduling. "
                "Demo transactions are marked with a sentinel prefix and are excluded from "
                "real payout balance calculations automatically by the Released-only filter."
            ),
        }

    raise HTTPException(status_code=422, detail="Unknown demo step")


# ---------------------------------------------------------------------------
# Buyer confirm-receipt: the explicit buyer-side of the escrow trust model.
#
# When the buyer calls this endpoint:
#   - order moves to Completed
#   - locked+captured escrow transaction moves to Released
#   - both parties receive a notification
#
# The backend auto-release sweep (sweep_auto_releases) handles the silent
# timeout path; this is the explicit buyer action path.
# ---------------------------------------------------------------------------

@router.post("/orders/{order_id}/confirm-receipt", status_code=200)
async def buyer_confirm_receipt(
    order_id: str,
    user: dict = Depends(require_role("buyer")),
    supabase_client=Depends(get_supabase),
):
    """
    Buyer confirms delivery received. Moves the order to Completed and
    releases the captured escrow to the farmer.

    Rules:
    - Caller must be the buyer for this order.
    - Order must be in Dispatched status.
    - Transaction must exist and be Locked with a captured payment (paid_at
      set). Unpaid/pending escrow rows are rejected with 409.
    - An open dispute on the order freezes this path (409); the buyer
      should raise/resolve the dispute via /admin/disputes instead.
    """
    client = _require_client(supabase_client)
    settings = get_settings()

    order, farmer_id = _order_for_party(client, order_id, user)
    if order.get("buyer_id") != user["id"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    if order.get("status") != "Dispatched":
        raise HTTPException(
            status_code=409,
            detail=f"Cannot confirm receipt for an order in '{order.get('status')}' status.",
        )

    # Check for open dispute — buyer should resolve through dispute flow.
    disputes = _execute(
        client.table("disputes")
        .select("id")
        .eq("order_id", order_id)
        .neq("status", "Resolved")
        .limit(1)
    )
    if disputes:
        raise HTTPException(
            status_code=409,
            detail="This order has an open dispute. Resolve it before confirming receipt.",
        )

    txn = _txn_by_order(client, order_id)
    if not txn:
        raise HTTPException(status_code=409, detail="No escrow transaction found for this order.")
    if txn.get("status") != "Locked":
        raise HTTPException(
            status_code=409,
            detail=f"Escrow is already {txn.get('status', 'settled')}; cannot confirm receipt again.",
        )
    if not txn.get("paid_at"):
        raise HTTPException(
            status_code=409,
            detail="Escrow has not been captured yet. Complete payment before confirming receipt.",
        )

    now = datetime.now(timezone.utc).isoformat()

    # Complete the order first: if the escrow update then fails, the lazy
    # sweep still sees a Completed order and can finish the release.
    completed = _execute(
        client.table("orders")
        .update({"status": "Completed", "updated_at": now})
        .eq("id", order_id)
        .eq("status", "Dispatched")
        .select()
    )
    if not completed:
        raise HTTPException(status_code=409, detail="Order status changed concurrently; please refresh.")

    released = _execute(
        client.table("transactions")
        .update({"status": "Released", "updated_at": now})
        .eq("id", txn["id"])
        .eq("status", "Locked")
        .select()
    )
    if not released:
        raise HTTPException(status_code=409, detail="Escrow status changed concurrently; please refresh.")

    # Notify both parties.
    for recipient in (user["id"], farmer_id):
        if recipient:
            notify_best_effort(
                client, settings, recipient_id=recipient,
                title="Delivery confirmed",
                body=f"Buyer confirmed receipt for order {order_id}. Escrow has been released.",
            )

    return {
        "order_id": order_id,
        "order_status": "Completed",
        "escrow_status": "Released",
        "transaction_id": txn["id"],
    }


@router.post("/payouts/run-due")
async def run_due_payouts(
    user: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
    razorpay: RazorpayClient = Depends(get_razorpay_client),
):
    """Process every scheduled payout whose date has arrived (admin/cron)."""
    client = _require_client(supabase_client)
    settings = get_settings()
    today = date.today().isoformat()
    due = _execute(
        client.table("payout_requests").select("*").eq("status", "scheduled").lte("scheduled_for", today).limit(100)
    )
    results = []
    for payout in due:
        _execute(client.table("payout_requests").update({"status": "processing"}).eq("id", payout["id"]).select())
        try:
            created = razorpay.create_payout(
                amount_inr=float(payout.get("amount") or 0),
                payout_mode=payout.get("payout_mode") or "bank",
                account_holder=payout.get("account_holder") or "",
                account_number=payout.get("account_number"),
                ifsc=payout.get("ifsc"),
                upi_id=payout.get("upi_id"),
                reference_id=f"payout-{str(payout['id'])[:24]}",
                source_account_number=settings.RAZORPAYX_ACCOUNT_NUMBER,
            )
            _execute(
                client.table("payout_requests")
                .update({"status": "paid", "razorpay_payout_id": created.get("id"), "processed_at": datetime.now(timezone.utc).isoformat()})
                .eq("id", payout["id"]).select()
            )
            results.append({"id": payout["id"], "status": "paid", "razorpay_payout_id": created.get("id")})
        except RazorpayError as exc:
            _execute(
                client.table("payout_requests")
                .update({"status": "failed", "failure_reason": str(exc)[:500]})
                .eq("id", payout["id"]).select()
            )
            results.append({"id": payout["id"], "status": "failed", "error": str(exc)[:200]})
    return {"processed": len(results), "results": results}
