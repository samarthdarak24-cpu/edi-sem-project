"""Multilingual intent + entity fallback.

The trained TF-IDF model is used when present. Without it, deterministic
keyword rules still cover all six intents, so the assistant never silently
answers every question as a price query. Replies are templates, not a
native-speaker-reviewed corpus.
"""
from pathlib import Path

import joblib
from fastapi import APIRouter
from pydantic import BaseModel
from rapidfuzz import fuzz, process

ROOT = Path(__file__).resolve().parents[1]

router = APIRouter(prefix="/ml", tags=["chat"])

CROP_NAMES = {
    "hi": "टमाटर गेहूँ प्याज आलू मक्का",
    "mr": "टोमॅटो गहू कांदा बटाटा मका",
    "kn": "ಟೊಮೇಟೊ ಗೋಧಿ ಈರುಳ್ಳಿ ಆಲೂಗಡ್ಡೆ ಜೋಳ",
    "te": "టమాటా గోధుమ ఉల్లి బంగాళదుంప మొక్కజొన్న",
    "ta": "தக்காளி கோதுமை வெங்காயம் உருளைக்கிழங்கு சோளம்",
    "pa": "ਟਮਾਟਰ ਕਣਕ ਪਿਆਜ਼ ਆਲੂ ਮੱਕੀ",
}
CANONICAL = ["tomato", "wheat", "onion", "potato", "maize"]

# Inflected / alternate surface forms that the nominative gazetteer misses.
# Marathi in particular declines the crop name ("गहू" -> "गव्हाचा" = "of wheat"),
# so matching only the nominative stem drops the entity on ordinary speech.
CROP_VARIANTS = {
    "wheat": ["गेहूं", "गेहूँ", "गव्हाचा", "गव्हाची", "गव्हाला", "गहू", "கோதுமை", "గోధుమ", "ಗೋಧಿ", "ਕਣਕ", "wheat"],
    "tomato": ["टमाटर", "टोमॅटो", "டோமாடோ", "தக்காளி", "టమాటా", "ಟೊಮೇಟೊ", "ਟਮਾਟਰ", "tomato"],
    "onion": ["प्याज", "कांदा", "कांद्याचा", "வெங்காயம்", "ఉల్లి", "ಈರುಳ್ಳಿ", "ਪਿਆਜ਼", "onion"],
    "potato": ["आलू", "बटाटा", "बटाट्याचा", "உருளைக்கிழங்கு", "బంగాళదుంప", "ಆಲೂಗಡ್ಡೆ", "ਆਲੂ", "potato"],
    "maize": ["मक्का", "मका", "மக்காச்சோளம்", "సోలం", "ಮೆಕ್ಕೆಜೋಳ", "ਮੱਕੀ", "maize", "corn"],
}

# A deliberately small gazetteer. Fuzzy matching is used because farmers may
# type a variant spelling; canonical output is always English for storage.
DISTRICT_NAMES = {
    "pune": ["पुणे", "पुणे", "ಪುಣೆ", "పుణె", "புனே", "ਪੁਣੇ", "pune"],
    "nashik": ["नाशिक", "नाशिक", "ನಾಶಿಕ್", "నాసిక్", "நாசிக்", "ਨਾਸ਼ਿਕ", "nashik"],
    "mumbai": ["मुंबई", "मुंबई", "ಮುಂಬೈ", "ముంబై", "மும்பை", "ਮੁੰਬਈ", "mumbai"],
    "nagpur": ["नागपुर", "नागपूर", "ನಾಗಪುರ", "నాగపూర్", "நாக்பூர்", "ਨਾਗਪੁਰ", "nagpur"],
    "bengaluru": ["बेंगलुरु", "बंगळुरू", "ಬೆಂಗಳೂರು", "బెంగళూరు", "பெங்களூரு", "ਬੰਗਲੌਰ", "bengaluru"],
    "delhi": ["दिल्ली", "दिल्ली", "ದೆಹಲಿ", "ఢిల్లీ", "டெல்லி", "ਦਿੱਲੀ", "delhi"],
    "ludhiana": ["लुधियाना", "लुधियाना", "ಲುಧಿಯಾನಾ", "లుధియానా", "லுதியானா", "ਲੁਧਿਆਣਾ", "ludhiana"],
}

