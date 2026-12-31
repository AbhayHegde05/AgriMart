"""Admin router boundary + behaviour. All DB/auth access is in-memory doubles."""

import copy
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_current_user, get_supabase
from app.main import app
from app.routers.admin import shape_escrow, summarize_overview

client = TestClient(app)
HEADERS = {"Authorization": "Bearer fixture-session"}


class Query:
    """Minimal fluent double for the supabase-py surface the admin router uses."""

    def __init__(self, db, table):
        self.db = db
        self.table_name = table
        self.filters = []
        self.order_spec = None
        self.limit_value = None
        self.count_requested = False
        self.mode = "select"
        self.payload = None

    def select(self, *args, **kwargs):
        if kwargs.get("count"):
            self.count_requested = True
        return self

    def eq(self, col, val):
        self.filters.append(("eq", col, val))
        return self

    def neq(self, col, val):
        self.filters.append(("neq", col, val))
        return self

    def in_(self, col, vals):
        self.filters.append(("in", col, list(vals)))
        return self

    def order(self, col, desc=False):
        self.order_spec = (col, desc)
        return self

    def limit(self, n):
        self.limit_value = n
        return self

    def update(self, payload):
        self.mode = "update"
        self.payload = payload
        return self

    def insert(self, payload):
        self.mode = "insert"
        self.payload = payload
        return self

    def upsert(self, payload, on_conflict=None):
        self.mode = "upsert"
        self.payload = payload
        return self

    def delete(self):
        self.mode = "delete"
        return self

    def _matches(self, row):
        for op, col, val in self.filters:
            actual = row.get(col)
            if op == "eq" and actual != val:
                return False
            if op == "neq" and actual == val:
                return False
            if op == "in" and actual not in val:
                return False
        return True

    def execute(self):
        rows = self.db.setdefault(self.table_name, [])
        if self.mode == "select":
            matched = [copy.deepcopy(r) for r in rows if self._matches(r)]
            count = len(matched) if self.count_requested else None
            if self.order_spec:
                col, desc = self.order_spec
                matched.sort(key=lambda r: str(r.get(col) or ""), reverse=desc)
            if self.limit_value is not None:
                matched = matched[: self.limit_value]
            return SimpleNamespace(data=matched, count=count)
        if self.mode == "update":
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self.payload)
                    updated.append(copy.deepcopy(row))
            return SimpleNamespace(data=updated, count=None)
        if self.mode == "insert":
            row = copy.deepcopy(self.payload)
            rows.append(row)
            return SimpleNamespace(data=[copy.deepcopy(row)], count=None)
        if self.mode == "upsert":
            key = "id"
            for idx, row in enumerate(rows):
                if row.get(key) == self.payload.get(key):
                    rows[idx] = copy.deepcopy(self.payload)
                    return SimpleNamespace(data=[copy.deepcopy(self.payload)], count=None)
            rows.append(copy.deepcopy(self.payload))
            return SimpleNamespace(data=[copy.deepcopy(self.payload)], count=None)
        if self.mode == "delete":
            self.db[self.table_name] = [r for r in rows if not self._matches(r)]
            return SimpleNamespace(data=[], count=None)
        raise AssertionError(self.mode)


class FakeSupabase:
    def __init__(self, db):
        self.db = db

    def table(self, name):
        return Query(self.db, name)

    def rpc(self, name, params):
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=None))


