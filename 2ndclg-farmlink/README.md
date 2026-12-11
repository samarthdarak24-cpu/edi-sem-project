# KisanNexus — AI-Driven Farmer–FPO–Buyer Platform

> **▶ START HERE: [RUNBOOK.md](RUNBOOK.md)** — complete services, tech stack, setup,
> run commands, ports, credentials and troubleshooting. Verified on a fresh clone.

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

## 4. Quick start — run the working app (recommended)

This is the stack the dashboards actually use: **React + Vite** on the front end and
**Express + Prisma/SQLite** on the back end. Node 20+ is required. The repository ships
`.env` files and a seeded `server/prisma/dev.db`, so no external service or API key is
needed to log in and use every page.

```bash
git clone https://github.com/samarthdarak24-cpu/2ndclg-farmlink.git kisannexus
cd kisannexus
npm run setup        # installs root + server deps and generates the Prisma client
npm run dev:all      # starts the API on :3011 and the web app on :5173
```

Open **http://localhost:5173**. API health: **http://localhost:3011/api/health**.

| Role | Login | Password |
|---|---|---|
| Farmer | `farmer@demo.com` | `password123` |
| Buyer | `buyer@demo.com` | `password123` |
| FPO | `fpo@demo.com` | `password123` |
| Admin | `admin@demo.com` | `password123` |

`npm start` is an alias for `npm run dev:all`. Use `npm run dev:api` or `npm run dev:web`
to start either process alone. Press **Ctrl+C** to stop both.

### Configuration

Both `.env` files are committed so a fresh clone works out of the box:

- `.env` — `API_PROXY_TARGET` / `VITE_API_ORIGIN` tell Vite where the API lives. Do **not**
  set `VITE_API_BASE` for local development; that bypasses the proxy and splits login
  from the dashboards.
- `server/.env` — `PORT=3011`, `DATABASE_URL="file:./prisma/dev.db"`, `APP_MODE=live`.
  Optional keys (`GEMINI_API_KEY`, `AIHUBMIX_API_KEY`, `ROBOFLOW_API_KEY`) enable live AI
  answers and real onion grading. Without them the app falls back to deterministic,
  clearly-labelled local logic — the rest of the platform still works.

Templates with every supported variable are `.env.example` and `server/.env.example`.

If port 3011 is taken on your machine, change `PORT` in `server/.env` **and**
`API_PROXY_TARGET` / `VITE_API_ORIGIN` in the root `.env` to the same port.

### Verify a fresh install

```bash
npm run build            # typecheck + production bundle
curl http://localhost:3011/api/health
```

### Optional: Docker/FastAPI research stack

`docker-compose.yml` also defines a separate Python/FastAPI + PostgreSQL + Mongo stack
used by the ML experiments. It is **not** required for the dashboards and uses a
different port map (nginx on :8080). Start it only if you are working on the ML services:

```bash
cp .env.example .env      # then fill POSTGRES_PASSWORD, JWT_SECRET, FIELD_ENCRYPTION_KEY ...
docker compose up --build
python scripts/seed_demo_data.py
```

Generate secrets for that stack:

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

### Real profile, dashboard and photo upload

The Docker stack serves the React app through nginx → FastAPI, so these routes
read PostgreSQL rather than the browser's demo store:

- `GET/PATCH /api/farmer/profile`, `GET /api/buyer/profile`, `GET /api/fpo/profile`
- `GET /api/dashboard` — listings, orders, revenue and mandi snapshot for the
  signed-in user (empty arrays and zeroes when there is no data; no invented
  insights)
- `POST /api/uploads?purpose=produce|document` — stores the file in MinIO and
  returns a presigned object URL (5 MB limit; JPEG/PNG/WebP/PDF only)

Trained weights are **not committed** (the MuRIL checkpoint alone is ~900 MB).
`ml-service/models/` is git-ignored; run the training scripts in §9 or use the
rule-based fallbacks. The ML tests pass without any trained artifact.

### Demo accounts

The Express demo UI (`http://localhost:5173`) uses: `farmer@demo.com`, `buyer@demo.com`,
`fpo@demo.com`, `admin@demo.com` — password `password123`. Login is credential-checked against the seeded bcrypt hash: wrong passwords and unknown emails return 401, and login never auto-creates accounts or changes roles.
The FastAPI backend logs in by **seeded phone number** (see `backend/seed_demo_data.py`);
use the numbers printed by the seeder. All are **demo-only** and must never be deployed with real data.

## 10. Known limitations (honest results)

