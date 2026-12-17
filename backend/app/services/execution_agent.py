# AgriMart Backend - Parallel Execution & Guardrail Agent (Agent 3)
# Runs fraud scoring + RLS-authenticated Supabase insert asynchronously in parallel with Agent 4 TTS
from dataclasses import dataclass, asdict
from typing import Any, Callable, Coroutine, Dict, Optional, Awaitable
import uuid

import httpx

from app.core.config import get_settings
from app.services.fraud_service import FraudService, FraudScore
from app.services.market_service import MarketService

settings = get_settings()


@dataclass
class ExecutionStatusEvent:
    """Real-time execution event emitted by Agent 3."""
    type: str = "execution_status"
    status: str = "creating"  # creating | created | flagged | market_rates | clarify | error
    listing_id: Optional[str] = None
    fraud_score: Optional[float] = None
    risk_level: Optional[str] = None
    reason_codes: Optional[list] = None
    listing: Optional[Dict[str, Any]] = None
    market_rates: Optional[list] = None
    message: Optional[str] = None
    rls_enforced: bool = True

    def to_dict(self) -> Dict[str, Any]:
        return {k: v for k, v in asdict(self).items() if v is not None}


class ExecutionAgent:
    """
    Agent 3: Parallel Execution & Guardrail Agent.
    - Scores listing via FraudService
    - Inserts into Supabase `produce_listings` using farmer's JWT (RLS enforced, never service key)
    - Supports APMC market rate lookups
    """

    def __init__(
        self,
        fraud_service: Optional[FraudService] = None,
        market_service: Optional[MarketService] = None,
        insert_fn: Optional[Callable[[Dict[str, Any], str], Awaitable[Dict[str, Any]]]] = None,
    ):
        self.fraud_service = fraud_service or FraudService(None)
        self.market_service = market_service or MarketService(None)
        self._custom_insert_fn = insert_fn

    async def execute_create_listing(
        self,
        payload: Dict[str, Any],
        farmer_id: str,
        farmer_jwt: str,
        emit: Optional[Callable[[Dict[str, Any]], Awaitable[None]]] = None,
    ) -> ExecutionStatusEvent:
        """
        Run fraud scoring and RLS-authenticated DB insertion.
        Emits intermediate 'creating' status and final 'created' / 'flagged' / 'error' status.
        """
        crop_type = payload["crop_type"]
        qty_avail = float(payload["quantity_kg"])
        price = float(payload["price_per_kg"])
        district = payload.get("district") or "Bangalore Urban"

        # 1. Fraud / anomaly scoring via existing FraudService
        fraud_result: FraudScore = await self.fraud_service.score_listing(
            {
                "farmer_id": farmer_id,
                "crop_type": crop_type,
                "qty_avail": qty_avail,
                "price": price,
                "district": district,
            }
        )

        if emit:
            await emit(
                ExecutionStatusEvent(
                    status="creating",
                    fraud_score=fraud_result.score,
                    risk_level=fraud_result.risk_level,
                    reason_codes=fraud_result.reason_codes,
                    message="Fraud guardrail checked; publishing to marketplace...",
                ).to_dict()
            )

        # Guardrail: block/flag HIGH-risk listings (>= 70) from automatic live activation
        if fraud_result.risk_level == "HIGH":
            flagged_event = ExecutionStatusEvent(
                status="flagged",
                fraud_score=fraud_result.score,
                risk_level=fraud_result.risk_level,
                reason_codes=fraud_result.reason_codes,
                listing={
                    "farmer_id": farmer_id,
                    "crop_type": crop_type,
                    "qty_avail": qty_avail,
                    "price": price,
                    "district": district,
                    "is_active": False,
                },
                message="Listing flagged for admin review due to high anomaly risk.",
            )
            if emit:
                await emit(flagged_event.to_dict())
            return flagged_event

        # 2. Insert into Supabase `produce_listings` using farmer's authenticated JWT (RLS enforced)
        row = {
            "farmer_id": farmer_id,
            "crop_type": crop_type,
            "qty_avail": qty_avail,
            "qty_reserved": 0,
            "price": price,
            "district": district,
            "ai_grade": "A",
            "is_active": True,
            "pooling_enabled": False,
        }

        try:
            inserted = await self._insert_listing_rls(row, farmer_jwt)
            listing_id = inserted.get("id") or f"lst_{uuid.uuid4().hex[:12]}"
            final_event = ExecutionStatusEvent(
                status="created",
                listing_id=str(listing_id),
                fraud_score=fraud_result.score,
                risk_level=fraud_result.risk_level,
                reason_codes=fraud_result.reason_codes,
                listing={**row, "id": str(listing_id)},
                message="Listing published live to AgriMart Marketplace!",
                rls_enforced=True,
            )
        except Exception as exc:
            final_event = ExecutionStatusEvent(
                status="error",
                fraud_score=fraud_result.score,
                risk_level=fraud_result.risk_level,
                reason_codes=fraud_result.reason_codes,
                listing=row,
                message=f"Database insert failed: {exc}",
                rls_enforced=True,
            )

        if emit:
            await emit(final_event.to_dict())
        return final_event

    async def _insert_listing_rls(self, row: Dict[str, Any], farmer_jwt: str) -> Dict[str, Any]:
        """
        Insert produce listing directly via Supabase PostgREST using the farmer's JWT
        and the public ANON key so Row-Level Security (`auth.uid() = farmer_id`) is strictly enforced.
        """
        if self._custom_insert_fn is not None:
            return await self._custom_insert_fn(row, farmer_jwt)

        if not farmer_jwt:
            raise PermissionError("Farmer JWT is required for RLS-enforced insert")

        if (
            not settings.SUPABASE_URL
            or not settings.SUPABASE_ANON_KEY
            or settings.SUPABASE_URL.startswith("https://your-project")
        ):
            raise RuntimeError("Supabase URL / ANON key not configured")

        url = f"{settings.SUPABASE_URL.rstrip('/')}/rest/v1/produce_listings"
        headers = {
            "apikey": settings.SUPABASE_ANON_KEY,
            "Authorization": f"Bearer {farmer_jwt}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, headers=headers, json=row)

        if resp.status_code not in (200, 201):
            raise RuntimeError(f"Supabase RLS insert rejected ({resp.status_code}): {resp.text}")

        data = resp.json()
        if isinstance(data, list) and data:
            return data[0]
        if isinstance(data, dict):
            return data
        return row

    async def execute_check_market_price(
        self,
        payload: Dict[str, Any],
        emit: Optional[Callable[[Dict[str, Any]], Awaitable[None]]] = None,
    ) -> ExecutionStatusEvent:
        """Query APMC benchmark rates via existing MarketService."""
        crop_type = payload.get("crop_type")
        district = payload.get("district") or "Bangalore Urban"

        rates = self.market_service.get_apmc_rates(district, crop_type)
        serialized = [r.model_dump() for r in rates]
        event = ExecutionStatusEvent(
            status="market_rates",
            market_rates=serialized,
            message=f"Fetched {len(serialized)} APMC rate(s) for {crop_type} in {district}.",
        )
        if emit:
            await emit(event.to_dict())
        return event


execution_agent = ExecutionAgent()
