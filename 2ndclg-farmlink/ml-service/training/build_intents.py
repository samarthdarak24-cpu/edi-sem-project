"""Generate deterministic template-expanded intent CSVs for six languages.

These are template seeds, not a native-speaker corpus. Report the real row count.

Suffixes are per-language: an earlier version appended Hindi polite words to
Kannada/Tamil/Telugu/Punjabi text, which contaminated the classes and depressed
per-language accuracy.
"""
from pathlib import Path

import pandas as pd

LANGS = ["hi", "mr", "kn", "te", "ta", "pa"]
INTENTS = ["price_query", "weather_advisory", "scheme_info", "market_linkage", "complaint", "navigation"]
CROPS = {
    "hi": ["टमाटर", "गेहूँ", "प्याज"],
    "mr": ["टोमॅटो", "गहू", "कांदा"],
    "kn": ["ಟೊಮೇಟೊ", "ಗೋಧಿ", "ಈರುಳ್ಳಿ"],
    "te": ["టమాటా", "గోధుమ", "ఉల్లి"],
    "ta": ["தக்காளி", "கோதுமை", "வெங்காயம்"],
    "pa": ["ਟਮਾਟਰ", "ਕਣਕ", "ਪਿਆਜ਼"],
}
TEMPLATES = {
    "hi": ["{crop} का भाव क्या है", "{crop} की कीमत बताओ", "{crop} का दाम जानना है"],
    "mr": ["{crop} चा भाव काय आहे", "{crop} ची किंमत सांग", "{crop} चा दाम जाणून घ्यायचा आहे"],
    "kn": ["{crop} ಬೆಲೆ ಎಷ್ಟು", "{crop} ದರ ಹೇಳಿ", "{crop} ಬೆಲೆ ತಿಳಿಯಲು ಬಯಸುತ್ತೇನೆ"],
    "te": ["{crop} ధర ఎంత", "{crop} రేటు చెప్పండి", "{crop} ధర తెలుసుకోవాలి"],
    "ta": ["{crop} விலை என்ன", "{crop} விகிதம் கூறுங்கள்", "{crop} விலை தெரிந்துகொள்ள விரும்புகிறேன்"],
    "pa": ["{crop} ਦਾ ਭਾਅ ਕੀ ਹੈ", "{crop} ਦੀ ਕੀਮਤ ਦੱਸੋ", "{crop} ਦਾ ਰੇਟ ਜਾਣਨਾ ਹੈ"],
}
# Three phrasings per non-price intent, in the language's own script.
OTHER = {
    "hi": {
        "weather_advisory": ["मौसम की जानकारी दो", "मौसम कैसा है", "बारिश होगी क्या"],
        "scheme_info": ["योजना के बारे में बताओ", "सरकारी योजना कौन सी है", "सब्सिडी मिलेगी क्या"],
        "market_linkage": ["खरीदार जोड़ो", "खरीदार चाहिए", "मंडी में बेचना है"],
        "complaint": ["शिकायत दर्ज करो", "मेरी शिकायत सुनो", "भुगतान की समस्या है"],
        "navigation": ["मेरे आर्डर दिखाओ", "आर्डर कहाँ देखें", "ऐप में कहाँ जाऊँ"],
    },
    "mr": {
        "weather_advisory": ["हवामान माहिती द्या", "हवामान कसे आहे", "पाऊस पडेल का"],
        "scheme_info": ["योजनेबद्दल सांग", "सरकारी योजना कोणती आहे", "अनुदान मिळेल का"],
        "market_linkage": ["खरेदीदार जोडा", "खरेदीदार हवा आहे", "मंडईत विकायचे आहे"],
        "complaint": ["तक्रार नोंदवा", "माझी तक्रार ऐका", "पेमेंटची अडचण आहे"],
        "navigation": ["माझे ऑर्डर दाखवा", "ऑर्डर कुठे पाहावे", "अ‍ॅपमध्ये कुठे जावे"],
    },
    "kn": {
        "weather_advisory": ["ಹವಾಮಾನ ಮಾಹಿತಿ ನೀಡಿ", "ಹವಾಮಾನ ಹೇಗಿದೆ", "ಮಳೆ ಬರುತ್ತದೆಯೇ"],
        "scheme_info": ["ಯೋಜನೆಯ ಬಗ್ಗೆ ಹೇಳಿ", "ಸರ್ಕಾರಿ ಯೋಜನೆ ಯಾವುದು", "ಸಬ್ಸಿಡಿ ಸಿಗುತ್ತದೆಯೇ"],
        "market_linkage": ["ಖರೀದಿದಾರರನ್ನು ಸೇರಿಸಿ", "ಖರೀದಿದಾರ ಬೇಕು", "ಮಾರುಕಟ್ಟೆಯಲ್ಲಿ ಮಾರಾಟ ಮಾಡಬೇಕು"],
        "complaint": ["ದೂರು ದಾಖಲಿಸಿ", "ನನ್ನ ದೂರು ಕೇಳಿ", "ಪಾವತಿ ಸಮಸ್ಯೆ ಇದೆ"],
        "navigation": ["ನನ್ನ ಆರ್ಡರ್‌ಗಳನ್ನು ತೋರಿಸಿ", "ಆರ್ಡರ್ ಎಲ್ಲಿ ನೋಡಬೇಕು", "ಆ್ಯಪ್‌ನಲ್ಲಿ ಎಲ್ಲಿ ಹೋಗಬೇಕು"],
    },
    "te": {
        "weather_advisory": ["వాతావరణ సమాచారం ఇవ్వండి", "వాతావరణం ఎలా ఉంది", "వర్షం పడుతుందా"],
        "scheme_info": ["పథకం గురించి చెప్పండి", "ప్రభుత్వ పథకం ఏది", "సబ్సిడీ వస్తుందా"],
        "market_linkage": ["కొనుగోలుదారులను జోడించండి", "కొనుగోలుదారు కావాలి", "మార్కెట్‌లో అమ్మాలి"],
        "complaint": ["ఫిర్యాదు నమోదు చేయండి", "నా ఫిర్యాదు వినండి", "చెల్లింపు సమస్య ఉంది"],
        "navigation": ["నా ఆర్డర్లు చూపండి", "ఆర్డర్ ఎక్కడ చూడాలి", "యాప్‌లో ఎక్కడికి వెళ్లాలి"],
    },
    "ta": {
        "weather_advisory": ["வானிலை தகவல் தாருங்கள்", "வானிலை எப்படி உள்ளது", "மழை பெய்யுமா"],
        "scheme_info": ["திட்டம் பற்றி கூறுங்கள்", "அரசு திட்டம் எது", "மானியம் கிடைக்குமா"],
        "market_linkage": ["வாங்குபவர்களை சேர்க்கவும்", "வாங்குபவர் வேண்டும்", "சந்தையில் விற்க வேண்டும்"],
        "complaint": ["புகார் பதிவு செய்யவும்", "என் புகாரைக் கேளுங்கள்", "பணம் சிக்கல் உள்ளது"],
        "navigation": ["என் ஆர்டர்களை காட்டவும்", "ஆர்டரை எங்கே பார்க்கலாம்", "ஆப்பில் எங்கே போக வேண்டும்"],
    },
    "pa": {
        "weather_advisory": ["ਮੌਸਮ ਦੀ ਜਾਣਕਾਰੀ ਦਿਓ", "ਮੌਸਮ ਕਿਵੇਂ ਹੈ", "ਕੀ ਮੀਂਹ ਪਵੇਗਾ"],
        "scheme_info": ["ਸਕੀਮ ਬਾਰੇ ਦੱਸੋ", "ਸਰਕਾਰੀ ਸਕੀਮ ਕਿਹੜੀ ਹੈ", "ਸਬਸਿਡੀ ਮਿਲੇਗੀ"],
        "market_linkage": ["ਖਰੀਦਦਾਰ ਜੋੜੋ", "ਖਰੀਦਦਾਰ ਚਾਹੀਦਾ ਹੈ", "ਮੰਡੀ ਵਿੱਚ ਵੇਚਣਾ ਹੈ"],
        "complaint": ["ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰੋ", "ਮੇਰੀ ਸ਼ਿਕਾਇਤ ਸੁਣੋ", "ਭੁਗਤਾਨ ਦੀ ਸਮੱਸਿਆ ਹੈ"],
        "navigation": ["ਮੇਰੇ ਆਰਡਰ ਦਿਖਾਓ", "ਆਰਡਰ ਕਿੱਥੇ ਵੇਖੀਏ", "ਐਪ ਵਿੱਚ ਕਿੱਥੇ ਜਾਣਾ ਹੈ"],
    },
}
# Polite/date suffixes in each language's own script.
SUFFIXES = {
    "hi": ["", " कृपया", " आज"],
    "mr": ["", " कृपया", " आज"],
    "kn": ["", " ದಯವಿಟ್ಟು", " ಇಂದು"],
    "te": ["", " దయచేసి", " ఈరోజు"],
    "ta": ["", " தயவுசெய்து", " இன்று"],
    "pa": ["", " ਕਿਰਪਾ ਕਰਕੇ", " ਅੱਜ"],
}


def main() -> None:
    out = Path(__file__).resolve().parents[1] / "data" / "intents"
    out.mkdir(parents=True, exist_ok=True)
    for lang in LANGS:
        rows = [
            {"text": template.format(crop=crop), "intent": "price_query"}
            for template in TEMPLATES[lang]
            for crop in CROPS[lang]
        ]
        for intent in INTENTS[1:]:
            for text in OTHER[lang][intent]:
                for suffix in SUFFIXES[lang]:
                    rows.append({"text": text + suffix, "intent": intent})
        pd.DataFrame(rows).to_csv(out / f"{lang}.csv", index=False)
        print(f"{lang}.csv: {len(rows)} rows")


if __name__ == "__main__":
    main()
