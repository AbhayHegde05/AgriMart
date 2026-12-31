# AgriMart Backend - Internal credit scoring
# Deterministic score (300-900) from marketplace history only: trust score,
# completed/cancelled/disputed orders & bookings, volume, account age, KYC
# verification and failed/refunded payments. No external bureau is queried;
# the output is an internal underwriting signal, not a regulated score.
import math
from typing import Any, Dict, List

GRADE_LIMIT_CAPS_INR = {"A": 500_000, "B": 250_000, "C": 100_000, "D": 25_000, "E": 0, "THIN": 10_000}


def _num(value, default=0.0) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return default


def grade_for_score(score: int) -> str:
    if score >= 750:
        return "A"
    if score >= 650:
        return "B"
    if score >= 550:
        return "C"
    if score >= 450:
        return "D"
    return "E"


def credit_limit_inr(grade: str, *, volume_inr: float, is_verified: bool) -> float:
    if grade == "THIN" and not is_verified:
        return 0
    cap = GRADE_LIMIT_CAPS_INR.get(grade, 0)
    volume_based = _num(volume_inr) * 0.10
    limit = min(cap, max(0.0, volume_based)) if volume_based else cap * 0.25
    if grade == "THIN":
        limit = min(cap, limit)
    rounded = int(limit // 1000 * 1000)
    return float(min(rounded, cap))


def compute_credit_score(signals: Dict[str, Any]) -> Dict[str, Any]:
    trust = max(0.0, min(100.0, _num(signals.get("trust_score"), 50.0)))
    completed = max(0, int(_num(signals.get("completed_orders"))))
    cancelled = max(0, int(_num(signals.get("cancelled_orders"))))
    disputed = max(0, int(_num(signals.get("disputed_orders"))))
    volume = max(0.0, _num(signals.get("total_volume_inr")))
    age_days = max(0, int(_num(signals.get("account_age_days"))))
    failed_payments = max(0, int(_num(signals.get("failed_payments"))))
    verified = bool(signals.get("is_verified"))

    reasons: List[str] = []
    score = 300.0

    trust_points = round((trust - 50.0) * 1.6, 1)  # -80 .. +80
    score += trust_points
    if trust >= 70:
        reasons.append("STRONG_TRUST_HISTORY")
    elif trust < 35:
        reasons.append("LOW_TRUST_SCORE")

    completion_points = min(completed * 20, 180)
    score += completion_points
    if completed >= 5:
        reasons.append("ESTABLISHED_COMPLETION_HISTORY")

    volume_points = min(120.0, math.log10(volume + 1) * 20) if volume > 0 else 0.0
    score += volume_points
    if volume >= 100_000:
        reasons.append("SIGNIFICANT_TRADE_VOLUME")

    age_points = min(age_days / 365.0, 2.0) * 25
    score += age_points
    if age_days >= 365:
        reasons.append("ACCOUNT_OVER_ONE_YEAR")

    if verified:
        score += 40
        reasons.append("KYC_VERIFIED")

    cancellation_points = min(cancelled * 25, 150)
    score -= cancellation_points
    if cancelled:
        reasons.append("CANCELLED_ORDERS")

    dispute_points = min(disputed * 40, 200)
    score -= dispute_points
    if disputed:
        reasons.append("DISPUTED_ORDERS")

    failed_points = min(failed_payments * 30, 120)
    score -= failed_points
    if failed_payments:
        reasons.append("FAILED_PAYMENTS")

    total_events = completed + cancelled + disputed
    thin_file = total_events == 0 and volume == 0
    score_int = int(round(max(300.0, min(900.0, score))))
    if thin_file:
        score_int = min(score_int, 580)
        grade = "THIN"
        reasons.append("THIN_FILE")
    else:
        grade = grade_for_score(score_int)
    if not verified and not thin_file:
        reasons.append("KYC_NOT_VERIFIED")

    factors = {
        "trust_score": trust,
        "completed_orders": completed,
        "cancelled_orders": cancelled,
        "disputed_orders": disputed,
        "total_volume_inr": round(volume, 2),
        "account_age_days": age_days,
        "failed_payments": failed_payments,
        "is_verified": verified,
        "points": {
            "trust": trust_points,
            "completions": completion_points,
            "volume": round(volume_points, 1),
            "account_age": round(age_points, 1),
            "verified": 40 if verified else 0,
            "cancellations": -cancellation_points,
            "disputes": -dispute_points,
            "failed_payments": -failed_points,
        },
    }
    return {
        "score": score_int,
        "grade": grade,
        "credit_limit_inr": credit_limit_inr(grade, volume_inr=volume, is_verified=verified),
        "reason_codes": reasons,
        "factors": factors,
    }
