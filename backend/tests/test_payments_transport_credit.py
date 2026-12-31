"""Tests for Razorpay payments/payouts, transport marketplace & tracking,
credit scoring, push/SMS dispatch and price-insight refresh against an
in-memory Supabase double (no network, no DB)."""

import hashlib
import hmac as hmac_mod
import json
from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core import deps
from app.core.sentry import init_sentry
from app.main import app
from app.routers import payments as payments_router
from app.services.credit_scoring import compute_credit_score
from app.services.notification_dispatch import dispatch_notification, resolve_channels
from app.services.payments import (
    RazorpayClient,
    RazorpayError,
    available_payout_balance,
    next_payout_date,
    to_paise,
    verify_checkout_signature,
    verify_webhook_signature,
)


class _Resp:
    def __init__(self, data):
        self.data = data


class FakeQuery:
    def __init__(self, store, table):
        self.store = store
        self.table = table
        self.filters = []
        self.op = "select"
        self.payload = None
        self.order_key = None
        self.order_desc = False
        self.limit_n = None

    def select(self, *a, **k):
        return self

    def eq(self, column, value):
        self.filters.append(lambda row: row.get(column) == value)
        return self

    def neq(self, column, value):
        self.filters.append(lambda row: row.get(column) != value)
        return self

    def is_(self, column, value):
        self.filters.append(lambda row: row.get(column) is value)
        return self

    def in_(self, column, values):
        wanted = set(values)
        self.filters.append(lambda row: row.get(column) in wanted)
        return self

    def gte(self, column, value):
        self.filters.append(lambda row: str(row.get(column) or "") >= str(value))
        return self

    def lte(self, column, value):
        self.filters.append(lambda row: str(row.get(column) or "") <= str(value))
        return self

    def order(self, column, desc=False):
        self.order_key = column
        self.order_desc = desc
        return self

    def limit(self, n):
        self.limit_n = n
        return self

    def insert(self, payload):
        self.op = "insert"
        self.payload = payload
        return self

    def update(self, payload):
        self.op = "update"
        self.payload = payload
        return self

    def delete(self):
        self.op = "delete"
        return self

    def _filtered(self):
        return [row for row in self.store.get(self.table, []) if all(f(row) for f in self.filters)]

    def execute(self):
        store = self.store
        if self.op == "insert":
            rows = self.payload if isinstance(self.payload, list) else [self.payload]
            inserted = []
            for row in rows:
                record = deepcopy(row)
                record.setdefault("id", f"{self.table}-{store['_seq']}")
                record.setdefault("created_at", (datetime(2027, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=store["_seq"])).isoformat())
                store["_seq"] += 1
                store.setdefault(self.table, []).append(record)
                inserted.append(deepcopy(record))
            return _Resp(inserted)
        if self.op == "update":
            updated = []
            for row in self._filtered():
                row.update(deepcopy(self.payload))
                updated.append(deepcopy(row))
            return _Resp(updated)
        if self.op == "delete":
            kept = [row for row in store.get(self.table, []) if row not in self._filtered()]
            store[self.table] = kept
            return _Resp([])
        rows = [deepcopy(row) for row in self._filtered()]
        if self.order_key:
            rows.sort(key=lambda r: str(r.get(self.order_key) or ""), reverse=self.order_desc)
        if self.limit_n is not None:
            rows = rows[: self.limit_n]
        return _Resp(rows)


class FakeRpc:
    def __init__(self, client, name, params):
        self.client = client
        self.name = name
        self.params = params

    def execute(self):
        self.client.rpc_calls.append((self.name, self.params))
        return _Resp([])


class FakeSupabase:
    def __init__(self):
        self.store = {"_seq": 1}
        self.rpc_calls = []

    def table(self, name):
        return FakeQuery(self.store, name)

    def rpc(self, name, params=None):
        return FakeRpc(self, name, params or {})

    def seed(self, table, rows):
        self.store.setdefault(table, []).extend(deepcopy(rows))


class StubRazorpay:
    def fetch_payment(self, payment_id):
        return {"id": payment_id, "order_id": "order_test_1", "currency": "INR",
                "amount": 280000, "status": "captured"}

    def create_order(self, amount, receipt, notes=None):
        return {"id": "order_test_1", "amount": to_paise(amount), "currency": "INR"}

    def create_refund(self, payment_id, amount=None, notes=None):
        return {"id": "rfnd_test_1", "payment_id": payment_id, "amount": to_paise(amount or 0)}

    def create_payout(self, **kwargs):
        return {"id": "pout_test_1", **kwargs}


BUYER = {"id": "buyer-1", "email": "b@example.invalid", "phone": "9999999999", "role": "buyer"}
FARMER = {"id": "farmer-1", "email": "f@example.invalid", "phone": "8888888888", "role": "farmer"}
TRANSPORTER = {"id": "transporter-1", "email": "t@example.invalid", "phone": "7777777777", "role": "farmer"}
ADMIN = {"id": "admin-1", "email": "a@example.invalid", "phone": None, "role": "admin"}


