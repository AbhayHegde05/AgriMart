# AgriMart Backend - KisanVani Tool Execution Handler (Agentic Function Calling)
# Registers structured tools for Groq LLaMA 3.3 70B / Ollama fallback:
#   - create_produce_listing(crop_type, quantity_kg, price_per_kg, district)
#   - check_market_price(crop_type, district)
#   - clarify_missing_fields(missing_fields, reply_text)
# Enforces unit normalization, FraudService scoring, and Supabase RLS via farmer JWT.
import re
import uuid
from typing import Any, Awaitable, Callable, Dict, List, Optional

import httpx
from pydantic import BaseModel, Field, field_validator
from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema
from pipecat.services.llm_service import FunctionCallParams

from app.ai.speech_adapter import speech_adapter
from app.core.config import get_settings
from app.services.fraud_service import FraudScore, FraudService
from app.services.market_service import MarketService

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
        return round(float(quantity), 2)
    mult = UNIT_MULTIPLIERS.get(unit.strip().lower(), 1.0)
    return round(float(quantity) * mult, 2)


# ===== Pydantic Validators =====

class CreateListingArgs(BaseModel):
    crop_type: str = Field(..., description="Crop name (e.g. Tomato, Onion, Rice)")
    quantity_kg: float = Field(..., description="Quantity normalized in kg")
    price_per_kg: float = Field(..., description="Price per kg in INR")
    district: str = Field(default="Bangalore Urban", description="District name")

    @field_validator("crop_type")
    @classmethod
    def clean_crop(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("crop_type is required")
        return cleaned.title()

    @field_validator("district")
    @classmethod
    def clean_district(cls, v: str) -> str:
        cleaned = (v or "Bangalore Urban").strip()
        if not cleaned:
            return "Bangalore Urban"
        if cleaned.lower() in ("bangalore", "bengaluru"):
            return "Bangalore Urban"
        return cleaned.title() if cleaned.islower() else cleaned

    @field_validator("quantity_kg")
    @classmethod
    def validate_qty(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("quantity_kg must be positive")
        if v > 50000:
            raise ValueError("quantity_kg exceeds 50-tonne smallholder limit")
        return round(float(v), 2)

    @field_validator("price_per_kg")
    @classmethod
    def validate_price(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("price_per_kg must be positive")
        if v > 10000:
            raise ValueError("price_per_kg exceeds sanity limit")
        return round(float(v), 2)


class CheckMarketPriceArgs(BaseModel):
    crop_type: str
    district: str = "Bangalore Urban"

    @field_validator("crop_type")
    @classmethod
    def clean_crop(cls, v: str) -> str:
        return (v or "Tomato").strip().title()

    @field_validator("district")
    @classmethod
    def clean_district(cls, v: str) -> str:
        cleaned = (v or "Bangalore Urban").strip()
        if cleaned.lower() in ("bangalore", "bengaluru"):
            return "Bangalore Urban"
        return cleaned


class ClarifyMissingFieldsArgs(BaseModel):
    missing_fields: List[str]
    reply_text: str


# ===== Pipecat Structured Tool Schemas =====

create_produce_listing_schema = FunctionSchema(
    name="create_produce_listing",
    description=(
        "Create and publish a farmer's produce listing in AgriMart. "
        "Convert quintals (1 quintal = 100 kg) and tons (1 ton = 1000 kg) into quantity_kg."
    ),
    properties={
        "crop_type": {
            "type": "string",
            "description": "Standardized English crop name (e.g., Tomato, Onion, Potato, Rice, Chilli)",
        },
        "quantity_kg": {
            "type": "number",
            "description": "Quantity in kilograms (normalized from quintals/tons)",
        },
        "price_per_kg": {
            "type": "number",
            "description": "Price per kilogram in INR",
        },
        "district": {
            "type": "string",
            "description": "District name (e.g., Bangalore Urban, Mysore, Hubli). Default to farmer's district if omitted.",
        },
    },
    required=["crop_type", "quantity_kg", "price_per_kg", "district"],
)

check_market_price_schema = FunctionSchema(
    name="check_market_price",
    description="Look up current APMC mandi benchmark prices for a crop in a district.",
    properties={
        "crop_type": {"type": "string", "description": "Crop name (e.g., Tomato, Onion, Rice)"},
        "district": {"type": "string", "description": "District name (e.g., Bangalore Urban, Mysore)"},
    },
    required=["crop_type", "district"],
)

clarify_missing_fields_schema = FunctionSchema(
    name="clarify_missing_fields",
    description="Ask the farmer for missing required fields before creating a produce listing.",
    properties={
        "missing_fields": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Missing field names among crop_type, quantity_kg, price_per_kg, district",
        },
        "reply_text": {
            "type": "string",
            "description": "Short polite clarification question in the farmer's language",
        },
    },
    required=["missing_fields", "reply_text"],
)

KISANVANI_TOOLS = ToolsSchema(
    standard_tools=[
        create_produce_listing_schema,
        check_market_price_schema,
        clarify_missing_fields_schema,
    ]
)


# ===== Tool Execution Handler =====

class VoiceToolExecutor:
    """
    Executes LLM function calls for KisanVani:
    1. Validates & normalizes parameters with Pydantic
    2. Runs FraudService.score_listing()
    3. Inserts into Supabase `produce_listings` using farmer's JWT (RLS enforced)
    4. Emits real-time `execution_status` JSON events over WebSocket
    5. Returns concise structured tool result for LLM Pass 2 spoken reply
    """

    def __init__(
        self,
        farmer_id: str,
        farmer_jwt: str,
        farmer_district: str = "Bangalore Urban",
        emit_event: Optional[Callable[[Dict[str, Any]], Awaitable[None]]] = None,
        fraud_service: Optional[FraudService] = None,
        market_service: Optional[MarketService] = None,
        insert_fn: Optional[Callable[[Dict[str, Any], str], Awaitable[Dict[str, Any]]]] = None,
    ):
        self.farmer_id = farmer_id
        self.farmer_jwt = farmer_jwt
        self.farmer_district = farmer_district or "Bangalore Urban"
        self.emit_event = emit_event
        self.fraud_service = fraud_service or FraudService(None)
        self.market_service = market_service or MarketService(None)
        self._custom_insert_fn = insert_fn

    async def _emit(self, payload: Dict[str, Any]) -> None:
        if self.emit_event is not None:
            await self.emit_event(payload)

    async def pipecat_tool_handler(self, params: FunctionCallParams) -> None:
        """Pipecat FunctionCallHandler entrypoint invoked during LLM Pass 1 -> Pass 2."""
        result = await self.execute_tool(params.function_name, dict(params.arguments))
        await params.result_callback(result)

    async def execute_tool(self, function_name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """Dispatch and execute a structured tool call."""
        if function_name == "create_produce_listing":
            return await self._handle_create_listing(arguments)
        if function_name == "check_market_price":
            return await self._handle_check_market_price(arguments)
        if function_name == "clarify_missing_fields":
            return await self._handle_clarify(arguments)
        return {"status": "error", "message": f"Unknown tool: {function_name}"}

    async def _handle_create_listing(self, arguments: Dict[str, Any]) -> Dict[str, Any]:
        args = dict(arguments)
        if not args.get("district"):
            args["district"] = self.farmer_district

        try:
            validated = CreateListingArgs(**args)
        except Exception as exc:
            err_payload = {
                "type": "execution_status",
                "status": "error",
                "payload": args,
                "message": f"Invalid listing parameters: {exc}",
            }
            await self._emit(err_payload)
            return {"status": "error", "message": str(exc)}

        payload_dict = validated.model_dump()

        # 1. Run AgriMart's FraudService scoring
        fraud_score: FraudScore = await self.fraud_service.score_listing(
            {
                "farmer_id": self.farmer_id,
                "crop_type": validated.crop_type,
                "qty_avail": validated.quantity_kg,
                "price": validated.price_per_kg,
                "district": validated.district,
            }
        )

        # Emit intermediate "creating" event for UI action card
        await self._emit(
            {
                "type": "execution_status",
                "status": "creating",
                "payload": payload_dict,
                "fraud_score": fraud_score.score,
                "risk_level": fraud_score.risk_level,
                "reason_codes": fraud_score.reason_codes,
            }
        )

        # Guardrail: Flag HIGH-risk anomalies instead of activating
        if fraud_score.risk_level == "HIGH":
            flagged = {
                "type": "execution_status",
                "status": "flagged",
                "payload": payload_dict,
                "fraud_score": fraud_score.score,
                "risk_level": fraud_score.risk_level,
                "reason_codes": fraud_score.reason_codes,
                "message": "Listing flagged for admin review due to high anomaly risk.",
            }
            await self._emit(flagged)
            return {
                "status": "flagged",
                "fraud_score": fraud_score.score,
                "risk_level": fraud_score.risk_level,
                "reason_codes": fraud_score.reason_codes,
                "instruction": "Inform the farmer briefly that the listing was flagged for price/quantity review.",
            }

        # 2. Insert into Supabase `produce_listings` using farmer's authenticated JWT (RLS enforced)
        row = {
            "farmer_id": self.farmer_id,
            "crop_type": validated.crop_type,
            "qty_avail": validated.quantity_kg,
            "qty_reserved": 0,
            "price": validated.price_per_kg,
            "district": validated.district,
            "ai_grade": "A",
            "is_active": True,
            "pooling_enabled": False,
        }

        try:
            inserted = await self._insert_listing_rls(row, self.farmer_jwt)
            listing_id = str(inserted.get("id") or f"lst_{uuid.uuid4().hex[:12]}")
            await self._emit(
                {
                    "type": "execution_status",
                    "status": "created",
                    "listing_id": listing_id,
                    "payload": payload_dict,
                    "listing": {**row, "id": listing_id},
                    "fraud_score": fraud_score.score,
                    "risk_level": fraud_score.risk_level,
                    "reason_codes": fraud_score.reason_codes,
                    "rls_enforced": True,
                    "message": "Listed in Marketplace",
                }
            )
            return {
                "status": "created",
                "listing_id": listing_id,
                "crop_type": validated.crop_type,
                "quantity_kg": validated.quantity_kg,
                "price_per_kg": validated.price_per_kg,
                "district": validated.district,
                "fraud_score": fraud_score.score,
                "spoken_summary": (
                    f"Listed {validated.quantity_kg:g} kg of {validated.crop_type} "
                    f"at {validated.price_per_kg:g} rupees per kg in {validated.district}."
                ),
            }
        except Exception as exc:
            await self._emit(
                {
                    "type": "execution_status",
                    "status": "error",
                    "payload": payload_dict,
                    "listing": row,
                    "fraud_score": fraud_score.score,
                    "risk_level": fraud_score.risk_level,
                    "rls_enforced": True,
                    "message": f"Database insert failed: {exc}",
                }
            )
            return {"status": "error", "message": str(exc)}

    async def _insert_listing_rls(self, row: Dict[str, Any], farmer_jwt: str) -> Dict[str, Any]:
        """
        Insert into Supabase `produce_listings` using `SUPABASE_ANON_KEY` and
        `Authorization: Bearer <farmer_jwt>` so PostgreSQL RLS (`auth.uid() = farmer_id`)
        remains strictly enforced. Never uses SUPABASE_SERVICE_KEY.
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
            raise RuntimeError("Supabase URL / ANON key not configured in backend/.env")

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

    async def _handle_check_market_price(self, arguments: Dict[str, Any]) -> Dict[str, Any]:
        args = dict(arguments)
        if not args.get("district"):
            args["district"] = self.farmer_district
        validated = CheckMarketPriceArgs(**args)

        rates = self.market_service.get_apmc_rates(validated.district, validated.crop_type)
        serialized = [r.model_dump() for r in rates]
        await self._emit(
            {
                "type": "execution_status",
                "status": "market_rates",
                "payload": validated.model_dump(),
                "market_rates": serialized,
                "message": f"APMC rates for {validated.crop_type} in {validated.district}",
            }
        )
        modal = serialized[0]["modal_price"] if serialized else None
        return {
            "status": "market_rates",
            "crop_type": validated.crop_type,
            "district": validated.district,
            "modal_price": modal,
            "rates": serialized,
        }

    async def _handle_clarify(self, arguments: Dict[str, Any]) -> Dict[str, Any]:
        validated = ClarifyMissingFieldsArgs(**arguments)
        await self._emit(
            {
                "type": "execution_status",
                "status": "clarify",
                "payload": validated.model_dump(),
                "message": validated.reply_text,
            }
        )
        return validated.model_dump()

    async def run_offline_fallback(self, text: str, language: str = "en") -> str:
        """
        Deterministic SpeechAdapter fallback when Groq/Ollama are unavailable.
        Parses text, executes listing or clarify tool, and returns short spoken reply text.
        """
        cleaned = re.sub(r"(?<=\d),(?=\d{3}\b)", "", (text or "").strip())
        lower = cleaned.lower()

        crop = speech_adapter._extract_crop(cleaned)
        district = speech_adapter._extract_district(cleaned) or self.farmer_district

        if any(kw in lower for kw in ("market price", "apmc", "rate today", "मंडी भाव", "ಮಾರುಕಟ್ಟೆ ಬೆಲೆ")) and crop:
            res = await self.execute_tool("check_market_price", {"crop_type": crop, "district": district})
            modal = res.get("modal_price")
            if language == "hi":
                return f"आज मंडी भाव {modal:g} रुपये प्रति किलो है।" if modal is not None else "मंडी भाव की जाँच की गई।"
            if language == "kn":
                return f"ಇಂದಿನ ಮಾರುಕಟ್ಟೆ ಬೆಲೆ ಪ್ರತಿ ಕಿಲೋಗೆ {modal:g} ರೂಪಾಯಿ." if modal is not None else "ಮಾರುಕಟ್ಟೆ ಬೆಲೆಯನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ."
            if modal is not None:
                return f"Today's APMC modal price for {crop} in {district} is {modal:g} rupees per kg."
            return f"Checked APMC market rates for {crop} in {district}."

        qty_match = re.search(
            r"(\d+(?:\.\d+)?)\s*(kg|kgs|kilo|kilos|kilogram|quintal|quintals|qtl|ton|tons|tonne|tonnes|"
            r"किलो|क्विंटल|टन|ಕಿಲೋ|ಕ್ವಿಂಟಲ್|ಟನ್|ಕೆಜಿ|ಕಿ\.ಗ್ರಾ)",
            cleaned,
            re.IGNORECASE,
        )
        qty = None
        if qty_match:
            unit = qty_match.group(2).lower()
            if unit in ("ಕೆಜಿ", "ಕಿ.ಗ್ರಾ"):
                unit = "kg"
            qty = normalize_quantity_to_kg(float(qty_match.group(1)), unit)

        remaining = cleaned.replace(qty_match.group(0), " ", 1) if qty_match else cleaned
        price = speech_adapter._extract_price(remaining)
        if price is None:
            match = re.search(r"(?:₹|rs\.?|रुपये|ರೂಪಾಯಿ)\s*(\d+(?:\.\d+)?)", remaining, re.I)
            if match:
                price = float(match.group(1))

        missing = []
        if not crop:
            missing.append("crop_type")
        if qty is None or qty <= 0:
            missing.append("quantity_kg")
        if price is None or price <= 0:
            missing.append("price_per_kg")

        if missing:
            reply_map = {
                "kn": "ದಯವಿಟ್ಟು ಬೆಳೆ, ಅದರ ಪ್ರಮಾಣ ಮತ್ತು ಪ್ರತಿ ಕಿಲೋ ಬೆಲೆಯನ್ನು ಹೇಳಿ.",
                "hi": "कृपया फसल, मात्रा और प्रति किलो कीमत बताएं।",
                "en": f"Please specify {', '.join(missing)}. For example: list 30 kg of tomato at 25 rupees per kg.",
            }
            reply = reply_map.get(language, reply_map["en"])
            await self.execute_tool("clarify_missing_fields", {"missing_fields": missing, "reply_text": reply})
            return reply

        res = await self.execute_tool(
            "create_produce_listing",
            {
                "crop_type": crop,
                "quantity_kg": qty,
                "price_per_kg": price,
                "district": district,
            },
        )
        if language in ("hi", "kn"):
            if res.get("status") == "flagged":
                return "आपकी फसल की जानकारी समीक्षा के लिए भेजी गई है।" if language == "hi" else "ನಿಮ್ಮ ಬೆಳೆ ವಿವರಗಳನ್ನು ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ."
            if res.get("status") != "created":
                return "फसल जोड़ नहीं पाए। फिर कोशिश करें।" if language == "hi" else "ಬೆಳೆಯನ್ನು ಸೇರಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."
            native = next((name for name, value in speech_adapter.CROP_MAPPINGS.items()
                           if value == crop and ("\u0900" <= name[0] <= "\u097f" if language == "hi"
                                                 else "\u0c80" <= name[0] <= "\u0cff")), crop)
            if language == "hi":
                return f"{qty:g} किलो {native} को {price:g} रुपये प्रति किलो के हिसाब से बिक्री के लिए जोड़ा गया है।"
            return f"{qty:g} ಕಿಲೋ {native} ಅನ್ನು ಪ್ರತಿ ಕಿಲೋಗೆ {price:g} ರೂಪಾಯಿಯಂತೆ ಮಾರಾಟಕ್ಕೆ ಸೇರಿಸಲಾಗಿದೆ."
        return res.get("spoken_summary") or res.get("message") or f"Listed {qty:g} kg of {crop} at {price:g} rupees per kg."
