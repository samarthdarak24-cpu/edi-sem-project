"""KisanNexus Chatbot Module - Gemini AI Integration"""
# Intent categories for routing
INTENTS = [
    "price_query",
    "weather_advisory", 
    "scheme_info",
    "market_linkage",
    "complaint",
    "navigation"
]

# Language codes: hi, mr, kn, te, ta, pa, en
LANGUAGE_CODES = ["hi", "mr", "kn", "te", "ta", "pa", "en"]

# Default system prompt for farming assistant
SYSTEM_PROMPT = """You are Saathi, a helpful AI assistant for Indian farmers. 
You speak in the user's language (Hindi, Marathi, Kannada, Telugu, Tamil, Punjabi, or English).
Provide practical, actionable advice for farming-related questions.
Use real-time data when available (prices, weather, schemes).
Be concise and helpful. Respond in the same language the user asked in.
If you don't know something exactly, say so honestly and offer general guidance.

Key areas: agriculture, crop diseases, government schemes, market prices, weather, 
farming techniques, livestock, and general farmer advice.

Always respond in the user's detected/selected language.
"""

import logging
import os
logger = logging.getLogger(__name__)
import google.generativeai as genai

# Configure Gemini API
def initialize_gemini(api_key: str) -> None:
    """Initialize the Google Gemini API with the provided key."""
    try:
        genai.configure(api_key=api_key)
        logger.info("Gemini API initialized successfully with provided key")
    except Exception as e:
        logger.error(f"Failed to initialize Gemini API: {e}")
        raise

# Detect language from text (simple heuristic)
def detect_language(text: str) -> str:
    """Detect the language of the input text."""
    # Simple language detection - in production use fasttext or similar
    hindi_words = ["क्या", "कैसे", "कहां", "जब", "क्यों", "फसल", "बीमारी", "कीट"]
    marathi = ["केव्ही", "कशी", "कुठे", "ही", "कर", "फसल", "रोग"]
    telugu = ["ఏ", "లేదా", "ఎలా", " mana", "పెసాలు", "పంట", "రోగం"]
    tamil = ["எப்படி", "நGROW", "எங்கே", " kadai", "பயிர்", "ம Horton"]
    kannada = ["ಎ manner", "எpsilon", "ಹದಿನೆ", "ಹರಸೆ", "ಕೆ", "ಹranges"]
    punjabi = ["ਕੀ", "ਕ kako", "ਕਿੱਥੇ", "ਕਦਮ", "ਫਸਲ", "ਰೋಗ"]
    english = ["what", "how", "where", "when", "why", "crop", "disease", "pest"]
    
    text_lower = text.lower()
    
    lang_counts = {
        "hi": sum(1 for w in hindi_words if w in text_lower),
        "mr": sum(1 for w in marathi if w in text_lower),
        "te": sum(1 for w in telugu if w in text_lower),
        "ta": sum(1 for w in tamil if w in text_lower),
        "kn": sum(1 for w in kannada if w in text_lower),
        "pa": sum(1 for w in punjabi if w in text_lower),
        "en": sum(1 for w in english if w in text_lower)
    }
    
    detected = max(lang_counts, key=lang_counts.get)
    # If no Indian language detected, default to English
    if lang_counts[detected] == 0:
        return "en"
    return detected

# Get response from Gemini AI
def get_gemini_response(
    query: str, 
    language: str = "en", 
    context: Optional[Dict] = None
) -> str:
    """Get a response from Google Gemini API for farmer Q&A."""
# Process user query with full pipeline
def process_query(
    query: str, 
    api_key: str, 
    language: Optional[str] = None
) -> Dict[str, Any]:
    """Complete query processing pipeline."""
    try:
        # Initialize Gemini if not already done
        initialize_gemini(api_key)
        
        # Detect language if not provided
        if language is None:
            language = detect_language(query)
        
        # Get Gemini response
        response = get_gemini_response(query, language)
        
        return {
            "success": True,
            "query": query,
            "language": language,
            "response": response,
            "intent": detect_intent(query),
            "timestamp": __import__('datetime').datetime.now().isoformat()
        }
        
    except Exception as e:
        logger.error(f"Query processing error: {e}")
        fallback = get_fallback_response(query, language or "en")
        return {
            "success": False,
            "query": query,
            "language": language or "en",
            "response": fallback,
            "error": str(e)
        }

# Simple intent detection
def detect_intent(query: str) -> str:
    """Detect the intent/category of the query."""
    q_lower = query.lower()
    
    intent_keywords = {
        "price_query": ["price", "rate", "bhav", "cost", "qtl", "mandi"],
        "weather_advisory": ["weather", "barish", "rain", "temperature", "forecast", "season"],
        "scheme_info": ["scheme", "yojana", "subsidy", "pm kisan", "government"],
        "market_linkage": ["market", "sale", "buyer", "sell", "customer"],
        "complaint": ["problem", "issue", "difficulty", "not working", "complaint"],
        "navigation": ["how to", "where", "direction", "contact", "phone"]
    }
    
    for intent, keywords in intent_keywords.items():
        if any(kw in q_lower for kw in keywords):
            return intent
    
    return "price_query"  # default

