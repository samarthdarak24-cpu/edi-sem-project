"""L-05: batch Merkle-root anchoring of ledger entries (SIMULATED anchor).

The job reads a ledger export (or a deterministic SYNTHETIC sample), computes
a binary SHA-256 Merkle root over the entry hashes, and writes the result to
``reports/metrics/merkle_anchor.json``. "Anchoring" here means writing a local
JSON file: NO blockchain transaction is created and NO external timestamp
service is contacted. The JSON says this explicitly.

Usage:
    python ml-service/training/merkle_anchor.py                  # synthetic, one run
    python ml-service/training/merkle_anchor.py --ledger ledger_export.json
    python ml-service/training/merkle_anchor.py --interval-minutes 15  # batch loop

Expected --ledger format: a JSON list of entries, or {"entries": [...]}, each
entry having a ``hash`` string (e.g. an export of ledger_entries.sqlite/postgres).
"""
import argparse
import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
METRICS = ROOT / "reports" / "metrics"
DEFAULT_OUTPUT = METRICS / "merkle_anchor.json"
GENESIS = "0" * 64


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def synthetic_entries(count: int, seed: int) -> list[dict]:
    """Deterministic fake ledger entries for an offline demo."""
    entries = []
    prev = GENESIS
    for seq in range(1, count + 1):
        payload = {"seq": seq, "seed": seed, "event": "SYNTHETIC_EVENT", "n": seq * 17}
        digest = hashlib.sha256(json.dumps({"p": prev, **payload}, sort_keys=True).encode()).hexdigest()
        entries.append({"seq": seq, "hash": digest, "event_type": "SYNTHETIC_EVENT"})
        prev = digest
    return entries


def load_entries(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    entries = data.get("entries", []) if isinstance(data, dict) else data
    if not isinstance(entries, list) or not entries:
        raise ValueError("ledger export must be a non-empty list or {'entries': [...]}")
    cleaned = []
    for entry in entries:
        if not isinstance(entry, dict) or not entry.get("hash"):
            continue
        digest = str(entry["hash"])
        if len(digest) != 64 or any(ch not in "0123456789abcdefABCDEF" for ch in digest):
            raise ValueError("ledger entry hashes must be 64-character hex SHA-256 digests")
        cleaned.append({"hash": digest.lower()})
    if not cleaned:
        raise ValueError("no entries with a 'hash' field found")
    return cleaned


def _pair_hash(left: str, right: str) -> str:
    return hashlib.sha256(bytes.fromhex(left) + bytes.fromhex(right)).hexdigest()


def merkle_root(entries: list[dict]) -> dict:
    """Binary SHA-256 tree over the ledger entry hashes; odd node is duplicated."""
    level = [e["hash"] for e in entries]
    depth = 0
    while len(level) > 1:
        if len(level) % 2:
            level.append(level[-1])  # duplicate the odd last leaf
        level = [_pair_hash(level[i], level[i + 1]) for i in range(0, len(level), 2)]
        depth += 1
    return {"root": level[0], "leaf_count": len(entries), "tree_depth": depth}


def build_payload(entries: list[dict], label: str, source: str, interval_minutes: float) -> dict:
    tree = merkle_root(entries)
    return {
        "checklist_item": "L-05",
        "job": "merkle_anchor",
        "computed_at": utcnow_iso(),
        "data_label": label,
        "data_source": source,
        "entries_hashed": tree["leaf_count"],
        "tree_depth": tree["tree_depth"],
        "merkle_root": tree["root"],
        "batch_interval_minutes": interval_minutes,
        "anchor_type": "SIMULATED_LOCAL_FILE_ONLY",
        "blockchain_tx": None,
        "note": (
            "This root is written to a local JSON file only. No blockchain "
            "transaction, external timestamp or public anchor exists."
        ),
        "synthetic_note": (
            "Input is deterministic SYNTHETIC ledger data; the root describes "
            "fake entries only and proves nothing about real platform records."
            if label == "SYNTHETIC"
            else "Input was supplied by the caller; provenance was not verified here."
        ),
    }


def run_once(args) -> dict:
    if args.ledger:
        entries = load_entries(args.ledger)
        label, source = "LEDGER_EXPORT_SUPPLIED_BY_CALLER", str(args.ledger)
    else:
        entries = synthetic_entries(args.count, args.seed)
        label, source = "SYNTHETIC", f"deterministic synthetic generator (seed={args.seed}, n={args.count})"

    payload = build_payload(entries, label, source, args.interval_minutes or 0)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(
        f"[merkle_anchor] root={payload['merkle_root'][:16]}... "
        f"leaves={payload['entries_hashed']} ({label}) -> {args.output}"
    )
    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="L-05 simulated Merkle anchoring batch job.")
    parser.add_argument("--ledger", type=Path, help="JSON export of ledger entries; omit for SYNTHETIC data")
    parser.add_argument("--count", type=int, default=32, help="number of synthetic entries (default 32)")
    parser.add_argument("--seed", type=int, default=20261130)
    parser.add_argument("--interval-minutes", type=float, default=0.0, help="batch loop interval (0 = single run)")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    if args.interval_minutes <= 0:
        run_once(args)
        return

    print(f"[merkle_anchor] batch job every {args.interval_minutes} minute(s); Ctrl-C to stop")
    while True:
        try:
            run_once(args)
            time.sleep(args.interval_minutes * 60)
        except KeyboardInterrupt:
            print("[merkle_anchor] stopped")
            break


if __name__ == "__main__":
    main()
