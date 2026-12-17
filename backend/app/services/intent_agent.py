# AgriMart Backend - Intent & Instruction Planner Agent (Agent 2)
# Uses Gemini Function Calling (async) for structured intent extraction
# Tools: create_produce_listing, check_market_price, clarify_missing_fields
import asyncio
import re
from dataclasses import dataclass, asdict
from typing import Dict, Any, List, Optional

from pydantic import BaseModel, field_validator

from app.core.config import get_settings
from app.adapters.speech_adapter import speech_adapter

settings = get_settings()

UNIT_MULTIPLIERS = {
    "kg": 1.0,
    "kgs": 1.0,
    "kilo": 1.0,
    "kilos": 1.0,
    "kilogram": 1.0,
    "kilograms": 1.0,
    "quintal": 100.0,
    "quintals": 100.0,
    "qtl": 100.0,
    "ton": 1000.0,
    "tons": 1000.0,
    "tonne": 1000.0,
    "tonnes": 1000.0,
    "किलो": 1.0,
    "क्विंटल": 100.0,
    "टन": 1000.0,
    "ಕಿಲೋ": 1.0,
    "ಕ್ವಿಂಟಲ್": 100.0,
    "ಟನ್": 1000.0,
}


def normalize_quantity_to_kg(quantity: float, unit: Optional[str] = None) -> float:
    """Normalize weight quantity from quintals/tons/kg into kilograms."""
    if not unit:
        return float(quantity)
    mult = UNIT_MULTIPLIERS.get(unit.strip().lower(), 1.0)
    return round(float(quantity) * mult, 2)


# ===== Tool Schemas (Gemini Function Calling) =====

CREATE_LISTING_SCHEMA = {
    "name": "create_produce_listing",
    "description": "Create a produce listing for the AgriMart marketplace",
    "parameters": {
        "type": "object",
        "properties": {
            "crop_type": {
                "type": "string",
                "description": "Standardized English crop name (e.g., Tomato, Onion, Potato, Rice, Chilli)",
            },
            "quantity_kg": {
                "type": "number",
                "description": "Quantity normalized to kilograms (1 quintal = 100 kg, 1 ton = 1000 kg)",
            },
            "price_per_kg": {
                "type": "number",
                "description": "Price per kilogram in INR",
            },
            "district": {
                "type": "string",
                "description": "Karnataka district name (e.g., Bangalore Urban, Mysore, Hubli)",
            },
        },
        "required": ["crop_type", "quantity_kg", "price_per_kg", "district"],
    },
}

CHECK_PRICE_SCHEMA = {
    "name": "check_market_price",
    "description": "Check APMC benchmark market rates for a crop in a district",
    "parameters": {
        "type": "object",
        "properties": {
            "crop_type": {"type": "string", "description": "Crop name"},
            "district": {"type": "string", "description": "District name"},
        },
        "required": ["crop_type", "district"],
    },
}

CLARIFY_SCHEMA = {
    "name": "clarify_missing_fields",
    "description": "Ask the farmer to clarify missing required fields before creating a listing",
    "parameters": {
        "type": "object",
        "properties": {
            "missing_fields": {
                "type": "array",
                "items": {"type": "string"},
                "description": "List of missing field names from crop_type, quantity_kg, price_per_kg, district",
            },
            "reply_text": {
                "type": "string",
                "description": "Polite clarification prompt in the farmer's language",
            },
        },
        "required": ["missing_fields", "reply_text"],
    },
}

TOOLS = [CREATE_LISTING_SCHEMA, CHECK_PRICE_SCHEMA, CLARIFY_SCHEMA]


# ===== Pydantic Validators =====

