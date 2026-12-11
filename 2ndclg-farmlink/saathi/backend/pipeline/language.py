from ..config import settings
from ..services.logging import logger


LANG_MAP = {
    "hi-IN": "hindi",
    "mr-IN": "marathi",
    "en-IN": "english",
}


def detect_language(text: str) -> str:
    lower = text.lower()
    devanagari = any("\u0900" <= c <= "\u097F" for c in text)
    if devanagari:
        marathi_markers = ["आहे", "कांदा", "मला ", " कशी", "सांगा", "दाखवा", "शकतो", "करायच"]
        if any(m in text for m in marathi_markers):
            return "mr-IN"
        return "hi-IN"
    hindi_words = ["mujhe", "batao", "kya", "hai", "mera", "bilo", "nahi", "batayein", "karta", "hukum", "karun", "dikhao", "chahiye", "bole", "sakta", "aapka", "aaj", "ka", "ke", "ki", "ko"]
    marathi_words = ["mala", "dakhv", "kashi", "ahe", "kay", "karaych", "sang", "shakto"]
    hinglish = ["mera", "hai", "buyer", "dhundho", "kilo", "tomato", "list", "kar", "do", "batao", "nashik"]
    english = ["show", "me", "the", "please", "want", "need", "find", "search", "price", "today"]
    hindi_score = sum(1 for w in hindi_words if w in lower)
    marathi_score = sum(1 for w in marathi_words if w in lower)
    hinglish_score = sum(1 for w in hinglish if w in lower)
    english_score = sum(1 for w in english if w in lower)
    if english_score > 0 and hindi_score == 0 and marathi_score == 0:
        return "en-IN"
    if marathi_score > hindi_score and marathi_score > 0:
        return "mr-IN"
    if hindi_score > 0 or hinglish_score > 0:
        return "hi-IN"
    return "en-IN"


def get_language_name(lang_code: str) -> str:
    return LANG_MAP.get(lang_code, "english")


def should_respond_in(lang_code: str) -> str:
    if lang_code == "mr-IN":
        return "mr-IN"
    if lang_code == "hi-IN":
        return "hi-IN"
    return "en-IN"