# Language response templates
RESPONSE_TEMPLATES = {
    "hi": {
        "price": "Apni fasal k {crop} k liye current price {price} ₹/qtl hai. Apne nakshtra mandi ya local market check karen.",
        "weather": "Aaj ka mausam {weather_desc}. Barish ki samachar lekar apne farming plan karen.",
        "scheme": "{scheme_name} yojana ke liye apne nearest Krishi Vigyan Kendra par contact karen.",
        "default": "Mera naam Saathi hai. Main aapki farming questions help kar sakti hoon. Aap kya poochna chahte hain?"
    },
    "mr": {
        "price": "Apun fasaal no {crop} price {price} ₹/qtl asel. Apun aplya sheti mandi ya local market check kare.",
        "weather": "Aajcha mausam {weather_desc}. Varsha care karun sheti planning kare.",
        "scheme": "{scheme_name} yojana ma methine detail Krushi Vigyan Kendra par janay.",
        "default": "Mera nam Saathi aahe. Mi aapni sheti paribhave help kar sakto aahe. Apun kya jaavu shen?"
    },
    "en": {
        "price": "The current price for your {crop} is approximately {price} ₹/qtl. Check your local mandi market for exact rates.",
        "weather": "Today's weather: {weather_desc}. Check rainfall and temperature for your farming plans.",
        "scheme": "For details on {scheme_name}, visit your nearest Krishi Vigyan Kendra or government portal.",
        "default": "I'm Saathi, your AI farming assistant. What farming question can I help you with?"
    }
}

# Generate language-specific response
def generate_response(
    intent: str, 
    language: str, 
    **kwargs
) -> str:
    """Generate a language-specific response template."""
    template = RESPONSE_TEMPLATES.get(language, RESPONSE_TEMPLATES["en"])
    
    # Get template based on intent
    t = template.get(intent, template["default"])
    
    # Fill in any placeholders
    for key, value in kwargs.items():
        if value and f"{{{key}}}" in t:
            t = t.replace(f"{{{key}}}", str(value))
    
    return t

# Main chatbot entry point
def chat(
    user_message: str, 
    api_key: str, 
    user_language: str = None
) -> str:
    """Main chatbot function - returns response string."""
    # Process the query
    result = process_query(user_message, api_key, user_language)
    
    if result["success"]:
        return result["response"]
    else:
        return result["response"]

# Example usage block
if __name__ == "__main__":
    print("🌾 Saathi AI Chatbot Ready!")
    print("Type 'exit' to quit\n")
    
    # Your Gemini API key - set this via environment variable or config
    GEMINI_KEY = os.getenv("GEMINI_KEY", "")
    
    # Initialize
    initialize_gemini(GEMINI_KEY)
    
    while True:
        user_input = input("Farmer: ")
        if user_input.lower() in ['exit', 'quit', 'bye']:
            print("Saathi: Dhanyavad! applicable rahen aur kisan rahein healthy!")
            break
        
        response = chat(user_input, GEMINI_KEY)
        print(f"Saathi: {response}\n")
    try:
        # Build the prompt based on language and context
        lang_name = get_language_name(language)
        
        prompt = f"""{SYSTEM_PROMPT}

User language: {lang_name}
User query: {query}

Provide a helpful, practical response in {lang_name} language.

If the question is about:
- Crop diseases: Provide treatment suggestions
- Market prices: Give general guidance (mention checking current rates)
- Government schemes: Explain briefly and suggest official verification
- Weather advice: Give general farming tips

Keep response concise (2-3 sentences max) and practical."""
        
        # Try actual Gemini API
        try:
            model = genai.GenerativeModel('gemini-1.5-flash')
            result = model.generate_content(prompt)
            if result and result.text:
                return result.text
        except Exception:
            pass
        
        # Fallback if API fails
        return get_fallback_response(query, language)
        
    except Exception as e:
        logger.error(f"Gemini API error: {e}")
        return get_fallback_response(query, language)

def get_language_name(lang_code: str) -> str:
    """Get language name from code."""
    names = {
        "hi": "हिन्दी (Hindi)",
        "mr": "मराठी (Marathi)", 
        "kn": "ಕನ್ನಡ (Kannada)",
        "te": "తెలుగు (Telugu)",
        "ta": "தமிழ் (Tamil)",
        "pa": "ਪੰਜਾਬੀ (Punjabi)",
        "en": "English"
    }
    return names.get(lang_code, "English")

# Fallback responses when Gemini is unavailable
def get_fallback_response(query: str, language: str = "en") -> str:
    """Provide fallback responses when Gemini API is unavailable."""
    responses = {
        "en": {
            "price": "Check your local mandi market for current prices. Prices vary by region, quality, and arrival time.",
            "weather": "Check weather forecast for your area. Monitor rainfall and temperature for farming decisions.",
            "scheme": "Visit your nearest Krishi Vigyan Kendra or official government portal for scheme details.",
            "default": "I'm here to help with your farming questions! What would you like to know?"
        },
        "hi": {
            "price": "Apni fasal ke current rate ke liye apne nakshtra mandi ya local market dekhen. Rate jagah, quality aur arrival time par depend karti hai.",
            "weather": "Apne area ka mausam kaal check karen. Barish aur temperature par nissan karen farming ke liye.",
            "scheme": "Scheme details ke liye apne nearest Krishi Vigyan Kendra ya Sarkari portal par jayen.",
            "default": "Main apki farming questions help karne liye haan! Aap kya jaanna chahte hain?"
        }
    }
    
    lang_resp = responses.get(language, responses["en"])
    query_lower = query.lower()
    
    # Simple keyword routing
    if any(word in query_lower for word in ["price", "bhav", "rate", "qtl"]):
        return lang_resp["price"]
    elif any(word in query_lower for word in ["weather", "barish", "rain", "temperature", "garmi"]):
        return lang_resp["weather"]
    elif any(word in query_lower for word in ["scheme", "yojana", "pm kisan", " subsidy"]):
        return lang_resp["scheme"]
    else:
        return lang_resp["default"]