class CreateListingParams(BaseModel):
    crop_type: str
    quantity_kg: float
    price_per_kg: float
    district: str

    @field_validator("crop_type")
    @classmethod
    def normalize_crop(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Crop type is required")
        return cleaned.title()

    @field_validator("district")
    @classmethod
    def normalize_district(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            return "Bangalore Urban"
        if cleaned.lower() in ("bangalore", "bengaluru"):
            return "Bangalore Urban"
        return cleaned.title() if cleaned.islower() else cleaned

    @field_validator("quantity_kg")
    @classmethod
    def validate_quantity(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Quantity must be positive")
        if v > 50000:
            raise ValueError("Quantity exceeds 50-tonne smallholder limit")
        return round(float(v), 2)

    @field_validator("price_per_kg")
    @classmethod
    def validate_price(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Price must be positive")
        if v > 10000:
            raise ValueError("Price per kg exceeds sanity limit")
        return round(float(v), 2)


class CheckPriceParams(BaseModel):
    crop_type: str
    district: str

    @field_validator("crop_type")
    @classmethod
    def norm_crop(cls, v: str) -> str:
        return (v or "Tomato").strip().title()

    @field_validator("district")
    @classmethod
    def norm_district(cls, v: str) -> str:
        cleaned = (v or "Bangalore Urban").strip()
        if cleaned.lower() in ("bangalore", "bengaluru"):
            return "Bangalore Urban"
        return cleaned


class ClarifyParams(BaseModel):
    missing_fields: List[str]
    reply_text: str


@dataclass
class IntentResult:
    """Structured intent emitted by Agent 2."""
    action: str  # "create_produce_listing" | "check_market_price" | "clarify"
    payload: Dict[str, Any]
    confidence: float
    raw_response: str
    type: str = "intent"

    def to_dict(self) -> Dict[str, Any]:
        return {
            "type": self.type,
            "action": self.action,
            "payload": self.payload,
            "confidence": self.confidence,
        }


class IntentAgent:
    """
    Agent 2: Intent & Instruction Planner.
    Uses Gemini Function Calling (async) with deterministic SpeechAdapter fallback.
    """

    def __init__(self, client: Any = None, default_district: str = "Bangalore Urban"):
        self.client = client
        self.default_district = default_district
        if self.client is None:
            self._init_client()

    def _init_client(self) -> None:
        try:
            from google import genai
            if settings.GEMINI_API_KEY and not settings.GEMINI_API_KEY.startswith("your-"):
                self.client = genai.Client(api_key=settings.GEMINI_API_KEY)
        except Exception as e:
            print(f"[IntentAgent] Failed to init Gemini client: {e}")
            self.client = None

    async def parse_intent(
        self,
        transcript: str,
        language: str = "en",
        english_text: Optional[str] = None,
        farmer_district: Optional[str] = None,
    ) -> IntentResult:
        """Parse transcript into a validated IntentResult using Gemini Function Calling or offline fallback."""
        effective_district = farmer_district or self.default_district
        input_text = (english_text or transcript or "").strip()
        if not input_text:
            return self._build_clarify(["crop_type", "quantity_kg", "price_per_kg"], language, transcript)

        if not self.client:
            return await self._parse_offline(transcript, language, english_text=english_text, default_district=effective_district)

        try:
            system_prompt = (
                "You are KisanVani Intent Agent for AgriMart, an agricultural marketplace for Indian farmers.\n"
                "Parse the farmer's speech (Kannada, Hindi, or English) into exactly ONE function call.\n"
                "Rules:\n"
                "1. Normalize units to kilograms: 1 quintal = 100 kg, 1 ton / tonne = 1000 kg.\n"
                "2. Standardize crop names in English (Tomato, Onion, Potato, Rice, Chilli, Ragi, Coconut, Banana, Mango).\n"
                f"3. Extract district if spoken (e.g. Bangalore Urban, Mysore, Hubli). If the farmer wants to sell and mentions crop, quantity, and price without a district, use '{effective_district}'.\n"
                "4. If the farmer asks for market rates / APMC price / bhav, call check_market_price.\n"
                "5. If crop, quantity, or price is missing when trying to sell, call clarify_missing_fields.\n"
                "6. Always respond with a function call."
            )

            user_prompt = (
                f"Language: {language}\n"
                f"Native transcript: \"{transcript}\"\n"
                f"English translation: \"{input_text}\"\n"
                "Choose the exact tool call."
            )

            if hasattr(self.client, "aio") and hasattr(self.client.aio, "models"):
                response = await self.client.aio.models.generate_content(
                    model=settings.GEMINI_MODEL,
                    contents=user_prompt,
                    config={
                        "system_instruction": system_prompt,
                        "tools": [{"function_declarations": TOOLS}],
                        "tool_config": {"function_calling_config": {"mode": "ANY"}},
                    },
                )
            else:
                response = await asyncio.to_thread(
                    self.client.models.generate_content,
                    model=settings.GEMINI_MODEL,
                    contents=f"{system_prompt}\n\n{user_prompt}",
                    config={
                        "tools": [{"function_declarations": TOOLS}],
                        "tool_config": {"function_calling_config": {"mode": "AUTO"}},
                    },
                )

            candidates = getattr(response, "candidates", None) or []
            if candidates and getattr(candidates[0], "content", None) and candidates[0].content.parts:
                for part in candidates[0].content.parts:
                    func_call = getattr(part, "function_call", None)
                    if func_call:
                        handled = self._handle_function_call(
                            func_call, transcript, language=language, default_district=effective_district
                        )
                        if handled is not None:
                            return handled

            return await self._parse_offline(
                transcript, language, english_text=english_text, default_district=effective_district
            )

        except Exception as e:
            print(f"[IntentAgent] Gemini error, falling back to offline parser: {e}")
            return await self._parse_offline(
                transcript, language, english_text=english_text, default_district=effective_district
            )

    def _handle_function_call(
        self,
        func_call: Any,
        transcript: str,
        language: str = "en",
        default_district: str = "Bangalore Urban",
    ) -> Optional[IntentResult]:
        name = getattr(func_call, "name", "")
        raw_args = getattr(func_call, "args", None) or {}
        args = dict(raw_args)

        if name == "create_produce_listing":
            if not args.get("district"):
                args["district"] = default_district
            try:
                validated = CreateListingParams(**args)
                return IntentResult(
                    action="create_produce_listing",
                    payload=validated.model_dump(),
                    confidence=0.95,
                    raw_response=transcript,
                )
            except Exception:
                missing = self._identify_missing_fields(args)
                return self._build_clarify(missing or ["quantity_kg", "price_per_kg"], language, transcript)

        elif name == "check_market_price":
            if not args.get("district"):
                args["district"] = default_district
            try:
                validated = CheckPriceParams(**args)
                return IntentResult(
                    action="check_market_price",
                    payload=validated.model_dump(),
                    confidence=0.95,
                    raw_response=transcript,
                )
            except Exception:
                return None

        elif name == "clarify_missing_fields":
            try:
                validated = ClarifyParams(**args)
                return IntentResult(
                    action="clarify",
                    payload=validated.model_dump(),
                    confidence=0.85,
                    raw_response=transcript,
                )
            except Exception:
                return None

        return None

    def _identify_missing_fields(self, args: Dict[str, Any]) -> List[str]:
        required = ["crop_type", "quantity_kg", "price_per_kg"]
        missing = []
        for field in required:
            val = args.get(field)
            if val is None or val == "" or (isinstance(val, (int, float)) and val <= 0):
                missing.append(field)
        return missing

    def _build_clarify(self, missing: List[str], language: str, transcript: str) -> IntentResult:
        templates = {
            "kn": f"ದಯವಿಟ್ಟು ಈ ವಿವರಗಳನ್ನು ತಿಳಿಸಿ: {', '.join(missing)}. ಉದಾಹರಣೆ: 500 ಕೆಜಿ ಟೊಮ್ಯಾಟೊ 28 ರೂಪಾಯಿ ಬೆಂಗಳೂರಿನಲ್ಲಿ.",
            "hi": f"कृपया यह जानकारी बताएं: {', '.join(missing)}। उदाहरण: मेरे पास 500 किलो टमाटर 28 रुपये प्रति किलो है।",
            "en": f"Please specify: {', '.join(missing)}. For example: 'I want to sell 20 kg of tomatoes at 20 rupees per kg'.",
        }
        return IntentResult(
            action="clarify",
            payload={
                "missing_fields": missing,
                "reply_text": templates.get(language, templates["en"]),
            },
            confidence=0.75,
            raw_response=transcript,
        )

    async def _parse_offline(
        self,
        transcript: str,
        language: str = "en",
        english_text: Optional[str] = None,
        default_district: str = "Bangalore Urban",
    ) -> IntentResult:
        """Deterministic offline parser using SpeechAdapter extractors (no false defaults!)."""
        combined = f"{transcript or ''} {english_text or ''}".strip()
        lower = combined.lower()

        crop = speech_adapter._extract_crop(combined)
        district = speech_adapter._extract_district(combined) or default_district

        # Check if farmer is asking for APMC market price rather than creating a listing
        price_query_keywords = (
            "market price", "apmc", "rate today", "today's rate", "what is the price",
            "check price", "मंडी भाव", "दाम क्या", "ಮಾರುಕಟ್ಟೆ ಬೆಲೆ", "ದರ ಎಷ್ಟು",
        )
        if any(kw in lower for kw in price_query_keywords) and crop:
            return IntentResult(
                action="check_market_price",
                payload={"crop_type": crop, "district": district},
                confidence=0.85,
                raw_response=transcript,
            )

        qty = self._extract_quantity_strict(combined)
        price = speech_adapter._extract_price(combined)

        missing = []
        if not crop:
            missing.append("crop_type")
        if qty is None or qty <= 0:
            missing.append("quantity_kg")
        if price is None or price <= 0:
            missing.append("price_per_kg")

        if not missing:
            validated = CreateListingParams(
                crop_type=crop,
                quantity_kg=qty,
                price_per_kg=price,
                district=district,
            )
            return IntentResult(
                action="create_produce_listing",
                payload=validated.model_dump(),
                confidence=0.88,
                raw_response=transcript,
            )

        return self._build_clarify(missing, language, transcript)

    def _extract_quantity_strict(self, text: str) -> Optional[float]:
        """Extract quantity with explicit unit normalization without confusing price numbers."""
        pattern = (
            r"(\d+(?:\.\d+)?)\s*"
            r"(kg|kgs|kilo|kilos|kilogram|kilograms|quintal|quintals|qtl|ton|tons|tonne|tonnes|"
            r"किलो|क्विंटल|टन|ಕಿಲೋ|ಕ್ವಿಂಟಲ್|ಟನ್|ಕೆಜಿ|ಕಿ\.ಗ್ರಾ)"
        )
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            val = float(match.group(1))
            unit = match.group(2).lower()
            if unit in ("ಕೆಜಿ", "ಕಿ.ಗ್ರಾ"):
                unit = "kg"
            return normalize_quantity_to_kg(val, unit)
        return None


intent_agent = IntentAgent()
