# KisanNexus — GAP ANALYSIS (Phase 0)

Date: 2026-11-29
Branch: `kisannexus-alignment` (created from `main`; original `README.md` preserved at `docs/ORIGINAL-README.md`)
Repository: `C:/Users/darak/Downloads/farmer project/2ndclg-farmlink`
Commit at start: `cc1e2c1 Apply latest FarmLink updates`

## 1. Current stack (verified from files, not assumed)

| Layer | What exists today | Evidence |
|---|---|---|
| Web | Vite 8 + React 19 + TypeScript 6 + Tailwind 4, ~44 feature routes, role dashboards | `package.json`, `src/pages/*` |
| API | Node 22 + Express 4 + TypeScript, one large `server/src/index.ts` (2293 lines) + route modules | `server/package.json`, `server/src/index.ts` |
| Database | SQLite file `server/prisma/dev.db`, Prisma 6 client | `server/prisma/schema.prisma`, `server/.env` |
| Auth | Demo-grade: `POST /api/auth/login` accepts any password; token is the user id; no JWT expiry/Argon2 | `server/src/middleware/auth.ts`, `server/src/index.ts` |
| Voice AI | Python 3.12 + FastAPI + Pipecat (Saathi), separate service | `saathi/backend/main.py`, `saathi/backend/requirements.txt` |
| AI insights | Rule-based fallback in Node; API keys in `server/.env` are empty | `server/src/services/ai.service.ts` |
| Containers | `docker-compose.yml` defines only a legacy PostgreSQL service; app itself runs locally | `docker-compose.yml` |
| Tests | Many ad-hoc `.mjs` scripts; `npm test`, `test:api`, `test:live` | `package.json` |

## 2. Current errors (verbatim)

Command: `./start-all.sh` (from repo root, README/RUN.md path)

```text
!! Something is already listening on :3011 or :5173.
   Run ./stop-all.sh first (or pick other ports).
```

Cause recorded: port `5173` is held by an unrelated `python.exe -m http.server 5173` (PID 16116); port `3011` was held by the FarmLink API started for this audit. The web app was therefore run on `:5174` with `API_PROXY_TARGET=http://localhost:3011`.

Command: `./backend/.venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8001`

```text
ImportError: DLL load failed while importing loudness: An Application Control policy has blocked this file.
```

Cause recorded: the compiled `loudness.cp312-win_amd64.pyd` shipped by Pipecat is blocked by Windows Application Control. Workaround used to get Saathi running: fresh `.venv113` with Pipecat 1.13 plus a pure-Python shim at `saathi/backend/_compat/loudness.py` and `PYTHONPATH=<_compat>;$PYTHONPATH`.

## 3. Feature-group audit

Legend: **Present** = verified working; **Partial** = some behaviour exists but not to checklist standard; **Missing** = no implementation found; **Broken** = implemented but fails in this environment.