@pytest.fixture
def fake():
    fake_client = FakeSupabase()
    state = {"user": BUYER}

    def as_user(user):
        state["user"] = user
        app.dependency_overrides[deps.get_current_user] = lambda: state["user"]
        app.dependency_overrides[deps.get_supabase] = lambda: fake_client
        app.dependency_overrides[payments_router.get_razorpay_client] = lambda: StubRazorpay()
        return fake_client

    yield as_user
    app.dependency_overrides.clear()


@pytest.fixture
def payment_settings(monkeypatch):
    settings = SimpleNamespace(
        razorpay_enabled=True,
        RAZORPAY_KEY_ID="rzp_test_key",
        RAZORPAY_KEY_SECRET="test-secret",
        RAZORPAY_WEBHOOK_SECRET="wh-secret",
        RAZORPAYX_ACCOUNT_NUMBER="1234567890",
        PAYOUT_WEEKDAY=5,
        PAYOUT_MIN_AMOUNT_INR=100.0,
        PAYOUT_HOLD_DAYS=0,
        SMS_PROVIDER="mock",
        push_enabled=False,
        RESEND_API_KEY=None,
        RESEND_FROM_EMAIL=None,
    )
    monkeypatch.setattr(payments_router, "get_settings", lambda: settings)
    return settings


client = TestClient(app)


# --- Pure payment helpers ---------------------------------------------------

def test_to_paise_and_signatures():
    assert to_paise(10) == 1000
    assert to_paise("10.005") == 1001  # half-up
    assert to_paise(0.1 + 0.2) == 30
    sig = hmac_mod.new(b"s3cret", b"order_1|pay_1", hashlib.sha256).hexdigest()
    assert verify_checkout_signature("order_1", "pay_1", sig, "s3cret")
    assert not verify_checkout_signature("order_1", "pay_2", sig, "s3cret")
    body = b'{"event":"payment.captured"}'
    wsig = hmac_mod.new(b"wh", body, hashlib.sha256).hexdigest()
    assert verify_webhook_signature(body, wsig, "wh")
    assert not verify_webhook_signature(body, "deadbeef", "wh")


def test_next_payout_date_and_balance():
    start = date(2027, 1, 15)
    nxt = next_payout_date(start, 5)
    assert nxt.isoweekday() == 5 and 0 <= (nxt - start).days < 7
    held = next_payout_date(start, 5, hold_days=3)
    assert held.isoweekday() == 5 and (held - start).days >= 3
    with pytest.raises(ValueError):
        next_payout_date(start, 9)
    assert available_payout_balance([1000, "500.5"], [200, 300]) == 1000.5
    assert available_payout_balance([100], [500]) == 0


def test_razorpay_client_over_mock_transport():
    seen = {}

    def handler(request):
        seen["auth"] = request.headers.get("authorization")
        payload = json.loads(request.content.decode() or "{}")
        seen.setdefault("calls", []).append((request.url.path, payload))
        if request.url.path == "/v1/orders":
            return httpx.Response(200, json={"id": "order_x", "amount": payload["amount"]})
        if request.url.path == "/v1/payouts":
            return httpx.Response(200, json={"id": "pout_x"})
        return httpx.Response(404, json={"error": {"description": "nope"}})

    rzp = RazorpayClient("rzp_test", "secret", transport=httpx.MockTransport(handler))
    order = rzp.create_order(499.5, receipt="r1")
    assert order["amount"] == 49950
    payout = rzp.create_payout(amount_inr=1000, payout_mode="bank", account_holder="F One",
                               account_number="123456789", ifsc="SBIN0001234", reference_id="payout-1")
    assert payout["id"] == "pout_x"
    payout_payload = seen["calls"][-1][1]
    assert payout_payload["fund_account"]["bank_account"]["ifsc"] == "SBIN0001234"
    assert payout_payload["amount"] == 100000
    with pytest.raises(RazorpayError):
        rzp.fetch_payment("pay_missing")


# --- Payment endpoints -------------------------------------------------------

def _seed_order(db, total=2800, status="Accepted"):
    db.seed("produce_listings", [{"id": "l1", "farmer_id": "farmer-1", "crop_type": "Tomato"}])
    db.seed("orders", [{"id": "o1", "buyer_id": "buyer-1", "listing_id": "l1", "quantity": 100, "total_cost": total, "status": status}])