REPLIES = {
    "hi": {
        "price_query": "{crop} का भाव जानने के लिए मंडी भाव देखें।",
        "weather_advisory": "आज मौसम सामान्य है, खेत की नमी जांचें।",
        "scheme_info": "पीएम-किसान और पीएमएफबीआई योजनाएं उपलब्ध हैं।",
        "market_linkage": "आपके लिए 3 खरीदार मिले हैं।",
        "complaint": "शिकायत दर्ज करने के लिए आर्डर चुनें।",
        "navigation": "डैशबोर्ड पर जाएं।",
    },
    "mr": {
        "price_query": "{crop} चा भाव जाणून घेण्यासाठी मंडी भाव पहा.",
        "weather_advisory": "आज हवामान सामान्य आहे, जमिनीतील ओलावा तपासा.",
        "scheme_info": "पीएम-किसान आणि पीएमएफबीआय योजना उपलब्ध आहेत.",
        "market_linkage": "तुमच्यासाठी 3 खरेदीदार सापडले आहेत.",
        "complaint": "तक्रार नोंदवण्यासाठी ऑर्डर निवडा.",
        "navigation": "डॅशबोर्डवर जा.",
    },
    "kn": {
        "price_query": "{crop} ಬೆಲೆ ತಿಳಿಯಲು ಮಂಡಿ ದರ ನೋಡಿ.",
        "weather_advisory": "ಇಂದು ಹವಾಮಾನ ಸಾಮಾನ್ಯವಾಗಿದೆ, ಮಣ್ಣಿನ ತೇವ ಪರೀಕ್ಷಿಸಿ.",
        "scheme_info": "ಪಿಎಂ-ಕಿಸಾನ್ ಮತ್ತು ಪಿಎಂಎಫ್‌ಬಿಐ ಯೋಜನೆಗಳು ಲಭ್ಯವಿವೆ.",
        "market_linkage": "ನಿಮಗಾಗಿ 3 ಖರೀದಿದಾರರು ಸಿಕ್ಕಿದ್ದಾರೆ.",
        "complaint": "ದೂರು ದಾಖಲಿಸಲು ಆರ್ಡರ್ ಆಯ್ಕೆಮಾಡಿ.",
        "navigation": "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಿರಿ.",
    },
    "te": {
        "price_query": "{crop} ధర తెలుసుకోవడానికి మండి ధర చూడండి.",
        "weather_advisory": "ఈరోజు వాతావరణం సాధారణంగా ఉంది, నేల తేమను పరిశీలించండి.",
        "scheme_info": "పీఎం-కిసాన్ మరియు పీఎంఎఫ్‌బీఐ పథకాలు అందుబాటులో ఉన్నాయి.",
        "market_linkage": "మీ కోసం 3 కొనుగోలుదారులు దొరికారు.",
        "complaint": "ఫిర్యాదు నమోదు చేయడానికి ఆర్డర్ ఎంచుకోండి.",
        "navigation": "డాష్‌బోర్డ్ తెరవండి.",
    },
    "ta": {
        "price_query": "{crop} விலையை அறிய மண்டி விலையைப் பாருங்கள்.",
        "weather_advisory": "இன்று வானிலை சாதாரணமாக உள்ளது, மண் ஈரப்பதத்தை சரிபார்க்கவும்.",
        "scheme_info": "பிஎம்-கிசான் மற்றும் பிஎம்எஃப்பிஐ திட்டங்கள் கிடைக்கின்றன.",
        "market_linkage": "உங்களுக்காக 3 வாங்குபவர்கள் கிடைத்துள்ளனர்.",
        "complaint": "புகார் பதிவு செய்ய ஆர்டரைத் தேர்ந்தெடுக்கவும்.",
        "navigation": "டாஷ்போர்டைத் திறக்கவும்.",
    },
    "pa": {
        "price_query": "{crop} ਦਾ ਭਾਅ ਜਾਣਨ ਲਈ ਮੰਡੀ ਭਾਅ ਵੇਖੋ।",
        "weather_advisory": "ਅੱਜ ਮੌਸਮ ਆਮ ਹੈ, ਜ਼ਮੀਨ ਦੀ ਨਮੀ ਜਾਂਚੋ।",
        "scheme_info": "ਪੀਐਮ-ਕਿਸਾਨ ਅਤੇ ਪੀਐਮਐਫਬੀਆਈ ਸਕੀਮਾਂ ਉਪਲਬਧ ਹਨ।",
        "market_linkage": "ਤੁਹਾਡੇ ਲਈ 3 ਖਰੀਦਦਾਰ ਮਿਲੇ ਹਨ।",
        "complaint": "ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰਨ ਲਈ ਆਰਡਰ ਚੁਣੋ।",
        "navigation": "ਡੈਸ਼ਬੋਰਡ ਖੋਲ੍ਹੋ।",
    },
    "en": {
        "price_query": "Check the mandi price for {crop}.",
        "weather_advisory": "Inspect soil moisture before irrigation.",
        "scheme_info": "PM-Kisan and PMFBY are available.",
        "market_linkage": "Three buyers matched your requirement.",
        "complaint": "Select an order to file a complaint.",
        "navigation": "Open the dashboard.",
    },
}

