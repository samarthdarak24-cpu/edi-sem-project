# pip-audit — backend/requirements.txt

Generated: 2026-11-29 (pip-audit 2.10.1, Python 3.12.10, OSV source).
Machine-readable result: `reports/pip-audit-backend.json`.

Command:

```
python -m pip_audit -r backend/requirements.txt --format json -o reports/pip-audit-backend.json
```

**Result: no known vulnerabilities.** 0 vulnerable packages, 0 advisory records.
All 62 resolved backend dependency packages (from the 21 declared requirements)
had no OSV findings.
`pip-audit` exit code: 0 ("No known vulnerabilities found").

Note: this audits the *project requirements*, not the host interpreter's own
`pip` (25.0.1), which has unrelated OSV advisories. Upgrading the host toolchain
with `python -m pip install --upgrade pip` is recommended but is not an
application dependency issue.
