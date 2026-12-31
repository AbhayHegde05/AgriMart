# AgriMart Backend - Speech Adapter
#
# Deterministic transcript -> listing parser for the Kannada/Hindi/English
# voice paths that have no LLM available (``/voice/parse-listing`` and the
# KisanVani offline fallback). It mirrors ``frontend/src/lib/voiceCommands.js``:
# speech recognizers tuned for one accent mangle words spoken in another
# ("inventary", "tomatto", Kannada heard as Latin "eerulli serisi, bele 32"),
# so Latin words match by pronunciation key + small edit tolerance, Indic
# script matches by stem substring, and spoken numbers are understood in
# English, Hindi and Kannada (script and transliterated forms).
import re
import unicodedata
from typing import Dict, Any, Optional

from pydantic import BaseModel, Field

_DIGIT_MAP = {}
for _i in range(10):
    _DIGIT_MAP[chr(0x966 + _i)] = str(_i)  # Devanagari
    _DIGIT_MAP[chr(0xCE6 + _i)] = str(_i)  # Kannada


def _to_latin_digits(text: str) -> str:
    out = unicodedata.normalize("NFC", str(text or "")).replace("\u200c", "").replace("\u200d", "")
    out = "".join(_DIGIT_MAP.get(ch, ch) for ch in out)
    for _ in range(3):  # thousand separators ("1,200", "1,20,000"), not decimals
        out = re.sub(r"(\d),(?=\d{2,3}(?:\D|$))", r"\1", out)
    return out


def _strip_diacritics(w: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", w) if not unicodedata.combining(ch))


def _phonetic_key(word: str) -> str:
    w = re.sub(r"[^a-z]", "", _strip_diacritics(str(word or "").lower()))
    if not w:
        return ""
    for src, dst in (("ph", "f"), ("gh", "g"), ("kh", "k"), ("bh", "b"), ("dh", "d"),
                     ("th", "t"), ("jh", "j"), ("sh", "s"), ("ch", "c"), ("z", "j"), ("qu", "kw")):
        w = w.replace(src, dst)
    w = w.replace("ee", "i").replace("oo", "u").replace("aa", "a").replace("ai", "e")
    w = w.replace("c", "k").replace("v", "b").replace("w", "b").replace("y", "i")
    w = re.sub(r"(.)\1+", r"\1", w)
    if len(w) > 3:
        w = re.sub(r"e$", "", w)
    if len(w) > 5:
        w = re.sub(r"(vannu|annu|alli|ige)$", "", w)
    if len(w) > 4 and w.endswith("s"):
        w = w[:-1]
    return w


def _edit_distance(a: str, b: str) -> int:
    if a == b:
        return 0
    if abs(len(a) - len(b)) > 2:
        return 99
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (0 if ca == cb else 1)))
        prev = cur
    return prev[-1]


def _token_matches_key(token_key: str, target_key: str) -> bool:
    if not token_key or not target_key:
        return False
    if token_key == target_key:
        return True
    shortest = min(len(token_key), len(target_key))
    longest = max(len(token_key), len(target_key))
    if shortest < 4:
        return False
    if _edit_distance(token_key, target_key) <= (2 if longest >= 7 else 1):
        return True
    return (len(target_key) >= 5
            and (token_key.startswith(target_key) or target_key.startswith(token_key))
            and abs(len(token_key) - len(target_key)) <= 3)


def _latin_tokens(text: str) -> list:
    return re.findall(r"[a-z]+", _strip_diacritics(str(text).lower()))


def _all_tokens(text: str) -> list:
    # Split on anything that is not a letter, number or combining mark.
    # Python's \w excludes combining marks (Mn/Mc), which would shred Indic
    # words at their vowel signs ("पचास" -> ["पच", "स"]); categorise by
    # Unicode general category instead (mirrors JS /[^\p{L}\p{M}\p{N}]+/u).
    tokens = []
    current = []
    for ch in str(text):
        if ch == "_" or unicodedata.category(ch)[0] in ("L", "N", "M"):
            current.append(ch)
        elif current:
            tokens.append("".join(current))
            current = []
    if current:
        tokens.append("".join(current))
    return tokens


