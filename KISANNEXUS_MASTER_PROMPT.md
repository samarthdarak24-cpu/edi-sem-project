# KISANNEXUS — MASTER IMPLEMENTATION PROMPT

> **Audience:** an AI coding agent (Claude Code, Cursor, Copilot Agent, etc.) working inside the repo
> `https://github.com/samarthdarak24-cpu/2ndclg-farmlink`.
> **Goal:** make the existing project behave exactly like the project report
> *"KisanNexus: An AI-Driven Integrated Platform for Farmer–FPO–Buyer Connectivity, Demand Forecasting and Fair Pricing"*
> (VIT Pune, Dept. of Computer Engineering, AY 2026–27).
> **Companion files:** `README.md` (overview) and `CHECKLIST.md` (the tick-list you must complete).

---

## 0. HOW TO USE THIS FILE

1. Copy `KISANNEXUS_MASTER_PROMPT.md`, `CHECKLIST.md` and `README.md` into the repo root (or `/docs`).
2. Open the repo in your AI coding tool.
3. Paste this **launcher prompt**:

```text
Read KISANNEXUS_MASTER_PROMPT.md and CHECKLIST.md completely before doing anything.
Work through the phases in order. Start with Phase 0 (audit) and show me the audit
(GAP_ANALYSIS.md) before changing code. After finishing each checklist item, run its
verification command, paste the evidence into PROGRESS.md, and only then change
"- [ ]" to "- [x]" in CHECKLIST.md. Never mark an item done without evidence.
Work on a new git branch "kisannexus-alignment", commit after every phase.
```

4. Review the agent's work after each phase (`git log`, run `docker compose up`, open the app).

---

## 1. RULES FOR THE AI AGENT (NON-NEGOTIABLE)

1. **Audit first.** Read the whole repo (folders, `package.json`, `requirements.txt`, routes, models, env files, README) and write `GAP_ANALYSIS.md` comparing it with Section 3 and Section 5 of this file. Do not assume what exists.
2. **Never delete the owner's working code blindly.** Work on branch `kisannexus-alignment`. Refactor or move files; explain every removal in `GAP_ANALYSIS.md`.
3. **No fake results.** Every number in the report's Section 12 (MAPE, accuracy, pilot income, etc.) must come from a script that really runs (`ml/evaluate.py`, `scripts/make_report_tables.py`) and writes JSON to `reports/metrics/`. If a result comes from synthetic or simulated data it must be labelled **SIMULATED** in the UI, README and report. Never hard-code a metric to match the PDF.
4. **Small steps, always runnable.** After each phase `docker compose up --build` must work and `pytest` must pass.
5. **Secrets never in git.** Use `.env` (git-ignored) and commit only `.env.example`.
6. **Pin and verify versions.** The versions in this file are minimums; check the latest compatible release before installing, and record the resolved versions in lock files.
7. **Checklist protocol.** `CHECKLIST.md` is the only source of truth for progress. Tick an item only when its *Verify* command succeeded and the evidence is in `PROGRESS.md` (date, command, short output). Run `python scripts/checklist_status.py` at the end of every phase.
8. **Ask before big deviations.** If a requirement is impossible (e.g. a paid API), implement the free/mock alternative named in this file, mark the item `[~]` (partial) and explain in `PROGRESS.md`.
9. **Keep the user's stack where it already works** (if the repo already uses Express/Django/Vite, say so in the audit and propose the smallest path to the target architecture; the *behaviour* in Section 3 matters more than the framework).

---

## 2. PROJECT CONTEXT (from the report, pages 1–4)

**KisanNexus** connects three stakeholders — **Farmers**, **FPOs** (Farmer Producer Organisations) and **Buyers** (retailers, processors, exporters, institutions) — and adds AI on top.

Four core capabilities (report §1):

1. Real-time marketplace connectivity between farmers/FPOs and buyers.
2. AI demand forecasting (historical trade data, weather, seasonality, market signals).
3. Fair-pricing engine benchmarking farm-gate price against MSP, APMC mandi rates and futures/forecasts.
4. Multilingual AI assistant (voice + text) in Hindi, Marathi, Kannada, Telugu, Tamil, Punjabi on low-end phones.

Objectives to satisfy (report §2.2):

| ID | Objective |
|----|-----------|
| O1 | Multi-stakeholder platform, verified profiles, transparent transaction history |
| O2 | Demand forecasting, target >= 85% accuracy (report also says MAPE < 10%) |
| O3 | Dynamic fair-pricing engine (MSP + APMC + futures + AI forecast) |
| O4 | Multilingual NLP chatbot + voice assistant (6 languages) |
| O5 | IoT-integrated quality grading/sorting |
| O6 | Works on 2G/3G, lightweight mobile-first UI for low-literacy users |
| O7 | FPO dashboard: inventory, logistics, collective-bargaining analytics |

---

## 3. WHAT THE PDF DEMANDS — PAGE BY PAGE

Use this table as the acceptance map. "Feature ID" values are used in `CHECKLIST.md`.

| PDF page | Section | What the report says / requires | Feature IDs |
|---|---|---|---|
| 1 | Cover | Title, 4 team members, guide Prof. Sonali Deshmukh, AY 2026–27 | Z-01 |
| 2 | Contents | 16 sections (Intro … CO-PO-PSO) — final report must contain all | R-* |
| 3 | 1 Introduction, 2.1 Problem | Farmer gets only 20–30% of consumer price; 4 capabilities; mobile-first, low-bandwidth | M-*, F-*, N-*, U-* |
| 4 | 2.2 Objectives, 3 Lit. review | O1–O7; related work (eNAM gaps, LSTM, XGBoost+RF, MSP gaps) | All |
| 5 | 3.3–3.6, 4.1 | Blockchain-anchored price records; IndicBERT chatbot; IoT grading; **5 layers**: Presentation, API Gateway, Core Services, AI/ML, Data | L-*, N-*, Q-* |
| 6 | 4.1 Fig 4.1 | Presentation: Farmer PWA, FPO dashboard, Buyer portal (Next.js), Admin. Gateway: auth, rate limit, LB, SSL. Core: User/Auth, Marketplace, Transaction & Payment, Notification (Firebase), Logistics & Inventory, Quality, FPO Mgmt, Blockchain Ledger. AI: Demand Forecast (LSTM+XGBoost), Fair Pricing, NLP Chatbot (IndicBERT), Crop Advisory (RAG+LLM), Quality Grading (CNN), Fraud Detection (IsolationForest). Data: PostgreSQL, MongoDB, Redis, S3; external APMC, IMD, NDVI, IoT | B-*, C-*, D-*, M-*, O-*, L-*, F-*, N-*, Q-*, I-* |
| 7 | 4.2 Data flow, 4.3 Decisions | Flow: Farmers/FPOs/Buyers → Data integration → AI engine → Decision & recommendation → Platform. Stack: FastAPI, React PWA + Next.js, SageMaker, PostgreSQL+MongoDB, Kafka, Hyperledger Fabric, IndicBERT, MQTT/TLS | B-*, C-*, D-* |
| 8 | 5.1 Phases 2–5 | Auth/roles, listings/search, FPO dashboard, **RFQ system**, data (APMC, IMD, eNAM, Agmarknet 3 yrs), ensemble, pricing engine, NLP, ResNet-50, Postman/pytest, Locust 10k users, 25-farmer usability, OWASP, pilot with 3 FPOs | M-*, P-*, F-*, T-*, V-* |
| 8–9 | 5.2.1–5.2.4 | Forecast: lag-1..52, rolling mean, seasonal decomposition, rainfall/temp/NDVI/festival/MSP; `0.6*LSTM + 0.4*XGB`; LSTM 128-64-32, dropout 0.2, seq 52; XGB 500 trees, depth 6, lr 0.05; MAPE target < 10%. Fair price formula with grade premiums C -15%, B 0%, A +10%, A+ +25%. Chatbot: 6 intents; voice STT -> NLP -> TTS. Quality: Pi 4 + camera, ResNet-50, TFLite edge | P-*, F-*, N-*, Q-* |
| 9 | 6 Environment | Edge inference, INT8 quantisation, paperless trade, IPM/fertiliser advisory, NDVI crop-health maps, weather/drought alerts | E-* |
| 9–10 | 7 Sustainability | Revenue model: 1–2% fee, SaaS Rs.2,000–5,000/FPO/month, premium listing, grants, data API. WCAG 2.1 AA, gender-sensitive onboarding | S-* |
| 10–11 | 8 Safety | AES-256 at rest, TLS 1.3, DPDP Act 2023 (consent, minimisation, erasure), RBAC, escrow, Isolation Forest fraud, sensor drift alert +/-5%, MQTT client certs, cold-chain 2–8 °C, 99.9% availability, RTO < 1h, RPO < 15 min, offline PWA | X-*, Q-*, D-* |
| 11 | 9 Ethics | Pricing audit across crop/region/farm size/caste/gender; SHAP explanations; farmer owns data; no third-party sale without consent; anti-cartel surveillance; <2 ha farmers get preferential visibility; grievance within 72 h; audit trail of AI decisions | G-* |
| 11–12 | 10 Cost | Development cost table, monthly OPEX, SROI, funding | R-* |
| 12–13 | 11 SDG | SDG 1, 2, 8, 9, 10, 12 (+ 16, 17 appear in the matrix) | R-* |
| 13–14 | 12 Results | Forecast MAPE table, pricing results, chatbot accuracy per language, 12-week pilot KPIs | V-* |
| 14–15 | 13 Conclusion | 5 findings; future work (Bengali/Odia/Gujarati, GeM/ONDC, new states, NABARD/RBI) | R-* |
| 15–16 | 14 References | 15 references | R-* |
| 16–17 | 15 SDG mapping | 17x6 score matrix; primary SDGs average >= 2.00 | R-* |
| 17–18 | 16 CO-PO-PSO | 6 COs, PO1–12, PSO1–4 | R-* |

