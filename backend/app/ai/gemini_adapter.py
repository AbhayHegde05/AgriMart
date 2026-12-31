"""Server-side AgriGemini integration for the farmer and buyer portals."""

from typing import Optional

import httpx

from app.core.config import Settings


# Keep the assistant's example catalogue separate from the user's question.
AGRIMART_CONTEXT = """You are AgriGemini, the AI assistant for AgriMart, an Indian
agricultural marketplace. Answer in two or three concise sentences. The following
are example listings. Direct users to the catalogue for live availability and rates.

- Grade A tomatoes, INR 28/kg, Ramesh Gowda, Bangalore Urban, 96% trust score.
- Hassan Premium potatoes, INR 22/kg, Manjunath H, Hassan, 89% trust score.
- Red Nashik onions, INR 32/kg, Suresh Patil, Hubli, 94% trust score, group pool.
- Sona Masoori rice, INR 44/kg, Mahesh Gowda, Mandya, 98% trust score, group pool.
- Organic ragi, INR 36/kg, Venkatappa K, Kolar, 91% trust score.
- Byadgi Grade 1 chilli, INR 84/kg, Basavarajappa, Dharwad, 95% trust score.
- Alphonso / Badami mangoes, INR 95/kg, Anjanappa K, Kolar, 97% trust score.
- Tiptur tender coconuts, INR 26/piece, Siddaiah T, Tumkur, 92% trust score.

KisanVani supports voice listings in Kannada, Hindi and English. Crop Doctor
combines leaf analysis and weather. Other features include escrow release on
delivery approval, driver and vehicle tracking, dispatch stages (Picked Up,
In Transit, Arrived), and group buying pools with 8-15% discounts."""


async def generate_answer(query: str, settings: Settings, language: Optional[str] = None) -> Optional[str]:
    target = {"en": "Indian English", "hi": "Hindi in Devanagari", "kn": "Kannada in Kannada script"}.get(language)
    instructions = AGRIMART_CONTEXT
    if target:
        instructions += (
            f"\nWrite the ENTIRE reply in {target}, in its native script. "
            "Do not use English words, English sentences, or Latin script at all — "
            "transliterate proper names (people, places, crops) into the target script instead. "
            "Digits may stay as Western digits. Use natural, spoken sentences without Markdown. "
            "Never impersonate a farmer."
        )
    """Return only the answer. Provider errors and credentials stay on the server."""
    if not settings.GEMINI_API_KEY:
        return None

    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_MODEL}:generateContent"
    )
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            response = await client.post(
                url,
                headers={"x-goog-api-key": settings.GEMINI_API_KEY},
                json={
                    "system_instruction": {"parts": [{"text": instructions}]},
                    "contents": [{"role": "user", "parts": [{"text": query}]}],
                },
            )
            response.raise_for_status()
            text = response.json()["candidates"][0]["content"]["parts"][0]["text"]
            return text.strip() if isinstance(text, str) else None
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        return None
