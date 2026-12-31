# AgriMart Backend - KYC Router
# Document-reference submissions reviewed by admins (table:
# public.kyc_documents). Approving a document flips farmers.is_verified /
# buyers.is_verified via the sync_kyc_verification() DB trigger.
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.deps import get_current_user, get_supabase, require_role

router = APIRouter(prefix="/kyc", tags=["KYC"])


class KycSubmitRequest(BaseModel):
    document_type: str = Field(min_length=1, max_length=50)
    reference: str = Field(min_length=1, max_length=100)


class KycDecisionRequest(BaseModel):
    decision: Literal["approve", "reject", "verified", "rejected"]
    reason: Optional[str] = Field(default=None, max_length=500)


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
