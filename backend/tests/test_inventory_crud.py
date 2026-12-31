"""Farmer inventory CRUD endpoints (/market/listings*). In-memory doubles."""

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
        self.order_spec = None
        self.limit_value = None
        self.mode = "select"
        self.payload = None

    def select(self, *a, **k):
        return self

    def eq(self, col, val):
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

    def delete(self):
        self.mode = "delete"
        return self

    def _matches(self, row):
        return all(row.get(c) == v for c, v in self.filters)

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
            row.setdefault("id", f"l{len(rows) + 1}")
            rows.append(row)
            return SimpleNamespace(data=[copy.deepcopy(row)], count=None)
        if self.mode == "update":
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self.payload)
                    updated.append(copy.deepcopy(row))
            return SimpleNamespace(data=updated, count=None)
        if self.mode == "delete":
            deleted = [copy.deepcopy(r) for r in rows if self._matches(r)]
            self.db[self.table_name] = [r for r in rows if not self._matches(r)]
            return SimpleNamespace(data=deleted, count=None)
        raise AssertionError(self.mode)


class FakeSupabase:
    def __init__(self, db):
        self.db = db

    def table(self, name):
        return Query(self.db, name)


def make_db():
    return {
        "farmers": [
            {"farmer_id": "u-f1", "district": "Kolar"},
            {"farmer_id": "u-f2", "district": "Mandya"},
        ],
        "produce_listings": [
            {"id": "l1", "farmer_id": "u-f1", "crop_type": "Tomato", "qty_avail": 100,
             "price": 25, "district": "Kolar", "is_active": True, "created_at": "2026-01-01T00:00:00Z"},
            {"id": "l2", "farmer_id": "u-f2", "crop_type": "Onion", "qty_avail": 50,
             "price": 30, "district": "Mandya", "is_active": True, "created_at": "2026-01-02T00:00:00Z"},
        ],
        "orders": [
            {"id": "o1", "listing_id": "l1", "farmer_id": "u-f1", "buyer_id": "u-b1", "status": "Completed"},
        ],
    }


@pytest.fixture
def farmer_db():
    db = make_db()
    app.dependency_overrides[get_supabase] = lambda: FakeSupabase(db)
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-f1", "email": "f@x.in", "phone": None, "role": "farmer"
    }
    yield db
    app.dependency_overrides.pop(get_supabase, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_create_listing_defaults_district(farmer_db):
    response = client.post("/market/listings", headers=HEADERS, json={
        "crop_type": "Onion", "qty_avail": 40, "price": 32,
    })
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["farmer_id"] == "u-f1"
    assert body["district"] == "Kolar"
    assert body["is_active"] is True


def test_mine_scoped_and_update_owner_only(farmer_db):
    mine = client.get("/market/listings/mine", headers=HEADERS).json()
    assert [row["id"] for row in mine] == ["l1"]

    updated = client.patch("/market/listings/l1", headers=HEADERS, json={"price": 28, "qty_avail": 80})
    assert updated.status_code == 200
    assert updated.json()["price"] == 28
    assert updated.json()["qty_avail"] == 80

    # another farmer's listing is invisible/untouchable
    assert client.patch("/market/listings/l2", headers=HEADERS, json={"price": 1}).status_code == 404
    assert client.request("DELETE", "/market/listings/l2", headers=HEADERS).status_code == 404

    # empty patch rejected
    assert client.patch("/market/listings/l1", headers=HEADERS, json={}).status_code == 422


def test_delete_soft_when_ordered_hard_otherwise(farmer_db):
    soft = client.request("DELETE", "/market/listings/l1", headers=HEADERS)
    assert soft.json() == {"deleted": True, "mode": "soft", "id": "l1"}
    assert farmer_db["produce_listings"][0]["is_active"] is False

    created = client.post("/market/listings", headers=HEADERS, json={
        "crop_type": "Rice", "qty_avail": 10, "price": 44, "district": "Kolar",
    }).json()
    hard = client.request("DELETE", f"/market/listings/{created['id']}", headers=HEADERS)
    assert hard.json()["mode"] == "hard"
    assert all(row["id"] != created["id"] for row in farmer_db["produce_listings"])


def test_buyer_cannot_manage_inventory(farmer_db):
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-b1", "email": "b@x.in", "phone": None, "role": "buyer"
    }
    assert client.get("/market/listings/mine", headers=HEADERS).status_code == 403
    assert client.post("/market/listings", headers=HEADERS, json={
        "crop_type": "Rice", "qty_avail": 10, "price": 44,
    }).status_code == 403
