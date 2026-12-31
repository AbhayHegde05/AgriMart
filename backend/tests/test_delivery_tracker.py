"""Live delivery tracker endpoint (GET /transport/my-deliveries). In-memory doubles."""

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
        self.order_spec = None
        self.limit_value = None

    def select(self, *a, **k):
        return self

    def eq(self, col, val):
        self.filters.append((col, val))
        return self

    def in_(self, col, vals):
        self.in_filters.append((col, list(vals)))
        return self

    def order(self, col, desc=False):
        self.order_spec = (col, desc)
        return self

    def limit(self, n):
        self.limit_value = n
        return self

    def execute(self):
        rows = [r for r in self.db.get(self.table_name, [])
                if all(r.get(c) == v for c, v in self.filters)
                and all(r.get(c) in vals for c, vals in self.in_filters)]
        rows = [copy.deepcopy(r) for r in rows]
        if self.order_spec:
            col, desc = self.order_spec
            rows.sort(key=lambda r: str(r.get(col) or ""), reverse=desc)
        if self.limit_value is not None:
            rows = rows[: self.limit_value]
        return SimpleNamespace(data=rows, count=None)


class FakeSupabase:
    def __init__(self, db):
        self.db = db

    def table(self, name):
        return Query(self.db, name)


def seed():
    return {
        "orders": [
            {"id": "o1", "status": "Dispatched", "farmer_id": "u-f1", "buyer_id": "u-b1",
             "listing_id": "l1", "total_amt": 1200, "qty": 40, "created_at": "2026-01-05T00:00:00Z"},
            {"id": "o2", "status": "Completed", "farmer_id": "u-f1", "buyer_id": "u-b1",
             "listing_id": "l1", "total_amt": 500, "qty": 10, "created_at": "2026-01-04T00:00:00Z"},
            {"id": "o3", "status": "Dispatched", "farmer_id": "u-f2", "buyer_id": "u-b2",
             "listing_id": "l1", "total_amt": 700, "qty": 5, "created_at": "2026-01-06T00:00:00Z"},
        ],
        "produce_listings": [{"id": "l1", "crop_type": "Tomato", "district": "Kolar"}],
        "transports": [
            {"id": "t1", "order_id": "o1", "driver": "Driver One", "plate_num": "KA-01",
             "dispatch": "In Transit", "origin": "Kolar", "destination": "Bangalore",
             "current_lat": 13.05, "current_lng": 77.9, "last_location_at": "2026-01-05T10:00:00Z"},
        ],
        "transport_locations": [
            {"id": "p1", "transport_id": "t1", "lat": 13.05, "lng": 77.9,
             "recorded_at": "2026-01-05T10:00:00Z", "speed_kmh": 42},
        ],
    }


@pytest.fixture
def farmer_client():
    db = seed()
    app.dependency_overrides[get_supabase] = lambda: FakeSupabase(db)
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-f1", "email": "f@x.in", "phone": None, "role": "farmer"
    }
    yield db
    app.dependency_overrides.pop(get_supabase, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_my_deliveries_farmer_scoped(farmer_client):
    response = client.get("/transport/my-deliveries", headers=HEADERS)
    assert response.status_code == 200, response.text
    rows = response.json()
    assert [r["id"] for r in rows] == ["o1"]  # completed + other farmer's excluded
    assert rows[0]["crop_type"] == "Tomato"
    assert rows[0]["district"] == "Kolar"
    assert rows[0]["transport"]["dispatch"] == "In Transit"
    assert rows[0]["transport"]["latest_location"]["lat"] == 13.05
    assert rows[0]["transport"]["locations"][0]["speed_kmh"] == 42


def test_my_deliveries_buyer_and_admin_visibility(farmer_client):
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-b1", "email": "b@x.in", "phone": None, "role": "buyer"
    }
    rows = client.get("/transport/my-deliveries", headers=HEADERS).json()
    assert [r["id"] for r in rows] == ["o1"]

    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-admin", "email": "a@x.in", "phone": None, "role": "admin"
    }
    rows = client.get("/transport/my-deliveries", headers=HEADERS).json()
    assert {r["id"] for r in rows} == {"o1", "o3"}
    assert rows[[r["id"] for r in rows].index("o3")]["transport"] is None


def test_my_deliveries_requires_signin():
    app.dependency_overrides.pop(get_supabase, None)
    app.dependency_overrides.pop(get_current_user, None)
    assert client.get("/transport/my-deliveries").status_code == 401
