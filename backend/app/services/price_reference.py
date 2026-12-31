# AgriMart Backend - Shared district price reference
# Single source of truth for district median prices used by fraud scoring,
# price insights and negotiation suggestions.
from datetime import datetime
from typing import Dict, Optional

# District medians (INR per kg unless the crop is sold per piece, e.g. Coconut)
DISTRICT_MEDIANS: Dict[str, Dict[str, float]] = {
    "Bangalore Urban": {"Tomato": 28, "Onion": 32, "Potato": 22, "Rice": 48},
    "Mysore": {"Tomato": 26, "Onion": 30, "Potato": 20, "Ragi": 34},
    "Hubli": {"Tomato": 24, "Onion": 28, "Potato": 18, "Maize": 21},
    "Mangalore": {"Tomato": 30, "Onion": 35, "Potato": 24, "Coconut": 20},
    "Belgaum": {"Tomato": 23, "Onion": 27, "Potato": 19, "Sugarcane": 3.2},
}

# Crop-season baseline table (INR per kg) used when no district median exists.
CROP_SEASONAL_BASE: Dict[str, float] = {
    "Tomato": 26.0, "Onion": 30.0, "Potato": 20.0, "Rice": 46.0, "Wheat": 32.0,
    "Maize": 22.0, "Ragi": 35.0, "Coconut": 20.0, "Banana": 38.0, "Mango": 65.0,
    "Chilli": 85.0, "Cabbage": 16.0, "Cauliflower": 24.0, "Brinjal": 22.0,
    "Okra": 28.0, "Cotton": 64.0, "Sugarcane": 3.2, "Soybean": 48.0,
    "Groundnut": 58.0,
}

# Deterministic month -> seasonal multiplier (glut months cheaper, lean months dearer)
MONTH_SEASON_FACTORS = {
    1: 1.05, 2: 1.04, 3: 1.02, 4: 1.00, 5: 0.98, 6: 0.95,
    7: 0.94, 8: 0.96, 9: 1.00, 10: 1.03, 11: 1.05, 12: 1.06,
}


def normalize_district(district: str) -> str:
    """Map common aliases/spellings onto canonical district labels."""
    raw = (district or "").strip()
    if not raw:
        return "Bangalore Urban"
    lowered = raw.lower()
    if "bangalore" in lowered or "bengaluru" in lowered:
        return "Bangalore Urban"
    for known in DISTRICT_MEDIANS:
        if known.lower() == lowered or known.lower() in lowered or lowered in known.lower():
            return known
    return raw.title()


def normalize_crop(crop_type: str) -> str:
    return (crop_type or "").strip().title() or "Tomato"


def district_median_price(district: str, crop_type: str) -> Optional[float]:
    """Return the district median for a crop, or None when unknown."""
    crop = normalize_crop(crop_type)
    district_crops = DISTRICT_MEDIANS.get(normalize_district(district), {})
    for crop_name, price in district_crops.items():
        if crop_name.lower() == crop.lower():
            return float(price)
    return None


def seasonal_factor(month: Optional[int] = None) -> float:
    month = month or datetime.now().month
    return MONTH_SEASON_FACTORS.get(month, 1.0)


def heuristic_median_price(
    district: str, crop_type: str, month: Optional[int] = None
) -> float:
    """Deterministic crop-season fallback median (no randomness)."""
    direct = district_median_price(district, crop_type)
    if direct is not None:
        return round(direct, 2)
    crop = normalize_crop(crop_type)
    base = CROP_SEASONAL_BASE.get(crop, 30.0)
    return round(base * seasonal_factor(month), 2)


def suggest_counter_price(
    asking_price: float, buyer_offer: float, market_median: Optional[float] = None
) -> float:
    """Deterministic negotiation suggestion between offer and asking price.

    Starts from the midpoint, then pulls it toward the district median when a
    median is known: an asking price far above the median earns a counter
    closer to the buyer's offer, and vice versa. The result is always clamped
    inside [buyer_offer, asking_price] so it never asks either side to move
    past the other party's stated position.
    """
    asking = float(asking_price)
    offer = float(buyer_offer)
    if asking <= 0 or offer <= 0:
        raise ValueError("asking_price and buyer_offer must be positive")
    if offer >= asking:
        return round(asking, 2)
    suggestion = (asking + offer) / 2.0
    if market_median and float(market_median) > 0:
        median = float(market_median)
        # Weight the median into the midpoint: 60% midpoint, 40% median.
        suggestion = 0.6 * suggestion + 0.4 * median
    suggestion = max(offer, min(asking, suggestion))
    return round(suggestion, 2)
