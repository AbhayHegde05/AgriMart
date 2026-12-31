# AgriMart Backend - Escrow auto-release decision tests (pure, no DB)
from datetime import datetime, timedelta, timezone

from app.services.escrow_release import auto_release_due

NOW = datetime(2027, 1, 10, 12, 0, 0, tzinfo=timezone.utc)
WINDOW = 72.0


def _txn(**over):
    base = {"id": "t1", "order_id": "o1", "status": "Locked", "paid_at": "2027-01-09T00:00:00+00:00"}
    base.update(over)
    return base


def _order(**over):
    base = {
        "id": "o1", "status": "Dispatched",
        "dispatched_at": "2027-01-09T00:00:00+00:00",
        "updated_at": "2027-01-09T00:00:00+00:00",
        "created_at": "2027-01-08T00:00:00+00:00",
        "buyer_id": "b1", "farmer_id": "f1",
    }
    base.update(over)
    return base


def test_releases_when_order_completed_and_paid():
    assert auto_release_due(_order(status="Completed"), _txn(), False, NOW, WINDOW) is True


def test_holds_while_dispatched_inside_window():
    recent = (NOW - timedelta(hours=1)).isoformat()
    assert auto_release_due(_order(dispatched_at=recent, updated_at=recent), _txn(), False, NOW, WINDOW) is False


def test_releases_when_dispatched_past_window():
    old = (NOW - timedelta(hours=73)).isoformat()
    assert auto_release_due(_order(dispatched_at=old, updated_at=old), _txn(), False, NOW, WINDOW) is True


def test_never_releases_unpaid_transaction():
    assert auto_release_due(_order(status="Completed"), _txn(paid_at=None), False, NOW, WINDOW) is False


def test_never_releases_non_locked_transaction():
    assert auto_release_due(_order(status="Completed"), _txn(status="Released"), False, NOW, WINDOW) is False
    assert auto_release_due(_order(status="Completed"), _txn(status="Refunded"), False, NOW, WINDOW) is False


def test_open_dispute_freezes_escrow():
    assert auto_release_due(_order(status="Completed"), _txn(), True, NOW, WINDOW) is False
    old = (NOW - timedelta(days=30)).isoformat()
    assert auto_release_due(_order(dispatched_at=old, updated_at=old), _txn(), True, NOW, WINDOW) is False


def test_ignores_orders_not_in_flight():
    for status in ("Pending", "Accepted", "Cancelled", "Disputed"):
        assert auto_release_due(_order(status=status), _txn(), False, NOW, WINDOW) is False


def test_missing_order_or_txn_is_safe():
    assert auto_release_due(None, _txn(), False, NOW, WINDOW) is False
    assert auto_release_due(_order(), None, False, NOW, WINDOW) is False


def test_dispatched_without_timestamps_holds():
    order = _order(dispatched_at=None, updated_at=None, created_at=None)
    assert auto_release_due(order, _txn(), False, NOW, WINDOW) is False


def test_falls_back_to_updated_at_when_dispatched_at_missing():
    old = (NOW - timedelta(hours=100)).isoformat()
    order = _order(dispatched_at=None, updated_at=old)
    assert auto_release_due(order, _txn(), False, NOW, WINDOW) is True