---

## 4. PROBLEMS FOUND IN THE REPORT ITSELF (FIX BEFORE SUBMISSION)

I read all 18 pages. These are inconsistencies or risky claims. Fix them in the report (or the code must justify them).

| # | Page | Issue | Suggested fix |
|---|---|---|---|
| 1 | 12 | **Cost total is wrong.** Line items add up to **Rs. 22,30,000**, the report prints Rs. 21,30,000 (1 lakh short). | Correct the total (or correct a line item). |
| 2 | 17 | CO3 says "Team of 5" but the cover lists **4 students**. | Change to 4 (or add the 5th member). |
| 3 | 8 vs 14 | Phase 5 pilot = weeks 19–24 (**6 weeks**) but results say **12-week pilot**. | Make both 12 weeks (extend the plan) or both 6. |
| 4 | 13, 16 | Section 11 says **six** SDGs; the primary-SDG table lists **eight** (adds SDG 16, 17). | Say "eight primary SDGs" and add two paragraphs, or raise the cut-off. |
| 5 | 4, 13 | MSP is **not defined for tomato, onion or potato** (the crops in the results), yet "97.3% of transactions within MSP band" is reported. | Redefine metric: "within +/-X% of modal mandi price" for non-MSP crops; MSP band only for MSP crops (wheat, paddy). |
| 6 | 5, 8 | "2 million agri sentences" (p.5) vs "200,000 labelled intent pairs" (p.8). | State clearly: corpus size vs labelled-data size, or use one number. |
| 7 | 9, 12 | "Hyperspectral sensor" with 5 units for Rs. 75,000 is unrealistic (hyperspectral cameras cost lakhs). | Use RGB camera + CNN (and optionally cheap colour/moisture sensor); update the cost table. |
| 8 | 13–14 | Forecast "accuracy >= 85%" (O2) and "MAPE < 10%" are different metrics. | Report both: accuracy = 100 - MAPE. |
| 9 | 14–15 | Pilot and model results are written as achieved facts. They must come from real runs. | Generate with scripts; label simulated data honestly (see Rule 3). |
| 10 | 15–16 | References [1]–[10] must be checkable. I could not verify them. | Look up each on Google Scholar/DOI; delete or replace any you cannot find. |
| 11 | 7 | Kafka and Hyperledger Fabric are heavy for a student prototype. | Use Redis Streams + a Postgres hash-chain ledger now; mark Kafka/Fabric as "scale-out phase" in the report (or keep them as optional docker profiles). |
| 12 | 6 | Fig 4.2 caption is on p.6 but the figure is on p.7. | Fix page break. |
| 13 | 10 | Revenue Rs.15 lakh/month at GMV Rs.5 crore needs 3% of GMV; fee is only 1–2% (Rs.5–10 lakh). | Show the SaaS calculation (e.g. 100–250 FPOs x Rs.2–5k) explicitly. |

---

## 5. TARGET ARCHITECTURE AND HOW EVERYTHING CONNECTS

### 5.1 Five layers → concrete services

| Report layer | Implementation in this repo |
|---|---|
| Presentation | `apps/web` — one Next.js (App Router, TypeScript) PWA with role zones `/farmer`, `/fpo`, `/buyer`, `/admin` (covers "React PWA + Next.js" of Fig 4.1) |
| API Gateway | `nginx` (TLS, rate-limit, routing) in docker-compose; FastAPI-side `slowapi` rate limit and JWT auth |
| Core Services | `backend` (FastAPI **modular monolith**: `auth`, `marketplace`, `orders`, `payments`, `notifications`, `inventory`, `quality`, `fpo`, `ledger`, `grievance`) — each module has its own router/service/schemas so it can be split into microservices later |
| AI/ML Intelligence | `ml-service` (separate FastAPI container): `/forecast`, `/price/fair`, `/chat`, `/advisory`, `/quality/grade`, `/fraud/score` |
| Data | PostgreSQL (transactions, prices, ledger), MongoDB (chat logs, IoT telemetry), Redis (cache, queue, pub/sub), S3-compatible storage (MinIO locally, AWS S3 in cloud) |
| External | data.gov.in/Agmarknet (mandi prices), Open-Meteo or IMD (weather), NDVI (optional), MQTT broker (Mosquitto) for IoT |

### 5.2 Connection diagram

```text
 Farmer / FPO / Buyer / Admin  (phone browser, PWA, voice, offline queue)
                │  HTTPS (JWT)
                ▼
          nginx (TLS, rate-limit) ───────────────────────────────┐
                │ /api/*                                         │ /  (static + SSR)
                ▼                                                ▼
        backend  (FastAPI :8000) ◄────────────────────────  web (Next.js :3000)
   │      │        │        │
   │      │        │        └── HTTP (internal token) ──► ml-service (FastAPI :8001)
   │      │        │                                        ├─ loads /models/*.keras|.json|.joblib|.tflite
   │      │        │                                        └─ reads features from Postgres
   │      │        └── subscribe ──► mosquitto (MQTT/TLS) ◄── Raspberry Pi (camera + ResNet-50 TFLite)
   │      └── cache / pub-sub / jobs ──► redis
   └── SQL ──► postgres        └── docs ──► mongo        └── files ──► minio (S3)

 scheduler (APScheduler in backend, or `worker` container)
   └─ daily: fetch Agmarknet prices, weather → postgres → retrain trigger weekly
```

### 5.3 The end-to-end user flow (what "works from start to end" means)

1. **Register** (phone + password, language choice, DPDP consent in own language) → role Farmer/FPO/Buyer → admin verifies FPO/Buyer (verified badge).
2. **Farmer/FPO lists produce**: crop, qty, grade (manual or from camera/IoT), ask price → backend calls `ml-service /price/fair` and stores a **fair-price snapshot + SHAP reasons** → listing shown with "Fair / Below / Above fair price" label.
3. **Buyer searches** listings (crop, district, grade, price) **or posts an RFQ**; FPOs/farmers send quotes.
4. **Order**: buyer accepts → order `CREATED` → buyer pays (test gateway) → money held in **escrow** → seller dispatches → buyer confirms delivery → escrow released. Every state change is appended to the **hash-chain ledger**.
5. **Fraud score** runs on each new order; high score → held for admin review.
6. **Forecast & advice**: dashboards show 4-week price/demand forecast per crop/market; the assistant answers questions by voice or text in the user's language.
7. **Grievance**: within 72 h of delivery a user can dispute price/quality; admin resolves; refund/release written to the ledger.
8. **FPO dashboard**: inventory, aggregated lots, logistics, bargaining analytics (volume vs mandi price).
9. **Offline**: PWA caches last data and queues listing/order drafts, syncs on reconnect.

---

## 6. TECHNOLOGY AND DEPENDENCIES

### 6.1 System requirements
Python 3.11 or 3.12, Node.js 20 LTS or 22 LTS, Docker + Docker Compose v2, Git, (optional) NVIDIA GPU for faster training (not required — CPU training is fine for the dataset sizes here).

### 6.2 Backend (`backend/requirements.txt`)

```text
fastapi>=0.115
uvicorn[standard]>=0.30
sqlalchemy>=2.0
psycopg2-binary>=2.9
alembic>=1.13
pydantic>=2.7
pydantic-settings>=2.3
pyjwt>=2.8
argon2-cffi>=23.1
python-multipart>=0.0.9
redis>=5.0
motor>=3.5                 # MongoDB async driver
httpx>=0.27
slowapi>=0.1.9             # rate limiting
paho-mqtt>=2.0
apscheduler>=3.10
cryptography>=42           # AES-256-GCM for sensitive fields
boto3>=1.34                # S3 / MinIO
firebase-admin>=6.5        # FCM push (optional)
razorpay>=1.4              # payment gateway SDK (test mode)
pytest>=8
pytest-asyncio>=0.23
locust>=2.29
```

### 6.3 ML service (`ml-service/requirements.txt`)

```text
fastapi>=0.115
uvicorn[standard]>=0.30
pandas>=2.2
numpy>=1.26
scikit-learn>=1.5
xgboost>=2.0
statsmodels>=0.14          # ARIMA baseline + seasonal decomposition
tensorflow>=2.16           # LSTM + ResNet-50 + TFLite (or keras>=3 with torch backend)
joblib>=1.4
shap>=0.45
transformers>=4.43         # IndicBERT
datasets>=2.20
torch>=2.3
sentencepiece>=0.2
rapidfuzz>=3.9             # crop / district entity matching
sentence-transformers>=3.0 # multilingual embeddings for RAG
faiss-cpu>=1.8
anthropic>=0.34            # optional LLM for crop advisory (RAG)
pillow>=10
requests>=2.32
```

### 6.4 Frontend (`apps/web`)

