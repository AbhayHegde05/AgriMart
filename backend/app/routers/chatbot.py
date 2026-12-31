# AgriMart Backend - Chatbot Router
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.ai.gemini_adapter import generate_answer
from app.core.config import Settings, get_settings
from app.core.deps import get_current_user, get_supabase
from app.services.chatbot_service import ChatbotService, ChatQuery
from app.services.market_service import MarketService
from app.services.price_reference import heuristic_median_price, normalize_crop, suggest_counter_price


router = APIRouter()


class AssistantRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000, pattern=r"\S")
    language: Optional[str] = Field(default=None, pattern="^(en|hi|kn)$")


class AssistantResponse(BaseModel):
    answer: str


@router.post("/assistant", dependencies=[Depends(get_current_user)])
async def assistant(
    request: AssistantRequest, settings: Settings = Depends(get_settings)
) -> AssistantResponse:
    answer = await generate_answer(request.query.strip(), settings, language=request.language)
    if not answer:
        raise HTTPException(status_code=503, detail="Assistant unavailable")
    return AssistantResponse(answer=answer)


class ChatRequest(BaseModel):
    query: str = Field(..., description="Natural language query")
    user_id: str = Field(..., description="Supabase user ID")
    user_role: str = Field(..., description="User role: farmer, buyer, admin")
    context: dict = Field(default_factory=dict)


class ChatResponseModel(BaseModel):
    answer: str
    data: Optional[dict] = None
    suggestions: list = []


# Dependency
def get_chatbot_service(supabase_client=Depends(get_supabase)) -> ChatbotService:
    market_service = MarketService(supabase_client)
    return ChatbotService(supabase_client, market_service)


class NegotiationSuggestRequest(BaseModel):
    listing_id: Optional[str] = None
    asking_price: float = Field(gt=0, le=1_000_000)
    buyer_offer: float = Field(gt=0, le=1_000_000)
    district: Optional[str] = Field(default=None, max_length=100)
    crop_type: Optional[str] = Field(default=None, max_length=100)


class NegotiationSuggestResponse(BaseModel):
    suggested_counter: float
    rationale: str
    market_median: float


@router.post(
    "/negotiation-suggest",
    response_model=NegotiationSuggestResponse,
    dependencies=[Depends(get_current_user)],
)
async def negotiation_suggest(request: NegotiationSuggestRequest):
    """Deterministic counter-offer suggestion anchored to the district median.

    No provider call: the suggestion is computed from the shared price
    reference table (same medians fraud scoring uses), so it is cheap,
    testable, and identical for identical inputs.
    """
    median = heuristic_median_price(request.district or "", normalize_crop(request.crop_type or ""))
    try:
        counter = suggest_counter_price(request.asking_price, request.buyer_offer, median)
    except ValueError:
        raise HTTPException(status_code=422, detail="Prices must be positive") from None
    if request.buyer_offer >= request.asking_price:
        rationale = "Your offer already meets the asking price; no counter needed."
    elif counter >= request.asking_price:
        rationale = "The asking price is at or below the district median, so little room to negotiate."
    elif counter <= request.buyer_offer:
        rationale = "The asking price is well above the district median; your offer is already competitive."
    else:
        rationale = (
            f"Midpoint between your offer and the asking price, adjusted toward "
            f"the district median of {median:.2f}."
        )
    return NegotiationSuggestResponse(
        suggested_counter=counter,
        rationale=rationale,
        market_median=round(median, 2),
    )


@router.post("/demand-forecast", response_model=ChatResponseModel)
async def demand_forecast(
    request: ChatRequest,
    chatbot: ChatbotService = Depends(get_chatbot_service)
):
    """
    Demand forecast chatbot endpoint.
    Answers questions about prices, arrivals, trends, buying/selling.
    """
    try:
        chat_query = ChatQuery(
            query=request.query,
            user_id=request.user_id,
            user_role=request.user_role,
            context=request.context
        )
        result = await chatbot.process_query(chat_query)
        return ChatResponseModel(
            answer=result.answer,
            data=result.data,
            suggestions=result.suggestions
        )
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Chatbot error",
        ) from None


@router.get("/sample-queries")
async def get_sample_queries():
    """Return sample queries for each user role"""
    return {
        "farmer": [
            "Tomato price in Bangalore",
            "Price trend for Ragi in Mysore",
            "How to create a listing?",
            "Best time to sell Onion",
            "Grade my crop using camera"
        ],
        "buyer": [
            "Onion arrivals in Bangalore",
            "Cheapest Tomato near me",
            "Join pool order for Potato",
            "Market forecast for next week",
            "Track my order"
        ],
        "admin": [
            "System metrics",
            "Pending verifications",
            "Fraud alerts today",
            "Dispute resolution queue",
            "Kiosk registrations"
        ]
    }
