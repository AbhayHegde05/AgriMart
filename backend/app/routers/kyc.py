# AgriMart Backend - KYC Router
# Document-reference submissions reviewed by admins (table:
# public.kyc_documents). Approving a document flips farmers.is_verified /
# buyers.is_verified via the sync_kyc_verification() DB trigger.
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from app.core.deps import get_current_user, get_supabase, require_role

router = APIRouter(prefix="/kyc", tags=["KYC"])


class KycSubmitRequest(BaseModel):
    document_type: str = Field(min_length=1, max_length=50)
    reference: str = Field(min_length=1, max_length=100)


class KycDecisionRequest(BaseModel):
    decision: Literal["approve", "reject", "verified", "rejected"]
    reason: Optional[str] = Field(default=None, max_length=500)


class FarmerCredentialsRequest(BaseModel):
    """Structured proof that the signed-in farmer farms the claimed land
    and grows the claimed quantity. Stored as one kyc_documents row
    (document_type='farmer_credentials') whose reference packs the facts
    for the admin review queue; approving it flips farmers.is_verified
    via the sync_kyc_verification trigger."""

    land_record_type: Literal["pahani", "khata", "seven_twelve", "other"]
    land_survey_number: str = Field(min_length=1, max_length=100)
    land_size_acres: float = Field(gt=0, le=100000)
    identity_proof_type: Literal["aadhaar", "pan", "voter_id", "passport"]
    identity_last4: str = Field(min_length=4, max_length=4)
    main_crop: str = Field(min_length=1, max_length=100)
    season: Literal["kharif", "rabi", "zaid", "perennial"]
    expected_quantity_kg: float = Field(gt=0, le=100_000_000)
    harvest_month: Optional[int] = Field(default=None, ge=1, le=12)
    mandi_licence_number: Optional[str] = Field(default=None, max_length=100)
    fpo_membership: Optional[str] = Field(default=None, max_length=100)
    declaration: Literal[True]

    @field_validator("identity_last4")
    @classmethod
    def _last4_alphanumeric(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if not cleaned.isalnum():
            raise ValueError("identity_last4 must be 4 alphanumeric characters")
        return cleaned

    @field_validator("land_survey_number", "main_crop")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned


def compute_scale(land_size_acres: float, expected_quantity_kg: float) -> tuple[str, float]:
    """(tier, yield kg/acre). 'large' = >=5 acres or >=5000 kg expected."""
    yield_per_acre = round(expected_quantity_kg / land_size_acres, 1) if land_size_acres else 0
    if land_size_acres >= 5 or expected_quantity_kg >= 5000:
        tier = "large"
    elif land_size_acres >= 1 or expected_quantity_kg >= 1000:
        tier = "medium"
    else:
        tier = "small"
    return tier, yield_per_acre


def _credential_reference(body: FarmerCredentialsRequest, tier: str, yield_per_acre: float) -> str:
    parts = [
        f"land:{body.land_record_type}",
        f"survey:{body.land_survey_number}",
        f"acres:{body.land_size_acres:g}",
        f"id:{body.identity_proof_type}-{body.identity_last4}",
        f"crop:{body.main_crop}",
        f"season:{body.season}",
        f"qty_kg:{body.expected_quantity_kg:g}",
        f"tier:{tier}",
        f"yield_kg_per_acre:{yield_per_acre:g}",
    ]
    if body.harvest_month:
        parts.append(f"harvest_month:{body.harvest_month}")
    if body.mandi_licence_number:
        parts.append(f"mandi:{body.mandi_licence_number.strip()}")
    if body.fpo_membership:
        parts.append(f"fpo:{body.fpo_membership.strip()}")
    return "|".join(parts)


def _require_client(supabase_client):
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="KYC unavailable")
    return supabase_client


def _execute(query, detail="KYC unavailable"):
    try:
        result = query.execute()
    except Exception:
        raise HTTPException(status_code=503, detail=detail) from None
    return list(getattr(result, "data", None) or [])


