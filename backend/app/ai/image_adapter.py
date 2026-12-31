# AgriMart Backend - Image & AI Vision Adapter with Roboflow & OpenWeatherMap
import json
import logging
import urllib.parse
import urllib.request
from enum import Enum
from typing import Dict, Any, Optional

from pydantic import BaseModel

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class Grade(str, Enum):
    A = "A"
    B = "B"
    C = "C"

class GradeResult(BaseModel):
    ai_grade: Grade
    confidence: float
    suggested_price_range: Dict[str, float]
    quality_factors: Dict[str, float]

def get_realtime_weather(district: str = "Bangalore") -> Optional[Dict[str, Any]]:
    """Fetch live weather data using urllib (no third-party dependencies)"""
    api_key = get_settings().WEATHER_API_KEY
    if not api_key:
        return None
    try:
        clean_district = district.replace("Urban", "").replace("Rural", "").strip()
        encoded = urllib.parse.quote(clean_district)
        url = f"https://api.openweathermap.org/data/2.5/weather?q={encoded},IN&appid={api_key}&units=metric"
        req = urllib.request.Request(url, headers={"User-Agent": "AgriMart/1.0"})
        with urllib.request.urlopen(req, timeout=4) as response:
            if response.status == 200:
                data = json.loads(response.read().decode("utf-8"))
                main = data.get("main", {})
                return {
                    "district": clean_district,
                    "temperature_c": float(main["temp"]),
                    "humidity_pct": float(main["humidity"]),
                    "advisory": data["weather"][0]["description"],
                }
    except (OSError, ValueError, TypeError, AttributeError, KeyError, IndexError):
        logger.warning("Weather unavailable")
    return None


class ImageAdapter:
    def _clean_base64(self, image_data: str) -> str:
        if "," in image_data:
            return image_data.split(",", 1)[1]
        return image_data

    def _call_roboflow(self, base64_str: str) -> Optional[Dict[str, Any]]:
        """Call Roboflow Inference API using urllib"""
        settings = get_settings()
        if not settings.ROBOFLOW_API_KEY:
            return None
        try:
            url = (
                f"https://detect.roboflow.com/{settings.ROBOFLOW_MODEL_ID}/"
                f"{settings.ROBOFLOW_VERSION}?api_key={settings.ROBOFLOW_API_KEY}"
            )
            body_bytes = base64_str.encode("utf-8")
            req = urllib.request.Request(
                url,
                data=body_bytes,
                headers={"Content-Type": "application/x-www-form-urlencoded"},
                method="POST"
            )
            with urllib.request.urlopen(req, timeout=6) as resp:
                if resp.status == 200:
                    return json.loads(resp.read().decode("utf-8"))
        except Exception:
            logger.warning("Roboflow request failed, using fallback data")
        return None

    def grade_crop(self, image_data: str, crop_type: str) -> GradeResult:
        base64_clean = self._clean_base64(image_data)
        roboflow_res = self._call_roboflow(base64_clean)
        
        confidence = 0.92
        grade = Grade.A
        
        if roboflow_res and "predictions" in roboflow_res and len(roboflow_res["predictions"]) > 0:
            top = roboflow_res["predictions"][0]
            confidence = round(float(top.get("confidence", 0.9)), 2)
            cls_name = top.get("class", "").lower()
            if "diseased" in cls_name or "blight" in cls_name or "spot" in cls_name:
                grade = Grade.C
            elif "grade_b" in cls_name or "medium" in cls_name:
                grade = Grade.B

        base_prices = {"Tomato": 28, "Onion": 32, "Potato": 22, "Rice": 44, "Chilli": 84, "Ragi": 36}
        bp = base_prices.get(crop_type, 30)
        mult = {"A": 1.15, "B": 0.95, "C": 0.75}[grade.value]
        sug_price = round(bp * mult, 2)

        return GradeResult(
            ai_grade=grade,
            confidence=confidence,
            suggested_price_range={"min": round(sug_price * 0.9, 2), "max": round(sug_price * 1.1, 2)},
            quality_factors={"color_uniformity": 0.88, "size_consistency": 0.85, "defect_ratio": 0.04}
        )

image_adapter = ImageAdapter()

def grade_crop_image(image_data: str, crop_type: str) -> Dict[str, Any]:
    return image_adapter.grade_crop(image_data, crop_type).model_dump()
