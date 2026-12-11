# KisanNexus — RUNBOOK (start here)

> **Agent/system readers:** follow §2 exactly. It starts the *working* stack.
> Everything else in this repo (FastAPI, ML, Docker, MQTT, smart contracts) is
> **optional** and is documented in §6–§8. Do not run `docker compose up` to
> view the dashboards — that stack is a separate research environment and uses
> different ports.

Last verified: 2026-12-03 on a fresh GitHub clone.

---

## 1. What this project is

KisanNexus is an AI-driven marketplace connecting **Farmers, FPOs and Buyers**:
live mandi prices, demand/price forecasts, AI quality grading, escrow payments,
blockchain traceability and a multilingual voice assistant (Saathi).

The production-like demo you can run locally is:

```
Browser  →  Vite :5173  ── /api proxy ──▶  Express + Prisma :3011
                                              │
                                              └── SQLite  server/prisma/dev.db (committed, seeded)
```

All dashboards read **real backend data**. There is a mock fallback layer, but it
is active only when you explicitly switch to `demo` mode and only for GET requests.

---

## 2. Quick start — the only commands you need

### Prerequisites
- **Node.js 20+** and npm (`node --version`)
- No API keys, no database server, no Docker required

### Steps

```bash
git clone https://github.com/samarthdarak24-cpu/2ndclg-farmlink.git
cd 2ndclg-farmlink

npm run setup        # installs root + server deps, generates Prisma client
npm run dev:all      # API :3011  +  web :5173  (single command, Ctrl+C stops both)
```

Open **http://localhost:5173**.

**Demo logins** (all passwords: `password123`):

| Role | Email |
|---|---|
| Farmer | `farmer@demo.com` |
| Farmer 2 | `farmer2@demo.com` |
| FPO | `fpo@demo.com` |
| Buyer | `buyer@demo.com` |
| Buyer 2 | `buyer2@demo.com` |
| Admin | `admin@demo.com` |

`npm start` is an alias for `npm run dev:all`.

> If `npm run setup` was interrupted, re-run it. An incomplete install shows
> `'tsx' is not recognized` or `'vite' is not recognized` when starting.

---

## 3. Ports and configuration

| Service | Port | Notes |
|---|---|---|
| Vite web app | **5173** | `http://localhost:5173` |
| Express API | **3011** | `http://localhost:3011/api/health` |
| WebSocket | **3011** | `/ws` on the same API server |
| Saathi voice (optional) | 8000 | Python FastAPI, separate |
| Nginx (optional Docker stack) | 8080 | Not needed for dashboards |
| MQTT (optional Docker stack) | 1883 | Mosquitto |
| MinIO (optional Docker stack) | 9000 / 9001 | Object storage / console |

Both `.env` files are **committed** so a fresh clone works immediately.

**Root `.env`** (Vite reads it; do not edit unless changing ports):
```
API_PROXY_TARGET=http://localhost:3011
VITE_API_ORIGIN=http://localhost:3011
VITE_SAATHI_URL=http://localhost:8001
```
Do **not** set `VITE_API_BASE` for local development — it bypasses the proxy,
so login and dashboards would talk to different servers.

**`server/.env`** (Express/Prisma):
```
DATABASE_URL="file:./prisma/dev.db"
PORT=3011
NODE_ENV=development
APP_MODE=live
JWT_SECRET=...
CORS_ORIGIN=http://localhost:5173
```
Optional keys: `GEMINI_API_KEY`, `AIHUBMIX_API_KEY`, `ROBOFLOW_API_KEY`.
Without them, AI answers use deterministic local logic and quality grading falls
back gracefully — the rest of the platform still works.

Templates with every supported variable: `.env.example`, `server/.env.example`.

**Changing the API port:** set `PORT` in `server/.env` **and**
`API_PROXY_TARGET` / `VITE_API_ORIGIN` in the root `.env` to the same value.

---

## 4. Tech stack (complete inventory)

### 4.1 Working local stack — required

| Layer | Technology | Location |
|---|---|---|
| UI | React 19 + TypeScript + Vite | `src/` |
| Styling | Tailwind CSS 4 + Framer Motion + Recharts | `src/` |
| Routing | React Router | `src/App.tsx` |
| Local store | Dexie (IndexedDB) + sync layer | `src/system/store.ts`, `backend-sync.ts` |
| HTTP client | Custom fetch wrappers (`http.ts`, `api-client.ts`) | `src/system/` |
| API | Express 4 + TypeScript (tsx) | `server/src/index.ts` |
| Validation | Zod | `server/src/routes/` |
| Auth | JWT via `jsonwebtoken` + bcryptjs | `server/src/middleware/auth.ts` |
| ORM / DB | Prisma 6 + SQLite | `server/prisma/` |
| PDF | Custom `buildPdf` (no binary deps) | `server/src/lib/pdf.ts` |
| Real-time | ws (WebSocket) | `server/src/lib/websocket.ts` |
| Weather | Open-Meteo (free, no key) | `server/src/services/weather.service.ts` |
| Quality vision | Roboflow inference + OpenCV-style scoring | `server/src/services/quality-vision.ts` |
| AI providers | aihubmix / Gemini (optional keys) | `server/src/services/` |