def seed_db():
    return {
        "users": [
            {"id": "u-admin", "email": "admin@x.in", "phone": None, "role": "admin", "created_at": "2026-01-01T00:00:00Z"},
            {"id": "u-f1", "email": "f1@x.in", "phone": None, "role": "farmer", "created_at": "2026-01-03T00:00:00Z"},
            {"id": "u-b1", "email": "b1@x.in", "phone": None, "role": "buyer", "created_at": "2026-01-02T00:00:00Z"},
        ],
        "farmers": [
            {"farmer_id": "u-f1", "full_name": "Farmer One", "district": "Kolar", "is_verified": False, "trust_score": 80, "created_at": "2026-01-03T00:00:00Z"},
        ],
        "buyers": [
            {"buyer_id": "u-b1", "full_name": "Buyer One", "address": "Mandya", "biz_name": "BuyerCo", "gstin": "29X", "is_verified": True, "trust_score": 70, "created_at": "2026-01-02T00:00:00Z"},
        ],
        "produce_listings": [
            {"id": "l1", "crop_type": "Tomato", "is_active": True, "district": "Kolar", "farmer_id": "u-f1"},
        ],
        "orders": [
            {"id": "o1", "status": "Pending", "total_amt": 1000, "listing_id": "l1", "farmer_id": "u-f1", "buyer_id": "u-b1", "qty": 10, "created_at": "2026-01-04T00:00:00Z"},
            {"id": "o2", "status": "Completed", "total_amt": 500, "listing_id": "l1", "farmer_id": "u-f1", "buyer_id": "u-b1", "qty": 5, "created_at": "2026-01-05T00:00:00Z"},
        ],
        "transactions": [
            {"id": "t1", "order_id": "o1", "amount": 1000, "status": "Locked", "created_at": "2026-01-04T00:00:00Z"},
        ],
        "disputes": [
            {"id": "d1", "order_id": "o1", "status": "Open", "reason": "damaged", "raised_by": "u-b1", "evidence_urls": ["ev.jpg"], "created_at": "2026-01-06T00:00:00Z"},
        ],
        "kyc_documents": [
            {"id": "k1", "status": "pending", "user_id": "u-f1"},
        ],
    }


@pytest.fixture
def admin_client():
    db = seed_db()
    app.dependency_overrides[get_supabase] = lambda: FakeSupabase(db)
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-admin", "email": "admin@x.in", "phone": None, "role": "admin"
    }
    yield db
    app.dependency_overrides.pop(get_supabase, None)
    app.dependency_overrides.pop(get_current_user, None)


