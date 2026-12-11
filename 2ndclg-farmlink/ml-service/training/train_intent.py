"""Train a deterministic TF-IDF + logistic-regression intent fallback.

IndicBERT is not installed; this is an honest template-expanded baseline.
"""
import json
from pathlib import Path

import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

ROOT = Path(__file__).resolve().parents[1]
LANGS = ["hi", "mr", "kn", "te", "ta", "pa"]


def main() -> None:
    frames = []
    for lang in LANGS:
        path = ROOT / "data" / "intents" / f"{lang}.csv"
        if path.exists():
            frames.append(pd.read_csv(path).assign(lang=lang))
    frame = pd.concat(frames, ignore_index=True)
    # Stratify on intent only. Stratifying on (intent, lang) needs >= 36 test
    # rows for 36 classes, but a 144-row template set cannot supply that at a
    # 20% split; sklearn raises before training. Per-language sample sizes are
    # reported below so the small n is visible rather than hidden.
    train, test = train_test_split(
        frame, test_size=0.3, random_state=42, stratify=frame["intent"]
    )
    pipeline = Pipeline([
        ("tfidf", TfidfVectorizer(analyzer="char", ngram_range=(2, 5))),
        ("clf", LogisticRegression(max_iter=1000)),
    ])
    pipeline.fit(train["text"], train["intent"])
    joblib.dump(pipeline, ROOT / "models" / "intent_fallback.joblib")

    per_language = {}
    for lang in LANGS:
        subset = test[test["lang"] == lang]
        if len(subset) == 0:
            continue
        pred = pipeline.predict(subset["text"])
        per_language[lang] = {
            "rows": len(subset),
            "accuracy": round(float(accuracy_score(subset["intent"], pred)) * 100, 2),
        }
    payload = {
        "data_source": "TEMPLATE_EXPANDED",
        "model": "TF-IDF char n-grams + LogisticRegression (IndicBERT not installed)",
        "total_rows": len(frame),
        "per_language": per_language,
        "split": "70/30 stratified on intent (not on intent x language)",
        "caveat": (
            "Texts are template expansions of a handful of phrasings per intent, "
            "so held-out rows share wording with the training set and accuracy is "
            "optimistic. Per-language test sets are small (see 'rows'); treat these "
            "numbers as a smoke test of the fallback, not as a generalisation claim."
        ),
    }
    out = ROOT / "reports" / "metrics"
    out.mkdir(parents=True, exist_ok=True)
    (out / "chatbot_per_language.json").write_text(json.dumps(payload, indent=2))
    print("chatbot_per_language.json written:", per_language)


if __name__ == "__main__":
    main()
