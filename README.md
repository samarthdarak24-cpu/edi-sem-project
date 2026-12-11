# KisanNexus — AI-Driven Farmer–FPO–Buyer Platform

> Fair prices, demand forecasts and a multilingual voice assistant for Indian farmers, FPOs and buyers.
> Project of Dept. of Computer Engineering, Vishwakarma Institute of Technology, Pune (AY 2026–27).
> Team: Balaji Chavan, Srushti Chinnawar, Samarth Darak, Shravani Desai — Guide: Prof. Sonali Deshmukh.

This package contains everything needed to bring the existing repository
(`samarthdarak24-cpu/2ndclg-farmlink`) in line with the project report **"KisanNexus: An AI Driven Integrated
Platform for Farmer-FPO-Buyer Connectivity, Demand Forecasting and Fair Pricing"**.

| File | What it is |
|---|---|
| `README.md` | This overview |
| `KISANNEXUS_MASTER_PROMPT.md` | The detailed prompt for your AI coding agent: rules, page-by-page requirements from the PDF, report problems, architecture, dependencies, 17 build phases with code |
| `CHECKLIST.md` | 154 checklist items (95 MUST). The AI ticks an item only after its verification step passes |
| `scripts/checklist_status.py` | Prints % complete per priority and per group |
| `KisanNexus_Fix_Guide.pdf` | All of the above in one printable PDF |

> **Note:** the GitHub repo could not be opened from here (private or not indexed), so Phase 0 of the prompt
> makes the AI **audit your real code first** (`GAP_ANALYSIS.md`) before changing anything.

---

## 1. The problem

Indian farmers receive only about 20–30% of the consumer price because of middlemen, weak market access,
price volatility, and no real-time information. KisanNexus connects **Farmers, FPOs and Buyers** and adds AI.

## 2. Core capabilities

1. **Marketplace** — verified profiles, listings, search, RFQ/quotes, orders.
2. **Demand/price forecasting** — LSTM + XGBoost ensemble on 3 years of weekly mandi data + weather + festivals.
3. **Fair-pricing engine** — MSP + APMC mandi rate + forecast adjustment + quality premium (C −15%, B 0%, A +10%, A+ +25%) with SHAP explanations.
4. **Multilingual assistant** — IndicBERT intent model, voice in Hindi, Marathi, Kannada, Telugu, Tamil, Punjabi.
5. **Quality grading** — ResNet-50 (TFLite on Raspberry Pi 4) or phone photo.
6. **Trust & safety** — escrow payments, hash-chain ledger, Isolation-Forest fraud detection, 72-hour grievance, DPDP Act 2023 consent/erasure.
7. **FPO dashboard** — inventory, logistics, cold-chain, bargaining analytics.
8. **Works for low-literacy, low-bandwidth users** — PWA, offline queue, voice, big icons.

## 3. Architecture (five layers)

```text
Presentation   React + Vite PWA  (/farmer /fpo /buyer /admin)  — 7 locales (en + 6), offline outbox, voice
API Gateway    nginx (TLS, rate limit)  +  JWT auth / RBAC in FastAPI
Core services  FastAPI modular monolith: auth, marketplace, orders, payments, notifications,
               inventory, quality, fpo, ledger, grievance
AI / ML        ml-service (FastAPI): forecast, fair price, chatbot, advisory (RAG), quality, fraud
Data           PostgreSQL · MongoDB · Redis · MinIO/S3 · MQTT (Mosquitto)
External       data.gov.in (mandi prices) · Open-Meteo/IMD · NDVI (optional)
```

## 4. Quick start

```bash
git clone https://github.com/samarthdarak24-cpu/2ndclg-farmlink.git kisannexus
cd kisannexus
git checkout kisannexus-alignment
cp .env.example .env          # fill DATA_GOV_IN_API_KEY, JWT_SECRET, FIELD_ENCRYPTION_KEY ...
docker compose up --build
python scripts/seed_demo_data.py
```

Open http://localhost:8080 — API docs at http://localhost:8080/api/docs

Generate secrets:

```bash
python -c "import secrets,base64;print(secrets.token_urlsafe(48));print(base64.b64encode(secrets.token_bytes(32)).decode())"
```

## 5. How to use the AI prompt and checklist

1. Copy `KISANNEXUS_MASTER_PROMPT.md`, `CHECKLIST.md`, `scripts/checklist_status.py` into the repo.
2. In Claude Code / Cursor / Copilot Agent, paste the **launcher prompt** from Section 0 of the master prompt.
3. Let it do **Phase 0 (audit)** first. Read `GAP_ANALYSIS.md` and approve.
4. Continue phase by phase. After each phase run `python scripts/checklist_status.py`.
5. An item is complete only when it is `[x]` in `CHECKLIST.md` **and** has evidence in `PROGRESS.md`.

`PROGRESS.md` template:

```markdown
## F-08 Fair-price engine
- Date: 2026-12-02
- Command: pytest ml-service -k pricing -q
- Result: 6 passed
- Notes: GBR residual clipped to ±10%
```

## 6. Build phases at a glance

| Phase | Topic | Checklist groups |
|---|---|---|
| 0 | Audit existing repo | A |
| 1 | Docker, env, skeletons | B, C |
| 2 | DB models, auth, RBAC, DPDP consent | C, D, X |
| 3 | Marketplace, RFQ, orders, escrow | M, O |
| 4 | Hash-chain ledger | L |
| 5 | Data pipeline (mandi, weather, MSP) | P |
| 6 | Forecasting (LSTM + XGBoost) | F |
| 7 | Fair-pricing engine + SHAP + fairness audit | F, G |
| 8 | Multilingual chatbot, voice, RAG advisory | N |
| 9 | Quality grading CNN + IoT | Q |
| 10 | Fraud / collusion detection | Q |
| 11 | Notifications, inventory, logistics, FPO analytics | I, O, E |
| 12 | Frontend PWA, i18n, offline | U |
| 13 | Security & privacy | X, D |
| 14 | Testing | T |
| 15 | CI/CD, deployment | Y |
| 16 | Evaluation → report numbers | V |
| 17 | Report fixes, docs, demo | R, Z |

## 7. Honest-results policy

Every metric in the report (MAPE, accuracy, pilot income, etc.) must be produced by code in this repo and saved in
`reports/metrics/`. Anything from synthetic data or simulation is labelled **SIMULATED**. Do not copy numbers from
the PDF into the app or the report unless a script reproduced them.

## 8. Report problems to fix (summary)

Cost total is Rs. 22,30,000 not 21,30,000 · team of 4 vs "5" · 6-week pilot plan vs 12-week results · six vs eight
primary SDGs · MSP band metric on crops without MSP (tomato/onion/potato) · 2 M sentences vs 200 k pairs ·
hyperspectral sensor cost unrealistic · references need verification. Details: Section 4 of the master prompt.

## 9. Run, test, retrain

```bash
# All services (Postgres, Mongo, Redis, Mosquitto, MinIO, backend, ml-service, web, nginx)
cp .env.example .env && docker compose up --build -d
python scripts/seed_demo_data.py          # idempotent demo users, listings, RFQs, orders

# Tests
make test                                  # or: docker compose exec -T backend pytest -q
npx newman run tests/postman/farmlink.postman_collection.json --env-var base_url=http://localhost:8080
npx playwright test                        # full trade flow, needs the stack running

# Reproduce every number in report §12 (writes reports/metrics/*.json)
make eval                                  # or: python ml-service/evaluate.py --module all
python scripts/make_report_tables.py
python scripts/checklist_status.py         # progress by group and priority
```

### Demo accounts

The Express demo UI (`http://localhost:5173`) uses: `farmer@demo.com`, `buyer@demo.com`,
`fpo@demo.com`, `admin@demo.com` — password `password123` (any password works in demo mode).
The FastAPI backend logs in by **seeded phone number** (see `backend/seed_demo_data.py`);
use the numbers printed by the seeder. All are **demo-only** and must never be deployed with real data.

## 10. Known limitations (honest results)

- Public mandi data contains **prices and arrivals, not true demand**; the "demand index" is derived.
- Live mandi ingestion needs the owner's `DATA_GOV_IN_API_KEY`; the stored 3-year history is labelled `SIMULATED`.
- Quality grading uses a ResNet-50 trained on **procedurally generated (SYNTHETIC) images**. Its 100% test accuracy does not transfer to real photographs.
- The chatbot classifier is MuRIL (IndicBERT is a gated repo); intent rows are template-expanded and accuracy is a pipeline smoke test.
- The §12.4 pilot KPIs are a **SIMULATED** projection, not observations from real farmers (`reports/metrics/pilot.json`).
- Real escrow needs an RBI-licensed partner; this repo uses MockEscrow / Razorpay test mode.
- No real-user pilot, no OWASP ZAP run and no public deployment URL exist yet; the demo video shot list is in `DEMO-SCRIPT.md`.
- Report corrections are proposed text in `docs/report_fixes.md`; the original PDF has not been edited.
- Hyperledger Fabric and Kafka are optional scale-out items (Postgres hash-chain and Redis are used now).
- Translations were reviewed by team members; a wider native-speaker pass is still recommended.

## 11. Team and licence

Team: Balaji Chavan, Srushti Chinnawar, Samarth Darak, Shravani Desai.
Guide: Prof. Sonali Deshmukh. Dept. of Computer Engineering, Vishwakarma Institute of Technology, Pune (AY 2026–27).

Licence: MIT (add a `LICENSE` file before publication). Data sources: Government of India Open Government Data
(data.gov.in), Open-Meteo; model weights from PyTorch ImageNet and Google MuRIL.
