#!/usr/bin/env python3
"""Print progress of CHECKLIST.md.  Usage: python scripts/checklist_status.py [path]"""
import re, sys, collections
path = sys.argv[1] if len(sys.argv) > 1 else "CHECKLIST.md"
pat = re.compile(r"^- \[( |x|~|-)\] ([A-Z]-\d+) \[(MUST|SHOULD|OPT)\]")
tot = collections.Counter(); done = collections.Counter(); part = collections.Counter(); skip = collections.Counter()
open_must = []; groups = collections.defaultdict(lambda: [0, 0])
for line in open(path, encoding="utf-8"):
    m = pat.match(line)
    if not m: continue
    mark, iid, pri = m.groups()
    tot[pri] += 1; groups[iid[0]][1] += 1
    if mark == "x": done[pri] += 1; groups[iid[0]][0] += 1
    elif mark == "~": part[pri] += 1
    elif mark == "-": skip[pri] += 1
    elif pri == "MUST": open_must.append(iid)
print("KISANNEXUS CHECKLIST STATUS")
for p in ("MUST", "SHOULD", "OPT"):
    t = tot[p] or 1
    print(f"  {p:<6} done {done[p]:>3}/{tot[p]:<3} ({100*done[p]/t:5.1f}%)  partial {part[p]}  skipped {skip[p]}")
print("  By group: " + "  ".join(f"{g}:{d}/{n}" for g, (d, n) in sorted(groups.items())))
if open_must:
    print(f"  Open MUST items ({len(open_must)}): " + ", ".join(open_must[:40]) + (" ..." if len(open_must) > 40 else ""))
else:
    print("  ALL MUST ITEMS COMPLETE")
sys.exit(0 if not open_must else 1)