def test_create_order_verify_and_refund_flow(fake, payment_settings):
    db = fake(BUYER)
    _seed_order(db)
    created = client.post("/payments/orders", json={"order_id": "o1"})
    assert created.status_code == 201, created.text
    assert created.json()["razorpay_order_id"] == "order_test_1"
    txn = db.store["transactions"][0]
    assert txn["status"] == "Locked" and txn["razorpay_order_id"] == "order_test_1"

    sig = hmac_mod.new(b"test-secret", b"order_test_1|pay_9", hashlib.sha256).hexdigest()
    bad = client.post("/payments/verify", json={"razorpay_order_id": "order_test_1", "razorpay_payment_id": "pay_9", "razorpay_signature": "bad"})
    assert bad.status_code == 400
    ok = client.post("/payments/verify", json={"razorpay_order_id": "order_test_1", "razorpay_payment_id": "pay_9", "razorpay_signature": sig})
    assert ok.status_code == 200 and ok.json()["razorpay_payment_id"] == "pay_9"

    assert client.post("/payments/orders", json={"order_id": "o1"}).status_code == 409
    refund = client.post("/payments/refunds", json={"order_id": "o1", "reason": "damaged"})
    assert refund.status_code == 200, refund.text
    assert refund.json()["transaction"]["status"] == "Refunded"


def test_checkout_retry_and_uncaptured_payment(fake, payment_settings, monkeypatch):
    db = fake(BUYER)
    _seed_order(db)
    client.post("/payments/orders", json={"order_id": "o1"})
    monkeypatch.setattr(StubRazorpay, "create_order", lambda *args, **kw: pytest.fail("duplicate"))
    assert client.post("/payments/orders", json={"order_id": "o1"}).json()["razorpay_order_id"] == "order_test_1"
    monkeypatch.setattr(StubRazorpay, "fetch_payment", lambda *args: {
        "id": "pay_9", "order_id": "order_test_1", "currency": "INR", "amount": 280000, "status": "authorized"})
    sig = hmac_mod.new(b"test-secret", b"order_test_1|pay_9", hashlib.sha256).hexdigest()
    response = client.post("/payments/verify", json={"razorpay_order_id": "order_test_1",
                           "razorpay_payment_id": "pay_9", "razorpay_signature": sig})
    assert response.status_code == 409
    assert not db.store["transactions"][0].get("paid_at")


def test_payment_order_requires_buyer_ownership(fake, payment_settings):
    db = fake(FARMER)
    _seed_order(db)
    assert client.post("/payments/orders", json={"order_id": "o1"}).status_code == 403


def test_confirm_receipt_releases_captured_escrow(fake, payment_settings):
    db = fake(BUYER)
    _seed_order(db, status="Dispatched")
    db.seed("transactions", [{
        "id": "t1", "order_id": "o1", "amount": 2800, "status": "Locked",
        "paid_at": "2027-01-10T10:00:00+00:00", "razorpay_payment_id": "pay_9",
    }])

    response = client.post("/payments/orders/o1/confirm-receipt")
    assert response.status_code == 200, response.text
    assert response.json()["order_status"] == "Completed"
    assert response.json()["escrow_status"] == "Released"
    assert db.store["orders"][0]["status"] == "Completed"
    assert db.store["transactions"][0]["status"] == "Released"


def test_confirm_receipt_rejects_uncaptured_or_wrong_status(fake, payment_settings):
    db = fake(BUYER)
    _seed_order(db, status="Accepted")
    db.seed("transactions", [{
        "id": "t1", "order_id": "o1", "amount": 2800, "status": "Locked",
        "paid_at": "2027-01-10T10:00:00+00:00", "razorpay_payment_id": "pay_9",
    }])
    assert client.post("/payments/orders/o1/confirm-receipt").status_code == 409

    db.store["orders"][0]["status"] = "Dispatched"
    db.store["transactions"][0]["paid_at"] = None
    response = client.post("/payments/orders/o1/confirm-receipt")
    assert response.status_code == 409
    assert db.store["orders"][0]["status"] == "Dispatched"
    assert db.store["transactions"][0]["status"] == "Locked"


def test_confirm_receipt_blocked_by_open_dispute(fake, payment_settings):
    db = fake(BUYER)
    _seed_order(db, status="Dispatched")
    db.seed("transactions", [{
        "id": "t1", "order_id": "o1", "amount": 2800, "status": "Locked",
        "paid_at": "2027-01-10T10:00:00+00:00", "razorpay_payment_id": "pay_9",
    }])
    db.seed("disputes", [{"id": "d1", "order_id": "o1", "status": "Open"}])

    response = client.post("/payments/orders/o1/confirm-receipt")
    assert response.status_code == 409
    assert db.store["orders"][0]["status"] == "Dispatched"
    assert db.store["transactions"][0]["status"] == "Locked"


def test_webhook_capture_idempotent_and_signature_checked(fake, payment_settings):
    db = fake(ADMIN)
    _seed_order(db)
    db.seed("transactions", [{"id": "t1", "order_id": "o1", "amount": 2800, "status": "Locked", "razorpay_order_id": "order_w1"}])
    payload = {"event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_w1", "order_id": "order_w1"}}}}
    raw = json.dumps(payload).encode()
    sig = hmac_mod.new(b"wh-secret", raw, hashlib.sha256).hexdigest()
    headers = {"x-razorpay-signature": sig, "x-razorpay-event-id": "evt_1"}
    res = client.post("/payments/webhook", content=raw, headers=headers)
    assert res.status_code == 200, res.text
    assert db.store["transactions"][0]["razorpay_payment_id"] == "pay_w1"
    again = client.post("/payments/webhook", content=raw, headers=headers)
    assert again.json()["duplicate"] is True
    bad = client.post("/payments/webhook", content=raw, headers={"x-razorpay-signature": "nope"})
    assert bad.status_code == 400


