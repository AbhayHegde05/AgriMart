"""Farmer credential submission (POST /kyc/farmer-credentials). In-memory doubles."""

import copy
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_current_user, get_supabase
from app.main import app
from app.routers.kyc import compute_scale

client = TestClient(app)
HEADERS = {"Authorization": "Bearer fixture-session"}

VALID = {
    "land_record_type": "pahani",
    "land_survey_number": "SY-104/2",
    "land_size_acres": 6,
    "identity_proof_type": "aadhaar",
    "identity_last4": "1234",
    "main_crop": "Tomato",
    "season": "kharif",
    "expected_quantity_kg": 8000,
    "harvest_month": 9,
    "mandi_licence_number": "LIC-77",
    "declaration": True,
}


class Query:
    def __init__(self, db, table):
        self.db = db
        self.table_name = table
        self.filters = []
        self.mode = "select"
        self.payload = None
        self.limit_value = None

    def select(self, *a, **k):
        return self

    def eq(self, col, val):
        self.filters.append((col, val))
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
        return all(row.get(col) == val for col, val in self.filters)

    def execute(self):
        rows = self.db.setdefault(self.table_name, [])
        if self.mode == "select":
            matched = [copy.deepcopy(r) for r in rows if self._matches(r)]
            if self.limit_value is not None:
                matched = matched[: self.limit_value]
            return SimpleNamespace(data=matched, count=None)
        if self.mode == "insert":
            row = {**copy.deepcopy(self.payload), "id": "kyc-1", "status": "pending"}
            rows.append(row)
            return SimpleNamespace(data=[copy.deepcopy(row)], count=None)
        if self.mode == "update":
            for row in rows:
                if self._matches(row):
                    row.update(self.payload)
            return SimpleNamespace(data=[], count=None)
        raise AssertionError(self.mode)


class FakeSupabase:
    def __init__(self, db):
        self.db = db

    def table(self, name):
        return Query(self.db, name)


@pytest.fixture
def farmer_db():
    db = {
        "kyc_documents": [],
        "farmers": [{"farmer_id": "u-f1", "land_size": None}],
    }
    app.dependency_overrides[get_supabase] = lambda: FakeSupabase(db)
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-f1", "email": "f@x.in", "phone": None, "role": "farmer"
    }
    yield db
    app.dependency_overrides.pop(get_supabase, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_compute_scale_tiers():
    assert compute_scale(6, 8000)[0] == "large"
    assert compute_scale(2, 500)[0] == "medium"
    assert compute_scale(0.5, 100)[0] == "small"
    assert compute_scale(4, 2000) == ("medium", 500.0)


def test_submit_farmer_credentials(farmer_db):
    response = client.post("/kyc/farmer-credentials", headers=HEADERS, json=VALID)
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["scale_tier"] == "large"
    assert data["yield_kg_per_acre"] == 1333.3
    assert "survey:SY-104/2" in data["reference"]
    assert "tier:large" in data["reference"]
    assert farmer_db["kyc_documents"][0]["document_type"] == "farmer_credentials"
    # claimed acreage synced onto the farmer profile
    assert farmer_db["farmers"][0]["land_size"] == 6

    # second pending submission conflicts
    assert client.post("/kyc/farmer-credentials", headers=HEADERS, json=VALID).status_code == 409


def test_farmer_credentials_validation(farmer_db):
    bad = {**VALID, "declaration": False}
    assert client.post("/kyc/farmer-credentials", headers=HEADERS, json=bad).status_code == 422
    bad = {**VALID, "identity_last4": "12!4"}
    assert client.post("/kyc/farmer-credentials", headers=HEADERS, json=bad).status_code == 422
    bad = {**VALID, "land_size_acres": 0}
    assert client.post("/kyc/farmer-credentials", headers=HEADERS, json=bad).status_code == 422
    bad = {**VALID, "expected_quantity_kg": -5}
    assert client.post("/kyc/farmer-credentials", headers=HEADERS, json=bad).status_code == 422


def test_farmer_credentials_require_farmer(farmer_db):
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u-b1", "email": "b@x.in", "phone": None, "role": "buyer"
    }
    assert client.post("/kyc/farmer-credentials", headers=HEADERS, json=VALID).status_code == 403
    app.dependency_overrides.pop(get_current_user, None)
    assert client.post("/kyc/farmer-credentials", json=VALID).status_code == 401