def _phrase_matches(tokens: list, phrase: str) -> bool:
    p_keys = [k for k in (_phonetic_key(t) for t in _latin_tokens(phrase)) if k]
    if not p_keys:
        return False
    t_keys = [_phonetic_key(t) for t in tokens]
    if len(p_keys) == 1:
        return any(_token_matches_key(k, p_keys[0]) for k in t_keys)
    for i in range(len(t_keys)):
        if not _token_matches_key(t_keys[i], p_keys[0]):
            continue
        j = i + 1
        ok = True
        for pk in p_keys[1:]:
            if j < len(t_keys) and _token_matches_key(t_keys[j], pk):
                j += 1
            elif j + 1 < len(t_keys) and _token_matches_key(t_keys[j + 1], pk):
                j += 2
            else:
                ok = False
                break
        if ok:
            return True
    return False


# --- Spoken numbers (English / Hindi / Kannada, script + transliterated) ---
_LATIN_NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13,
    "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18,
    "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60,
    "seventy": 70, "eighty": 80, "ninety": 90,
    "ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5,
    "chhah": 6, "saat": 7, "aath": 8, "nau": 9, "dus": 10, "gyarah": 11, "baarah": 12,
    "terah": 13, "chaudah": 14, "pandrah": 15, "solah": 16, "satrah": 17, "atharah": 18,
    "unnis": 19, "bees": 20, "tees": 30, "chalees": 40, "pachaas": 50, "assi": 80, "nabbe": 90,
    # Hindi compounds are single words (pacchis = 25, paintis = 35).
    "ikkis": 21, "baais": 22, "teis": 23, "chaubis": 24, "pachis": 25, "pacchis": 25,
    "chhabis": 26, "chhabbis": 26, "sattais": 27, "atthais": 28, "untis": 29,
    "iktis": 31, "iktees": 31, "battis": 32, "taintis": 33, "chauntis": 34, "paintis": 35,
    "chhattis": 36, "saintis": 37, "adtis": 38, "untalis": 39, "unchaalis": 39,
    "iktalis": 41, "bayalis": 42, "chaulis": 44, "paintalis": 45, "paintalees": 45,
    "chaalis": 40, "ikyavan": 51, "pachpan": 55, "painsath": 65, "paensath": 65,
    "pachhattar": 75, "pachasi": 85, "pachanabe": 95, "ikyanabbe": 91,
    "ondu": 1, "onnu": 1, "eradu": 2, "rendu": 2, "mooru": 3, "naalku": 4, "naalu": 4,
    "aidu": 5, "aru": 6, "elu": 7, "entu": 8, "ombattu": 9, "hattu": 10, "hannodu": 11,
    "hanniradu": 12, "hadimooru": 13, "hadinaalku": 14, "hadinaidu": 15, "hadinaru": 16,
    "hadinelu": 17, "hadinentu": 18, "hatombattu": 19, "iruvattu": 20, "iruvattondu": 21,
    "moovattu": 30, "nalvattu": 40, "nalpathu": 40, "aivattu": 50, "aruvattu": 60,
    "eluvattu": 70, "embattu": 80, "thombattu": 90,
    # Kannada compounds joined into one word by Latin recognizers.
    "iruvathaidu": 25, "iruvataidu": 25, "moovathaidu": 35, "moovataidu": 35,
    "nalvathaidu": 45, "nalvataidu": 45, "aivathaidu": 55, "aivataidu": 55,
    "innoru": 200, "munnuru": 300, "nalnuru": 400, "ainuru": 500, "aidunuru": 500,
}
_INDIC_NUMBER_WORDS = {
    "ಒಂದು": 1, "ಎರಡು": 2, "ಮೂರು": 3, "ನಾಲ್ಕು": 4, "ಐದು": 5, "ಆರು": 6, "ಏಳು": 7, "ಎಂಟು": 8,
    "ಒಂಬತ್ತು": 9, "ಹತ್ತು": 10, "ಹನ್ನೊಂದು": 11, "ಹನ್ನೆರಡು": 12, "ಇಪ್ಪತ್ತು": 20, "ಮೂವತ್ತು": 30,
    "ನಲವತ್ತು": 40, "ಐವತ್ತು": 50, "ಅರವತ್ತು": 60, "ಎಪ್ಪತ್ತು": 70, "ಎಂಭತ್ತು": 80, "ತೊಂಬತ್ತು": 90,
    "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पाँच": 5, "छह": 6, "सात": 7, "आठ": 8, "नौ": 9,
    "दस": 10, "बीस": 20, "तीस": 30, "चालीस": 40, "पचास": 50, "साठ": 60, "सत्तर": 70,
    "अस्सी": 80, "नब्बे": 90,
    # Kannada compounds are single words (ಇಪ್ಪತ್ತೈದು = 25); hundreds too.
    "ಹದಿಮೂರು": 13, "ಹದಿನಾಲ್ಕು": 14, "ಹದಿನೈದು": 15, "ಹದಿನಾರು": 16, "ಹದಿನೇಳು": 17,
    "ಹದಿನೆಂಟು": 18, "ಹತ್ತೊಂಬತ್ತು": 19,
    "ಇಪ್ಪತ್ತೊಂದು": 21, "ಇಪ್ಪತ್ತೆರಡು": 22, "ಇಪ್ಪತ್ತಮೂರು": 23, "ಇಪ್ಪತ್ತನಾಲ್ಕು": 24,
    "ಇಪ್ಪತ್ತೈದು": 25, "ಇಪ್ಪತ್ತಾರು": 26, "ಇಪ್ಪತ್ತೇಳು": 27, "ಇಪ್ಪತ್ತೆಂಟು": 28, "ಇಪ್ಪತ್ತೊಂಬತ್ತು": 29,
    "ಮೂವತ್ತೊಂದು": 31, "ಮೂವತ್ತೆರಡು": 32, "ಮೂವತ್ತಮೂರು": 33, "ಮೂವತ್ತನಾಲ್ಕು": 34,
    "ಮೂವತ್ತೈದು": 35, "ಮೂವತ್ತಾರು": 36, "ಮೂವತ್ತೇಳು": 37, "ಮೂವತ್ತೆಂಟು": 38, "ಮೂವತ್ತೊಂಬತ್ತು": 39,
    "ನಲವತ್ತೊಂದು": 41, "ನಲವತ್ತೆರಡು": 42, "ನಲವತ್ತಮೂರು": 43, "ನಲವತ್ತನಾಲ್ಕು": 44,
    "ನಲವತ್ತೈದು": 45, "ನಲವತ್ತಾರು": 46, "ನಲವತ್ತೇಳು": 47, "ನಲವತ್ತೆಂಟು": 48, "ನಲವತ್ತೊಂಬತ್ತು": 49,
    "ಐವತ್ತೊಂದು": 51, "ಐವತ್ತೆರಡು": 52, "ಐವತ್ತಮೂರು": 53, "ಐವತ್ತನಾಲ್ಕು": 54,
    "ಐವತ್ತೈದು": 55, "ಐವತ್ತಾರು": 56, "ಐವತ್ತೇಳು": 57, "ಐವತ್ತೆಂಟು": 58, "ಐವತ್ತೊಂಬತ್ತು": 59,
    "ಅರವತ್ತೊಂದು": 61, "ಅರವತ್ತೈದು": 65, "ಎಪ್ಪತ್ತೈದು": 75, "ಎಂಭತ್ತೈದು": 85,
    "ತೊಂಬತ್ತೈದು": 95, "ತೊಂಬತ್ತೊಂಬತ್ತು": 99,
    "ನೂರೈವತ್ತು": 150, "ಇನ್ನೂರು": 200, "ಮೂರುನೂರು": 300, "ನಾಲ್ನೂರು": 400,
    "ಐನೂರು": 500, "ಐದುನೂರು": 500, "ಆರುನೂರು": 600, "ಏಳುನೂರು": 700,
    "ಎಂಟುನೂರು": 800, "ಒಂಬತ್ತುನೂರು": 900,
    # Hindi compounds are single words too (पच्चीस = 25, इक्यावन = 51).
    "ग्यारह": 11, "बारह": 12, "तेरह": 13, "चौदह": 14, "पंद्रह": 15, "पन्द्रह": 15,
    "सोलह": 16, "सत्रह": 17, "अठारह": 18, "उन्नीस": 19,
    "इक्कीस": 21, "बाईस": 22, "तेईस": 23, "चौबीस": 24, "पच्चीस": 25, "छब्बीस": 26,
    "सत्ताईस": 27, "अट्ठाईस": 28, "उनतीस": 29,
    "इकतीस": 31, "बत्तीस": 32, "तैंतीस": 33, "चौंतीस": 34, "पैंतीस": 35, "छत्तीस": 36,
    "सैंतीस": 37, "अड़तीस": 38, "उनतालीस": 39, "उनचालीस": 39,
    "इकतालीस": 41, "बयालीस": 42, "तैंतालीस": 43, "चौवालीस": 44, "पैंतालीस": 45,
    "छियालीस": 46, "सैंतालीस": 47, "अड़तालीस": 48, "उनचास": 49,
    "इक्यावन": 51, "बावन": 52, "तिरपन": 53, "चौवन": 54, "पचपन": 55, "छप्पन": 56,
    "सत्तावन": 57, "अठावन": 58, "उनसठ": 59,
    "इकसठ": 61, "बासठ": 62, "तिरसठ": 63, "चौंसठ": 64, "पैंसठ": 65, "छियासठ": 66,
    "सड़सठ": 67, "अड़सठ": 68, "उनहत्तर": 69,
    "इकहत्तर": 71, "बहत्तर": 72, "तिहत्तर": 73, "चौहत्तर": 74, "पचहत्तर": 75,
    "छिहत्तर": 76, "सतहत्तर": 77, "अठहत्तर": 78, "उन्यासी": 79,
    "इक्यासी": 81, "बयासी": 82, "तिरासी": 83, "चौरासी": 84, "पचासी": 85, "छियासी": 86,
    "सत्तासी": 87, "अट्ठासी": 88, "नवासी": 89,
    "इक्यानबे": 91, "बानबे": 92, "तिरानबे": 93, "चौरानबे": 94, "पचानबे": 95,
    "छियानबे": 96, "सत्तानबे": 97, "अट्ठानबे": 98, "निन्यानबे": 99,
    "दोसौ": 200, "तीनसौ": 300, "चारसौ": 400, "पाँचसौ": 500,
}
_HUNDRED_WORDS = ["hundred", "sau", "nooru", "ನೂರು", "सौ"]
_THOUSAND_WORDS = ["thousand", "hazaar", "saayira", "ಸಾವಿರ", "हज़ार", "हजार"]
_PHONETIC_NUMBERS = [(_phonetic_key(w), v) for w, v in _LATIN_NUMBER_WORDS.items()]
# Short words that must never be read as numbers via phonetic folding
# (Hindi "aath" = 8 folds to "at"; English "at" is a preposition).
_NUMBER_STOPWORDS = {
    "at", "is", "to", "in", "on", "an", "a", "be", "by", "go", "no", "of", "or", "so",
    "up", "us", "we", "the", "and", "for", "per",
}
_FILLERS = {"and", "ಮತ್ತು", "और"}


