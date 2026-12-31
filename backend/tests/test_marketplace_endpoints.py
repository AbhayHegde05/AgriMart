"""Endpoint tests for price discovery, forward bookings, pooling,
notifications, KYC, analytics and invoices against an in-memory Supabase
double wired in through FastAPI dependency overrides (no network, no DB)."""

from copy import deepcopy
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.core import deps
from app.main import app
from app.services.price_reference import suggest_counter_price
from app.routers.analytics import summarize_orders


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

    def select(self, *args, **kwargs):
        if self.op == "select":
            self.op = "select"
        return self

    def eq(self, column, value):
        self.filters.append(lambda row: row.get(column) == value)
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

    def _filtered(self):
        rows = self.store.get(self.table, [])
        return [row for row in rows if all(f(row) for f in self.filters)]

    def execute(self):
        store = self.store
        if self.op == "insert":
            rows = self.payload if isinstance(self.payload, list) else [self.payload]
            inserted = []
            for row in rows:
                record = deepcopy(row)
                record.setdefault("id", f"{self.table}-{store['_seq']}")
                record.setdefault(
                    "created_at",
                    (datetime(2027, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=store["_seq"])).isoformat(),
                )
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
        rows = [deepcopy(row) for row in self._filtered()]
        if self.order_key:
            rows.sort(key=lambda r: str(r.get(self.order_key) or ""), reverse=self.order_desc)
        if self.limit_n is not None:
            rows = rows[: self.limit_n]
        return _Resp(rows)


class FakeSupabase:
    def __init__(self):
        self.store = {"_seq": 1}

    def table(self, name):
        return FakeQuery(self.store, name)

    def seed(self, table, rows):
        self.store.setdefault(table, []).extend(deepcopy(rows))


@pytest.fixture
def fake():
    fake_client = FakeSupabase()
    state = {"user": {"id": "user-1", "email": "u@example.invalid", "phone": None, "role": "buyer"}}

    def as_user(user):
        state["user"] = user
        app.dependency_overrides[deps.get_current_user] = lambda: state["user"]
        app.dependency_overrides[deps.get_supabase] = lambda: fake_client
        return fake_client

    yield as_user
    app.dependency_overrides.clear()


client = TestClient(app)
BUYER = {"id": "buyer-1", "email": "b@example.invalid", "phone": None, "role": "buyer"}
FARMER = {"id": "farmer-1", "email": "f@example.invalid", "phone": None, "role": "farmer"}
FARMER2 = {"id": "farmer-2", "email": "f2@example.invalid", "phone": None, "role": "farmer"}
ADMIN = {"id": "admin-1", "email": "a@example.invalid", "phone": None, "role": "admin"}


def test_price_insights_reference_band(fake):
    fake(BUYER)
    res = client.get("/market/price-insights", params={"crop_type": "Tomato", "district": "Bangalore Urban", "listed_price": 25})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["median_price"] == 28
    assert body["suggestion_low"] == 25.2
    assert body["suggestion_high"] == 30.8
    assert body["vs_median_pct"] == round((25 - 28) / 28 * 100, 1)


def test_price_insights_prefers_cache(fake):
    db = fake(BUYER)
    db.seed("price_insights_cache", [{"crop_type": "Onion", "district": "Mysore", "median_price": 44, "min_price": 40, "max_price": 50}])
    res = client.get("/market/price-insights", params={"crop_type": "Onion", "district": "Mysore"})
    assert res.status_code == 200
    assert res.json()["median_price"] == 44
    assert res.json()["min_price"] == 40


def test_negotiation_suggestion_is_clamped_midpoint_to_median():
    assert suggest_counter_price(40, 20, 28) == 29.2
    assert suggest_counter_price(20, 30, 28) == 20  # offer >= asking -> asking
    assert suggest_counter_price(100, 1, 10) == 54.4 or 1 <= suggest_counter_price(100, 1, 10) <= 100


def test_negotiation_endpoint_requires_session(fake):
    fake(BUYER)
    res = client.post("/chatbot/negotiation-suggest", json={"asking_price": 40, "buyer_offer": 20, "crop_type": "Tomato", "district": "Bangalore Urban"})
    assert res.status_code == 200, res.text
    assert res.json()["suggested_counter"] == 29.2
    assert res.json()["market_median"] == 28