### 4.2 Optional services

| Service | Stack | Location | Purpose |
|---|---|---|---|
| FastAPI backend | Python 3.11+, FastAPI, SQLAlchemy, PostgreSQL, Redis, Mongo, Alembic | `backend/` | Research-grade REST API used by the Docker stack |
| ML service | FastAPI, scikit-learn, XGBoost, statsmodels, SHAP, PyTorch/transformers | `ml-service/` | Forecast, fair price, intent classification, quality model |
| Saathi voice | FastAPI + Pipecat + Sarvam + Gemini | `saathi/backend/` | Multilingual voice assistant |
| IoT agent | Python, paho-mqtt, Pillow, TFLite | `iot/` | Raspberry Pi 4 camera + grading (ARM64) |
| Smart contracts | Hardhat + Solidity | `contracts/` | Ledger/escrow contract experiments |
| Reverse proxy | Nginx | `nginx/` | Routes the Docker stack |
| Broker / storage | Mosquitto, MinIO, Redis, PostgreSQL, Mongo, Redpanda | `docker-compose.yml` | Docker-stack infrastructure |

---

## 5. Commands reference

Run from the repository root unless noted.

```bash
# --- setup / run ---
npm run setup          # install root + server deps, prisma generate
npm run dev:all        # start API + web together  (recommended)
npm start              # alias of dev:all
npm run dev:api        # API only
npm run dev:web        # Vite only

# --- build / quality ---
npm run build          # typecheck + production bundle
npm run typecheck
npm run lint

# --- tests (need the API running on 3011) ---
npm test               # seed/store/DOM smoke tests
npm run test:api       # contract + coverage + e2e API checks
npm run test:live      # dashboard live-data checks
npm run test:all       # all of the above

# --- database (server/) ---
npm --prefix server run db:push     # sync schema to dev.db
npm --prefix server run db:seed     # reseed demo data
npm --prefix server run db:reset    # destructive: wipe + reseed
npm --prefix server run db:studio   # Prisma Studio
```

`scripts/dev.mjs` handles logs and shutdown; no `concurrently` dependency is needed.

---

## 6. Verify the installation

```bash
curl http://localhost:3011/api/health
# {"status":"ok",...}

curl -X POST http://localhost:3011/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"farmer@demo.com","password":"password123"}'
# {"token":"...","user":{..."role":"FARMER"}}

curl "http://localhost:3011/api/weather?city=Pune"
# {"success":true,"data":{"temp":...}}
```

Then in the browser, sign in as each role and confirm:
- **Farmer** dashboard shows live weather, live AI recommendation, live mandi
- **Buyer** quality has certificates, payments shows escrow, traceability lists batches
- Certificates / receipts / traceability PDFs download with real filenames
- "Procure" on the marketplace publishes an RFQ visible in Buyer → Requirements

---

## 7. Optional Docker / FastAPI / ML stack

This is **not** required for the dashboards. It runs the Python services behind
nginx on port 8080.

```bash
cp .env.example .env
# fill POSTGRES_PASSWORD, JWT_SECRET, FIELD_ENCRYPTION_KEY
docker compose up --build
python scripts/seed_demo_data.py
```

Open `http://localhost:8080`; API docs at `http://localhost:8080/api/docs`.

Generate secrets:
```bash
python -c "import secrets,base64;print(secrets.token_urlsafe(48));print(base64.b64encode(secrets.token_bytes(32)).decode())"
```

Optional extras:
```bash
docker compose --profile kafka up        # Redpanda on 9092
cd saathi/backend && uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
cd contracts && npm install && npm test   # Hardhat tests
```

---

## 8. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `'tsx' is not recognized` / `'vite' is not recognized` | Interrupted install | Re-run `npm run setup` |
| Dashboards show no data / mock values | Proxy pointing at wrong port | Ensure root `.env` `API_PROXY_TARGET=http://localhost:3011` and API is running |
| `EADDRINUSE :3011` | Another process owns the port | Change `PORT` in `server/.env` **and** root `.env` proxy targets |
| Login says invalid credentials | DB not seeded | `npm --prefix server run db:reset` |
| Prisma client error | Client not generated | `npm --prefix server run generate` |
| PDF download does nothing | API not authenticated | Sign in again; downloads send the bearer token |
| `APP_MODE=demo` in old env | Local fixtures may mask errors | Set `APP_MODE=live` in `server/.env` |
| Build chunk-size warning | Large dashboard bundles | Harmless; build still succeeds |

---

## 9. Repository layout (quick map)

```
src/                     React app — pages, dashboard components, system layer
server/                  Express/Prisma API — routes, services, lib, seeded SQLite DB
backend/                 Optional Python FastAPI + Postgres stack
ml-service/              Optional forecasting / ML service
saathi/                  Optional voice assistant
iot/                     Raspberry Pi grading agent
contracts/               Hardhat smart contracts
nginx/  mosquitto/       Docker-stack infrastructure
scripts/dev.mjs          One-command local runner
docs/  reports/  tests/  Documentation, generated reports, test harnesses
.env / server/.env       Committed configs so a fresh clone runs immediately
```

For the project report / theory, see `README.md` and `docs/ORIGINAL-README.md`.
