# AgriMart Backend - Fraud Detection Service
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field
from datetime import datetime, timedelta, timezone


from app.services.price_reference import DISTRICT_MEDIANS, district_median_price


class FraudScore(BaseModel):
    score: float = Field(..., ge=0, le=100)
    risk_level: str
    reason_codes: List[str]
    details: Dict[str, Any]


class FraudService:
    """
    Fraud anomaly detection for listings and accounts.
    Checks: price anomalies, duplicate registrations, velocity checks.
    District medians live in app.services.price_reference (shared table).
    """

    # Kept as a class attribute so existing callers/tests keep working.
    DISTRICT_MEDIANS = DISTRICT_MEDIANS


    def __init__(self, supabase_client):
        self.supabase = supabase_client

    async def score_listing(self, listing_data: Dict[str, Any]) -> FraudScore:
        """
        Score a produce listing for anomalies.
        """
        reason_codes = []
        score = 0.0
        details = {}

        # 1. Price anomaly check (>40% below district median)
        district = listing_data.get("district", "")
        crop = listing_data.get("crop_type", "")
        price = listing_data.get("price", 0)

        median_price = district_median_price(district, crop)
        if median_price:
            deviation = (median_price - price) / median_price * 100
            details["price_deviation_pct"] = round(deviation, 1)
            details["district_median"] = median_price

            if deviation > 40:
                reason_codes.append("PRICE_BELOW_MEDIAN_40PCT")
                score += 35
            elif deviation > 25:
                reason_codes.append("PRICE_BELOW_MEDIAN_25PCT")
                score += 20

        # 2. Unusually high quantity for small farmer (mock check)
        qty = listing_data.get("qty_avail", 0)
        if qty > 10000:  # 10 tonnes
            reason_codes.append("UNUSUALLY_HIGH_QUANTITY")
            score += 15
            details["quantity_flag"] = "exceeds_typical_smallholder_volume"

        # 3. Duplicate listing check (same farmer, same crop, similar price in 24h)
        # In production: query database
        duplicate_check = await self._check_duplicate_listing(listing_data)
        if duplicate_check:
            reason_codes.append("POTENTIAL_DUPLICATE_LISTING")
            score += 25
            details["duplicate_listing_id"] = duplicate_check

        # 4. New account with high-value listing
        farmer_id = listing_data.get("farmer_id")
        if farmer_id:
            account_age = await self._get_account_age(farmer_id)
            if account_age is not None and account_age < 7 and price * qty > 50000:
                reason_codes.append("NEW_ACCOUNT_HIGH_VALUE")
                score += 20
                details["account_age_days"] = account_age

        risk_level = self._calculate_risk_level(score)

        return FraudScore(
            score=round(min(score, 100), 1),
            risk_level=risk_level,
            reason_codes=reason_codes,
            details=details
        )

    async def score_account(self, user_data: Dict[str, Any]) -> FraudScore:
        """
        Score a user account for fraud risk.
        """
        reason_codes = []
        score = 0.0
        details = {}

        # 1. Multiple accounts from same device/IP in 24h
        device_id = user_data.get("device_id")
        ip = user_data.get("ip_address")
        if device_id or ip:
            recent_count = await self._count_recent_registrations(device_id, ip)
            if recent_count >= 3:
                reason_codes.append("MULTIPLE_ACCOUNTS_24H")
                score += 40
                details["recent_registrations"] = recent_count

        # 2. Phone/email pattern anomalies
        phone = user_data.get("phone", "")
        if self._is_suspicious_phone_pattern(phone):
            reason_codes.append("SUSPICIOUS_PHONE_PATTERN")
            score += 15

        # 3. Incomplete profile for farmer/buyer role
        role = user_data.get("role", "")
        if role == "farmer":
            if not user_data.get("district") or not user_data.get("land_size"):
                reason_codes.append("INCOMPLETE_FARMER_PROFILE")
                score += 10
        elif role == "buyer":
            if not user_data.get("buyer_type") or not user_data.get("address"):
                reason_codes.append("INCOMPLETE_BUYER_PROFILE")
                score += 10

        # 4. Trust score anomaly (very low without history)
        trust_score = user_data.get("trust_score", 50)
        if trust_score < 20:
            reason_codes.append("LOW_TRUST_SCORE")
            score += 15

        risk_level = self._calculate_risk_level(score)

        return FraudScore(
            score=round(min(score, 100), 1),
            risk_level=risk_level,
            reason_codes=reason_codes,
            details=details
        )

    def _rows(self, query) -> List[Dict[str, Any]]:
        """Execute a Supabase query defensively; DB errors mean 'no signal'."""
        try:
            result = query.execute()
            data = getattr(result, "data", None)
            return list(data) if isinstance(data, list) else []
        except Exception:
            return []

    async def _check_duplicate_listing(self, listing_data: Dict) -> Optional[str]:
        """Same farmer + crop at a similar price within the last 24h."""
        if self.supabase is None or not hasattr(self.supabase, "table"):
            return None
        farmer_id = listing_data.get("farmer_id")
        crop = listing_data.get("crop_type", "")
        price = float(listing_data.get("price") or 0)
        if not farmer_id or not crop:
            return None
        since = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
        rows = self._rows(
            self.supabase.table("produce_listings")
            .select("id, price, created_at")
            .eq("farmer_id", farmer_id)
            .eq("crop_type", crop)
            .gte("created_at", since)
        )
        for row in rows:
            try:
                if abs(float(row.get("price") or 0) - price) <= max(5.0, price * 0.1):
                    return str(row.get("id"))
            except (TypeError, ValueError):
                continue
        return None

    async def _get_account_age(self, farmer_id: str) -> Optional[int]:
        """Account age in days from users.created_at, or None when unknown."""
        if self.supabase is None or not hasattr(self.supabase, "table"):
            return None
        rows = self._rows(
            self.supabase.table("users").select("created_at").eq("id", farmer_id).limit(1)
        )
        if not rows or not rows[0].get("created_at"):
            return None
        try:
            created = datetime.fromisoformat(str(rows[0]["created_at"]).replace("Z", "+00:00"))
        except ValueError:
            return None
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        return max(0, (datetime.now(timezone.utc) - created).days)

    async def _count_recent_registrations(self, device_id: str, ip: str) -> int:
        """Registrations sharing a device/IP in 24h.

        There is no device-fingerprint registry table in the current schema,
        so this returns 0 (no signal) instead of inventing a count. Add a
        `registrations` ledger keyed by device/IP and this becomes a lookup;
        until then the MULTIPLE_ACCOUNTS_24H check cannot fire from here.
        """
        return 0

    def _is_suspicious_phone_pattern(self, phone: str) -> bool:
        """Check for suspicious phone patterns"""
        if not phone:
            return False
        # Patterns: sequential digits, all same digit, known test numbers
        suspicious = ["1111111111", "1234567890", "9999999999", "0000000000"]
        return phone[-10:] in suspicious

    def _calculate_risk_level(self, score: float) -> str:
        if score >= 70:
            return "HIGH"
        elif score >= 40:
            return "MEDIUM"
        elif score >= 20:
            return "LOW"
        return "MINIMAL"