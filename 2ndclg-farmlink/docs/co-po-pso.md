# CO–PO–PSO mapping (R-11)

Status: **proposed mapping for guide/owner review**. It maps each Course Outcome
(CO) only to outcomes demonstrated by artifacts **present in this repository**.
Claims of a deployed URL, a 10,000-user load run, or a 25-farmer pilot are
excluded because the evidence does not exist (`reports/metrics/pilot.json`:
`participants: 0`, `data_source: SIMULATED`).

## Outcomes used

**Course outcomes**

| CO | Outcome |
|---|---|
| CO1 | Explain the architecture of a full-stack, multilingual agricultural marketplace and the role of each service. |
| CO2 | Design and implement a secure backend API with authentication, RBAC, DPDP consent and a tamper-evident ledger. |
| CO3 | Apply machine-learning and data-engineering methods to forecasting, fair price, quality grading, intent detection and fraud checks, with honest evaluation. |
| CO4 | Build a responsive, accessible, multilingual front end and voice-controlled interaction for low-bandwidth devices. |
| CO5 | Integrate IoT sensing and offline-first data flows, and evaluate performance, security and reliability with reproducible harnesses. |
| CO6 | Work effectively as a team of **four** and document evidence, limitations and sign-off honestly. |

**Programme outcomes (PO1–PO12, standard engineering outcomes):** PO1 engineering
knowledge; PO2 problem analysis; PO3 design; PO4 investigation; PO5 modern tools;
PO6 society; PO7 environment; PO8 ethics; PO9 teamwork; PO10 communication;
PO11 project management; PO12 lifelong learning.

**Programme-specific outcomes**

| PSO | Outcome |
|---|---|
| PSO1 | Build an end-to-end agri-value-chain platform spanning farmer, FPO and buyer roles. |
| PSO2 | Apply responsible-AI and data-governance practice (consent, encryption, audit, honest metric labelling). |
| PSO3 | Deliver usable services for rural, low-bandwidth, multilingual contexts. |

Correlation scale: **3** = strongly demonstrated by a delivered artifact,
**2** = partially demonstrated, **1** = addressed in documentation only,
**–** = not mapped.

## Mapping matrix

| CO | PO1 | PO2 | PO3 | PO4 | PO5 | PO6 | PO7 | PO8 | PO9 | PO10 | PO11 | PO12 | PSO1 | PSO2 | PSO3 |
|----|----|----|----|----|----|----|----|----|----|----|----|----|----|----|----|
| CO1 | 3 | 2 | 2 | 1 | 2 | 2 | 1 | 2 | 1 | 2 | 1 | 2 | 3 | 2 | 2 |
| CO2 | 3 | 3 | 3 | 2 | 3 | 2 | – | 3 | 2 | 1 | 2 | 2 | 3 | 3 | 2 |
| CO3 | 3 | 3 | 2 | 3 | 3 | 2 | 1 | 3 | 2 | 2 | 1 | 3 | 2 | 3 | 1 |
| CO4 | 2 | 2 | 3 | 2 | 3 | 3 | – | 2 | 2 | 2 | 2 | 2 | 3 | 2 | 3 |
| CO5 | 3 | 2 | 2 | 3 | 3 | 2 | 2 | 2 | 2 | 1 | 2 | 2 | 2 | 2 | 3 |
| CO6 | 1 | 1 | 1 | 1 | 1 | 2 | – | 3 | 3 | 3 | 3 | 3 | 2 | 3 | 2 |

## Evidence behind each mapping (delivered work only)

| CO | Module(s) | Delivered artifact / evidence | Mapping note |
|---|---|---|---|
| CO1 | Backend, ML, frontend, IoT, governance | `docs/architecture.md`, `docs/figures.md` (Fig 4.2), `docker-compose.yml`, `docs/migration-plan.md` | Architecture is described and the stack is wired in Compose. Kafka/Fabric are scale-out, not deployed. |
| CO2 | Backend, governance | `backend/app/modules/auth.py`, `backend/app/security.py`, `backend/app/models.py` (`Consent`, `ledger_entries`), `test/contracts.test.ts`, `backend/tests/`, `reports/security-notes.md` | Register/login/consent tests and a hash-chain ledger endpoint exist. No deployed production URL is claimed. |
| CO3 | ML | `ml-service/evaluate.py`, `reports/metrics/*.json`, `docs/eval-reproducibility.md`, `ml-service/training/*` | Forecast/pricing/quality/fraud/intent metrics are reproduced from scripts. Every dataset is labelled `SIMULATED` or `SYNTHETIC`; per-language data is `TEMPLATE_EXPANDED`. |
| CO4 | Frontend | `src/App.tsx`, `src/i18n/index.ts` (7 languages), `src/components/VoiceAssistant/`, `reports/screenshots/`, `reports/lighthouse/` | UI and voice widget are present. Native-speaker review is **not** done (`docs/translation-review.md`, n=0). |
| CO5 | IoT, governance | `iot/pi_grader.py`, `docs/iot-and-advisory.md`, `ml-service/tests/test_advisory_iot.py`, `tests/load/`, `reports/load-test.md`, `tests/security/`, `reports/security-notes.md` | IoT subscriber test runs against a temporary SQLite DB; load and ZAP harnesses exist. The 10,000-user run and ZAP baseline are **not** claimed as completed evidence here. |
| CO6 | Governance | `CHECKLIST.md`, `PROGRESS.md`, `docs/report_fixes.md`, `docs/references_check.md`, `docs/migration-plan.md` | Team corrected to four; unverifiable references removed; pending sign-off left pending. |

## Restrictions on claims

- `reports/metrics/pilot.json` is a SIMULATED scenario (`participants: 0`); it
  does not support PO6/PSO outcomes about measured farmer benefit.
- `reports/metrics/quality.json` uses procedurally generated SYNTHETIC images;
  accuracy does not transfer to real farm photographs.
- `reports/usability.md` records `n = 0`; no SUS or task-success outcome is mapped.
- `docs/translation-review.md` records no native-speaker review; PSO3 rests on
  the presence of the i18n layer, not on reviewed translations.
- Do not raise a correlation to 3 on the basis of this document alone; the
  guide/owner must approve the matrix before it is printed in the report.

**Status:** mapping proposed; owner/guide sign-off pending.
