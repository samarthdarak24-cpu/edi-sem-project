# Data Ethics Committee — review log template (G-04)

**Purpose:** standing record of independent review of AI decisions, data-use
changes and fairness mitigations in KisanNexus under the DPDP Act 2023 and the
project's ethics requirements (report §9).

**Status of this file:** this is a **blank template plus an illustrative example**.
Rows in the "Example entry (illustrative — not a real review)" section are
*not* evidence that a review took place. Copy the template table into a dated
meeting record and fill it in with real reviewer names, dates and evidence
links before claiming a review has happened.

## 1. Committee composition (to be filled)

| Role | Name | Organisation | Appointed on | Term ends |
|---|---|---|---|---|
| Chair (independent / faculty) | — | — | — | — |
| Farmer representative (small/marginal, < 2 ha) | — | — | — | — |
| FPO representative | — | — | — | — |
| Data-protection / legal member | — | — | — | — |
| ML/engineering member (non-voting on conflicts) | — | — | — | — |
| Secretary (minutes) | — | — | — | — |

Quorum: at least 4 members including the chair and one farmer representative.
Meetings: quarterly, plus within 10 working days of a high-severity incident.

## 2. Review log (copy this table for every meeting)

| Review ID | Date | Agenda / change under review | Evidence (file, endpoint, commit, report) | Risk found (privacy / bias / safety / DPDP) | Decision (approve / approve with conditions / reject) | Conditions & required action | Owner | Due date | Status (open / done / verified) | Next review date |
|---|---|---|---|---|---|---|---|---|---|---|
| DEC-YYYY-NN | YYYY-MM-DD | e.g. fair-price model v2 rollout | e.g. `reports/metrics/pricing.json`, `/api/admin/model-versions` | — | — | — | — | — | open | — |

## 3. Standing checklist for each review

- [ ] Purpose limitation: is every collected field needed for the stated purpose?
- [ ] Consent: per-purpose, in the user's language, timestamped; revocation works?
- [ ] Erasure: `DELETE /api/me` anonymises PII; chat-log deletion works with consent?
- [ ] Fairness: fairness audit by crop, region, farm size and gender reviewed;
      no advisory quality difference by transaction volume (G-05 test result attached)?
- [ ] Explainability: SHAP top-3 reasons present and shown in the user's language?
- [ ] Audit trail: every financial AI decision has an `ai_decisions` row with
      `model_version` and a ledger event?
- [ ] Human override: grievance (72 h) and admin review paths tested?
- [ ] Data sharing: no third-party sharing without an explicit consent flag?
- [ ] Security: encryption, RBAC, rate limits and OWASP findings reviewed?

## 4. Escalation and sign-off

- Severity 1 (PII exposure, discriminatory pricing): suspend the feature, notify
  the chair within 24 h, log a corrective-action item above.
- Severity 2 (explainability/consent gap): ship only with conditions and a due date.
- Minutes approved by: ____________________ (chair) on ______________
- Next meeting: ______________

## 5. Example entry (illustrative — not a real review)

| Review ID | Date | Agenda / change under review | Evidence | Risk found | Decision | Conditions & required action | Owner | Due date | Status | Next review date |
|---|---|---|---|---|---|---|---|---|---|---|
| DEC-2026-01 | 2026-12-15 (planned) | Example: Q4 fairness + chat-log consent review | `reports/metrics/fairness.json`, `backend/tests/test_governance.py` | Example: none recorded yet | pending | Fill after the actual meeting | — | — | open | 2027-03-15 |

## 6. Change history

| Version | Date | Author | Change |
|---|---|---|---|
| 1.0 | 2026-11-29 | KisanNexus team | Template created for G-04; no review claimed yet |