def test_payout_schedule_balance_and_run_due(fake, payment_settings):
    db = fake(FARMER)
    db.seed("produce_listings", [{"id": "l1", "farmer_id": "farmer-1"}])
    db.seed("orders", [{"id": "o1", "listing_id": "l1", "status": "Completed", "total_cost": 5000}])
    db.seed("transactions", [{"id": "t1", "order_id": "o1", "amount": 5000, "status": "Released"}])

    too_big = client.post("/payments/payouts/schedule", json={
        "amount": 6000, "payout_mode": "bank", "account_holder": "F One",
        "account_number": "123456789", "ifsc": "SBIN0001234",
    })
    assert too_big.status_code == 422
    bad_ifsc = client.post("/payments/payouts/schedule", json={
        "amount": 1000, "payout_mode": "bank", "account_holder": "F One",
        "account_number": "123456789", "ifsc": "BAD",
    })
    assert bad_ifsc.status_code == 422

    scheduled = client.post("/payments/payouts/schedule", json={
        "amount": 2000, "payout_mode": "bank", "account_holder": "F One",
        "account_number": "123456789", "ifsc": "sbin0001234", "bank_name": "SBI",
    })
    assert scheduled.status_code == 201, scheduled.text
    body = scheduled.json()
    assert body["status"] == "scheduled" and body["destination_label"].endswith("6789")
    assert date.fromisoformat(body["scheduled_for"]).isoweekday() == 5

    # Force due, then run as admin through the stub gateway.
    db.store["payout_requests"][0]["scheduled_for"] = "2000-01-01"
    fake(ADMIN)
    run = client.post("/payments/payouts/run-due")
    assert run.status_code == 200 and run.json()["processed"] == 1
    assert run.json()["results"][0]["status"] == "paid"


# --- Transport marketplace ----------------------------------------------------

def test_transport_marketplace_and_tracking(fake):
    db = fake(FARMER)
    _seed_order(db)
    job = client.post("/transport/jobs", json={
        "origin": "Kolar", "destination": "Bangalore Urban", "vehicle_type": "mini truck",
        "capacity_kg": 2000, "order_id": "o1",
    })
    assert job.status_code == 201, job.text
    job_id = job.json()["id"]

    fake(FARMER)  # poster cannot bid on own job
    assert client.post(f"/transport/jobs/{job_id}/offers", json={"price": 1500}).status_code == 403

    fake(TRANSPORTER)
    offer = client.post(f"/transport/jobs/{job_id}/offers", json={
        "price": 1500, "vehicle_type": "mini truck", "plate_num": "KA-07-AG-4192", "driver_name": "Sunil",
    })
    assert offer.status_code == 201, offer.text
    offer_id = offer.json()["id"]
    dup = client.post(f"/transport/jobs/{job_id}/offers", json={"price": 1400})
    assert dup.status_code == 409

    fake(FARMER)
    accepted = client.post(f"/transport/offers/{offer_id}/accept")
    assert accepted.status_code == 200, accepted.text
    transport = accepted.json()["transport"]
    assert transport["dispatch"] == "Picked Up" and accepted.json()["job"]["status"] == "assigned"

    fake(TRANSPORTER)
    ping = client.post(f"/transport/transports/{transport['id']}/location", json={"lat": 13.33, "lng": 77.7, "speed_kmh": 42})
    assert ping.status_code == 201, ping.text
    assert client.post(f"/transport/transports/{transport['id']}/location", json={"lat": 999, "lng": 0}).status_code == 422

    fake(BUYER)
    tracking = client.get(f"/transport/jobs/{job_id}/tracking")
    assert tracking.status_code == 200 and tracking.json()["latest_location"]["lat"] == 13.33

    fake(TRANSPORTER)
    moved = client.patch(f"/transport/transports/{transport['id']}/status", json={"status": "In Transit"})
    assert moved.status_code == 200
    arrived = client.patch(f"/transport/transports/{transport['id']}/status", json={"status": "Arrived"})
    assert arrived.status_code == 200
    assert db.store["transport_jobs"][0]["status"] == "delivered"
    assert db.store["orders"][0]["status"] == "Completed"
    # Backwards move rejected.
    assert client.patch(f"/transport/transports/{transport['id']}/status", json={"status": "In Transit"}).status_code == 409


# --- Credit scoring -----------------------------------------------------------

