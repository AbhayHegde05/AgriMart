"""Price alerts, price trends, pool detail, forward-booking escrow mirror."""

import copy
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_current_user, get_supabase
from app.main import app

client = TestClient(app)
HEADERS = {"Authorization": "Bearer fixture-session"}


class Query:
    def __init__(self, db, table):
        self.db = db
        self.table_name = table
        self.filters = []
        self.in_filters = []
        self.gte_filters = []
        self.order_spec = None
        self.limit_value = None
        self.mode = "select"
        self.payload = None

    def select(self, *a, **k):
        return self

    def eq(self, col, val):
        self.filters.append((col, val))
        return self

    def in_(self, col, vals):
        self.in_filters.append((col, list(vals)))
        return self

    def gte(self, col, val):
        self.gte_filters.append((col, val))
        return self

    def is_(self, col, val):
        self.filters.append((col, val))
        return self

    def order(self, col, desc=False):
        self.order_spec = (col, desc)
        return self

    def limit(self, n):
        self.limit_value = n
        return self

    def insert(self, payload):
        self.mode = "insert"
        self.payload = payload
        return self

    def update(self, payload):
        self.mode = "update"
        self.payload = payload
        return self

    def _matches(self, row):
        return (
            all(row.get(c) == v for c, v in self.filters)
            and all(row.get(c) in vals for c, vals in self.in_filters)
            and all(str(row.get(c) or "") >= v for c, v in self.gte_filters)
        )

    def execute(self):
        rows = self.db.setdefault(self.table_name, [])
        if self.mode == "select":
            matched = [copy.deepcopy(r) for r in rows if self._matches(r)]
            if self.order_spec:
                col, desc = self.order_spec
                matched.sort(key=lambda r: str(r.get(col) or ""), reverse=desc)
            if self.limit_value is not None:
                matched = matched[: self.limit_value]
            return SimpleNamespace(data=matched, count=None)
        if self.mode == "insert":
            row = {**copy.deepcopy(self.payload)}
            row.setdefault("id", f"{self.table_name}-{len(rows) + 1}")
            rows.append(row)
            return SimpleNamespace(data=[copy.deepcopy(row)], count=None)
        if self.mode == "update":
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self.payload)
                    updated.append(copy.deepcopy(row))
            return SimpleNamespace(data=updated, count=None)
        raise AssertionError(self.mode)


class FakeSupabase:
    def __init__(self, db):
        self.db = db

    def table(self, name):
        return Query(self.db, name)


def make_db():
    return {
        "price_alerts": [],
        "price_insights_cache": [
            {"crop_type": "Tomato", "district": "Kolar", "median_price": 20},
        ],
        "produce_listings": [
            {"id": "l1", "crop_type": "Tomato", "district": "Kolar", "price": 22, "created_at": "2026-12-01T00:00:00Z"},
            {"id": "l2", "crop_type": "Tomato", "district": "Kolar", "price": 26, "created_at": "2026-12-08T00:00:00Z"},
            {"id": "l3", "crop_type": "Tomato", "district": "Kolar", "price": 30, "created_at": "2026-12-15T00:00:00Z"},
        ],
        "pooled_listings": [
            {"id": "pool1", "crop_type": "Onion", "quantity": 500, "unit": "kg",
             "target_price": 30, "status": "open", "created_by": "u-f1"},
        ],
        "pool_members": [
            {"pool_id": "pool1", "farmer_id": "u-f1", "committed_quantity": 200},
            {"pool_id": "pool1", "farmer_id": "u-f2", "committed_quantity": 150},
        ],
        "farmers": [
            {"farmer_id": "u-f1", "full_name": "Farmer One", "district": "Kolar"},
            {"farmer_id": "u-f2", "full_name": "Farmer Two", "district": "Mandya"},
        ],
        "forward_bookings": [
            {"id": "fb1", "buyer_id": "u-b1", "farmer_id": None, "crop_type": "Tomato",
             "quantity": 100, "unit": "kg", "price_per_unit": 20, "status": "requested",
             "created_at": "2026-01-01T00:00:00Z"},
        ],
        "forward_booking_escrow": [],
        "notifications": [],
        "notification_deliveries": [],
        "users": [
            {"id": "u-f1", "email": "f@x.in", "phone": None, "role": "farmer"},
            {"id": "u-b1", "email": "b@x.in", "phone": None, "role": "buyer"},
        ],
        "notification_preferences": [],
    }


@pytest.fixture
def buyer_db():
    db = make_db()
    app.dependency_overrides[get_supabase] = lambda: FakeSupabase(db)
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-b1", "email": "b@x.in", "phone": None, "role": "buyer"
    }
    yield db
    app.dependency_overrides.pop(get_supabase, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_price_alert_crud_and_check(buyer_db):
    created = client.post("/market/price-alerts", headers=HEADERS, json={
        "crop_type": "Tomato", "district": "Kolar", "target_price": 25,
    })
    assert created.status_code == 201, created.text
    alert_id = created.json()["id"]

    mine = client.get("/market/price-alerts/mine", headers=HEADERS).json()
    assert len(mine["alerts"]) == 1

    # median 20 <= target 25 -> triggers exactly once
    checked = client.post("/market/price-alerts/check", headers=HEADERS)
    assert checked.json()["triggered"] == [alert_id]
    again = client.post("/market/price-alerts/check", headers=HEADERS)
    assert again.json()["triggered"] == []
    assert buyer_db["notifications"], "expected an in-app notification row"

    deleted = client.delete(f"/market/price-alerts/{alert_id}", headers=HEADERS)
    assert deleted.status_code == 200
    remaining = client.get("/market/price-alerts/mine", headers=HEADERS).json()["alerts"]
    assert remaining[0]["is_active"] is False


def test_price_trends_from_listings(buyer_db):
    response = client.get("/market/price-trends?crop_type=Tomato&district=Kolar", headers=HEADERS)
    assert response.status_code == 200
    data = response.json()
    assert data["source"] == "listings"
    prices = [p["median_price"] for p in data["points"]]
    assert prices == [22.0, 26.0, 30.0]


def test_pool_detail_and_open(buyer_db):
    detail = client.get("/market/pool/pool1", headers=HEADERS)
    assert detail.status_code == 200, detail.text
    body = detail.json()
    assert body["member_count"] == 2
    assert body["total_committed_quantity"] == 350
    assert body["members"][0]["full_name"] == "Farmer One"
    assert client.get("/market/pool/nope", headers=HEADERS).status_code == 404

    open_pools = client.get("/market/pool/open", headers=HEADERS).json()
    assert [p["id"] for p in open_pools] == ["pool1"]


def test_forward_booking_accept_mirrors_escrow(buyer_db):
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-f1", "email": "f@x.in", "phone": None, "role": "farmer"
    }
    acted = client.patch("/market/forward-bookings/fb1", headers=HEADERS, json={"action": "accept"})
    assert acted.status_code == 200, acted.text
    assert acted.json()["status"] == "accepted"
    assert acted.json()["farmer_id"] == "u-f1"
    escrow = buyer_db["forward_booking_escrow"]
    assert escrow and escrow[0]["status"] == "Locked" and escrow[0]["amount"] == 2000
    assert buyer_db["notifications"], "buyer should be notified of acceptance"
