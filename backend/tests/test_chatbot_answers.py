"""Chat answers must be plain spoken text: no markdown, no emojis, no raw JSON."""

import asyncio

from app.services.chatbot_service import ChatQuery, ChatbotService
from app.services.market_service import APMCRate


class FakeMarketService:
    def get_apmc_rates(self, district, crop=None):
        return [
            APMCRate(district="Bangalore Urban", crop_type="Tomato", min_price=20.29,
                     max_price=34.35, modal_price=26.93, market_name="Yeshwanthpur APMC",
                     date="2026-12-31"),
            APMCRate(district="Bangalore Urban", crop_type="Tomato", min_price=21.59,
                     max_price=32.46, modal_price=26.38, market_name="K R Market",
                     date="2026-12-31"),
        ]

    def get_crop_arrivals(self, district, crop):
        return {"crop_type": crop, "district": district, "arrivals_7d": 120,
                "arrivals_30d": 480, "avg_daily_arrival": 17, "markets_reporting": 4}


def assert_plain(answer: str):
    assert "**" not in answer
    assert "`" not in answer
    assert "{" not in answer and "}" not in answer
    assert "📊" not in answer and "💡" not in answer and "🌾" not in answer and "📦" not in answer


def test_price_answer_is_plain_text():
    svc = ChatbotService(None, FakeMarketService())
    resp = asyncio.run(svc.process_query(ChatQuery(
        query="Tomato price in Bangalore", user_id="u1", user_role="buyer")))
    assert_plain(resp.answer)
    avg = (26.93 + 26.38) / 2
    assert f"{avg:.2f}" in resp.answer
    assert resp.data["rates"][0]["market_name"] == "Yeshwanthpur APMC"


def test_kannada_and_transliterated_price_queries():
    svc = ChatbotService(None, FakeMarketService())
    resp = asyncio.run(svc.process_query(ChatQuery(
        query="ಟೊಮೆಟೊ ಬೆಲೆ ಬೆಂಗಳೂರಿನಲ್ಲಿ", user_id="u1", user_role="buyer")))
    assert_plain(resp.answer)
    assert resp.data["crop"] == "Tomato"

    resp = asyncio.run(svc.process_query(ChatQuery(
        query="eerulli bele maisuru alli", user_id="u1", user_role="buyer")))
    assert resp.data["crop"] == "Onion"


def test_forecast_and_arrival_answers_are_plain():
    svc = ChatbotService(None, FakeMarketService())
    forecast = asyncio.run(svc.process_query(ChatQuery(
        query="Best time to buy Rice this month", user_id="u1", user_role="buyer")))
    assert_plain(forecast.answer)
    arrivals = asyncio.run(svc.process_query(ChatQuery(
        query="Tomato arrivals in Bangalore", user_id="u1", user_role="buyer")))
    assert_plain(arrivals.answer)
    assert "480" in arrivals.answer