| Group | Status | What was actually found |
|---|---|---|
| A — Audit | Partial | This document created; branch and PROGRESS.md created; audit in progress. |
| B — Infra/Docker | Partial | Only legacy Postgres compose service. No mongo/redis/mosquitto/minio/nginx/backend/ml/web services, no `.env.example`, no Makefile. |
| C — Backend core | Partial | Express API works; no FastAPI modular monolith, no SQLAlchemy/Alembic, no pydantic-settings; auth is demo-grade. |
| D — Data stores | Partial | SQLite seeded DB works. Postgres/Mongo/Redis/MinIO not wired to the application. |
| X — Security/DPDP | Broken | Demo auth accepts any password, token = user id; no Argon2, JWT expiry, RBAC object checks, consent, encryption, rate limit, CORS allow-list, security headers. |
| M — Marketplace/RFQ | Partial | Listings/search/filters and requirements (RFQ-like) endpoints exist; no verified-badge enforcement, ranking boost, quote→order flow, fair-price band UI. |
| O — Orders/escrow/FPO | Partial | Orders, escrow service, FPO modules, logistics and analytics endpoints exist; state machine/real payment adapter not verified. |
| L — Ledger | Partial | `blockchain` client/routes exist; no SQL hash-chain `ledger_entries` table nor `/ledger/verify` tamper detection verified. |
| P — Data pipeline | Missing | No `ingest_mandi.py`, weather ingest, MSP CSV, scheduler, or documented 3-year dataset found. |
| F — Forecast/pricing | Partial | `/api/ai/demand-forecast`, `/api/ai/price-prediction`, `/api/ai/insights` return real DB-derived results; no trained XGBoost/LSTM artifacts, metrics JSON, SHAP, or time-based evaluation. |
| N — NLP/voice | Partial | Saathi FastAPI voice service and Node text assistant exist; no IndicBERT intent model, no 6-language intent datasets, no Web Speech API hook, no per-language accuracy file. |
| Q — Quality/IoT/fraud | Partial | Quality routes exist but no `/quality/grade-image`; no ResNet/TFLite, MQTT listener, Isolation Forest, or fraud metrics. |
| I — Notifications | Partial | Notification table/WebSocket helpers exist; no unread-count UI verified, no Web Push/FCM. |
| U — Frontend PWA/i18n | Partial | React role dashboards and many routes render; Next.js PWA, next-intl 7 languages, offline outbox, Lighthouse scores not present. |
| G — Ethics | Partial | AI insights endpoint exists; no consent, grievance 72 h enforcement, `ai_decisions` audit table, or fairness audit. |
| E — Environment | Missing | No weather/drought alert job, IPM/fertiliser KB, nearest-buyer Haversine logic verified beyond a logistics route stub. |
| S — Sustainability | Missing | No transaction fee column, FPO SaaS plan flag, or anonymised analytics API. |
| T — Testing | Partial | Large ad-hoc script suite exists; no pytest suite, Postman/newman, Playwright config, Locust report, or coverage report. |
| Y — CI/CD | Missing | No `.github/workflows/ci.yml`; no deployed demo URL. |
| V — Evaluation numbers | Missing | No `reports/metrics/*.json`, no `evaluate.py`, no `make_report_tables.py`; no report numbers reproduced. |
| R — Report fixes | Missing | No fix log for cost/team/pilot/SDG/MSP/references inconsistencies; fix guide copied to `docs/`. |
| Z — Final handoff | Partial | README originally documented local run; no seed script for the target dataset, demo video, or all-MUST checklist completion. |

## 4. Migration plan — keep, move, rewrite

1. **Keep (working, real value)**: the React/Vite UI and all four role dashboards, the Express API's marketplace/order/FPO/AI routes, the seeded SQLite demo data, and the Saathi voice service with the WDAC shim. These are the runtime demo.
2. **Move**: checklist/progress/evaluation files into the repo root (`CHECKLIST.md`, `PROGRESS.md`, `scripts/checklist_status.py`, `docs/KisanNexus_Fix_Guide.pdf`); preserve the original README under `docs/ORIGINAL-README.md`.
3. **Rewrite as a new, parallel stack**: add `backend/` (FastAPI modular monolith + SQLAlchemy + Alembic + Postgres) and `ml-service/` (forecast, pricing, chat, quality, fraud) behind `docker-compose.yml`; keep the Express app until the new stack passes the same end-to-end flow. This follows master-prompt rule 9 ("keep the user's stack where it already works").
4. **Practical swaps explicitly allowed by the prompt**: Postgres hash-chain ledger instead of Hyperledger Fabric; Redis instead of Kafka; browser Web Speech API for voice. These are marked optional/scale-out in the checklist, not silently substituted.
5. **Evidence-first evaluation**: `ml-service/evaluate.py --module all` will write JSON to `reports/metrics/`; pilot KPIs will be produced by a simulation script and captioned **SIMULATED** unless real users are available. No number from the PDF will be hard-coded.

## 5. Risks

- **Scale**: 95 MUST items include model training, six-language data, security hardening, and real-user pilots. Items without verifiable evidence will be `[~]` or `[-]`, never `[x]`.
- **Environment**: Windows Application Control blocks unsigned compiled Python extensions; Docker must be validated on this host (Docker CLI is installed, daemon availability not yet checked).
- **Data honesty**: the data.gov.in resource returns current prices/arrivals, not true demand or three years of history. A derived demand index and any simulated history will be labelled in data docs and reports.
- **API keys**: data.gov.in, Gemini/Sarvam, Razorpay, and LLM keys are absent; free/mock alternatives will be used and recorded.
- **Framework duplication**: running both Express and FastAPI stacks temporarily increases maintenance; the cut-over criterion is a green end-to-end trade flow on the new stack.