```bash
npx create-next-app@latest apps/web --typescript --tailwind --app --eslint --src-dir --import-alias "@/*"
cd apps/web
npm i @tanstack/react-query zustand axios next-intl idb-keyval recharts lucide-react zod react-hook-form
npm i @serwist/next serwist          # PWA / service worker (maintained successor of next-pwa)
npm i -D vitest @testing-library/react playwright @types/node
```

### 6.5 IoT (Raspberry Pi 4)

```bash
sudo apt update && sudo apt install -y python3-pip python3-opencv libatlas-base-dev mosquitto-clients
pip install paho-mqtt tflite-runtime numpy pillow picamera2
```

### 6.6 Infrastructure images (docker-compose)
`postgres:16`, `mongo:7`, `redis:7`, `eclipse-mosquitto:2`, `minio/minio`, `nginx:stable`. Optional profile: `redpanda` (Kafka-compatible) for the "Kafka" requirement.

### 6.7 Free data sources to use
| Need | Source | Notes |
|---|---|---|
| Mandi prices (modal/min/max, arrivals) | `https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070` (free API key from data.gov.in; I verified that this resource ID is the "Current Daily Price of Various Commodities from Various Markets (Mandi)") | The API returns **current/recent** daily records. For 3 years of history, download Agmarknet reports / a public Kaggle dataset **or** run the daily scheduler to accumulate data. |
| MSP | Govt. press releases (CACP/PIB) → store in `msp_rates` CSV | MSP exists only for ~22 mandated crops + sugarcane FRP; **not** tomato/onion/potato. |
| Weather | Open-Meteo (free, no key) or IMD | Rainfall, temperature by district lat/long. |
| NDVI (optional) | MODIS / Sentinel-2 via Copernicus or Google Earth Engine | Pre-compute monthly district NDVI CSV; do not block the project on it. |
| Festival calendar | static CSV | Diwali, Holi, Ganesh Chaturthi etc. |
| Produce images | Public tomato/fruit quality datasets (Kaggle) + own photos | Map to Grade A+/A/B/C with a documented rule. |

---

## 7. TARGET REPOSITORY STRUCTURE

```text
kisannexus/
├─ README.md   KISANNEXUS_MASTER_PROMPT.md   CHECKLIST.md   PROGRESS.md   GAP_ANALYSIS.md
├─ docker-compose.yml   .env.example   Makefile
├─ nginx/nginx.conf
├─ backend/
│  ├─ Dockerfile  requirements.txt  alembic.ini  alembic/
│  └─ app/
│     ├─ main.py  config.py  db.py  security.py  deps.py
│     ├─ models/ (user, listing, rfq, order, payment, ledger, price, grievance, quality, consent)
│     ├─ modules/ (auth, marketplace, orders, payments, notifications, inventory, quality, fpo, ledger, grievance, admin)
│     ├─ jobs/ (ingest_mandi.py, ingest_weather.py, scheduler.py)
│     ├─ clients/ml_client.py
│     └─ tests/
├─ ml-service/
│  ├─ Dockerfile  requirements.txt
│  ├─ app/ (main.py, forecast.py, pricing.py, chatbot.py, advisory.py, quality.py, fraud.py, explain.py)
│  ├─ training/ (build_dataset.py, train_forecast.py, train_pricing.py, train_intent.py, train_quality.py, train_fraud.py)
│  ├─ data/ (msp_rates.csv, festivals.csv, intents/*.csv, advisory_kb/*.md)
│  ├─ models/            # git-ignored artifacts
│  └─ evaluate.py
├─ apps/web/             # Next.js PWA (farmer/fpo/buyer/admin zones, 6 languages)
├─ iot/pi_grader.py   iot/requirements.txt
├─ scripts/ (checklist_status.py, seed_demo_data.py, make_report_tables.py)
├─ reports/metrics/      # JSON written by evaluate.py (source of truth for Section 12)
├─ tests/ (postman collection, locustfile.py, e2e)
└─ .github/workflows/ci.yml
```

---

## 8. IMPLEMENTATION PHASES (DO THEM IN ORDER)

Each phase lists **Tasks**, **Reference code** and **Verify**. The reference code is a working starting point; adapt names to what already exists in the repo.

### PHASE 0 — AUDIT THE EXISTING REPO (checklist group A)

Tasks:
1. List every folder/file; identify language, framework, DB, auth method, which pages/APIs exist.
2. For each feature ID in Section 3 mark: **Present / Partial / Missing / Broken**.
3. Run the project as the README says; record errors verbatim.
4. Write `GAP_ANALYSIS.md` with: current stack, working features, broken features (with error text), missing features, proposed migration path, risks.
5. Create branch `kisannexus-alignment`, add `PROGRESS.md`.

Verify: `GAP_ANALYSIS.md` exists and has a table covering every feature group A–X in `CHECKLIST.md`.

---

### PHASE 1 — FOUNDATION: DOCKER, ENV, SKELETONS (groups B, C)

`.env.example`

```env
POSTGRES_USER=kisan
POSTGRES_PASSWORD=change_me
POSTGRES_DB=kisannexus
DATABASE_URL=postgresql+psycopg2://kisan:change_me@postgres:5432/kisannexus
MONGO_URL=mongodb://mongo:27017/kisannexus
REDIS_URL=redis://redis:6379/0
JWT_SECRET=generate_a_long_random_string
JWT_EXPIRE_MIN=30
FIELD_ENCRYPTION_KEY=base64_32_bytes_here
ML_SERVICE_URL=http://ml-service:8001
ML_INTERNAL_TOKEN=another_random_string
DATA_GOV_IN_API_KEY=your_key
MQTT_HOST=mosquitto
MQTT_PORT=1883
RAZORPAY_KEY_ID=rzp_test_xxx
RAZORPAY_KEY_SECRET=xxx
ANTHROPIC_API_KEY=            # optional, for crop-advisory LLM
LLM_MODEL=claude-sonnet-5-5   # check Anthropic docs for the current model string
S3_ENDPOINT=http://minio:9000
S3_BUCKET=kisannexus
NEXT_PUBLIC_API_URL=http://localhost:8080/api
```

`docker-compose.yml`

```yaml
services:
  postgres:
    image: postgres:16
    env_file: .env
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck: {test: ["CMD-SHELL","pg_isready -U $${POSTGRES_USER}"], interval: 5s, retries: 10}
  mongo:
    image: mongo:7
    volumes: [mongodata:/data/db]
  redis:
    image: redis:7
  mosquitto:
    image: eclipse-mosquitto:2
    volumes: [./nginx/mosquitto.conf:/mosquitto/config/mosquitto.conf]
    ports: ["1883:1883"]
  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    ports: ["9001:9001"]
    volumes: [miniodata:/data]
  backend:
    build: ./backend
    env_file: .env
    depends_on: {postgres: {condition: service_healthy}, redis: {condition: service_started}}
    command: sh -c "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000"
  ml-service:
    build: ./ml-service
    env_file: .env
    volumes: [./ml-service/models:/models]
    command: uvicorn app.main:app --host 0.0.0.0 --port 8001
  web:
    build: ./apps/web
    env_file: .env
  nginx:
    image: nginx:stable
    ports: ["8080:80"]
    volumes: [./nginx/nginx.conf:/etc/nginx/conf.d/default.conf:ro]
    depends_on: [backend, web]
volumes: {pgdata: {}, mongodata: {}, miniodata: {}}
```

`nginx/nginx.conf`

```nginx
limit_req_zone $binary_remote_addr zone=api:10m rate=20r/s;
server {
  listen 80;
  location /api/ {
    limit_req zone=api burst=40 nodelay;
    proxy_pass http://backend:8000/;
    proxy_set_header X-Forwarded-For $remote_addr;
  }
  location / { proxy_pass http://web:3000; }
}
```