@pytest.fixture
def buyer_client():
    db = seed_db()
    app.dependency_overrides[get_supabase] = lambda: FakeSupabase(db)
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-b1", "email": "b1@x.in", "phone": None, "role": "buyer"
    }
    yield db
    app.dependency_overrides.pop(get_supabase, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_admin_endpoints_require_admin(buyer_client):
    for path in ["/admin/overview", "/admin/users", "/admin/escrow", "/admin/disputes", "/admin/kiosks", "/admin/fraud-queue", "/admin/activity"]:
        assert client.get(path, headers=HEADERS).status_code == 403, path


def test_admin_endpoints_require_signin():
    app.dependency_overrides.pop(get_supabase, None)
    app.dependency_overrides.pop(get_current_user, None)
    assert client.get("/admin/overview").status_code == 401


def test_overview_summarizes(admin_client):
    response = client.get("/admin/overview", headers=HEADERS)
    assert response.status_code == 200
    data = response.json()
    assert data["total_users"] == 3
    assert data["farmers"] == {"total": 1, "verified": 0}
    assert data["buyers"] == {"total": 1, "verified": 1}
    assert data["orders"]["gmv"] == 1500
    assert data["orders"]["completed_gmv"] == 500
    assert data["escrow_locked"] == 1000
    assert data["kyc_pending"] == 1
    assert data["open_disputes"] == 1
    assert data["unverified_accounts"] == 1
    assert data["crop_distribution"] == [{"crop": "Tomato", "count": 1, "share": 100}]
    assert data["district_volume"] == [{"district": "Kolar", "gmv": 1500}]


def test_summarize_overview_is_pure():
    data = summarize_overview([], [], [], [], [], [], [], 0)
    assert data["total_users"] == 0
    assert data["crop_distribution"] == []


def test_shape_escrow_includes_dispatch_window():
    rows = shape_escrow(
        [{
            "id": "t1", "order_id": "o1", "amount": 100, "status": "Locked",
            "paid_at": "2027-01-01T00:00:00+00:00", "razorpay_payment_id": "pay_1",
        }],
        [{"id": "o1", "listing_id": "l1", "status": "Dispatched", "qty": 5,
          "dispatched_at": "2027-01-01T00:00:00+00:00"}],
        [{"id": "l1", "crop_type": "Tomato"}],
        window_hours=72,
    )
    assert rows[0]["dispatched_at"] == "2027-01-01T00:00:00+00:00"
    assert rows[0]["auto_release_at"] == "2027-01-04T00:00:00+00:00"


def test_users_exclude_admin_and_verify_toggles(admin_client):
    response = client.get("/admin/users", headers=HEADERS)
    assert response.status_code == 200
    users = response.json()
    assert [u["id"] for u in users] == ["u-f1", "u-b1"]
    assert users[0]["full_name"] == "Farmer One"
    assert users[0]["is_verified"] is False

    patched = client.patch("/admin/users/u-f1/verify", headers=HEADERS, json={"verified": True})
    assert patched.status_code == 200
    assert patched.json()["is_verified"] is True
    assert admin_client["farmers"][0]["is_verified"] is True

    assert client.patch("/admin/users/nope/verify", headers=HEADERS, json={"verified": True}).status_code == 404
    assert client.patch("/admin/users/u-admin/verify", headers=HEADERS, json={"verified": True}).status_code == 400


def test_unpaid_escrow_is_pending(admin_client):
    admin_client["transactions"][0].update(paid_at=None, razorpay_payment_id=None)
    assert client.get("/admin/escrow", headers=HEADERS).json()[0]["escrow_status"] == "Pending"
    assert client.post("/admin/escrow/t1/release", headers=HEADERS).status_code == 409


def test_escrow_release_and_refund(admin_client):
    listing = client.get("/admin/escrow", headers=HEADERS)
    assert listing.status_code == 200
    rows = listing.json()
    assert rows[0]["escrow_status"] == "Locked"
    assert rows[0]["crop_type"] == "Tomato"
    assert rows[0]["qty"] == 10

    released = client.post("/admin/escrow/t1/release", headers=HEADERS)
    assert released.status_code == 200
    assert released.json()["status"] == "Released"
    assert admin_client["orders"][0]["status"] == "Completed"
    # second settle attempt conflicts
    assert client.post("/admin/escrow/t1/refund", headers=HEADERS).status_code == 409


def test_dispute_resolve_settles_money(admin_client):
    disputes = client.get("/admin/disputes", headers=HEADERS).json()
    assert disputes[0]["amount"] == 1000
    assert disputes[0]["crop_type"] == "Tomato"
    assert disputes[0]["raised_by"] == "b1@x.in"

    resolved = client.post("/admin/disputes/d1/resolve", headers=HEADERS, json={"decision": "refund"})
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "Resolved"
    assert resolved.json()["resolution"] == "Refunded to Buyer"
    assert admin_client["transactions"][0]["status"] == "Refunded"
    assert admin_client["orders"][0]["status"] == "Cancelled"
    assert client.post("/admin/disputes/d1/resolve", headers=HEADERS, json={"decision": "release"}).status_code == 409


def test_fraud_queue_and_activity(admin_client):
    queue = client.get("/admin/fraud-queue", headers=HEADERS).json()
    assert queue[0]["risk_level"] in {"HIGH", "MEDIUM"}
    assert queue[0]["reason_codes"] == ["PENDING_KYC_AUDIT"]

    feed = client.get("/admin/activity", headers=HEADERS).json()
    kinds = [item["kind"] for item in feed]
    assert "dispute" in kinds and "order" in kinds and "user" in kinds
    assert feed[0]["kind"] == "dispute"  # newest first (2026-01-06)


def test_kiosks_memory_fallback_crud(admin_client):
    # seed_db has no kiosks table; FakeSupabase returns [] with source database
    # because the table exists as an empty list only if present. Absent table:
    # our fake creates it on demand, so insert a marker by removing the key:
    admin_client.pop("kiosks", None)

    class MemoryFake(FakeSupabase):
        def table(self, name):
            if name == "kiosks":
                raise RuntimeError("relation public.kiosks does not exist")
            return super().table(name)

    app.dependency_overrides[get_supabase] = lambda: MemoryFake(admin_client)
    try:
        listed = client.get("/admin/kiosks", headers=HEADERS)
        assert listed.status_code == 200
        body = listed.json()
        assert body["source"] == "memory"
        assert len(body["kiosks"]) == 3

        created = client.post(
            "/admin/kiosks",
            headers=HEADERS,
            json={"name": "New Hub", "district": "Kolar", "operator_name": "Ops", "is_active": True},
        )
        assert created.status_code == 201
        new_id = created.json()["id"]

        patched = client.patch(f"/admin/kiosks/{new_id}", headers=HEADERS, json={"is_active": False})
        assert patched.json()["is_active"] is False
        assert client.patch("/admin/kiosks/nope", headers=HEADERS, json={"is_active": False}).status_code == 404
    finally:
        app.dependency_overrides[get_supabase] = lambda: FakeSupabase(admin_client)