@router.post("/documents", status_code=201)
async def submit_kyc_document(
    body: KycSubmitRequest,
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    if user.get("role") == "admin":
        raise HTTPException(status_code=403, detail="Admins do not submit KYC documents")
    client = _require_client(supabase_client)
    rows = _execute(
        client.table("kyc_documents")
        .insert(
            {
                "user_id": user["id"],
                "document_type": body.document_type.strip(),
                "reference": body.reference.strip(),
                "status": "pending",
            }
        )
        .select()
    )
    if not rows:
        raise HTTPException(status_code=503, detail="KYC unavailable")
    return rows[0]


@router.post("/farmer-credentials", status_code=201)
async def submit_farmer_credentials(
    body: FarmerCredentialsRequest,
    user: dict = Depends(require_role("farmer")),
    supabase_client=Depends(get_supabase),
):
    """Submit structured farm credentials for admin verification.

    One pending submission per farmer at a time. On success the claimed
    land size is synced to the farmer profile; approval by an admin
    (PATCH /kyc/admin/{id}) flips farmers.is_verified via DB trigger.
    """
    client = _require_client(supabase_client)
    pending = _execute(
        client.table("kyc_documents")
        .select("id")
        .eq("user_id", user["id"])
        .eq("document_type", "farmer_credentials")
        .eq("status", "pending")
        .limit(1)
    )
    if pending:
        raise HTTPException(status_code=409, detail="Farmer credentials already pending review")

    tier, yield_per_acre = compute_scale(body.land_size_acres, body.expected_quantity_kg)
    reference = _credential_reference(body, tier, yield_per_acre)
    rows = _execute(
        client.table("kyc_documents")
        .insert(
            {
                "user_id": user["id"],
                "document_type": "farmer_credentials",
                "reference": reference,
                "status": "pending",
            }
        )
        .select()
    )
    if not rows:
        raise HTTPException(status_code=503, detail="KYC unavailable")

    # Keep the profile's land size in sync with the claimed acreage.
    try:
        client.table("farmers").update({"land_size": body.land_size_acres}).eq(
            "farmer_id", user["id"]
        ).execute()
    except Exception:
        pass

    row = rows[0]
    return {
        "id": row.get("id"),
        "document_type": "farmer_credentials",
        "status": row.get("status", "pending"),
        "reference": reference,
        "scale_tier": tier,
        "yield_kg_per_acre": yield_per_acre,
        "credentials": body.model_dump(),
    }


@router.get("/status")
async def kyc_status(
    user: dict = Depends(get_current_user),
    supabase_client=Depends(get_supabase),
):
    """Latest submission for the signed-in user ({} when none exists)."""
    client = _require_client(supabase_client)
    rows = _execute(
        client.table("kyc_documents")
        .select("*")
        .eq("user_id", user["id"])
        .order("created_at", desc=True)
        .limit(1)
    )
    return rows[0] if rows else {}


@router.get("/admin/pending")
async def pending_kyc_documents(
    _admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    return _execute(
        client.table("kyc_documents")
        .select("*")
        .eq("status", "pending")
        .order("created_at", desc=True)
        .limit(200)
    )


@router.patch("/admin/{document_id}")
async def decide_kyc_document(
    document_id: str,
    body: KycDecisionRequest,
    admin: dict = Depends(require_role("admin")),
    supabase_client=Depends(get_supabase),
):
    client = _require_client(supabase_client)
    status_value = "verified" if body.decision in ("approve", "verified") else "rejected"
    rows = _execute(
        client.table("kyc_documents")
        .update(
            {
                "status": status_value,
                "review_reason": body.reason,
                "reviewed_by": admin["id"],
                "reviewed_at": datetime.now(timezone.utc).isoformat(),
            }
        )
        .eq("id", document_id)
        .select()
    )
    if not rows:
        raise HTTPException(status_code=404, detail="KYC document not found")
    return rows[0]