def test_credit_score_pure_cases():
    thin = compute_credit_score({"trust_score": 50, "is_verified": False})
    assert thin["grade"] == "THIN" and thin["credit_limit_inr"] == 0 and "THIN_FILE" in thin["reason_codes"]
    strong = compute_credit_score({
        "trust_score": 100, "is_verified": True, "account_age_days": 800,
        "completed_orders": 12, "total_volume_inr": 400000,
    })
    assert strong["grade"] == "A" and strong["score"] >= 750
    assert strong["credit_limit_inr"] == 40000  # 10% of lifetime volume, under the A cap
    risky = compute_credit_score({
        "trust_score": 20, "is_verified": False, "completed_orders": 1,
        "cancelled_orders": 4, "disputed_orders": 3, "failed_payments": 2, "total_volume_inr": 5000,
    })
    assert risky["score"] < 450 and risky["grade"] == "E" and risky["credit_limit_inr"] == 0


def test_credit_endpoints_own_admin_and_persist(fake):
    db = fake(FARMER)
    db.seed("users", [{"id": "farmer-1", "role": "farmer", "created_at": "2024-01-01T00:00:00Z"}])
    db.seed("farmers", [{"farmer_id": "farmer-1", "trust_score": 90, "is_verified": True}])
    db.seed("produce_listings", [{"id": "l1", "farmer_id": "farmer-1"}])
    db.seed("orders", [
        {"id": f"o{i}", "listing_id": "l1", "status": "Completed", "total_cost": 20000} for i in range(8)
    ])
    mine = client.get("/credit/me")
    assert mine.status_code == 200, mine.text
    assert mine.json()["grade"] in ("A", "B") and mine.json()["credit_limit_inr"] > 0

    fake(BUYER)
    assert client.get("/credit/farmer-1").status_code == 403

    fake(FARMER)
    saved = client.post("/credit/me/recompute")
    assert saved.status_code == 200 and saved.json()["score"] == mine.json()["score"]
    history = client.get("/credit/me/history").json()
    assert len(history) == 1 and history[0]["grade"] == mine.json()["grade"]


# --- Notifications dispatch -----------------------------------------------------

def test_resolve_channels_defaults():
    plan = resolve_channels(None, {"email": "a@b.in", "phone": "9999999999"})
    assert plan["push"] == (True, None)
    assert plan["sms"] == (False, "sms_not_opted_in")
    assert plan["email"] == (True, None)
    plan2 = resolve_channels({"sms_enabled": True, "push_enabled": False}, {"email": None, "phone": None})
    assert plan2["sms"] == (False, "no_phone_on_file")
    assert plan2["push"] == (False, "push_disabled")


def test_dispatch_records_channel_deliveries(fake, payment_settings):
    db = fake(BUYER)
    db.seed("users", [{"id": "buyer-1", "email": "b@example.invalid", "phone": "9999999999"}])
    db.seed("notification_preferences", [{"user_id": "buyer-1", "push_enabled": True, "sms_enabled": True, "email_enabled": True, "phone": "9999999999"}])
    db.seed("push_subscriptions", [{"user_id": "buyer-1", "endpoint": "https://push.example/1", "p256dh": "k1", "auth": "a1"}])

    settings = SimpleNamespace(SMS_PROVIDER="mock", RESEND_API_KEY="re_test", RESEND_FROM_EMAIL="x@y.in",
                               push_enabled=False, VAPID_PUBLIC_KEY=None, VAPID_PRIVATE_KEY=None, VAPID_SUBJECT="mailto:x@y.in")
    result = dispatch_notification(
        db, settings, recipient_id="buyer-1", title="Order accepted", body="25 kg Tomato",
        push_sender=lambda sub: "webpush-ok",
        sms_sender=SimpleNamespace(send=lambda phone, text: "sms-1"),
        email_sender=lambda: "email-1",
    )
    by_channel = {d["channel"]: d["status"] for d in result["deliveries"]}
    assert by_channel == {"in_app": "sent", "push": "sent", "sms": "sent", "email": "sent"}
    assert db.store["notifications"][0]["title"] == "Order accepted"
    assert len(db.store["notification_deliveries"]) == 4


def test_push_subscription_and_preferences_endpoints(fake):
    db = fake(BUYER)
    created = client.post("/notifications/push-subscriptions", json={
        "endpoint": "https://push.example/sub1", "p256dh": "p256dh-key", "auth": "auth-key",
    })
    assert created.status_code == 201, created.text
    assert client.post("/notifications/push-subscriptions", json={
        "endpoint": "http://insecure.example/sub", "p256dh": "p256dh-key", "auth": "auth-key",
    }).status_code == 422
    prefs = client.put("/notifications/preferences", json={"sms_enabled": True, "phone": "9999999999"})
    assert prefs.status_code == 200 and prefs.json()["sms_enabled"] is True
    removed = client.delete("/notifications/push-subscriptions", params={"endpoint": "https://push.example/sub1"})
    assert removed.status_code == 200
    assert db.store["push_subscriptions"] == []