def _number_word_kind(token: str) -> Optional[Dict[str, Any]]:
    if token in _INDIC_NUMBER_WORDS:
        return {"type": "value", "value": _INDIC_NUMBER_WORDS[token]}
    if token in _HUNDRED_WORDS:
        return {"type": "hundred"}
    if token in _THOUSAND_WORDS:
        return {"type": "thousand"}
    raw = str(token).lower()
    if raw in _LATIN_NUMBER_WORDS:
        return {"type": "value", "value": _LATIN_NUMBER_WORDS[raw]}
    if raw in _NUMBER_STOPWORDS or not re.fullmatch(r"[a-z]+", raw):
        return None
    # Accent variants only: phonetic-key equality, never edit-distance fuzzy
    # (a ~70-word vocabulary fuzzy-matched against neighbouring crop words
    # such as "tomatto" would misread amounts).
    key = _phonetic_key(token)
    if len(key) < 3:
        return None
    if any(_phonetic_key(w) == key for w in _HUNDRED_WORDS):
        return {"type": "hundred"}
    if any(_phonetic_key(w) == key for w in _THOUSAND_WORDS):
        return {"type": "thousand"}
    for k, v in _PHONETIC_NUMBERS:
        if k == key:
            return {"type": "value", "value": v}
    return None