INTENT_KEYWORDS = {
    "weather_advisory": ["मौसम", "हवामान", "ವಾತಾವರಣ", "మౌసం", "வானிலை", "ਮੌਸਮ", "weather", "rain", "बारिश"],
    "scheme_info": ["योजना", "योजने", "ಯೋಜನೆ", "పథకం", "திட்டம்", "ਸਕੀਮ", "scheme", "subsidy"],
    "market_linkage": ["खरीदार", "खरेदीदार", "ಖರೀದಿದಾರ", "కొనుగోలుదారు", "வாங்குபவர்", "ਖਰੀਦਦਾਰ", "buyer", "linkage"],
    "complaint": ["शिकायत", "तक्रार", "ದೂರು", "ఫిర్యాదు", "புகார்", "ਸ਼ਿਕਾਇਤ", "complaint", "grievance"],
    "navigation": ["डैशबोर्ड", "डॅशबोर्ड", "आर्डर", "ऑर्डर", "ಡ್ಯಾಶ್", "ಆರ್ಡರ್", "డాష్", "ఆర్డర్", "டாஷ்", "ஆர்டர்", "ਡੈਸ਼ਬੋਰਡ", "ਆਰਡਰ", "dashboard", "order"],
    "price_query": ["भाव", "दाम", "किंमत", "ಬೆಲೆ", "ధర", "விலை", "ਭਾਅ", "price", "rate"],
}

MODEL = None
MODEL_PATH = ROOT / "models" / "intent_fallback.joblib"
if MODEL_PATH.exists():
    MODEL = joblib.load(MODEL_PATH)

# N-02: a fine-tuned MuRIL classifier is preferred when it has been trained.
# It is loaded lazily so importing this module (and the /health endpoint) never
# pays the transformers/torch startup cost, and the TF-IDF model remains a
# working fallback on machines that only have sklearn.
MURIL_DIR = ROOT / "models" / "intent_muril"
INTENTS = ["price_query", "weather_advisory", "scheme_info", "market_linkage", "complaint", "navigation"]
_MURIL = None


def _load_muril():
    global _MURIL
    if _MURIL is not None:
        return _MURIL
    if not (MURIL_DIR / "config.json").exists():
        return None
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    tokenizer = AutoTokenizer.from_pretrained(str(MURIL_DIR))
    model = AutoModelForSequenceClassification.from_pretrained(str(MURIL_DIR))
    model.eval()
    _MURIL = (tokenizer, model, torch)
    return _MURIL


class ChatIn(BaseModel):
    text: str
    lang: str = "hi"
    user_id: str = ""


def _rule_intent(text: str) -> tuple[str, float]:
    lowered = text.lower()
    for intent, words in INTENT_KEYWORDS.items():
        if any(word.lower() in lowered for word in words):
            return intent, 0.72
    return "price_query", 0.55


def _local_crop_name(canonical: str | None, lang: str) -> str:
    """English canonical -> the crop's name in the user's script."""
    if not canonical:
        return {"hi": "फसल", "en": "crop"}.get(lang, "फसल")
    tokens = CROP_NAMES.get(lang, CROP_NAMES["hi"]).split()
    if canonical in CANONICAL:
        idx = CANONICAL.index(canonical)
        if idx < len(tokens):
            return tokens[idx]
    return canonical