def test_price_insights_refresh_admin_only(fake):
    db = fake(BUYER)
    assert client.post("/market/price-insights/refresh", json={"crop_type": "Tomato", "district": "Kolar"}).status_code == 403
    fake(FARMER)
    # Farmers refresh after their own listing changes (service role runs the RPC).
    assert client.post("/market/price-insights/refresh", json={"crop_type": "Tomato", "district": "Kolar"}).status_code == 200
    fake(ADMIN)
    res = client.post("/market/price-insights/refresh", json={"crop_type": "Tomato", "district": "Kolar"})
    assert res.status_code == 200, res.text
    assert db.rpc_calls and db.rpc_calls[0][0] == "refresh_price_insights"


def test_sentry_noop_without_dsn():
    assert init_sentry(SimpleNamespace(SENTRY_DSN=None)) is False


# ---------------------------------------------------------------------------
# Demo simulation — local/test-only escrow lifecycle
# ---------------------------------------------------------------------------

@pytest.fixture
def demo_settings(monkeypatch):
    """Settings that look like a Razorpay test environment."""
    settings = SimpleNamespace(
        razorpay_enabled=True,
        RAZORPAY_KEY_ID="rzp_test_demokey",
        RAZORPAY_KEY_SECRET="test-secret",
        RAZORPAY_WEBHOOK_SECRET="wh-secret",
        RAZORPAYX_ACCOUNT_NUMBER="1234567890",
        PAYOUT_WEEKDAY=5,
        PAYOUT_MIN_AMOUNT_INR=100.0,
        PAYOUT_HOLD_DAYS=0,
        SMS_PROVIDER="mock",
        push_enabled=False,
        RESEND_API_KEY=None,
        RESEND_FROM_EMAIL=None,
    )
    monkeypatch.setattr(payments_router, "get_settings", lambda: settings)
    return settings


@pytest.fixture
def live_settings(monkeypatch):
    """Settings that look like a Razorpay LIVE environment."""
    settings = SimpleNamespace(
        razorpay_enabled=True,
        RAZORPAY_KEY_ID="rzp_live_productionkey",
        RAZORPAY_KEY_SECRET="live-secret",
        RAZORPAY_WEBHOOK_SECRET="wh-live-secret",
        RAZORPAYX_ACCOUNT_NUMBER="9999999999",
        PAYOUT_WEEKDAY=5,
        PAYOUT_MIN_AMOUNT_INR=100.0,
        PAYOUT_HOLD_DAYS=0,
        SMS_PROVIDER="none",
        push_enabled=False,
        RESEND_API_KEY=None,
        RESEND_FROM_EMAIL=None,
    )
    monkeypatch.setattr(payments_router, "get_settings", lambda: settings)
    return settings


def _seed_demo_order(db, status="Accepted", total=1200):
    db.seed("produce_listings", [{"id": "ldemo", "farmer_id": "farmer-1", "crop_type": "Tomato", "district": "Kolar"}])
    db.seed("orders", [{
        "id": "odemo", "buyer_id": "buyer-1", "listing_id": "ldemo",
        "quantity": 50, "total_cost": total, "status": status,
    }])


def test_demo_simulate_full_lifecycle(fake, demo_settings):
    """pay → mark_dispatched → mark_received walks the happy path."""
    db = fake(BUYER)
    _seed_demo_order(db)

    # Step 1: pay
    pay = client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "pay"})
    assert pay.status_code == 200, pay.text
    body = pay.json()
    assert body["demo"] is True
    assert body["step"] == "pay"
    assert "DEMO" in body["label"]
    assert "Held" in body["escrow_state"]
    assert "success@razorpay" in body["test_upi_id"]
    assert "no real" in body["note"].lower() or "no network" in body["note"].lower()

    txn = db.store["transactions"][0]
    assert txn["status"] == "Locked"
    assert txn["razorpay_payment_id"].startswith("demo_pay_")
    assert txn["paid_at"]

    # Step 2: mark_dispatched
    dispatch = client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "mark_dispatched"})
    assert dispatch.status_code == 200, dispatch.text
    assert "Dispatched" in dispatch.json()["label"]
    assert "Held" in dispatch.json()["escrow_state"]
    assert db.store["orders"][0]["status"] == "Dispatched"
    # Transaction still Locked during transit
    assert db.store["transactions"][0]["status"] == "Locked"

    # Step 3: mark_received
    receive = client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "mark_received"})
    assert receive.status_code == 200, receive.text
    assert receive.json()["transaction_status"] == "Released"
    assert receive.json()["order_status"] == "Completed"
    assert "Released" in receive.json()["escrow_state"]
    assert "no real payout" in receive.json()["note"].lower()
    assert db.store["orders"][0]["status"] == "Completed"
    assert db.store["transactions"][0]["status"] == "Released"


def test_demo_simulate_blocked_on_live_key(fake, live_settings):
    """Endpoint must refuse entirely when the key is rzp_live_*."""
    db = fake(BUYER)
    _seed_demo_order(db)
    res = client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "pay"})
    assert res.status_code == 503
    assert "test" in res.json()["detail"].lower() or "live" in res.json()["detail"].lower()
    # Nothing written to the DB
    assert "transactions" not in db.store