def _parse_number_sequence(tokens: list) -> Optional[float]:
    total = 0.0
    current = 0.0
    used = False
    for tok in tokens:
        if tok in _FILLERS:
            continue
        kind = _number_word_kind(tok)
        if not kind:
            return None
        if kind["type"] == "hundred":
            current = (current or 1) * 100
        elif kind["type"] == "thousand":
            current = (current or 1) * 1000
            total += current
            current = 0.0
        else:
            current += kind["value"]
        used = True
    return total + current if used else None


def _number_before(tokens: list, idx: int) -> Optional[float]:
    picked = []
    for i in range(idx - 1, -1, -1):
        if _number_word_kind(tokens[i]) or (tokens[i] in _FILLERS and picked):
            picked.insert(0, tokens[i])
        else:
            break
    return _parse_number_sequence(picked) if picked else None


def _number_after(tokens: list, idx: int) -> Optional[float]:
    picked = []
    for i in range(idx + 1, len(tokens)):
        if _number_word_kind(tokens[i]) or (tokens[i] in _FILLERS and picked):
            picked.append(tokens[i])
        elif tokens[i].lower() in ("is", "to", "hai", "है"):
            continue
        else:
            break
    return _parse_number_sequence(picked) if picked else None


_UNIT_MULTIPLIERS = [
    ("kg", 1), ("kgs", 1), ("kilo", 1), ("kilos", 1), ("kilogram", 1), ("kilograms", 1),
    ("quintal", 100), ("quintals", 100), ("kwintal", 100), ("qtl", 100),
    ("ton", 1000), ("tons", 1000), ("tonne", 1000), ("tonnes", 1000),
]
_INDIC_UNITS = {
    "किलो": 1, "किलोग्राम": 1, "क्विंटल": 100, "टन": 1000,
    "ಕಿಲೋ": 1, "ಕೆಜಿ": 1, "ಕಿಲೋಗ್ರಾಂ": 1, "ಕ್ವಿಂಟಾಲ್": 100, "ಕ್ವಿಂಟಲ್": 100, "ಟನ್": 1000,
}