(Production: add TLS 1.3 with Let's Encrypt; `ml-service` is **never** exposed through nginx.)

`backend/app/main.py`

```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from app.modules import auth, marketplace, orders, payments, quality, fpo, ledger, grievance, assistant, admin

limiter = Limiter(key_func=get_remote_address, default_limits=["120/minute"])
app = FastAPI(title="KisanNexus API", version="1.0")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:8080"],
                   allow_methods=["*"], allow_headers=["*"], allow_credentials=True)

for m in (auth, marketplace, orders, payments, quality, fpo, ledger, grievance, assistant, admin):
    app.include_router(m.router)

@app.get("/health")
def health(): return {"status": "ok"}
```

Verify: `docker compose up --build -d && curl localhost:8080/api/health` returns `{"status":"ok"}`; `curl localhost:8001/health` (from inside network) works.

---

### PHASE 2 — DATABASE MODELS, AUTH, RBAC, CONSENT (groups D, X)

**Tables** (SQLAlchemy 2.0 declarative; create Alembic migration): `users`, `farmer_profiles`, `fpos`, `consents`, `listings`, `rfqs`, `quotes`, `orders`, `payments`, `ledger_entries`, `mandi_prices`, `msp_rates`, `weather_daily`, `grievances`, `quality_readings`, `notifications`, `ai_decisions` (audit trail).

`backend/app/models/core.py` (key models)

```python
import enum, uuid, datetime as dt
from sqlalchemy import String, Integer, Float, Numeric, DateTime, ForeignKey, Enum, JSON, Boolean, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

class Base(DeclarativeBase): pass
def uid(): return str(uuid.uuid4())
now = lambda: dt.datetime.now(dt.timezone.utc)

class Role(str, enum.Enum):
    farmer="farmer"; fpo="fpo"; buyer="buyer"; admin="admin"

class User(Base):
    __tablename__="users"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    phone: Mapped[str] = mapped_column(String, unique=True, index=True)
    name: Mapped[str] = mapped_column(String)
    password_hash: Mapped[str] = mapped_column(String)
    role: Mapped[Role] = mapped_column(Enum(Role))
    language: Mapped[str] = mapped_column(String, default="hi")     # hi mr kn te ta pa en
    state: Mapped[str] = mapped_column(String, default="")
    district: Mapped[str] = mapped_column(String, default="")
    gender: Mapped[str|None] = mapped_column(String, nullable=True)  # optional, for fairness audit only
    land_hectares: Mapped[float|None] = mapped_column(Float, nullable=True)
    fpo_id: Mapped[str|None] = mapped_column(ForeignKey("fpos.id"), nullable=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    erased_at: Mapped[dt.datetime|None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)

class FPO(Base):
    __tablename__="fpos"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String)
    registration_no: Mapped[str] = mapped_column(String, default="")
    district: Mapped[str] = mapped_column(String, default="")

class Consent(Base):                       # DPDP Act 2023: explicit, versioned, language-aware
    __tablename__="consents"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    purpose: Mapped[str] = mapped_column(String)        # "marketplace", "analytics", "third_party_share"
    language: Mapped[str] = mapped_column(String)
    granted: Mapped[bool] = mapped_column(Boolean)
    at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)

class Listing(Base):
    __tablename__="listings"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    seller_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    crop: Mapped[str] = mapped_column(String, index=True)
    variety: Mapped[str] = mapped_column(String, default="")
    quantity_kg: Mapped[float] = mapped_column(Float)
    grade: Mapped[str] = mapped_column(String, default="B")           # C, B, A, A+
    ask_price_qtl: Mapped[float] = mapped_column(Float)               # Rs per quintal
    fair_price_qtl: Mapped[float|None] = mapped_column(Float, nullable=True)
    fair_reasons: Mapped[dict|None] = mapped_column(JSON, nullable=True)   # SHAP top factors
    state: Mapped[str] = mapped_column(String, default="")
    district: Mapped[str] = mapped_column(String, default="", index=True)
    status: Mapped[str] = mapped_column(String, default="ACTIVE")     # ACTIVE, SOLD, EXPIRED
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)

class Order(Base):
    __tablename__="orders"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    listing_id: Mapped[str] = mapped_column(ForeignKey("listings.id"))
    buyer_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    seller_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    quantity_kg: Mapped[float] = mapped_column(Float)
    price_qtl: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String, default="CREATED")
    fraud_score: Mapped[float|None] = mapped_column(Float, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)

class LedgerEntry(Base):
    __tablename__="ledger_entries"
    seq: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_type: Mapped[str] = mapped_column(String)
    payload: Mapped[dict] = mapped_column(JSON)
    prev_hash: Mapped[str] = mapped_column(String)
    hash: Mapped[str] = mapped_column(String, unique=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)
```

(Also create `RFQ`, `Quote`, `Payment`, `MandiPrice(date,state,district,market,commodity,variety,min_price,max_price,modal_price,arrivals)`, `MSPRate(crop,year,msp_qtl)`, `WeatherDaily`, `Grievance(order_id, raised_by, reason, status, created_at, resolved_at)`, `QualityReading(listing_id, device_id, grade, confidence, sensor_drift)`, `AIDecision(kind, input, output, model_version, user_id, created_at)` following the same style.)

`backend/app/security.py` (Argon2 + JWT + RBAC + AES-256-GCM)

```python
import os, base64, datetime as dt, jwt
from argon2 import PasswordHasher
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer
from app.config import settings

ph = PasswordHasher()
hash_pw = ph.hash
def verify_pw(h, p):
    try: return ph.verify(h, p)
    except Exception: return False

def make_token(user_id: str, role: str):
    exp = dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=settings.jwt_expire_min)
    return jwt.encode({"sub": user_id, "role": role, "exp": exp}, settings.jwt_secret, algorithm="HS256")

bearer = HTTPBearer()
def current_user(cred=Depends(bearer)):
    try: return jwt.decode(cred.credentials, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError: raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")

def require(*roles):                       # RBAC dependency
    def dep(u=Depends(current_user)):
        if u["role"] not in roles: raise HTTPException(403, "Forbidden")
        return u
    return dep

_key = base64.b64decode(settings.field_encryption_key)   # 32 bytes => AES-256
def encrypt_field(text: str) -> str:
    nonce = os.urandom(12)
    return base64.b64encode(nonce + AESGCM(_key).encrypt(nonce, text.encode(), None)).decode()
def decrypt_field(token: str) -> str:
    raw = base64.b64decode(token)
    return AESGCM(_key).decrypt(raw[:12], raw[12:], None).decode()
```

Auth module endpoints: `POST /auth/register` (requires consent flags), `POST /auth/login`, `GET /auth/me`, `POST /auth/consent`, `GET /me/data-export` (DPDP access), `DELETE /me` (DPDP erasure → anonymise PII, set `erased_at`, keep ledger hashes), `POST /admin/verify/{user_id}`.

Verify: `pytest backend/app/tests/test_auth.py` — register 4 roles, login, wrong role gets 403, erase user removes name/phone.

---

### PHASE 3 — MARKETPLACE, RFQ, ORDERS, ESCROW (groups M, O)

Endpoints:

| Method + path | Who | Purpose |
|---|---|---|
| `POST /listings` | farmer, fpo | create listing → server calls ML `/price/fair` and stores `fair_price_qtl`, `fair_reasons` |
| `GET /listings?crop=&district=&grade=&min_price=&max_price=&q=` | any | search; ranking boosts farmers with `land_hectares < 2` (report §9.3) |
| `POST /rfqs` | buyer | request for quotation |
| `POST /rfqs/{id}/quotes` | farmer, fpo | respond |
| `POST /orders` | buyer | create order from listing or accepted quote |
| `POST /orders/{id}/pay` | buyer | start payment (escrow hold) |
| `POST /orders/{id}/dispatch` | seller | mark dispatched |
| `POST /orders/{id}/confirm-delivery` | buyer | release escrow |
| `POST /orders/{id}/dispute` | buyer/seller (within 72 h) | grievance |

Order state machine (`backend/app/modules/orders/state.py`):

```python
ALLOWED = {
    "CREATED":       {"ESCROW_FUNDED", "CANCELLED"},
    "ESCROW_FUNDED": {"DISPATCHED", "REFUNDED"},
    "DISPATCHED":    {"DELIVERED", "DISPUTED"},
    "DELIVERED":     {"SETTLED", "DISPUTED"},
    "DISPUTED":      {"SETTLED", "REFUNDED"},
}
def transition(order, new_status, db, actor_id):
    if new_status not in ALLOWED.get(order.status, set()):
        raise ValueError(f"{order.status} -> {new_status} not allowed")
    old = order.status
    order.status = new_status
    ledger.append(db, "ORDER_STATUS", {"order_id": order.id, "from": old, "to": new_status, "by": actor_id})
```

Payment provider abstraction (so a real RBI-licensed PA can be plugged in later — report "future work"):

```python
class PaymentProvider(Protocol):
    def hold(self, order_id: str, amount_inr: float) -> str: ...      # returns payment ref
    def release(self, ref: str, to_account: str) -> None: ...
    def refund(self, ref: str) -> None: ...
class MockEscrow: ...        # default; stores holds in Postgres `payments`
class RazorpayTest: ...      # test-mode keys; real escrow needs a licensed partner
```

Fraud hook: after creating an order call `ml_client.fraud_score(order_features)`; if score > 0.8 set `status="UNDER_REVIEW"` and notify admin.

Verify: `pytest -k "marketplace or orders"` covers: create listing → fair price stored; invalid transition rejected; escrow released only after confirm-delivery; small-farm listings rank above equal large-farm ones.

---

### PHASE 4 — BLOCKCHAIN-STYLE LEDGER (group L)

Practical choice: **tamper-evident hash chain in PostgreSQL** (satisfies "blockchain-anchored price/transaction logs"); Hyperledger Fabric stays an optional later swap behind the same interface. The report's 150 ms latency note is addressed by **batching** (write immediately to Postgres; anchor Merkle root every N minutes).

`backend/app/modules/ledger/service.py`

```python
import hashlib, json
from sqlalchemy import select
from app.models.core import LedgerEntry

GENESIS = "0" * 64
def _h(prev, event_type, payload):
    body = json.dumps({"p": prev, "e": event_type, "d": payload}, sort_keys=True, default=str)
    return hashlib.sha256(body.encode()).hexdigest()

def append(db, event_type: str, payload: dict) -> LedgerEntry:
    last = db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq.desc()).limit(1)).first()
    prev = last.hash if last else GENESIS
    e = LedgerEntry(event_type=event_type, payload=payload, prev_hash=prev, hash=_h(prev, event_type, payload))
    db.add(e); db.flush(); return e

def verify_chain(db) -> dict:
    prev = GENESIS
    for e in db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq)):
        if e.prev_hash != prev or e.hash != _h(prev, e.event_type, e.payload):
            return {"valid": False, "broken_at": e.seq}
        prev = e.hash
    return {"valid": True}
```

Events to log: `LISTING_CREATED`, `FAIR_PRICE_ISSUED`, `ORDER_STATUS`, `PAYMENT_HELD`, `PAYMENT_RELEASED`, `GRIEVANCE_RAISED`, `GRIEVANCE_RESOLVED`, `AI_DECISION`.
Endpoints: `GET /ledger/verify`, `GET /ledger/order/{id}` (public price history for transparency).

Verify: test that editing any row's payload makes `/ledger/verify` return `valid:false`.

---

### PHASE 5 — DATA PIPELINE: MANDI PRICES, WEATHER, MSP (group P)

`backend/app/jobs/ingest_mandi.py`

```python
import httpx, datetime as dt
from sqlalchemy.dialects.postgresql import insert
from app.db import SessionLocal
from app.models.price import MandiPrice
from app.config import settings

URL = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"

def fetch(state="Maharashtra", commodity=None, limit=1000, offset=0):
    params = {"api-key": settings.data_gov_in_api_key, "format": "json",
              "limit": limit, "offset": offset, "filters[state]": state}
    if commodity: params["filters[commodity]"] = commodity
    r = httpx.get(URL, params=params, timeout=60); r.raise_for_status()
    return r.json().get("records", [])

def run(states=("Maharashtra", "Karnataka")):
    with SessionLocal() as db:
        for st in states:
            offset = 0
            while True:
                rows = fetch(st, offset=offset)
                if not rows: break
                for x in rows:
                    db.execute(insert(MandiPrice).values(
                        date=dt.datetime.strptime(x["arrival_date"], "%d/%m/%Y").date(),
                        state=x["state"], district=x["district"], market=x["market"],
                        commodity=x["commodity"], variety=x.get("variety", ""),
                        min_price=float(x["min_price"] or 0), max_price=float(x["max_price"] or 0),
                        modal_price=float(x["modal_price"] or 0),
                    ).on_conflict_do_nothing())
                db.commit(); offset += len(rows)
```

(Add a unique constraint on `(date, market, commodity, variety)`. Field names such as `arrival_date`, `modal_price` come from this dataset; print one record first and adjust if the schema changed.)

`ingest_weather.py` — call Open-Meteo `https://archive-api.open-meteo.com/v1/archive` (history) and `https://api.open-meteo.com/v1/forecast` (next 7–16 days) with district lat/long; store daily rainfall and mean temperature.

`scheduler.py` — APScheduler: mandi daily 20:00, weather daily 06:00, forecast refresh nightly, `train_forecast` weekly (optional).

`ml-service/data/msp_rates.csv` columns: `crop,year,msp_qtl` (fill from official CACP/PIB notices for wheat, paddy, jowar, bajra, maize, tur, moong, urad, gram, soybean, cotton, groundnut etc.). `festivals.csv`: `date,name`.

Historical data (3 years of 15 markets): download Agmarknet/Kaggle history into `ml-service/data/raw/` and load with `training/build_dataset.py` (see Phase 6). Document the dataset source and licence in `ml-service/data/README.md`.

Verify: `python -m app.jobs.ingest_mandi` inserts rows; `SELECT count(*) FROM mandi_prices;` > 0; second run adds no duplicates.

---

### PHASE 6 — DEMAND / PRICE FORECASTING: LSTM + XGBOOST ENSEMBLE (group F)

**Important honesty note.** Public data gives **prices and arrivals**, not true buyer demand. Forecast two weekly series per crop and market — `modal_price` and `arrivals_qtl` — and derive a **demand-pressure index** = predicted price change vs. predicted arrivals change. State this clearly in the report (§5.2.1) and README.

**Features (report §5.2.1):** lag-1…lag-52, rolling means (4/8/13 weeks), seasonal decomposition (trend/seasonal/resid via `statsmodels.tsa.seasonal.STL`, period 52), rainfall, temperature, NDVI (optional), festival flag (weeks to next festival), MSP announcement flag, market/crop IDs.

**Split:** walk-forward / time-based only (train < validation < test). Never random split.

`ml-service/training/train_forecast.py`

```python
import numpy as np, pandas as pd, joblib, json, xgboost as xgb
from sklearn.metrics import mean_squared_error
from tensorflow import keras
from tensorflow.keras import layers

SEQ = 52
def mape(y, p): y, p = np.array(y), np.array(p); return float(np.mean(np.abs((y - p) / np.clip(y, 1e-6, None))) * 100)

def make_xgb_features(df):                       # df: weekly rows with columns date, price, rain, temp, festival_wk
    d = df.copy()
    for k in range(1, 53): d[f"lag{k}"] = d["price"].shift(k)
    for w in (4, 8, 13): d[f"roll{w}"] = d["price"].shift(1).rolling(w).mean()
    d["woy"] = d["date"].dt.isocalendar().week.astype(int)
    return d.dropna()

def lstm_windows(series, exo):                    # series: (T,), exo: (T, E)
    X, y = [], []
    arr = np.column_stack([series, exo])
    for i in range(SEQ, len(arr)):
        X.append(arr[i - SEQ:i]); y.append(series[i])
    return np.array(X, dtype="float32"), np.array(y, dtype="float32")

def build_lstm(n_feat):
    m = keras.Sequential([
        layers.Input((SEQ, n_feat)),
        layers.LSTM(128, return_sequences=True), layers.Dropout(0.2),
        layers.LSTM(64, return_sequences=True),  layers.Dropout(0.2),
        layers.LSTM(32),                         layers.Dropout(0.2),
        layers.Dense(1)])
    m.compile(optimizer=keras.optimizers.Adam(1e-3), loss="mse")
    return m

def train_crop(df, crop):
    # 1) scale (fit on train only) 2) split by time 3) fit both models 4) tune ensemble weight on validation
    n = len(df); tr, va = int(n * .7), int(n * .85)
    # ... build X/y for LSTM and XGB, scale price with MinMaxScaler fitted on train ...
    xgb_model = xgb.XGBRegressor(n_estimators=500, max_depth=6, learning_rate=0.05,
                                 subsample=.8, colsample_bytree=.8, n_jobs=-1)
    # xgb_model.fit(Xtr, ytr, eval_set=[(Xva, yva)], verbose=False)
    # lstm.fit(Xl_tr, yl_tr, validation_data=(Xl_va, yl_va), epochs=60, batch_size=32,
    #          callbacks=[keras.callbacks.EarlyStopping(patience=8, restore_best_weights=True)])
    # grid-search w in [0, .1, ..., 1] on validation: pred = w*lstm + (1-w)*xgb  -> report default 0.6/0.4 vs tuned
    # compute MAPE/RMSE on TEST for: seasonal-naive, ARIMA, LSTM, XGB, ensemble
    # save: models/{crop}_lstm.keras, {crop}_xgb.json, {crop}_scaler.joblib, metrics -> reports/metrics/forecast_{crop}.json
    ...
```

Notes for the agent:
- Train **one pooled model per crop** across markets (market ID as feature) because one market has only ~156 weekly points in 3 years — too few for a 52-step LSTM on its own.
- Baselines required for the "improvement vs ARIMA" column: `statsmodels` ARIMA/SARIMAX and seasonal-naive. Improvement = `(MAPE_arima - MAPE_ens) / MAPE_arima * 100`.
- Report **MAPE**, **RMSE** and **accuracy = 100 − MAPE** (satisfies O2 wording).
- Output `reports/metrics/forecast_summary.json` with the same columns as report §12.1.

Serving (`ml-service/app/forecast.py`): `POST /forecast {crop, market, weeks:4}` → `{dates, price_pred, price_low, price_high, arrivals_pred, demand_index, model_version}`. Cache in Redis for 6 h. Prediction interval from validation residual quantiles.

Verify: `python ml-service/evaluate.py --module forecast` writes the JSON; `curl /ml/forecast` returns 4 weekly points; ensemble MAPE <= best single model on test for most crops (if not, say so honestly).

---

### PHASE 7 — FAIR PRICING ENGINE (group F)

Report formula: `Fair = a*MSP + b*APMC + c*ForecastAdj + d*QualityPremium`, with dynamic weights from Gradient Boosting. Implement as **rule baseline + GBR residual** so it is explainable and safe:

`ml-service/app/pricing.py`

```python
import numpy as np, joblib
PREMIUM = {"C": -0.15, "B": 0.0, "A": 0.10, "A+": 0.25}
clamp = lambda x, lo, hi: max(lo, min(hi, x))

def rule_price(msp, mandi, forecast_ratio, grade):
    """msp may be None (tomato/onion/potato have no MSP). forecast_ratio = predicted_4wk_price / current_price."""
    a, b = (0.25, 0.75) if msp else (0.0, 1.0)           # base weights
    base = (a * (msp or 0)) + b * mandi
    adj = base * clamp(forecast_ratio - 1.0, -0.15, 0.15) * 0.5   # damp the forecast influence
    prem = mandi * PREMIUM[grade]
    price = base + adj + prem
    if msp: price = max(price, msp)                       # farmer never below MSP where MSP exists
    return price, {"msp": msp, "mandi": mandi, "forecast_adj": adj, "quality_premium": prem}

def fair_price(features: dict, gbr=None):
    p, parts = rule_price(features["msp"], features["mandi"], features["forecast_ratio"], features["grade"])
    if gbr is not None:                                   # learned correction, bounded to +/-10%
        resid = float(gbr.predict([[features[k] for k in GBR_COLS]])[0])
        p = p * (1 + clamp(resid, -0.10, 0.10))
    return round(p, 2), parts
GBR_COLS = ["mandi", "forecast_ratio", "grade_num", "month", "arrivals_ratio", "district_code"]
```

Training the GBR (`training/train_pricing.py`): target = `(realised_price − rule_price) / rule_price` from historical transactions (use mandi min/max/modal as a proxy when no platform transactions exist — document this). Use `sklearn.ensemble.GradientBoostingRegressor(n_estimators=300, max_depth=3, learning_rate=0.05)`.

Endpoint: `POST /price/fair {crop, district, grade, quantity}` → `{fair_price_qtl, band_low, band_high, parts, reasons[], label}` where `band = fair ± 5%` and `label` is `BELOW_FAIR / FAIR / ABOVE_FAIR` for a given ask price.

**Metric redefinition (fixes report issue #5):**
- `price_deviation_pct` = mean |transaction − fair| / fair.
- `within_band_pct` = share of transactions within the fair band (±5%).
- `msp_compliance_pct` = share of *MSP-crop* transactions >= MSP.

**Explainability (report §9.1):** `ml-service/app/explain.py`

```python
import shap
def explain_gbr(gbr, x_row, cols, top=3):
    sv = shap.TreeExplainer(gbr).shap_values([x_row])[0]
    order = sorted(zip(cols, sv), key=lambda t: -abs(t[1]))[:top]
    return [{"factor": c, "impact_pct": round(float(v) * 100, 2)} for c, v in order]
```

The frontend shows these as plain sentences in the user's language ("Price is higher because Grade A quality +10%").

**Fairness audit** (`scripts/fairness_audit.py`): compute mean `(ask − fair)/fair` and fair-price deviation grouped by crop, region, farm-size bucket, gender (and caste only if collected with consent). Flag any group whose mean differs by more than 3 percentage points and write `reports/metrics/fairness.json`.

Verify: unit tests — A+ > A > B > C for the same inputs; price never below MSP for wheat; tomato (no MSP) works; SHAP returns 3 reasons.

---

### PHASE 8 — MULTILINGUAL CHATBOT AND VOICE (group N)

Intents (report §5.2.3): `price_query, weather_advisory, scheme_info, market_linkage, complaint, navigation`. Languages: `hi, mr, kn, te, ta, pa`.

**Data:** `ml-service/data/intents/{lang}.csv` with columns `text,intent`. Build seeds by templates ("{crop} ka bhav kya hai", etc.), expand with machine translation (e.g. AI4Bharat IndicTrans2), then have native speakers review a sample. Start with 500–2,000 rows per language; **report the real size**, not 200,000.

`ml-service/training/train_intent.py`

```python
import pandas as pd, numpy as np, json
from datasets import Dataset
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, f1_score
from transformers import AutoTokenizer, AutoModelForSequenceClassification, TrainingArguments, Trainer

BASE = "ai4bharat/IndicBERTv2-MLM-only"     # verify the name on Hugging Face; fallback: google/muril-base-cased
INTENTS = ["price_query","weather_advisory","scheme_info","market_linkage","complaint","navigation"]
l2i = {l: i for i, l in enumerate(INTENTS)}

df = pd.concat([pd.read_csv(f"data/intents/{l}.csv").assign(lang=l) for l in ["hi","mr","kn","te","ta","pa"]])
df["label"] = df["intent"].map(l2i)
tr, te = train_test_split(df, test_size=0.2, stratify=df[["label","lang"]].astype(str).agg("-".join, axis=1), random_state=42)

tok = AutoTokenizer.from_pretrained(BASE)
enc = lambda b: tok(b["text"], truncation=True, padding="max_length", max_length=64)
dtr, dte = Dataset.from_pandas(tr[["text","label"]]).map(enc, batched=True), Dataset.from_pandas(te[["text","label"]]).map(enc, batched=True)

model = AutoModelForSequenceClassification.from_pretrained(BASE, num_labels=len(INTENTS))
def metrics(p): y = p.predictions.argmax(-1); return {"acc": accuracy_score(p.label_ids, y), "f1": f1_score(p.label_ids, y, average="macro")}
args = TrainingArguments("models/intent", per_device_train_batch_size=16, learning_rate=3e-5,
                         num_train_epochs=4, eval_strategy="epoch", save_strategy="no", report_to=[])
Trainer(model=model, args=args, train_dataset=dtr, eval_dataset=dte, compute_metrics=metrics).train()
model.save_pretrained("models/intent"); tok.save_pretrained("models/intent")
# evaluate per language on `te` and write reports/metrics/chatbot_per_language.json (accuracy per lang)
```

**Entity extraction** (`chatbot.py`): crop and district via gazetteer + `rapidfuzz.process.extractOne` over names in all 6 scripts and transliterations (`टमाटर / टोमॅटो / ಟೊಮೇಟೊ / టమాటా / தக்காளி / ਟਮਾਟਰ → tomato`).

**Dialogue flow:** `text → language detect (or user setting) → intent → entities → action → response template in the same language`.
- `price_query` → latest mandi price + fair price + 4-week trend.
- `weather_advisory` → 7-day forecast + sowing/spray advice.
- `scheme_info` → short answers from a curated scheme KB (PM-Kisan, PMFBY, eNAM, KCC) — keep it a static, reviewed JSON.
- `market_linkage` → top 3 matching buyers/RFQs.
- `complaint` → create grievance draft and confirm.
- `navigation` → deep link inside the app.
- Low confidence (< 0.6) → ask a clarifying question, never guess.

**Crop advisory (RAG + LLM)** (`advisory.py`): index ICAR/KVK/state-agri-university advisories (`data/advisory_kb/*.md`) with `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` + FAISS. Retrieve top 4 chunks → if `ANTHROPIC_API_KEY` is set, ask the LLM to answer **only from the chunks** in the user's language, otherwise return the best chunk. Always show the source name. Never give dosage advice that is not in the KB.

**Voice (O4/O6):** primary = browser Web Speech API (free, no server cost) with locale codes `hi-IN, mr-IN, kn-IN, te-IN, ta-IN, pa-IN`; optional upgrade = Google Cloud Speech-to-Text/TTS or Bhashini. Flow in the report: `STT → NLP → TTS`.

`apps/web/src/hooks/useVoice.ts`

```ts
"use client";
import { useRef, useState } from "react";
const LOCALE: Record<string, string> = { hi:"hi-IN", mr:"mr-IN", kn:"kn-IN", te:"te-IN", ta:"ta-IN", pa:"pa-IN", en:"en-IN" };

export function useVoice(lang: string, onText: (t: string) => void) {
  const rec = useRef<any>(null); const [listening, setListening] = useState(false);
  const start = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return alert("Voice not supported on this browser");
    rec.current = new SR(); rec.current.lang = LOCALE[lang]; rec.current.interimResults = false;
    rec.current.onresult = (e: any) => onText(e.results[0][0].transcript);
    rec.current.onend = () => setListening(false);
    rec.current.start(); setListening(true);
  };
  const speak = (text: string) => {
    const u = new SpeechSynthesisUtterance(text); u.lang = LOCALE[lang]; speechSynthesis.speak(u);
  };
  return { start, speak, listening };
}
```

Endpoints: `POST /ml/chat {text, lang, user_id}` → `{intent, confidence, entities, reply, actions[]}`; backend proxies as `POST /assistant/message` and stores the chat in MongoDB (with consent).

Verify: `python ml-service/evaluate.py --module chatbot` writes per-language accuracy; manual test of one Hindi, one Marathi voice question end-to-end.

---

### PHASE 9 — QUALITY GRADING: CNN + IoT (group Q)

Classes: `A+ (Export), A (Premium), B (Standard), C (Processing)` (report §5.2.4).

`ml-service/training/train_quality.py`

```python
import tensorflow as tf
from tensorflow import keras
IMG = 224
train = keras.utils.image_dataset_from_directory("data/quality/train", image_size=(IMG, IMG), batch_size=32)
val   = keras.utils.image_dataset_from_directory("data/quality/val",   image_size=(IMG, IMG), batch_size=32)
base = keras.applications.ResNet50(include_top=False, weights="imagenet", input_shape=(IMG, IMG, 3))
base.trainable = False
inp = keras.Input((IMG, IMG, 3))
x = keras.applications.resnet50.preprocess_input(inp)
x = keras.layers.GlobalAveragePooling2D()(base(x, training=False))
x = keras.layers.Dropout(0.3)(x)
out = keras.layers.Dense(4, activation="softmax")(x)
model = keras.Model(inp, out)
model.compile("adam", "sparse_categorical_crossentropy", metrics=["accuracy"])
model.fit(train, validation_data=val, epochs=10)
base.trainable = True                                # fine-tune last block
for l in base.layers[:-30]: l.trainable = False
model.compile(keras.optimizers.Adam(1e-5), "sparse_categorical_crossentropy", metrics=["accuracy"])
model.fit(train, validation_data=val, epochs=8)
model.save("models/quality.keras")

# TensorFlow Lite for the Raspberry Pi (INT8 quantisation, report §6.2)
def rep_data():
    for img, _ in train.take(50): yield [img]
conv = tf.lite.TFLiteConverter.from_keras_model(model)
conv.optimizations = [tf.lite.Optimize.DEFAULT]; conv.representative_dataset = rep_data
open("models/quality_int8.tflite", "wb").write(conv.convert())
```

Dataset rule: create `data/quality/{train,val,test}/{A+,A,B,C}/`. Document how labels were assigned (size, colour uniformity, blemish %). Report accuracy and confusion matrix on the **test** folder.

`iot/pi_grader.py` (Raspberry Pi 4)

```python
import json, time, ssl, numpy as np, paho.mqtt.client as mqtt
from picamera2 import Picamera2
from PIL import Image
import tflite_runtime.interpreter as tflite

CLASSES = ["A+", "A", "B", "C"]; DEVICE = "pi-001"; FPO = "fpo-123"
interp = tflite.Interpreter("quality_int8.tflite"); interp.allocate_tensors()
inp, out = interp.get_input_details()[0], interp.get_output_details()[0]

cli = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
cli.tls_set(ca_certs="ca.crt", certfile="client.crt", keyfile="client.key", tls_version=ssl.PROTOCOL_TLS_CLIENT)
cli.connect("broker.example.com", 8883); cli.loop_start()
cam = Picamera2(); cam.start()

def grade(img):
    x = np.array(img.resize((224, 224)), dtype=np.float32)[None]
    if inp["dtype"] == np.int8:
        s, z = inp["quantization"]; x = (x / s + z).astype(np.int8)
    interp.set_tensor(inp["index"], x); interp.invoke()
    p = interp.get_tensor(out["index"])[0].astype(np.float32)
    return CLASSES[int(p.argmax())], float(p.max() / (p.sum() or 1))

while True:
    img = Image.fromarray(cam.capture_array()).convert("RGB")
    g, c = grade(img)
    cli.publish(f"kisannexus/{FPO}/{DEVICE}/grade",
                json.dumps({"grade": g, "confidence": c, "ts": time.time(), "drift_pct": 0.0}), qos=1)
    time.sleep(5)
```

Backend subscriber (`modules/quality/mqtt_listener.py`): subscribe to `kisannexus/+/+/grade`, validate JSON, store `QualityReading`, push to Redis channel for the FPO dashboard, and **alert if `abs(drift_pct) > 5`** (report §8.3) or cold-chain temperature outside 2–8 °C.

**No-hardware fallback (required so the demo always works):** `POST /quality/grade-image` accepts a phone photo → ML service `/quality/grade` → returns grade and confidence. The same model, same UI.

MQTT security: Mosquitto with TLS and client certificates (`require_certificate true`, `use_identity_as_username true`).

Verify: `curl -F file=@tomato.jpg localhost:8080/api/quality/grade-image` returns a grade; publishing a test MQTT message creates a `quality_readings` row; drift 6% raises a notification.

---

### PHASE 10 — FRAUD DETECTION (group Q)

`ml-service/app/fraud.py` — Isolation Forest on order features: `price_dev_vs_fair`, `qty_zscore_for_crop`, `buyer_orders_24h`, `account_age_days`, `hour_of_day`, `repeat_pair_ratio`.

```python
from sklearn.ensemble import IsolationForest
import numpy as np, joblib
def train(X): m = IsolationForest(n_estimators=200, contamination=0.02, random_state=42).fit(X); joblib.dump(m, "models/fraud.joblib")
def score(m, x):                      # 0..1, higher = more suspicious
    raw = -m.score_samples([x])[0]; return float(np.clip((raw - 0.4) / 0.3, 0, 1))
```

Evaluation honesty: without labelled fraud, inject synthetic anomalies (inflated prices, burst orders, collusive pairs) into a test set and report precision/recall **on that synthetic set**, labelled as such. Do not claim "94% precision" without it.

Anti-cartel (report §9.3): nightly job `jobs/collusion_check.py` flags buyers whose bids on the same RFQs are within 1% of each other more than N times, or who never bid against each other; creates an admin review item.

---

### PHASE 11 — NOTIFICATIONS, INVENTORY, LOGISTICS, FPO DASHBOARD (groups I, O)

- **Notifications:** table + Redis pub/sub + Web Push/FCM (`firebase-admin`). Events: new matching RFQ, quote received, order status, price alert (fair price moved > 5%), drift alert, grievance update. SMS fallback optional (e.g. Twilio/MSG91 test mode).
- **Inventory (FPO):** `GET/POST /fpo/inventory` — lots with crop, grade, qty, storage location, aggregated from member farmers; `POST /fpo/lots/aggregate`.
- **Logistics:** `POST /logistics/requests`, simple vehicle/route record, distance via Haversine, "nearest buyers first" matching to cut transport emissions (report §6.1).
- **FPO analytics (O7):** `GET /fpo/analytics` → volume by crop, price realised vs mandi modal, member participation, forecast of next 4 weeks, bargaining index = `(realised − mandi_modal)/mandi_modal`.
- **Cold-chain log:** `POST /fpo/coldchain/readings`; alert outside 2–8 °C.
- **NDVI map (optional):** show district NDVI tiles/CSV on FPO dashboard.
- **Weather/drought alerts:** nightly job compares 14-day rainfall forecast vs normal and creates an alert.

---

### PHASE 12 — FRONTEND: MOBILE-FIRST PWA, 6 LANGUAGES, OFFLINE (groups U, V)

**Role zones** in one Next.js app: `/farmer`, `/fpo`, `/buyer`, `/admin`, plus `/login`, `/register`, `/assistant`.

Screens:

| Role | Screens |
|---|---|
| Farmer | Home (today's fair price cards, 4-week trend), My listings, Add listing (3 big steps, voice input, photo grading), Orders, Assistant (voice), Grievance, Profile/consent |
| FPO | Dashboard (inventory, volume, bargaining index, NDVI, alerts), Member farmers, Lots/aggregation, Logistics, Quotes/RFQs, Cold-chain, Analytics |
| Buyer | Search/filter listings, Fair-price badge, RFQ create/compare quotes, Orders with escrow status, Ledger/price history |
| Admin | Verification queue, Fraud/collusion queue, Grievances, Ledger verify, Fairness report, Model versions |

Low-literacy/low-bandwidth rules (O6, WCAG 2.1 AA — report §7.3):
- Icons + large buttons (min 48 px), one task per screen, text always paired with an icon and spoken on tap (`speak()`).
- Budget: first load < 150 KB JS for farmer routes; lazy-load charts (`next/dynamic`), compress images client-side before upload (max 800 px), paginate lists (20), use `stale-while-revalidate` caching.
- Contrast >= 4.5:1, visible focus, labels on all inputs, `lang` attribute set per language.
- Test on Chrome DevTools "Slow 3G" and a low-end Android.

**i18n (`next-intl`)** — `apps/web/messages/{en,hi,mr,kn,te,ta,pa}.json`

```json
{
  "home": { "title": "Today's fair price", "sell": "Sell crop", "assistant": "Ask KisanBot" },
  "price": { "fair": "Fair price", "below": "Your price is below fair price", "above": "Your price is above fair price" },
  "consent": { "text": "I allow KisanNexus to use my data to match me with buyers." }
}
```

Hindi example (`hi.json`): `"title": "आज का उचित भाव"`, `"sell": "फसल बेचें"`, `"assistant": "किसानबॉट से पूछें"`. Generate the other languages with a translation tool **and get a native-speaker review** before release.

**API client with auth and offline queue** — `apps/web/src/lib/api.ts`

```ts
import axios from "axios";
import { get, set } from "idb-keyval";

export const api = axios.create({ baseURL: process.env.NEXT_PUBLIC_API_URL });
api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem("token"); if (t) cfg.headers.Authorization = `Bearer ${t}`; return cfg;
});

type Queued = { method: "post"|"put"; url: string; data: unknown; id: string };
export async function postOrQueue(url: string, data: unknown) {
  try { return await api.post(url, data); }
  catch (e: any) {
    if (!e.response) {                                   // network error -> save for later
      const q: Queued[] = (await get("outbox")) ?? [];
      q.push({ method: "post", url, data, id: crypto.randomUUID() });
      await set("outbox", q); return { queued: true };
    }
    throw e;
  }
}
export async function flushOutbox() {
  const q: Queued[] = (await get("outbox")) ?? []; const left: Queued[] = [];
  for (const it of q) { try { await api.post(it.url, it.data, { headers: { "Idempotency-Key": it.id } }); } catch { left.push(it); } }
  await set("outbox", left);
}
if (typeof window !== "undefined") window.addEventListener("online", flushOutbox);
```

(Backend must honour `Idempotency-Key` so a retried listing is not created twice.)

**PWA** — configure `@serwist/next` with a service worker that precaches the app shell and uses `StaleWhileRevalidate` for `/api/prices*`, `/api/forecast*`; add `manifest.webmanifest` (name, icons 192/512, `display: standalone`, theme colour).

**Charts** — Recharts line chart of `price_pred` with low/high band for the 4-week forecast.

Verify: Lighthouse PWA + accessibility scores recorded; turning the network off in DevTools still opens the app, lets the farmer create a listing, and it syncs when online again.

---

### PHASE 13 — SECURITY, PRIVACY, DPDP, RESILIENCE (groups X, D)

| Requirement (report §8) | Implementation |
|---|---|
| AES-256 at rest | Encrypted disk/RDS storage + `encrypt_field()` for phone, bank/UPI IDs |
| TLS 1.3 in transit | nginx `ssl_protocols TLSv1.3;`, HSTS header, MQTT over TLS 8883 |
| DPDP 2023 | `consents` table, consent screen in user's language, `/me/data-export`, `DELETE /me` (erasure), purpose limitation, data minimisation (collect only what a feature needs) |
| Anonymisation | Analytics views aggregate at **district** level; no phone/name in analytics tables |
| RBAC | `require(Role...)` on every router; object-level checks (`order.buyer_id == user.id`) |
| Rate limiting | nginx `limit_req` + `slowapi` (login: 5/min per IP) |
| OWASP Top 10 | Pydantic validation, parameterised SQL only (SQLAlchemy), CORS allow-list, security headers (`X-Content-Type-Options`, `X-Frame-Options`, CSP), file-upload type/size checks, dependency scanning (`pip-audit`, `npm audit`) |
| Secrets | `.env` only; GitHub secret scanning |
| Audit trail | `ai_decisions` table + ledger event for every AI price/forecast shown on a listing or order |
| Availability 99.9%, RTO < 1h, RPO < 15 min | Multi-AZ managed Postgres with PITR/WAL archiving, health checks, `restart: unless-stopped`; document the real backup/restore drill |
| Grievance 72 h | `grievances` with `deadline = delivered_at + 72h`; dispute endpoint rejects after deadline; admin SLA view |

Verify: `pip-audit` and `npm audit` show no critical issues; OWASP ZAP baseline scan report saved in `tests/security/`; restore-from-backup drill logged.

---

### PHASE 14 — TESTING (group T)

- **Unit/integration:** `pytest -q` with a test Postgres (use `docker compose -f docker-compose.test.yml`). Cover auth/RBAC, listing → fair price, order state machine, escrow, ledger tamper test, consent/erasure, rate limit.
- **API contract:** export OpenAPI (`/openapi.json`) → Postman collection → `newman run tests/postman/kisannexus.json`.
- **ML tests:** pricing monotonicity (A+ > A > B > C), MSP floor, forecast returns 4 points, chatbot returns clarifying question when confidence < 0.6, quality endpoint rejects non-images.
- **Load test (Locust, report: 10,000 users):** `tests/locustfile.py`

```python
from locust import HttpUser, task, between
class Farmer(HttpUser):
    wait_time = between(1, 3)
    def on_start(self):
        r = self.client.post("/api/auth/login", json={"phone": "9000000001", "password": "test1234"})
        self.h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    @task(5)
    def browse(self): self.client.get("/api/listings?crop=Tomato", headers=self.h)
    @task(2)
    def fair(self): self.client.post("/api/price/fair", json={"crop": "Tomato", "district": "Pune", "grade": "A", "quantity": 500}, headers=self.h)
    @task(1)
    def chat(self): self.client.post("/api/assistant/message", json={"text": "टमाटर का भाव", "lang": "hi"}, headers=self.h)
```

Run `locust -f tests/locustfile.py --headless -u 1000 -r 50 -t 5m --host http://localhost:8080` and record p95 latency/error rate. If your laptop cannot do 10,000, say what you actually tested and extrapolate honestly (distributed Locust workers or a cloud run for the full number).
- **Usability (25 farmers per report):** write a task script (register, add listing, ask price by voice), record success rate/time/SUS score in `reports/usability.md`. If you cannot reach 25 real users, report the real n.
- **E2E:** Playwright test for register → list → buyer orders → escrow → delivery → ledger valid.

---

### PHASE 15 — CI/CD AND DEPLOYMENT (group Y)

`.github/workflows/ci.yml`

```yaml
name: ci
on: [push, pull_request]
jobs:
  backend:
    runs-on: ubuntu-latest
    services:
      postgres: {image: "postgres:16", env: {POSTGRES_PASSWORD: pw, POSTGRES_DB: test}, ports: ["5432:5432"]}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: {python-version: "3.11"}
      - run: pip install -r backend/requirements.txt pip-audit
      - run: pytest backend -q
        env: {DATABASE_URL: "postgresql+psycopg2://postgres:pw@localhost:5432/test", JWT_SECRET: ci, FIELD_ENCRYPTION_KEY: "MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE="}
      - run: pip-audit -r backend/requirements.txt || true
  web:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: {node-version: 20}
      - run: cd apps/web && npm ci && npm run lint && npm run build
```

Deployment options: (a) free/cheap demo — Render/Railway/Fly.io for backend+ml-service, Vercel for web, Neon/Supabase for Postgres; (b) report-faithful — AWS (ECS/EC2, RDS, S3, SageMaker endpoint) in the Mumbai region. For SageMaker: package the `ml-service` models as a custom container or deploy via SageMaker endpoint and switch `ML_SERVICE_URL`. Keep local docker-compose as the reference demo.

---

### PHASE 16 — EVALUATION: GENERATE EVERY NUMBER IN REPORT SECTION 12 (group V)

`ml-service/evaluate.py --module {forecast|pricing|chatbot|quality|fraud|all}` writes JSON files to `reports/metrics/`. Then:

`scripts/make_report_tables.py` reads those JSON files and prints Markdown/CSV tables with the **same columns** as the report:
- §12.1 Crop | MAPE LSTM | MAPE XGB | MAPE Ensemble | Improvement vs ARIMA
- §12.2 Mean deviation | Price realisation improvement | Within-band % | Buyer rejection rate
- §12.3 Language | Intent accuracy | User satisfaction
- §12.4 Pilot KPIs (income, post-harvest loss, time to find buyer, transparency score, FPO volume)

Rules:
- Forecast/pricing/chatbot/quality numbers = real model evaluation on held-out test data.
- Pilot KPIs (§12.4) need **real users**. If no real pilot exists, produce a *simulation* with `scripts/seed_demo_data.py` + `scripts/simulate_pilot.py`, print "SIMULATED" in the table caption, and word the report as "simulated pilot / projected" instead of "observed". Mixing real and simulated numbers without labels is academic misconduct.
- Commit the metrics JSON so examiners can reproduce: `make eval`.

---

### PHASE 17 — REPORT, README, DEMO, FINAL HANDOFF (group R, Z)

1. Fix every item in Section 4 in the report; regenerate Section 12 tables from `reports/metrics`.
2. Re-check CO–PO–PSO and SDG tables against what is actually built.
3. Verify every reference exists (DOI / Google Scholar); remove those that do not.
4. Update the repo `README.md`: what it is, architecture diagram, quick start (`cp .env.example .env && docker compose up --build`), demo accounts, screenshots, how to run tests, how to retrain models, known limitations, team and licence.
5. `scripts/seed_demo_data.py` creates demo users (1 farmer per language, 2 FPOs, 3 buyers, 1 admin), 50 listings, 10 RFQs, 30 orders.
6. Record a 3–5 min demo video: register → voice question in Marathi → list produce → fair price → buyer order → escrow → delivery → ledger verify → FPO dashboard.
7. Run `python scripts/checklist_status.py` — all MUST items `[x]`.

---

## 9. DEFINITION OF DONE

The project is done when **all** of the following are true:

1. `cp .env.example .env && docker compose up --build` starts every service with no manual fix, and `/health` is green.
2. A new user can register in any of the 6 languages, give consent, and see the UI in that language.
3. Farmer lists produce → receives a fair-price band with a plain-language explanation → buyer finds it, orders, pays into escrow, seller dispatches, buyer confirms, funds release, ledger verifies.
4. Voice question in Hindi and Marathi returns a correct spoken answer (price query).
5. 4-week forecast and ensemble-vs-ARIMA metrics are visible and reproducible by `make eval`.
6. Photo (and MQTT) quality grading works; drift alert and cold-chain alert fire.
7. Fraud queue, grievance (72 h), data export and erasure work.
8. App works offline (PWA) and syncs without duplicates.
9. `pytest`, Playwright E2E, Locust run and ZAP baseline are recorded.
10. Every number in the report is traceable to a file in `reports/metrics/` or labelled SIMULATED.
11. `CHECKLIST.md` has every MUST item ticked with evidence in `PROGRESS.md`.

---

## 10. TROUBLESHOOTING (COMMON FAILURES)

| Symptom | Likely cause | Fix |
|---|---|---|
| Frontend cannot reach API | Wrong `NEXT_PUBLIC_API_URL` / CORS | Use the nginx URL (`http://localhost:8080/api`) and add it to CORS allow-list |
| `alembic` cannot connect | Backend started before Postgres ready | Keep the healthcheck + `depends_on: service_healthy` |
| ML service OOM in Docker | TensorFlow + torch together | Raise Docker memory to 6–8 GB, or split `ml-service` into `forecast-service` and `nlp-service` |
| `passlib`/`bcrypt` errors | Version clash | Use `argon2-cffi` as in this file |
| Web Speech API silent | Needs HTTPS or localhost, Chrome/Edge; some Indian locales vary by device | Test on Chrome Android; keep text fallback |
| data.gov.in returns empty | Missing/invalid API key or wrong filter spelling | Print the raw response; filter values are case-sensitive |
| LSTM MAPE worse than XGB | Too little data per series | Pool markets per crop, add exogenous features, tune ensemble weight; report honestly |
| PWA not updating | Old service worker | Bump cache version / `skipWaiting` |