- Public mandi data contains **prices and arrivals, not true demand**; the "demand index" is derived.
- Live mandi ingestion needs the owner's `DATA_GOV_IN_API_KEY`; the stored 3-year history is labelled `SIMULATED`.
- Quality grading uses a ResNet-50 trained on **procedurally generated (SYNTHETIC) images**. Its 100% test accuracy does not transfer to real photographs.
- The chatbot classifier is MuRIL (IndicBERT is a gated repo); intent rows are template-expanded and accuracy is a pipeline smoke test.
- The §12.4 pilot KPIs are a **SIMULATED** projection, not observations from real farmers (`reports/metrics/pilot.json`).
- Real escrow needs an RBI-licensed partner; this repo uses MockEscrow / Razorpay test mode.
- Landing-page dashboard, FPO and marketplace previews are labelled illustrative and use sample data; the real marketplace/dashboards read from the API after login.
- No real-user pilot and no public deployment URL exist yet; the demo video shot list is in `DEMO-SCRIPT.md`. `z03-full-demo.webm` — 3:19 full flow video (register → voice → add listing → fair price → buyer order → escrow → delivery → ledger verify → admin blockchain → FPO dashboard) stored in `reports/videos/`.
- An OWASP ZAP 2.17.0 baseline was run against the local Docker stack (`FAIL-NEW: 0`, `WARN-NEW: 3`, `PASS: 51`); reports are in `tests/security/`. This is a local scan, not a production penetration test.
- Report corrections are applied to `docs/KisanNexus_Project_Report_v4_final_CORRECTED.pdf`; the original PDF is untouched.
- Hyperledger Fabric and Kafka are optional scale-out items (Postgres hash-chain and Redis are used now).
- Translations were reviewed by team members; a wider native-speaker pass is still recommended.

## 11. Team and licence

Team: Balaji Chavan, Srushti Chinnawar, Samarth Darak, Shravani Desai.
Guide: Prof. Sonali Deshmukh. Dept. of Computer Engineering, Vishwakarma Institute of Technology, Pune (AY 2026–27).

Licence: MIT (add a `LICENSE` file before publication). Data sources: Government of India Open Government Data
(data.gov.in), Open-Meteo; model weights from PyTorch ImageNet and Google MuRIL.

## 12. Scale-out and deployment notes (D-06, E-04, Y-03)

### Multi-AZ / 99.9 % availability (D-06)
Docker Compose is the single-node reference demo. For a 99.9 % SLA, deploy the managed equivalents in
one AWS region with at least two Availability Zones:

- PostgreSQL: RDS Multi-AZ with automated backups, PITR and WAL archiving → RPO < 15 min, RTO < 1 h.
- Redis: ElastiCache with Multi-AZ failover; MongoDB: Atlas replica set across 3 AZs.
- Backend and ml-service: ECS/Fargate (or EKS) with ≥ 2 tasks per AZ behind an ALB; health checks on `/health`.
- nginx: ALB + WAF; TLS 1.3 terminated at the load balancer, HSTS enabled.
- Static PWA: CloudFront + S3; objects served from edge locations.
- Run the restore drill in `scripts/backup_restore.sh` quarterly and record it in `reports/backup_restore.md`.

These are deployment notes, not a claim that multi-AZ is running in this repository.

### On-device (edge) grading as an energy saver (E-04)
`iot/pi_grader.py` runs the INT8 TFLite ResNet-50 locally on a Raspberry Pi 4, so no image has to be
uploaded for every grading decision. Local inference removes repeated WAN transfers (a major battery and
bandwidth cost on a farm), and the device publishes only a small JSON grade event over MQTT/TLS.
The model artifact and its measured size/latency are recorded in `docs/iot-and-advisory.md` and
`reports/metrics/quality_tflite.json` when the export succeeds. Int8 weights are ~4× smaller than FP32
and can run from the Pi's CPU without a GPU.

### SageMaker migration path (Y-03)
The local `ml-service` container exposes `/forecast`, `/price/fair`, `/chat`, `/advisory`, `/quality/grade`
and `/fraud/score`. To move to SageMaker:

1. Package `ml-service` plus the artifacts in `ml-service/models/` into a SageMaker BYOC image.
2. Register one endpoint per model family (forecast, pricing, intent, quality, fraud) or a single multi-model
   endpoint; copy the joblib/`.pt` artifacts to S3 and load them from `/opt/ml/model`.
3. Set `ML_SERVICE_URL` to the SageMaker endpoint gateway and keep `ML_INTERNAL_TOKEN` for service-to-service auth.
4. Use scheduled SageMaker Processing Jobs for weekly retraining with a metric gate; the existing
   `ml-service/evaluate.py` produces the JSON that the gate compares.

No SageMaker endpoint is deployed in this repository; this is the documented migration path only.