def _unit_multiplier(token: str) -> Optional[float]:
    if token in _INDIC_UNITS:
        return _INDIC_UNITS[token]
    if not re.fullmatch(r"[a-z]+", str(token).lower()):
        return None
    key = _phonetic_key(token)
    for w, mult in _UNIT_MULTIPLIERS:
        if _phonetic_key(w) == key:
            return mult
    if len(key) < 5:  # "kili" (chilli) is one edit from "kilo": not a unit
        return None
    for w, mult in _UNIT_MULTIPLIERS:
        wk = _phonetic_key(w)
        if len(wk) >= 5 and _token_matches_key(key, wk):
            return mult
    return None


_CURRENCY_WORDS = ["rs", "rupees", "rupee", "rupayi", "rupaayi", "rupai", "roopayi", "rupay"]


def _is_currency_token(token: str) -> bool:
    if str(token).startswith(("ರೂಪಾಯಿ", "रुपये", "रुपया")):
        return True
    if not re.fullmatch(r"[a-z]+", str(token).lower()):
        return False
    key = _phonetic_key(token)
    return any(_token_matches_key(key, _phonetic_key(w)) for w in _CURRENCY_WORDS)


class ListingData(BaseModel):
    crop_type: str = Field(default="Tomato")
    qty_avail: float = Field(default=100.0)
    price: float = Field(default=28.0)
    district: str = Field(default="Bangalore Urban")


