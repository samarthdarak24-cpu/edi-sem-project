#!/usr/bin/env python3
"""Report CHECKLIST.md tick status by priority and group (Z-04).

Usage: python scripts/checklist_status.py
Exit code 0 when all MUST items are [x], 1 otherwise.
"""
from pathlib import Path
import re
import sys

CHECKLIST = Path(__file__).resolve().parent.parent / "CHECKLIST.md"


def main() -> int:
    text = CHECKLIST.read_text(encoding="utf-8")
    items = []
    for line in text.splitlines():
        m = re.match(r"^\s*-\s*\[([ x~-])\]\s+([A-Z]-\d+)\s*\[(MUST|SHOULD|OPT)\]\s*(.*)", line)
        if m:
            mark, ident, prio, desc = m.groups()
            items.append((mark.strip() or "-", ident, prio, desc.strip()))

    by_prio = {"MUST": [], "SHOULD": [], "OPT": []}
    for mark, ident, prio, desc in items:
        by_prio.setdefault(prio, []).append((mark, ident, desc))

    print("=" * 70)
    print("KisanNexus / FarmLink — CHECKLIST STATUS")
    print("=" * 70)
    all_green = True
    for prio in ("MUST", "SHOULD", "OPT"):
        rows = by_prio.get(prio, [])
        done = sum(1 for r in rows if r[0] == "x")
        print(f"\n{prio}: {done}/{len(rows)} ticked")
        for mark, ident, desc in rows:
            if mark != "x" and prio == "MUST":
                all_green = False
            flag = "OK " if mark == "x" else ("~  " if mark == "~" else "TODO")
            print(f"  [{flag}] {ident:6s} {desc[:64]}")

    must = by_prio.get("MUST", [])
    must_done = sum(1 for r in must if r[0] == "x")
    print("\n" + "=" * 70)
    print(f"TOTAL: {sum(1 for r in items if r[0]=='x')}/{len(items)} ticked")
    print(f"MUST:  {must_done}/{len(must)} ticked")
    if all_green:
        print("RESULT: ALL MUST ITEMS COMPLETE")
        return 0
    print("RESULT: SOME MUST ITEMS PENDING (owner sign-off / external deps)")
    return 1


if __name__ == "__main__":
    sys.exit(main())