def _extract_entities(text: str, lang: str) -> dict:
    entities: dict[str, str] = {}
    # Build one token -> canonical map from the per-language gazetteer plus the
    # inflected variants, then match with partial_ratio so a crop name embedded
    # in a sentence still scores 100 instead of being diluted by the rest.
    crop_lookup: dict[str, str] = {}
    tokens = CROP_NAMES.get(lang, CROP_NAMES["hi"]).split()
    for token in tokens:
        if token in CANONICAL:
            crop_lookup[token] = token
    for canonical, variants in CROP_VARIANTS.items():
        for variant in variants:
            crop_lookup.setdefault(variant, canonical)
    # Positional fallback: the first 5 tokens of the language line map onto
    # CANONICAL in order (tomato, wheat, onion, potato, maize).
    for idx, token in enumerate(tokens[: len(CANONICAL)]):
        crop_lookup.setdefault(token, CANONICAL[idx])

    if crop_lookup:
        match, score, _ = process.extractOne(
            text, list(crop_lookup), scorer=fuzz.partial_ratio
        )
        if score >= 80:
            entities["crop"] = crop_lookup[match]
    district_tokens = []
    district_lookup = {}
    for canonical, variants in DISTRICT_NAMES.items():
        for variant in variants:
            district_tokens.append(variant)
            district_lookup[variant] = canonical
    if district_tokens:
        match, score, _ = process.extractOne(
            text, district_tokens, scorer=fuzz.partial_ratio
        )
        if score >= 80:
            entities["district"] = district_lookup[match]
    return entities


@router.post("/chat")
def chat(payload: ChatIn):
    rule_intent, rule_conf = _rule_intent(payload.text)
    intent, confidence = rule_intent, rule_conf
    model_version = "muril-intent-v1" if (MURIL_DIR / "config.json").exists() else "intent-fallback-v1"
    muril = _load_muril()
    if muril is not None:
        tokenizer, mdl, torch = muril
        enc = tokenizer(payload.text, truncation=True, padding="max_length", max_length=48, return_tensors="pt")
        with torch.no_grad():
            probs = torch.softmax(mdl(**enc).logits, dim=1)[0]
        idx = int(probs.argmax())
        model_intent = INTENTS[idx] if idx < len(INTENTS) else rule_intent
        model_conf = float(probs[idx])
        # The classifier is trained on template expansions, so on ordinary
        # phrasing it is often under-confident. Letting it overwrite a confident
        # keyword match sent every real question to "clarify" and none of the
        # six intent replies ever fired. The model only wins when it is sure.
        if model_conf >= 0.6:
            intent, confidence = model_intent, model_conf
    elif MODEL is not None:
        model_intent = str(MODEL.predict([payload.text])[0])
        probabilities = MODEL.predict_proba([payload.text])[0]
        model_conf = float(max(probabilities))
        if model_conf >= 0.6:
            intent, confidence = model_intent, model_conf
    if confidence < 0.6:
        # Entities are extracted before this gate. Returning entities={} here
        # discarded crop/district names that had already been recognised, which
        # made the clarifying question impossible to answer usefully.
        found = _extract_entities(payload.text, payload.lang)
        missing = [field for field in ("crop", "district") if field not in found]
        if found and missing:
            reply = "कृपया बताएं: " + ", ".join(missing)
        elif found:
            reply = "समझ गया।" if payload.lang != "en" else "Understood."
        else:
            reply = "कृपया फसल और जिला बताएं?" if payload.lang != "en" else "Please tell me the crop and district?"
        return {
            "intent": "clarify",
            "confidence": round(confidence, 3),
            "entities": found,
            "missing": missing,
            "reply": reply,
            "actions": [],
            "model_version": model_version,
        }
    entities = _extract_entities(payload.text, payload.lang)
    replies = REPLIES.get(payload.lang, REPLIES["hi"])
    template = replies.get(intent, replies["navigation"])
    # The reply is shown to the farmer, so the crop must appear in their script,
    # not as the English canonical used for storage.
    local_crop = _local_crop_name(entities.get("crop"), payload.lang)
    return {
        "intent": intent,
        "confidence": round(confidence, 3),
        "entities": entities,
        "reply": template.format(crop=local_crop),
        "actions": [],
        "model_version": model_version,
    }
