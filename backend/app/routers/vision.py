# AgriMart Backend - Vision Router
import base64
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from app.ai.image_adapter import grade_crop_image
from app.ai.crop_doctor import CROPS, MAX_BYTES, Diagnosis, diagnose_crop_image, InvalidPhoto, DiagnosisUnavailable
from app.core.config import get_settings

router = APIRouter()

class GradeRequest(BaseModel):
    image_base64: str = Field(..., max_length=4 * ((MAX_BYTES + 2) // 3), description="Base64 encoded image")
    crop_type: str = Field(..., max_length=100, description="Crop type for grading")

class GradeResponse(BaseModel):
    ai_grade: str
    confidence: float
    suggested_price_range: dict
    quality_factors: dict

class DiagnoseRequest(BaseModel):
    image_base64: str = Field(..., max_length=4 * ((MAX_BYTES + 2) // 3), description="Base64 encoded image of affected crop")
    crop_type: str = Field(..., max_length=100, description="Crop type for context-aware diagnosis")
    district: Optional[str] = Field(default="Bangalore", max_length=100)
    language: str = Field(default="en", max_length=10)


@router.post("/grade-crop", response_model=GradeResponse)
async def grade_crop(
    crop_type: str = Form(...),
    image: UploadFile = File(...)
):
    # Read at most MAX_BYTES+1 so an oversized upload is rejected (413)
    # instead of being buffered whole in memory.
    image_bytes = await image.read(MAX_BYTES + 1)
    if len(image_bytes) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Image too large")
    try:
        image_base64 = base64.b64encode(image_bytes).decode('utf-8')
        result = grade_crop_image(image_base64, crop_type)
        return GradeResponse(**result)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Grading failed"
        ) from None

@router.post("/grade-crop-base64", response_model=GradeResponse)
async def grade_crop_base64(request: GradeRequest):
    try:
        result = grade_crop_image(request.image_base64, request.crop_type)
        return GradeResponse(**result)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Grading failed"
        ) from None

def _diagnose(photo, crop, district, language):
    try:
        return diagnose_crop_image(photo, crop, district or "", language)
    except InvalidPhoto:
        raise HTTPException(422, "Invalid or oversized crop image") from None
    except DiagnosisUnavailable:
        raise HTTPException(503, "Image analysis unavailable. Please retry.") from None


@router.post("/diagnose-crop", response_model=Diagnosis)
def diagnose_crop(
    crop_type: str = Form(...),
    district: Optional[str] = Form("Bangalore"),
    image: UploadFile = File(...),
    language: str = Form("en"),
):
    return _diagnose(image.file.read(MAX_BYTES + 1), crop_type, district, language)


@router.post("/diagnose-crop-base64", response_model=Diagnosis)
def diagnose_crop_base64(request: DiagnoseRequest):
    encoded = request.image_base64
    if encoded.startswith("data:"):
        encoded = encoded.partition(",")[2]
    if len(encoded) > 4 * ((MAX_BYTES + 2) // 3):
        raise HTTPException(413, "Image too large")
    try:
        photo = base64.b64decode(encoded, validate=True)
    except ValueError:
        raise HTTPException(422, "Invalid image encoding") from None
    return _diagnose(photo, request.crop_type, request.district, request.language)


@router.get("/supported-crops")
async def get_supported_crops():
    settings = get_settings()
    return {
        "diagnosis_crops": CROPS,
        # Backward-compatible alias: grading and diagnosis share the crop list.
        "grading_crops": CROPS,
        "diagnosis_provider": "gemini",
        "roboflow_model": f"{settings.ROBOFLOW_MODEL_ID}:v{settings.ROBOFLOW_VERSION}"
    }