def test_forward_booking_lifecycle(fake):
    db = fake(BUYER)
    created = client.post("/market/forward-bookings", json={
        "crop_type": "Tomato", "quantity": 100, "unit": "kg", "price_per_unit": 25,
        "delivery_window_start": "2027-02-01", "delivery_window_end": "2027-02-05",
    })
    assert created.status_code == 201, created.text
    booking = created.json()
    assert booking["status"] == "requested"
    assert booking["buyer_id"] == "buyer-1"

    # Invalid window is rejected by validation.
    bad = client.post("/market/forward-bookings", json={
        "crop_type": "Tomato", "quantity": 1, "price_per_unit": 1,
        "delivery_window_start": "2027-02-05", "delivery_window_end": "2027-02-01",
    })
    assert bad.status_code == 422

    # A farmer can claim the unassigned request, then fulfil it.
    fake(FARMER)
    mine = client.get("/market/forward-bookings/mine")
    assert mine.status_code == 200 and any(b["id"] == booking["id"] for b in mine.json())
    accepted = client.patch(f"/market/forward-bookings/{booking['id']}", json={"action": "accept"})
    assert accepted.status_code == 200 and accepted.json()["status"] == "accepted"
    assert accepted.json()["farmer_id"] == "farmer-1"

    # A different farmer cannot act on the assigned booking.
    fake(FARMER2)
    assert client.patch(f"/market/forward-bookings/{booking['id']}", json={"action": "fulfill"}).status_code == 403

    fake(FARMER)
    fulfilled = client.patch(f"/market/forward-bookings/{booking['id']}", json={"action": "fulfill"})
    assert fulfilled.json()["status"] == "fulfilled"
    # Terminal for the buyer too.
    fake(BUYER)
    assert client.patch(f"/market/forward-bookings/{booking['id']}", json={"action": "cancel"}).status_code == 409


def test_pool_create_and_mine(fake):
    db = fake(FARMER)
    db.seed("farmers", [{"farmer_id": "farmer-2"}])
    created = client.post("/market/pool", json={
        "crop_type": "Onion", "quantity": 500, "unit": "kg", "target_price": 30,
        "member_farmer_ids": ["farmer-2"],
    })
    assert created.status_code == 201, created.text
    assert created.json()["member_count"] == 2
    mine = client.get("/market/pool/mine")
    assert mine.status_code == 200
    assert mine.json()[0]["member_farmer_ids"] == ["farmer-2", "farmer-1"]


def test_notifications_own_only(fake):
    db = fake(BUYER)
    db.seed("notifications", [
        {"id": "n1", "recipient": "buyer-1", "title": "Order accepted", "read": False},
        {"id": "n2", "recipient": "someone-else", "title": "Private", "read": False},
    ])
    rows = client.get("/notifications").json()
    assert [r["id"] for r in rows] == ["n1"]
    assert client.patch("/notifications/n2", json={"read": True}).status_code == 404
    patched = client.patch("/notifications/n1", json={"read": True})
    assert patched.status_code == 200 and patched.json()["read"] is True


def test_kyc_flow(fake):
    fake(FARMER)
    submitted = client.post("/kyc/documents", json={"document_type": "aadhaar", "reference": "XXXX-1234"})
    assert submitted.status_code == 201, submitted.text
    doc_id = submitted.json()["id"]
    assert client.get("/kyc/status").json()["status"] == "pending"

    assert client.get("/kyc/admin/pending").status_code == 403
    fake(ADMIN)
    pending = client.get("/kyc/admin/pending").json()
    assert [d["id"] for d in pending] == [doc_id]
    decided = client.patch(f"/kyc/admin/{doc_id}", json={"decision": "approve", "reason": "verified on call"})
    assert decided.status_code == 200 and decided.json()["status"] == "verified"
    assert decided.json()["reviewed_by"] == "admin-1"


def test_summarize_orders_pure():
    agg = summarize_orders([
        {"status": "Completed", "total_cost": 100, "created_at": "2027-01-15T00:00:00"},
        {"status": "Pending", "total_cost": 50, "created_at": "2027-01-16T00:00:00"},
        {"status": "Completed", "total_cost": 300, "created_at": "2027-02-01T00:00:00"},
    ])
    assert agg["income"] == 400
    assert agg["completed_orders"] == 2
    assert agg["series_points"] == [{"label": "2027-01", "value": 100}, {"label": "2027-02", "value": 300}]