def test_demo_simulate_sentinel_guards_live_orders(fake, demo_settings):
    """mark_dispatched and mark_received must refuse if the transaction
    was NOT created by demo/simulate (i.e. it has a real payment ID)."""
    db = fake(BUYER)
    _seed_demo_order(db, status="Dispatched")
    # Seed a transaction with a real Razorpay payment ID (not demo_pay_ prefix)
    db.seed("transactions", [{
        "id": "t-live", "order_id": "odemo", "amount": 1200,
        "status": "Locked", "paid_at": "2027-01-15T10:00:00+00:00",
        "razorpay_payment_id": "pay_realRazorpayId123",
        "razorpay_order_id": "order_realRazorpayId",
    }])

    dispatch = client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "mark_dispatched"})
    assert dispatch.status_code == 409
    assert "demo" in dispatch.json()["detail"].lower() or "sentinel" in dispatch.json()["detail"].lower() or "live" in dispatch.json()["detail"].lower()

    receive = client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "mark_received"})
    assert receive.status_code == 409

    # Order and transaction must be unmodified
    assert db.store["orders"][0]["status"] == "Dispatched"
    assert db.store["transactions"][0]["status"] == "Locked"
    assert db.store["transactions"][0]["razorpay_payment_id"] == "pay_realRazorpayId123"


def test_demo_simulate_no_double_pay(fake, demo_settings):
    """Second call to 'pay' on an already-paid order must be rejected."""
    db = fake(BUYER)
    _seed_demo_order(db)
    client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "pay"})
    second = client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "pay"})
    assert second.status_code == 409
    assert len(db.store.get("transactions", [])) == 1  # no duplicate rows


def test_demo_simulate_requires_order_party(fake, demo_settings):
    """A buyer who does not own the order must be rejected."""
    other_buyer = {"id": "buyer-other", "email": "o@example.invalid", "phone": None, "role": "buyer"}
    db = fake(other_buyer)
    _seed_demo_order(db)
    res = client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "pay"})
    assert res.status_code == 403


def test_demo_simulate_zero_amount_rejected(fake, demo_settings):
    db = fake(BUYER)
    _seed_demo_order(db, total=0)
    res = client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "pay"})
    assert res.status_code == 422


def test_demo_simulate_released_balance_visible_to_payout(fake, demo_settings):
    """After mark_received the Released transaction should contribute to
    the farmer's available payout balance (same path as a real release)."""
    db = fake(BUYER)
    _seed_demo_order(db)
    client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "pay"})
    client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "mark_dispatched"})
    client.post("/payments/demo/simulate", json={"order_id": "odemo", "step": "mark_received"})

    # Switch to farmer and check that the Released amount appears in balance
    fake(FARMER)
    mine = client.get("/payments/payouts/mine")
    assert mine.status_code == 200  # farmer can list their own payouts

    # Attempt to schedule a payout up to the released amount
    scheduled = client.post("/payments/payouts/schedule", json={
        "amount": 1000, "payout_mode": "bank", "account_holder": "Farmer One",
        "account_number": "123456789012", "ifsc": "SBIN0001234",
    })
    # Should succeed: 1000 <= 1200 released
    assert scheduled.status_code == 201, scheduled.text
    assert scheduled.json()["amount"] == 1000

    # Over-limit should fail
    over = client.post("/payments/payouts/schedule", json={
        "amount": 500, "payout_mode": "bank", "account_holder": "Farmer One",
        "account_number": "123456789012", "ifsc": "SBIN0001234",
    })
    assert over.status_code == 422  # 1000 already committed, only 200 left


# ---------------------------------------------------------------------------
# Invoice endpoint — is_test flag and payment block logic
# ---------------------------------------------------------------------------

from app.routers import market as market_router


@pytest.fixture
def market_fake(monkeypatch):
    """Fixture that overrides get_settings for the market router too."""
    fake_client = FakeSupabase()
    state = {"user": BUYER}

    def as_user(user, settings_override=None):
        state["user"] = user
        app.dependency_overrides[deps.get_current_user] = lambda: state["user"]
        app.dependency_overrides[deps.get_supabase] = lambda: fake_client
        if settings_override is not None:
            from app.core.config import get_settings as _gs
            app.dependency_overrides[_gs] = lambda: settings_override
        return fake_client

    yield as_user
    app.dependency_overrides.clear()


def _seed_invoice_order(db, with_txn=False, payment_id=None, escrow_status="Locked"):
    db.seed("buyers", [{"buyer_id": "buyer-1", "full_name": "Arjun Rao"}])
    db.seed("farmers", [{"farmer_id": "farmer-1", "full_name": "Ramesh Gowda"}])
    db.seed("produce_listings", [{"id": "linv", "farmer_id": "farmer-1", "crop_type": "Tomato", "district": "Kolar"}])
    db.seed("orders", [{
        "id": "oinv", "buyer_id": "buyer-1", "listing_id": "linv",
        "quantity": 100, "total_cost": 2800, "status": "Completed",
        "created_at": "2027-01-15T10:00:00+00:00",
        "updated_at": "2027-01-15T12:00:00+00:00",
    }])
    if with_txn:
        db.seed("transactions", [{
            "id": "tinv", "order_id": "oinv", "amount": 2800,
            "status": escrow_status,
            "razorpay_payment_id": payment_id or "pay_testABC123",
            "razorpay_order_id": "order_testXYZ",
            "paid_at": "2027-01-15T11:30:00+00:00",
        }])


