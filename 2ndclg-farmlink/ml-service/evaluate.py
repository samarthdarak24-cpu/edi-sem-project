#!/usr/bin/env python3
"""Generate Section 12 metric JSON files from real scripts.

Usage: python evaluate.py --module {forecast|lstm|pricing|chatbot|fraud|fairness|quality|all}
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
METRICS = ROOT / "reports" / "metrics"
SCRIPTS = {
    "forecast": ["training/build_dataset.py", "training/train_forecast.py"],
    "lstm": ["training/build_dataset.py", "training/train_forecast.py", "training/train_lstm.py"],
    "pricing": ["training/build_dataset.py", "training/train_pricing.py"],
    "chatbot": ["training/build_intents.py", "training/train_intent.py"],
    # MuRIL fine-tune (N-02). Kept as its own module because it downloads a
    # multilingual base checkpoint on a clean checkout; `all` runs it too so
    # every reported number is reproducible from this script.
    "chatbot_muril": ["training/build_intents.py", "training/train_intent_muril.py"],
    "quality": ["training/build_quality_data.py", "training/train_quality.py"],
    "fraud": ["training/train_fraud.py"],
    "fairness": ["training/build_dataset.py", "training/fairness_audit.py"],
    # all runs build_dataset once, then every trainer exactly once.
    "all": [
        "training/build_dataset.py",
        "training/train_forecast.py",
        "training/train_lstm.py",
        "training/train_pricing.py",
        "training/build_intents.py",
        "training/train_intent.py",
        "training/train_intent_muril.py",
        "training/build_quality_data.py",
        "training/train_quality.py",
        "training/train_fraud.py",
        "training/fairness_audit.py",
    ],
}


def write_quality() -> None:
    """Preserve a real trained quality.json; never replace it with a placeholder.

    The old implementation unconditionally overwrote the ResNet-50 metrics with
    a NOT_TRAINED stub, so `python evaluate.py --module all` silently destroyed
    the evidence for Q-02. A stub is written only when no trained artifact
    exists.
    """
    METRICS.mkdir(parents=True, exist_ok=True)
    path = METRICS / "quality.json"
    if path.exists():
        try:
            existing = json.loads(path.read_text(encoding="utf-8"))
            if existing.get("data_source") == "SYNTHETIC" and existing.get("test_accuracy") is not None:
                print("quality.json kept (trained ResNet-50 metrics)")
                return
        except (ValueError, OSError):
            pass
    payload = {
        "data_source": "NOT_TRAINED",
        "model": "heuristic-demo-v1",
        "test_accuracy": None,
        "note": "ResNet-50 training has not been run yet; run `python evaluate.py --module quality`.",
    }
    path.write_text(json.dumps(payload, indent=2))
    print("quality.json written with NOT_TRAINED label")


def run(module: str) -> None:
    METRICS.mkdir(parents=True, exist_ok=True)
    for script in SCRIPTS.get(module, []):
        print(f"--- {script} ---")
        subprocess.run([sys.executable, script], cwd=ROOT, check=True)
    write_quality()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--module", default="all", choices=list(SCRIPTS))
    args = parser.parse_args()
    METRICS.mkdir(parents=True, exist_ok=True)
    run(args.module)
    files = sorted(METRICS.glob("*.json"))
    print(f"metrics files: {', '.join(path.name for path in files)}")


if __name__ == "__main__":
    main()