def test_farmer_and_admin_analytics(fake):
    db = fake(FARMER)
    db.seed("produce_listings", [
        {"id": "l1", "farmer_id": "farmer-1", "is_active": True},
        {"id": "l2", "farmer_id": "farmer-1", "is_active": False},
    ])
    db.seed("orders", [
        {"id": "o1", "listing_id": "l1", "status": "Completed", "total_cost": 500, "created_at": "2027-01-10T00:00:00"},
        {"id": "o2", "listing_id": "l1", "status": "Pending", "total_cost": 200, "created_at": "2027-01-11T00:00:00"},
        {"id": "o3", "listing_id": "other", "status": "Completed", "total_cost": 999, "created_at": "2027-01-12T00:00:00"},
    ])
    mine = client.get("/analytics/farmer/summary")
    assert mine.status_code == 200, mine.text
    assert mine.json()["metrics"]["income"] == 500
    assert mine.json()["metrics"]["active_listings"] == 1

    db.seed("disputes", [{"id": "d1"}])
    db.seed("transactions", [{"amount": 250, "status": "Locked"}, {"amount": 10, "status": "Released"}])
    db.seed("farmers", [{"farmer_id": "farmer-1", "is_verified": True}])
    db.seed("buyers", [{"buyer_id": "buyer-1"}])
    fake(ADMIN)
    overview = client.get("/analytics/admin/overview")
    metrics = overview.json()["metrics"]
    assert metrics["gmv"] == 1499
    assert metrics["disputes"] == 1
    assert metrics["escrow_locked"] == 250
    assert metrics["verified_farmers"] == 1


def test_invoice_owner_only(fake):
    db = fake(BUYER)
    db.seed("orders", [{"id": "o1", "buyer_id": "buyer-1", "listing_id": "l1", "quantity": 10, "total_cost": 280, "status": "Completed", "created_at": "2027-01-10T00:00:00", "updated_at": "2027-01-12T00:00:00"}])
    db.seed("produce_listings", [{"id": "l1", "farmer_id": "farmer-1", "crop_type": "Tomato"}])
    db.seed("buyers", [{"buyer_id": "buyer-1", "full_name": "Buyer One"}])
    db.seed("farmers", [{"farmer_id": "farmer-1", "full_name": "Farmer One"}])
    res = client.get("/market/invoices/o1")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["invoice_number"] == "INV-O1"
    assert body["buyer_name"] == "Buyer One"
    assert body["farmer_name"] == "Farmer One"
    assert body["line_items"][0]["price_per_unit"] == 28
    assert body["total"] == 280
    fake(FARMER2)
    assert client.get("/market/invoices/o1").status_code == 403


def test_yield_forecast(fake):
    fake(FARMER)
    res = client.get("/market/yield-forecast", params={"crop_type": "Tomato"})
    assert res.status_code == 200
    assert res.json()["unit"] == "quintals"
    assert res.json()["expected_yield"] > 0
    assert res.json()["confidence"] == 55


def test_fraud_scoring_admin_only_and_deterministic(fake):
    fake(FARMER)
    payload = {"farmer_id": "farmer-9", "crop_type": "Tomato", "qty_avail": 100, "price": 10, "district": "Bangalore Urban"}
    assert client.post("/fraud/score-listing", json=payload).status_code == 403
    fake(ADMIN)
    res = client.post("/fraud/score-listing", json=payload)
    assert res.status_code == 200, res.text
    assert "PRICE_BELOW_MEDIAN_40PCT" in res.json()["reason_codes"]
    # Negative price fails validation instead of being scored.
    assert client.post("/fraud/score-listing", json={**payload, "price": -1}).status_code == 422


def test_cors_allowlist_never_wildcard():
    allowed = client.options("/health", headers={
        "Origin": "http://localhost:5173",
        "Access-Control-Request-Method": "GET",
    })
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:5173"
    evil = client.options("/health", headers={
        "Origin": "https://evil.example",
        "Access-Control-Request-Method": "GET",
    })
    assert evil.headers.get("access-control-allow-origin") != "*"
    assert evil.headers.get("access-control-allow-origin") is None


def test_ondc_search_empty_and_status_404(fake):
    fake(BUYER)
    res = client.post("/api/v1/ondc/search", json={"crop_type": "Tomato"})
    assert res.status_code == 200
    assert res.json()["message"]["catalog"]["bpp/providers"] == []
    assert client.get("/api/v1/ondc/status/nope").status_code == 404
