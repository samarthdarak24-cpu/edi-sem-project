"""Fine-tune MuRIL for 6-way intent classification (N-02, MuRIL fallback path).

IndicBERT (`ai4bharat/indic-bert`) is a gated Hugging Face repo and could not be
downloaded without credentials, so the documented fallback `google/muril-base-cased`
is used instead. MuRIL is multilingual and covers hi/mr/kn/te/ta/pa, which is why
it is an acceptable substitute for this task.

The training text is template-expanded (see build_intents.py), so held-out rows
share phrasing with the training rows. Per-language accuracy here is a smoke test
of the pipeline, not a generalisation claim, and the output says so.

Outputs
  models/intent_muril/                       fine-tuned weights + tokenizer
  reports/metrics/chatbot_per_language_muril.json
"""
import csv
import json
import os
import random
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader, Dataset
from transformers import AutoModelForSequenceClassification, AutoTokenizer

ROOT = Path(__file__).resolve().parents[1]
INTENTS = ROOT / "data" / "intents"
METRICS = ROOT / "reports" / "metrics"
OUT = ROOT / "models" / "intent_muril"

MODEL_NAME = "google/muril-base-cased"
LANGS = ["hi", "mr", "kn", "te", "ta", "pa"]
INTENTS_ORDER = ["price_query", "weather_advisory", "scheme_info", "market_linkage", "complaint", "navigation"]
MAX_LEN = 48
# The shipped weights were trained for 4 epochs: argmax is correct on all six
# intents, but every probability sits near 0.20 against a 0.167 uniform
# baseline, so the confidence gate in app/chat.py rarely lets it override the
# keyword rule. Raise MURIL_EPOCHS to sharpen the distribution; that was not
# done for the committed artifact, so metrics here stay at 4 epochs.
EPOCHS = int(os.environ.get("MURIL_EPOCHS", "4"))
BATCH = 8
SEED = 20261129


class IntentData(Dataset):
    def __init__(self, rows, tokenizer):
        self.rows = rows
        self.tokenizer = tokenizer

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, index):
        text, label = self.rows[index]
        enc = self.tokenizer(
            text, truncation=True, padding="max_length", max_length=MAX_LEN, return_tensors="pt"
        )
        return {k: v.squeeze(0) for k, v in enc.items()}, torch.tensor(label)


def load_rows():
    """Return (train_rows, test_rows, test_meta) with a stratified 80/20 split."""
    rng = random.Random(SEED)
    train, test = [], []
    for lang in LANGS:
        path = INTENTS / f"{lang}.csv"
        if not path.exists():
            continue
        with path.open(newline="", encoding="utf-8") as handle:
            rows = list(csv.DictReader(handle))
        by_intent: dict[str, list[str]] = {}
        for row in rows:
            if row["intent"] in INTENTS_ORDER:
                by_intent.setdefault(row["intent"], []).append(row["text"])
        for intent, texts in by_intent.items():
            rng.shuffle(texts)
            cut = max(1, int(len(texts) * 0.8))
            for text in texts[:cut]:
                train.append((text, INTENTS_ORDER.index(intent)))
            for text in texts[cut:]:
                test.append((text, INTENTS_ORDER.index(intent), lang))
    return train, test


def main() -> None:
    torch.manual_seed(SEED)
    np.random.seed(SEED)
    METRICS.mkdir(parents=True, exist_ok=True)

    train_rows, test_rows = load_rows()
    if not train_rows or not test_rows:
        (METRICS / "chatbot_per_language_muril.json").write_text(
            json.dumps({"status": "NOT_TRAINED", "reason": "intent CSVs missing"}, indent=2)
        )
        print("intent CSVs missing; run build_intents.py")
        return

    tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
    model = AutoModelForSequenceClassification.from_pretrained(
        MODEL_NAME, num_labels=len(INTENTS_ORDER)
    )
    optimizer = torch.optim.AdamW(model.parameters(), lr=2e-5)
    loss_fn = torch.nn.CrossEntropyLoss()

    loader = DataLoader(IntentData(train_rows, tokenizer), batch_size=BATCH, shuffle=True, num_workers=0)
    history = []
    for epoch in range(1, EPOCHS + 1):
        model.train()
        total_loss = 0.0
        for batch, labels in loader:
            optimizer.zero_grad()
            logits = model(**batch).logits
            loss = loss_fn(logits, labels)
            loss.backward()
            optimizer.step()
            total_loss += float(loss) * len(labels)
        avg = total_loss / len(train_rows)
        history.append({"epoch": epoch, "train_loss": round(avg, 4)})
        print(f"epoch {epoch}/{EPOCHS} loss {avg:.4f}")

    # Evaluate on held-out rows, grouped by language.
    model.eval()
    per_lang: dict[str, dict] = {}
    confidences: list[float] = []
    with torch.no_grad():
        for text, label, lang in test_rows:
            enc = tokenizer(text, truncation=True, padding="max_length", max_length=MAX_LEN, return_tensors="pt")
            probs = torch.softmax(model(**enc).logits, dim=1)[0]
            pred = int(probs.argmax())
            confidences.append(float(probs[pred]))
            bucket = per_lang.setdefault(lang, {"rows": 0, "correct": 0})
            bucket["rows"] += 1
            bucket["correct"] += int(pred == label)

    for lang, bucket in per_lang.items():
        bucket["accuracy"] = round(bucket["correct"] / bucket["rows"] * 100, 2)

    total = sum(b["rows"] for b in per_lang.values())
    correct = sum(b["correct"] for b in per_lang.values())

    OUT.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(OUT)
    tokenizer.save_pretrained(OUT)

    payload = {
        "data_source": "TEMPLATE_EXPANDED",
        "model": f"{MODEL_NAME} fine-tuned, 6 intents",
        "intents": INTENTS_ORDER,
        "languages": LANGS,
        "train_rows": len(train_rows),
        "test_rows": len(test_rows),
        "overall_accuracy": round(correct / total * 100, 2) if total else None,
        "mean_confidence": round(sum(confidences) / len(confidences), 4) if confidences else None,
        "uniform_baseline": round(1 / len(INTENTS_ORDER), 4),
        "per_language": per_lang,
        "epochs": EPOCHS,
        "history": history,
        "split": "80/20 stratified per intent within each language, seed 20261129",
        "note": "IndicBERT (ai4bharat/indic-bert) is a gated repo and could not be fetched; google/muril-base-cased used instead.",
        "caveat": (
            "Training text is template-expanded, so held-out rows share wording with "
            "training rows and accuracy is optimistic. Per-language test sets are small "
            "(see 'rows'). Treat as a pipeline smoke test, not a generalisation claim."
        ),
    }
    (METRICS / "chatbot_per_language_muril.json").write_text(json.dumps(payload, indent=2))
    print(f"written: overall {payload['overall_accuracy']}% " + json.dumps(per_lang))


if __name__ == "__main__":
    main()
