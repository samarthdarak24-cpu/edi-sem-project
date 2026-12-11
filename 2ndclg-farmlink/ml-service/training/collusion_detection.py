"""Q-09: collusion / cartel detection job (standalone).

Groups quotes by (rfq_id, crop) and flags clusters where >= MIN_SELLERS
distinct sellers submitted the *identical* price for the same RFQ and crop.
Identical prices are only a weak signal (MSP or a common market rate can
explain them), so results are "flagged for review", not proof of wrongdoing.

By default the job uses a deterministic SYNTHETIC quote sample and labels the
output SYNTHETIC. Pass --quotes path/to/quotes.csv to analyse a real export
(expected columns: quote_id, rfq_id, seller_id, crop, price_qtl).

Usage:
    python ml-service/training/collusion_detection.py
    python ml-service/training/collusion_detection.py --quotes quotes.csv --min-sellers 4
"""
import argparse
import csv
import hashlib
import json
import random
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
METRICS = ROOT / "reports" / "metrics"
DEFAULT_OUTPUT = METRICS / "collusion.json"
REQUIRED_COLUMNS = ("rfq_id", "seller_id", "crop", "price_qtl")


def synthetic_quotes(seed: int) -> list[dict]:
    """Deterministic fake quotes, including one injected identical-price cluster."""
    rng = random.Random(seed)
    quotes = []
    for rfq in range(1, 9):
        crop = ["wheat", "onion", "potato", "tomato"][rfq % 4]
        fair = rng.uniform(1800, 3200)
        for seller in range(1, 9):
            # A handful of natural near-identical quotes at rounded prices.
            price = round(fair + rng.uniform(-60, 60), 2)
            quotes.append(
                {
                    "quote_id": f"Q-{rfq}-{seller}",
                    "rfq_id": f"RFQ-{rfq:03d}",
                    "seller_id": f"S-{seller:03d}",
                    "crop": crop,
                    "price_qtl": price,
                }
            )
    # Injected cartel pattern: five sellers quote exactly ₹2,450/qtl on one RFQ.
    for seller in range(1, 6):
        quotes.append(
            {
                "quote_id": f"Q-CARTEL-{seller}",
                "rfq_id": "RFQ-099",
                "seller_id": f"S-{seller:03d}",
                "crop": "wheat",
                "price_qtl": 2450.0,
            }
        )
    return quotes


def load_quotes(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        missing = [c for c in REQUIRED_COLUMNS if c not in (reader.fieldnames or [])]
        if missing:
            raise ValueError(f"quotes CSV missing columns: {', '.join(missing)}")
        quotes = []
        for row in reader:
            try:
                price = float(str(row["price_qtl"]).strip())
            except (TypeError, ValueError):
                continue  # skip malformed price cells
            quotes.append(
                {
                    "quote_id": str(row.get("quote_id") or ""),
                    "rfq_id": str(row["rfq_id"]).strip(),
                    "seller_id": str(row["seller_id"]).strip(),
                    "crop": str(row["crop"]).strip(),
                    "price_qtl": price,
                }
            )
    return quotes


def pseudonym(value: str) -> str:
    """Stable short id so seller identities are not copied into the report."""
    return "s_" + hashlib.sha256(value.encode()).hexdigest()[:10]


def detect(quotes: list[dict], min_sellers: int) -> dict:
    by_group: dict[tuple[str, str], dict[float, set[str]]] = defaultdict(lambda: defaultdict(set))
    for quote in quotes:
        key = (quote["rfq_id"], quote["crop"])
        by_group[key][quote["price_qtl"]].add(quote["seller_id"])

    flagged = []
    for (rfq_id, crop), prices in by_group.items():
        for price, sellers in prices.items():
            if len(sellers) >= min_sellers:
                flagged.append(
                    {
                        "rfq_id": rfq_id,
                        "crop": crop,
                        "price_qtl": round(price, 2),
                        "distinct_sellers": len(sellers),
                        "seller_ids_pseudonymised": sorted(pseudonym(s) for s in sellers),
                    }
                )
    flagged.sort(key=lambda c: (-c["distinct_sellers"], c["rfq_id"], c["price_qtl"]))

    sellers_in_clusters = {s for c in flagged for s in c["seller_ids_pseudonymised"]}
    all_sellers = {pseudonym(q["seller_id"]) for q in quotes}
    return {
        "quotes_analysed": len(quotes),
        "rfq_crop_groups": len(by_group),
        "min_sellers_threshold": min_sellers,
        "flagged_clusters": flagged,
        "flagged_cluster_count": len(flagged),
        "sellers_in_flagged_clusters": len(sellers_in_clusters),
        "seller_coverage_pct": round(100 * len(sellers_in_clusters) / max(len(all_sellers), 1), 1),
        "caveat": (
            "Identical prices are a heuristic signal only. Rounded/MSP-linked prices "
            "can produce false positives. A flag requires human review; it is not "
            "evidence of collusion."
        ),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Flag identical-price quote clusters (SYNTHETIC by default).")
    parser.add_argument("--quotes", type=Path, help="CSV export of quotes; omit for the SYNTHETIC sample")
    parser.add_argument("--min-sellers", type=int, default=3, help="distinct sellers required to flag (default 3)")
    parser.add_argument("--seed", type=int, default=20261130, help="seed for the SYNTHETIC sample")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    if args.min_sellers < 2:
        parser.error("--min-sellers must be at least 2")

    if args.quotes:
        quotes = load_quotes(args.quotes)
        label = "REAL_QUOTE_EXPORT_PROVIDED_BY_CALLER"
        source = str(args.quotes)
    else:
        quotes = synthetic_quotes(args.seed)
        label = "SYNTHETIC"
        source = "deterministic synthetic quote generator"

    payload = {
        "checklist_item": "Q-09",
        "job": "collusion_detection",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "data_label": label,
        "data_source": source,
        "results_are_synthetic": label == "SYNTHETIC",
        "note": (
            "When data_label is SYNTHETIC, these numbers describe generated fake "
            "quotes only and say nothing about real farmers, buyers or markets."
            if label == "SYNTHETIC"
            else "Input provenance is the caller's responsibility; no real-world claim is made here."
        ),
        **detect(quotes, args.min_sellers),
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(
        f"collusion.json written: {payload['flagged_cluster_count']} flagged cluster(s) "
        f"from {payload['quotes_analysed']} quotes ({label}) -> {args.output}"
    )


if __name__ == "__main__":
    main()
