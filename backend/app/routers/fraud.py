# AgriMart Backend - Fraud Router
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from typing import Optional

from app.core.deps import get_supabase, require_role
from app.services.fraud_service import FraudService


router = APIRouter()


class ListingScoreRequest(BaseModel):
    farmer_id: str = Field(min_length=1, max_length=100)
    crop_type: str = Field(min_length=1, max_length=100)
    qty_avail: float = Field(ge=0, le=1_000_000)
    price: float = Field(gt=0, le=1_000_000)
    district: str = Field(min_length=1, max_length=100)


class AccountScoreRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=100)
    role: str = Field(pattern=r"^(farmer|buyer|admin)$")
    phone: Optional[str] = Field(default=None, max_length=20)
    district: Optional[str] = Field(default=None, max_length=100)
    land_size: Optional[float] = Field(default=None, ge=0)
    buyer_type: Optional[str] = Field(default=None, max_length=50)
    address: Optional[str] = Field(default=None, max_length=500)
    trust_score: float = Field(default=50.0, ge=0, le=100)
    # Accepted for backward compatibility but never trusted: the scoring IP is
    # taken from the actual request connection (see score_account below), and
    # there is no device registry yet, so device_id carries no signal.
    device_id: Optional[str] = Field(default=None, max_length=200)
    ip_address: Optional[str] = Field(default=None, max_length=100)


class FraudScoreResponse(BaseModel):
    score: float
    risk_level: str
    reason_codes: list
    details: dict


def get_fraud_service(supabase_client=Depends(get_supabase)) -> FraudService:
    return FraudService(supabase_client)


@router.post("/score-listing", response_model=FraudScoreResponse)
async def score_listing(
    request: ListingScoreRequest,
    _admin: dict = Depends(require_role("admin")),
    fraud_service: FraudService = Depends(get_fraud_service),
):
    """Score a produce listing for fraud/anomaly risk (admin only)."""
    try:
        result = await fraud_service.score_listing(request.model_dump())
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Scoring failed",
        ) from None
    return FraudScoreResponse(
        score=result.score,
        risk_level=result.risk_level,
        reason_codes=result.reason_codes,
        details=result.details,
    )


@router.post("/score-account", response_model=FraudScoreResponse)
async def score_account(
    request: AccountScoreRequest,
    http_request: Request,
    _admin: dict = Depends(require_role("admin")),
    fraud_service: FraudService = Depends(get_fraud_service),
):
    """Score a user account for fraud risk (admin only).

    The client IP used for scoring comes from the server-side connection,
    never from the request body.
    """
    user_data = request.model_dump()
    user_data["ip_address"] = http_request.client.host if http_request.client else None
    try:
        result = await fraud_service.score_account(user_data)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Scoring failed",
        ) from None
    return FraudScoreResponse(
        score=result.score,
        risk_level=result.risk_level,
        reason_codes=result.reason_codes,
        details=result.details,
    )


@router.get("/risk-levels")
async def get_risk_levels():
    """Return risk level definitions"""
    return {
        "levels": [
            {"level": "MINIMAL", "score_range": "0-19", "action": "Allow"},
            {"level": "LOW", "score_range": "20-39", "action": "Monitor"},
            {"level": "MEDIUM", "score_range": "40-69", "action": "Review required"},
            {"level": "HIGH", "score_range": "70-100", "action": "Block/Flag for admin"}
        ],
        "reason_codes": {
            "PRICE_BELOW_MEDIAN_40PCT": "Listing price >40% below district APMC median",
            "PRICE_BELOW_MEDIAN_25PCT": "Listing price 25-40% below district APMC median",
            "UNUSUALLY_HIGH_QUANTITY": "Quantity exceeds typical smallholder volume",
            "POTENTIAL_DUPLICATE_LISTING": "Similar listing by same farmer in 24h",
            "NEW_ACCOUNT_HIGH_VALUE": "New account (<7 days) posting high-value listing",
            "MULTIPLE_ACCOUNTS_24H": "≥3 registrations from same device/IP in 24h",
            "SUSPICIOUS_PHONE_PATTERN": "Phone number matches known test/fake patterns",
            "INCOMPLETE_FARMER_PROFILE": "Farmer missing district or land size",
            "INCOMPLETE_BUYER_PROFILE": "Buyer missing type or address",
            "LOW_TRUST_SCORE": "Trust score below 20"
        }
    }