class SpeechAdapter:
    CROP_MAPPINGS = {
        "ಟೊಮೇಟೊ": "Tomato", "ಟೊಮೆಟೊ": "Tomato", "ಟೊಮ್ಯಾಟೋ": "Tomato", "ಟಮೋಟಾ": "Tomato", "टमाटर": "Tomato",
        "ಟೊಮ್ಯಾಟೊ": "Tomato", "ಟೊಮಾಟೊ": "Tomato", "tamatar": "Tomato", "tomato": "Tomato",
        "tomatoes": "Tomato",
        "ಈರುಳ್ಳಿ": "Onion", "प्याज़": "Onion", "प्याज": "Onion", "eerulli": "Onion",
        "irulli": "Onion", "pyaaz": "Onion", "pyaj": "Onion", "onion": "Onion",
        "ಆಲೂಗಡ್ಡೆ": "Potato", "आलू": "Potato", "aloo": "Potato", "aalu": "Potato",
        "potato": "Potato",
        "ಅಕ್ಕಿ": "Rice", "ಭತ್ತ": "Rice", "चावल": "Rice", "धान": "Rice",
        "akki": "Rice", "bhatta": "Rice", "chawal": "Rice", "rice": "Rice",
        "ರಾಗಿ": "Ragi", "ragi": "Ragi",
        "ತೆಂಗಿನಕಾಯಿ": "Coconut", "नारियल": "Coconut", "coconut": "Coconut",
        "ಮೆಣಸಿನಕಾಯಿ": "Chilli", "ಕೆಂಪುಮೆಣಸು": "Chilli", "मिर्च": "Chilli",
        "menasinakaayi": "Chilli", "menasu": "Chilli", "mirchi": "Chilli",
        "chilli": "Chilli", "chili": "Chilli",
        "ಬಾಳೆಹಣ್ಣು": "Banana", "केला": "Banana", "baalehannu": "Banana", "banana": "Banana",
        "ಮಾವಿನಕಾಯಿ": "Mango", "ಮಾವಿನಹಣ್ಣು": "Mango", "आम": "Mango", "mango": "Mango",
        "गेहूं": "Wheat", "गेहूँ": "Wheat", "ಗೋಧಿ": "Wheat",
        "gehun": "Wheat", "wheat": "Wheat",
        "मक्का": "Maize", "ಜೋಳ": "Maize", "ಮೆಕ್ಕೆಜೋಳ": "Maize",
        "mekkejola": "Maize", "maize": "Maize", "corn": "Maize",
        "ಕಬ್ಬು": "Sugarcane", "गन्ना": "Sugarcane", "sugarcane": "Sugarcane",
        "ಕಡಲೆಕಾಯಿ": "Groundnut", "मूंगफली": "Groundnut", "groundnut": "Groundnut",
        "ಹತ್ತಿ": "Cotton", "कपास": "Cotton", "cotton": "Cotton",
        "ಅರಿಶಿನ": "Turmeric", "हल्दी": "Turmeric", "arishina": "Turmeric",
        "haldi": "Turmeric", "turmeric": "Turmeric",
        "ಶುಂಠಿ": "Ginger", "अदरक": "Ginger", "ginger": "Ginger",
        "ಬದನೆಕಾಯಿ": "Brinjal", "badnekayi": "Brinjal", "baingan": "Brinjal", "brinjal": "Brinjal",
        "ಬೆಂಡೆಕಾಯಿ": "Okra", "bhindi": "Okra", "okra": "Okra",
        "ಎಲೆಕೋಸು": "Cabbage", "cabbage": "Cabbage",
        "ಹೂಕೋಸು": "Cauliflower", "cauliflower": "Cauliflower",
        "ಗಜ್ಜರಿ": "Carrot", "गाजर": "Carrot", "carrot": "Carrot",
        "ಕುಂಬಳಕಾಯಿ": "Pumpkin", "pumpkin": "Pumpkin",
        "ಬೀಟ್ರೂಟ್": "Beetroot", "beetroot": "Beetroot",
    }

    DISTRICT_MAPPINGS = {
        "ಬೆಂಗಳೂರು": "Bangalore Urban", "बेंगलुरु": "Bangalore Urban",
        "ಬೆಂಗಳೂರಿನಲ್ಲಿ": "Bangalore Urban", "bangalore": "Bangalore Urban",
        "bengaluru": "Bangalore Urban", "banglore": "Bangalore Urban",
        "ಮೈಸೂರು": "Mysore", "मैसूर": "Mysore", "ಮೈಸೂರಿನಲ್ಲಿ": "Mysore",
        "mysore": "Mysore", "mysuru": "Mysore",
        "ಹುಬ್ಬಳ್ಳಿ": "Hubli", "हुबली": "Hubli", "ಹುಬ್ಬಳ್ಳಿಯಲ್ಲಿ": "Hubli",
        "hubli": "Hubli", "hubballi": "Hubli",
        "ಧಾರವಾಡ": "Dharwad", "dharwad": "Dharwad",
        "ಮಂಗಳೂರು": "Mangalore", "mangalore": "Mangalore", "mangaluru": "Mangalore",
        "ಬೆಳಗಾವಿ": "Belgaum", "belgaum": "Belgaum", "belagavi": "Belgaum",
        "ಕಲಬುರ್ಗಿ": "Kalaburagi", "kalaburagi": "Kalaburagi", "gulbarga": "Kalaburagi",
        "ಬಳ್ಳಾರಿ": "Bellary", "bellary": "Bellary", "ballari": "Bellary",
        "ತುಮಕೂರು": "Tumkur", "tumkur": "Tumkur", "tumakuru": "Tumkur",
        "ಕೋಲಾರ": "Kolar", "kolar": "Kolar",
        "ಮಂಡ್ಯ": "Mandya", "mandya": "Mandya",
        "ಹಾಸನ": "Hassan", "hassan": "Hassan",
        "ರಾಯಚೂರು": "Raichur", "raichur": "Raichur",
    }

    UNIT_MAPPINGS = {w: m for w, m in _UNIT_MULTIPLIERS}
    UNIT_MAPPINGS.update(_INDIC_UNITS)

    def parse(self, raw_text: str, language: str = "en") -> ListingData:
        text = _to_latin_digits(raw_text)
        crop = self._extract_crop(text)
        qty = self._extract_quantity(text)
        price = self._extract_price(text)
        if not crop or qty is None or price is None:
            raise ValueError(
                "Could not extract crop, quantity and price from speech "
                f"(crop={crop}, quantityKg={qty}, pricePerKg={price})"
            )
        district = self._extract_district(text) or "Bangalore Urban"
        return ListingData(crop_type=crop, qty_avail=qty, price=price, district=district)

    def _crop_tokens(self, text: str) -> list:
        # Unit/currency/number tokens are not crops ("kilo" must not
        # fuzzy-match "chilli"); a token equal to a crop alias key is kept.
        crop_keys = {
            _phonetic_key(a) for a in self.CROP_MAPPINGS if " " not in a and a.isascii()
        }
        return [
            tok for tok in _latin_tokens(text)
            if _phonetic_key(tok) in crop_keys
            or (_unit_multiplier(tok) is None and not _is_currency_token(tok)
                and not _number_word_kind(tok))
        ]

    def _extract_crop(self, text: str) -> Optional[str]:
        text_lower = _to_latin_digits(text).lower()
        tokens = self._crop_tokens(text_lower)
        for vernacular, english in self.CROP_MAPPINGS.items():
            if not vernacular.isascii():
                if vernacular.lower() in text_lower:
                    return english
            elif _phrase_matches(tokens, vernacular):
                return english
        return None

    def _extract_quantity(self, text: str) -> Optional[float]:
        text = _to_latin_digits(text)
        digit = re.search(
            r"(\d+(?:\.\d+)?)\s*(kg|kgs|kilograms?|kilos?|killograms?|किलो|किलोग्राम|"
            r"ಕಿಲೋ|ಕೆಜಿ|ಕಿಲೋಗ್ರಾಂ|quintals?|kwintals?|qtl|क्विंटल|ಕ್ವಿಂಟಾಲ್|ಕ್ವಿಂಟಲ್|"
            r"tonnes?|tons?|टन|ಟನ್)",
            text, re.IGNORECASE,
        )
        if digit:
            unit = digit.group(2).lower()
            if re.search(r"quintal|kwintal|qtl|क्विंटल|ಕ್ವಿಂಟಾ", unit):
                return float(digit.group(1)) * 100
            if re.match(r"ton|टन|ಟನ್", unit):
                return float(digit.group(1)) * 1000
            return float(digit.group(1))
        tokens = _all_tokens(text.lower())
        for i, tok in enumerate(tokens):
            merged = re.fullmatch(r"(\d+(?:\.\d+)?)([a-z]+)", tok)
            if merged:
                mult = _unit_multiplier(merged.group(2))
                if mult is not None:
                    return float(merged.group(1)) * mult
            if re.fullmatch(r"\d+(?:\.\d+)?", tok) and i + 1 < len(tokens):
                mult = _unit_multiplier(tokens[i + 1])
                if mult is not None:
                    return float(tok) * mult
        for i, tok in enumerate(tokens):
            mult = _unit_multiplier(tok)
            if mult is None:
                continue
            value = _number_before(tokens, i)
            if value is not None:
                return value * mult
        return None

    def _extract_price(self, text: str) -> Optional[float]:
        text = _to_latin_digits(text)
        lowered = text.lower()
        patterns = [
            r"(\d+(?:\.\d+)?)\s*(?:rs\.?|rupees?|rupaye|rupayi|₹|रुपये|रूपए|ರೂಪಾಯಿ)\s*(?:per|for|prati|प्रति|ಪ್ರತಿ)?\s*(?:kg|kilo|kilogram|किलो|ಕಿಲೋ|ಕೆಜಿ)",
            r"(?:per|prati|प्रति|ಪ್ರತಿ)\s*(?:kg|kilo|kilogram|किलो|ಕಿಲೋ|ಕೆಜಿ)[^\d]{0,12}(\d+(?:\.\d+)?)",
            r"(\d+(?:\.\d+)?)\s*(?:per|\/)\s*(?:kg|kilo|kilogram|किलो|ಕಿಲೋ|ಕೆಜಿ)",
            r"(?:price|rate|belei?|bhav|(?<![a-z])dar|(?<![a-z])at|@|भाव|दर|ಬೆಲೆ|ದರ)[^\d]{0,8}?(\d+(?:\.\d+)?)",
            r"(\d+(?:\.\d+)?)\s*(?:rs\.?|rupees?|rupaye|rupayi|रुपये|ರೂಪಾಯಿ)",
        ]
        for pattern in patterns:
            match = re.search(pattern, lowered)
            if match:
                return float(match.group(1))
        tokens = _all_tokens(lowered)
        for i, tok in enumerate(tokens):
            if _is_currency_token(tok):
                value = _number_before(tokens, i)
                if value is None:
                    value = _number_after(tokens, i)
                if value is not None:
                    return value
        for i, tok in enumerate(tokens):
            if tok in ("per", "prati", "प्रति", "ಪ್ರತಿ"):
                value = _number_before(tokens, i)
                if value is not None:
                    return value
        for i, tok in enumerate(tokens):
            if (re.fullmatch(r"price|rate|bele|belei|bhav|dar|भाव|दर|ಬೆಲೆ|ದರ", tok)
                    or tok.startswith("ಬೆಲೆ")):
                value = _number_after(tokens, i)
                if value is not None:
                    return value
        return None

    def _extract_district(self, text: str) -> Optional[str]:
        text_lower = _to_latin_digits(text).lower()
        for vernacular, english in self.DISTRICT_MAPPINGS.items():
            if vernacular.lower() in text_lower:
                return english
        tokens = _latin_tokens(text_lower)
        for vernacular, english in self.DISTRICT_MAPPINGS.items():
            if vernacular.isascii() and _phrase_matches(tokens, vernacular):
                return english
        return None


speech_adapter = SpeechAdapter()


def parse_listing_from_speech(raw_text: str, language: str = "en") -> Dict[str, Any]:
    return speech_adapter.parse(raw_text, language).model_dump()


def find_crop_name(text: str) -> Optional[str]:
    """Canonical crop name (e.g. ``Tomato``) for any en/hi/kn utterance."""
    return speech_adapter._extract_crop(text)


def find_district_name(text: str) -> Optional[str]:
    """Canonical district name (e.g. ``Bangalore Urban``) for an utterance."""
    return speech_adapter._extract_district(text)
