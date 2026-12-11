"""F-14: weekly auto-retrain job with a metric gate (SIMULATED deploy).

This job trains a deliberately simple baseline (a decision stump) on a
deterministic SYNTHETIC dataset, compares its held-out accuracy with the
current recorded accuracy, and writes a VERSION MARKER FILE only when the
candidate is not worse. It does NOT deploy to any model registry, does NOT
reload a running service and does NOT affect production traffic.

Usage:
    python ml-service/training/auto_retrain.py                 # one run
    python ml-service/training/auto_retrain.py --dry-run       # no files written
    python ml-service/training/auto_retrain.py --weekly        # loop every 7 days
    python ml-service/training/auto_retrain.py --interval-minutes 1  # local test loop

Suggested cron (real weekly scheduling is owned by the deployment):
    0 3 * * 1 cd /app/ml-service && python training/auto_retrain.py >> reports/auto_retrain.log 2>&1
"""
import argparse
import json
import random
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / "reports" / "metrics" / "auto_retrain.json"
VERSION_MARKER = ROOT / "models" / ".auto_retrain_version.json"
WEEKLY_MINUTES = 7 * 24 * 60
HONESTY_NOTE = (
    "SYNTHETIC training data and SIMULATED deployment marker only. No real "
    "production model is replaced and no live traffic is affected."
)


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def make_dataset(seed: int, n: int = 600) -> tuple[list[tuple[float, float]], list[int]]:
    """Deterministic fake binary classification data: label = (x1 + x2 > 1)."""
    rng = random.Random(seed)
    features = [(rng.random(), rng.random()) for _ in range(n)]
    labels = []
    for x1, x2 in features:
        label = int(x1 + x2 > 1.0)
        if rng.random() < 0.08:  # 8% label noise keeps the baseline non-perfect
            label = 1 - label
        labels.append(label)
    return features, labels


def _apply_polarity(triggered: bool, polarity: int) -> int:
    """polarity=1 predicts 1 above the threshold; polarity=-1 predicts 0 above it."""
    value = int(triggered)
    return value if polarity == 1 else 1 - value


def train_stump(features, labels):
    """Best single-feature threshold (a decision stump) on the training split."""
    best = {"feature": 0, "threshold": 0.5, "polarity": 1, "accuracy": -1.0}
    for feature_index in (0, 1):
        thresholds = sorted({row[feature_index] for row in features})
        for threshold in thresholds:
            for polarity in (1, -1):
                correct = sum(
                    1
                    for row, label in zip(features, labels)
                    if _apply_polarity(row[feature_index] > threshold, polarity) == label
                )
                accuracy = correct / max(len(labels), 1)
                if accuracy > best["accuracy"]:
                    best = {
                        "feature": feature_index,
                        "threshold": round(threshold, 6),
                        "polarity": polarity,
                        "accuracy": round(accuracy, 4),
                    }
    return best


def predict(model, row) -> int:
    triggered = row[model["feature"]] > model["threshold"]
    return _apply_polarity(triggered, model["polarity"])


def accuracy(model, features, labels) -> float:
    if not labels:
        return 0.0
    correct = sum(1 for row, label in zip(features, labels) if predict(model, row) == label)
    return round(correct / len(labels), 4)


def read_current(previous: float | None) -> float:
    if previous is not None:
        return previous
    if REPORT.exists():
        try:
            return float(json.loads(REPORT.read_text(encoding="utf-8")).get("candidate_accuracy", 0.0))
        except (ValueError, OSError, TypeError):
            return 0.0
    return 0.0


def run_once(args) -> dict:
    features, labels = make_dataset(args.seed, args.n)
    split = int(len(features) * 0.8)
    model = train_stump(features[:split], labels[:split])
    candidate = accuracy(model, features[split:], labels[split:])
    current = read_current(args.current_accuracy)
    deployed = candidate >= current  # "not worse" gate
    now = utcnow_iso()
    version = "synth-stump-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    result = {
        "checklist_item": "F-14",
        "job": "auto_retrain",
        "run_at": now,
        "data_label": "SYNTHETIC",
        "dataset": f"deterministic synthetic binary classification (seed={args.seed}, n={args.n})",
        "model": "decision stump (single-feature threshold)",
        "train_rows": split,
        "test_rows": len(features) - split,
        "candidate_accuracy": candidate,
        "current_accuracy": current,
        "metric": "held-out accuracy",
        "gate": "deploy only if candidate_accuracy >= current_accuracy",
        "deployed_marker": deployed,
        "version": version if deployed else None,
        "deploy_type": "SIMULATED_VERSION_MARKER_ONLY" if deployed else "NONE",
        "note": HONESTY_NOTE,
    }

    if deployed and args.dry_run:
        decision = "GATE PASSED (dry-run: no marker written)"
    elif deployed:
        decision = "GATE PASSED (simulated marker will be written)"
    else:
        decision = "GATE BLOCKED (no marker)"
    print(f"[auto_retrain] candidate={candidate:.4f} current={current:.4f} -> {decision}")
    print(f"[auto_retrain] {HONESTY_NOTE}")

    if not args.dry_run:
        REPORT.parent.mkdir(parents=True, exist_ok=True)
        history = []
        if REPORT.exists():
            try:
                history = json.loads(REPORT.read_text(encoding="utf-8")).get("history", [])
            except (ValueError, OSError):
                history = []
        history.append({"run_at": now, "candidate_accuracy": candidate, "deployed_marker": deployed})
        result["history"] = history[-20:]
        REPORT.write_text(json.dumps(result, indent=2), encoding="utf-8")

        if deployed:
            VERSION_MARKER.parent.mkdir(parents=True, exist_ok=True)
            marker = {
                "version": version,
                "created_at": now,
                "candidate_accuracy": candidate,
                "current_accuracy": current,
                "model": result["model"],
                "data_label": "SYNTHETIC",
                "deploy_type": result["deploy_type"],
                "note": HONESTY_NOTE,
            }
            VERSION_MARKER.write_text(json.dumps(marker, indent=2), encoding="utf-8")
            print(f"[auto_retrain] marker: {VERSION_MARKER}")
        print(f"[auto_retrain] report: {REPORT}")
    else:
        print("[auto_retrain] --dry-run: no files written")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="F-14 weekly auto-retrain with metric gate (simulated deploy).")
    parser.add_argument("--dry-run", action="store_true", help="compute and print, write no files")
    parser.add_argument("--weekly", action="store_true", help="repeat every 7 days")
    parser.add_argument("--interval-minutes", type=float, default=0.0, help="repeat interval for local testing")
    parser.add_argument("--seed", type=int, default=20261130)
    parser.add_argument("--n", type=int, default=600, help="synthetic dataset size")
    parser.add_argument("--current-accuracy", type=float, default=None, help="override the recorded current accuracy")
    args = parser.parse_args()

    interval = WEEKLY_MINUTES if args.weekly else args.interval_minutes
    if interval <= 0:
        run_once(args)
        return

    print(f"[auto_retrain] scheduled every {interval} minute(s); Ctrl-C to stop")
    while True:
        try:
            run_once(args)
            time.sleep(interval * 60)
        except KeyboardInterrupt:
            print("[auto_retrain] stopped")
            break


if __name__ == "__main__":
    main()