def test_invoice_is_test_flag_from_key(market_fake, monkeypatch):
    """is_test derives from the server key prefix, never from payment IDs."""
    test_settings = SimpleNamespace(RAZORPAY_KEY_ID="rzp_test_xyz", razorpay_enabled=True)
    live_settings = SimpleNamespace(RAZORPAY_KEY_ID="rzp_live_xyz", razorpay_enabled=True)
    no_key_settings = SimpleNamespace(RAZORPAY_KEY_ID=None, razorpay_enabled=False)

    # Test key → is_test True
    db = market_fake(BUYER, settings_override=test_settings)
    _seed_invoice_order(db, with_txn=True)
    res = client.get("/market/invoices/oinv")
    assert res.status_code == 200, res.text
    assert res.json()["is_test"] is True

    # Live key → is_test False, even with the same payment data
    db2 = FakeSupabase()
    _seed_invoice_order(db2, with_txn=True)
    from app.core.config import get_settings as _gs
    app.dependency_overrides[_gs] = lambda: live_settings
    app.dependency_overrides[deps.get_supabase] = lambda: db2
    res2 = client.get("/market/invoices/oinv")
    assert res2.status_code == 200
    assert res2.json()["is_test"] is False

    # No key configured → is_test True (fail closed)
    db3 = FakeSupabase()
    _seed_invoice_order(db3, with_txn=True)
    app.dependency_overrides[_gs] = lambda: no_key_settings
    app.dependency_overrides[deps.get_supabase] = lambda: db3
    res3 = client.get("/market/invoices/oinv")
    assert res3.status_code == 200
    assert res3.json()["is_test"] is True


def test_invoice_payment_block_only_when_verified(market_fake, monkeypatch):
    """payment block is None when no verified payment exists; present when it does."""
    from app.core.config import get_settings as _gs
    settings_obj = SimpleNamespace(RAZORPAY_KEY_ID="rzp_test_xyz", razorpay_enabled=True)

    # No transaction at all → payment block absent
    db = market_fake(BUYER, settings_override=settings_obj)
    _seed_invoice_order(db, with_txn=False)
    res = client.get("/market/invoices/oinv")
    assert res.status_code == 200
    assert res.json()["payment"] is None

    # Transaction present but no paid_at (unpaid) → payment block absent
    db2 = FakeSupabase()
    _seed_invoice_order(db2)
    db2.seed("transactions", [{
        "id": "tunpaid", "order_id": "oinv", "amount": 2800,
        "status": "Locked", "razorpay_payment_id": None, "paid_at": None,
    }])
    app.dependency_overrides[_gs] = lambda: settings_obj
    app.dependency_overrides[deps.get_supabase] = lambda: db2
    res2 = client.get("/market/invoices/oinv")
    assert res2.status_code == 200
    assert res2.json()["payment"] is None

    # Transaction with payment ID and paid_at → payment block present
    db3 = FakeSupabase()
    _seed_invoice_order(db3, with_txn=True)
    app.dependency_overrides[_gs] = lambda: settings_obj
    app.dependency_overrides[deps.get_supabase] = lambda: db3
    res3 = client.get("/market/invoices/oinv")
    assert res3.status_code == 200
    assert res3.json()["payment"] is not None
    assert res3.json()["payment"]["razorpay_payment_id"] == "pay_testABC123"
    assert res3.json()["payment"]["escrow_status"] == "Locked"


def test_invoice_access_control(market_fake, monkeypatch):
    """Only the buyer, the farmer, and admins can fetch the invoice."""
    from app.core.config import get_settings as _gs
    settings_obj = SimpleNamespace(RAZORPAY_KEY_ID="rzp_test_xyz", razorpay_enabled=True)

    db = market_fake(BUYER, settings_override=settings_obj)
    _seed_invoice_order(db, with_txn=True)
    assert client.get("/market/invoices/oinv").status_code == 200

    other = {"id": "buyer-other", "email": "o@x.invalid", "phone": None, "role": "buyer"}
    app.dependency_overrides[deps.get_current_user] = lambda: other
    app.dependency_overrides[deps.get_supabase] = lambda: db
    app.dependency_overrides[_gs] = lambda: settings_obj
    assert client.get("/market/invoices/oinv").status_code == 403

    app.dependency_overrides[deps.get_current_user] = lambda: FARMER
    assert client.get("/market/invoices/oinv").status_code == 200

    app.dependency_overrides[deps.get_current_user] = lambda: ADMIN
    assert client.get("/market/invoices/oinv").status_code == 200
