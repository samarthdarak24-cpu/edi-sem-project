# BALAJI — Complete Command Book for KisanNexus / FarmLink

Every command needed to install, run, verify, test, stop and repair this project.
Run commands from the project root unless a section says otherwise.

**Project root on this machine**

```bash
cd "C:/Users/darak/Downloads/farmer project/2ndclg-farmlink"
```

---

## 0. Prerequisites and version checks

```bash
node --version       # v22.23.4 here (Node 20+ required)
npm --version        # 10.9.9 here
python --version     # 3.13.14 here (system Python; see ML section)
docker --version     # only needed for the optional Docker stack
git --version
```

Nothing else is required for the main dashboard stack: no API keys, no database
server, no Docker. A seeded SQLite database and both `.env` files are committed.

---

## 1. FASTEST START — the three commands that run the app

```bash
npm run setup        # npm install + server npm install + prisma generate
npm run dev:all      # API :3011 + web :5173 in one process group (Ctrl+C = stop both)
```

Open **http://localhost:5173**

If you only want one piece:

```bash
npm run dev:api      # Express API only, :3011
npm run dev:web      # Vite only, :5173 (expects API on :3011)
```

`npm start` is an alias of `npm run dev:all`.

### Demo logins (password for all: `password123`)

| Role | Email |
|---|---|
| Farmer | `farmer@demo.com` |
| Farmer 2 | `farmer2@demo.com` |
| Buyer | `buyer@demo.com` |
| Buyer 2 | `buyer2@demo.com` |
| FPO | `fpo@demo.com` |
| Admin | `admin@demo.com` |

If install was interrupted and you see `'tsx' is not recognized` or
`'vite' is not recognized`, simply run `npm run setup` again.

---

## 2. Ports

| Service | Port | URL / notes |
|---|---|---|
| Vite web app | 5173 | http://localhost:5173 |
| Express API | 3011 | http://localhost:3011/api/health |
| WebSocket | 3011 | `/ws` on the API server |
| ML service (local uvicorn) | 8080 | http://localhost:8080/health |
| Saathi voice (optional) | 8001 | http://localhost:8001/health |
| Nginx (optional Docker stack) | 8080 | http://localhost:8080 |
| MQTT / MinIO (Docker) | 1883 / 9000, 9001 | optional stack only |

Port conflict rule: if 3011 is taken, change `PORT` in `server/.env` **and**
`API_PROXY_TARGET` + `VITE_API_ORIGIN` in the root `.env` to the same value.

---

## 3. Every root npm command

```bash
npm run setup          # install root + server deps, generate Prisma client
npm run dev            # Vite only (same as dev:web)
npm run dev:api        # Express API only, :3011
npm run dev:web        # Vite only, :5173
npm run dev:all        # API + web together (recommended)
npm start              # alias for dev:all

npm run build          # tsc -b --noEmit + vite build -> dist/
npm run typecheck      # TypeScript check only
npm run lint           # oxlint

npm test               # seed/store/DOM smoke checks
npm run test:api       # contract + coverage + e2e API checks
npm run test:live      # live dashboard data checks (API must be running)
npm run test:all       # test + test:live + test:api
npm run test:checkall          # unit + browser coverage
npm run test:checkall:unit     # unit only
npm run test:checkall:browser  # browser only
npm run test:api-surface       # API surface audit

npm run preview        # serve the production build from dist/
```

Most test scripts expect the API on :3011. Start `npm run dev:all` in a second
terminal before running `test:api`, `test:live` or `test:all`.

---

## 4. Every server (API) command

```bash
npm --prefix server run dev        # tsx watch src/index.ts  (same as dev:api)
npm --prefix server run build      # tsc -> dist/
npm --prefix server start          # node dist/index.js (after build)

npm --prefix server run generate   # prisma generate
npm --prefix server run db:migrate # prisma migrate dev
npm --prefix server run db:push    # prisma db push (sync schema to dev.db)
npm --prefix server run db:seed    # seed.ts + seed-extend.mjs (idempotent demo data)
npm --prefix server run db:reset   # DESTRUCTIVE: wipe + reseed dev.db
npm --prefix server run db:studio  # Prisma Studio (browser DB editor)
```

Database file: `server/prisma/dev.db` (committed, already seeded).
`server/.env` currently sets `PORT=3011`, `DATABASE_URL="file:./dev.db"`,
`APP_MODE=demo`. For live backend data instead of local fixtures, set
`APP_MODE=live` in `server/.env` and restart the API.

---

## 5. ML service (fair price + 4-week forecast)

The browser calls nginx-style URLs `/ml/price/fair` and `/ml/ml/forecast`.
Vite strips the `/ml/` prefix before forwarding to uvicorn on :8080—the same
rewrite nginx performs in Docker. Do not change those URLs in the UI.

### Start it (Python 3.12 has the dependencies on this machine)

```bash
# Windows Git Bash / generic:
cd "C:/Users/darak/Downloads/farmer project/2ndclg-farmlink/ml-service"
"/c/Users/darak/AppData/Local/Programs/Python/Python312/python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8080
```

On a fresh machine instead:

```bash
cd ml-service
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8001   # Docker port
# or --port 8080 if you want Vite's default ML_PROXY_TARGET to reach it
```

Optional proxy override (root `.env` or shell):

```bash
ML_PROXY_TARGET=http://localhost:8080 npm run dev:web
```

### Check the ML service

```bash
curl http://localhost:8080/health
curl -X POST http://localhost:8080/price/fair \
  -H 'Content-Type: application/json' \
  -d '{"crop":"Pomegranate","grade":"B","mandi":6200}'

curl -X POST http://localhost:8080/ml/forecast \
  -H 'Content-Type: application/json' \
  -d '{"crop":"Pomegranate","market":"Pune","weeks":4,"mandi":6200}'
```

### Check the same calls through the Vite proxy (what the browser uses)

```bash
curl -X POST http://localhost:5173/ml/price/fair \
  -H 'Content-Type: application/json' \
  -d '{"crop":"Pomegranate","grade":"B","mandi":6200}'

curl -X POST http://localhost:5173/ml/ml/forecast \
  -H 'Content-Type: application/json' \
  -d '{"crop":"Pomegranate","market":"Pune","weeks":4,"mandi":6200}'
```

Both must return HTTP 200. Pomegranate, Soybean, Cotton and Grapes are not in
the shipped weekly dataset, so their forecast is a clearly-labelled
`RULE` projection from the live mandi rate (flat band ±7%).

### ML tests and evaluation

```bash
cd ml-service
python -m pytest -q                                   # full suite
python -m pytest -q tests/test_ml.py tests/test_health.py -k "forecast or fair or health"
python evaluate.py --module all                       # writes reports/metrics/*.json
python evaluate.py --module forecast                  # one module
python training/train_forecast.py                     # retrain XGBoost
python training/train_lstm.py                         # retrain LSTM
python training/train_pricing.py                      # retrain pricing GBR
python training/build_dataset.py                      # rebuild weekly dataset
python training/fairness_audit.py                     # fairness metrics
```

---

## 6. Saathi voice assistant (optional)

```bash
cd saathi/backend
python -m pip install -r requirements.txt

# From the saathi/ directory (important: uvicorn needs backend.main):
cd ..
PORT=8001 \
FARMILINK_API_URL=http://localhost:3011/api \
WS_ALLOWED_ORIGINS=http://localhost:5173 \
./backend/.venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8001

curl http://localhost:8001/health
```

If the widget is not used, skip this service. The chat widget still works as a
text assistant through the Express API.

**Windows Application Control note:** this machine blocks the compiled
`pipecat_resampler` and `sentencex` extensions. Two small pure-Python shims
(`saathi/pipecat_resampler.py` and `saathi/sentencex.py`) let Saathi boot.
They only take effect when uvicorn is launched from the `saathi/` directory as
shown above; the installed C extensions are used everywhere else.

---

## 7. Optional Docker / FastAPI / PostgreSQL research stack

This is a **separate** environment behind nginx on :8080. It is not needed for
the dashboards. Do not run it just to view the site.

```bash
# Add the Docker variables from .env.example to the existing .env —
# DO NOT overwrite .env, or the local Express stack will stop working.
# Required: POSTGRES_PASSWORD, JWT_SECRET, FIELD_ENCRYPTION_KEY

docker compose up --build -d       # or: make up
docker compose ps
docker compose logs -f ml-service
docker compose down                # or: make down

python scripts/seed_demo_data.py    # or: make seed
docker compose exec -T backend python -m app.init_db
```

Verify Docker stack:

```bash
curl http://localhost:8080/health
curl http://localhost:8080/api/docs
```

Makefile shortcuts:

```bash
make up      # docker compose up --build -d
make down    # docker compose down
make test    # pytest inside backend + ml-service containers
make eval    # python evaluate.py --module all inside ml-service
make seed    # python scripts/seed_demo_data.py
make lint    # compileall backend ml-service scripts + npm run lint
```

Generate secrets for the Docker stack:

```bash
python -c "import secrets,base64;print(secrets.token_urlsafe(48));print(base64.b64encode(secrets.token_bytes(32)).decode())"
```

Optional extras:

```bash
docker compose --profile kafka up      # Redpanda on 9092
cd contracts && npm install && npm test # Hardhat contract tests
bash scripts/backup_restore.sh backup  # Postgres backup (needs Docker stack)
bash scripts/backup_restore.sh restore reports/backups/<dump-file>
```

---

## 8. Full verification checklist (copy/paste)

```bash
# 1. API health
curl http://localhost:3011/api/health

# 2. Login returns a token
curl -X POST http://localhost:3011/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"farmer@demo.com","password":"password123"}'

# 3. Weather (free, no key)
curl "http://localhost:3011/api/weather?city=Pune"

# 4. Web app + API through the Vite proxy
curl -o /dev/null -w '%{http_code}\n' http://localhost:5173/
curl http://localhost:5173/api/health

# 5. Fair price + forecast through the ML proxy (no 404 allowed)
curl -X POST http://localhost:5173/ml/price/fair \
  -H 'Content-Type: application/json' \
  -d '{"crop":"Tomato","grade":"B","mandi":2800}'
curl -X POST http://localhost:5173/ml/ml/forecast \
  -H 'Content-Type: application/json' \
  -d '{"crop":"Tomato","market":"Pune","weeks":4,"mandi":2800}'

# 6. Build
npm run build
```

In the browser, sign in as each role and confirm: farmer dashboard shows live
weather/AI/mandi, buyer quality certificates and escrow payments, FPO dashboards
are populated, and the Add Produce modal shows **Fair price** with a 4-week
forecast and no "Price service unavailable" message.

---

## 9. Stop everything

```bash
# If started with npm run dev:all: press Ctrl+C in that terminal

# If started with ./start-all.sh:
./stop-all.sh

# Manual port kill on Windows (Git Bash):
netstat -ano | grep LISTENING | grep -E ':3011|:5173|:8080|:8001'
taskkill /F /PID <pid>
```

All-in-one alternate launcher/stopper (starts API + Vite + Saathi and
health-checks them):

```bash
./start-all.sh
./stop-all.sh
```

---

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| `'tsx'/'vite' is not recognized` | `npm run setup` again (install was interrupted) |
| Dashboards empty or mock values | Check root `.env` points to `:3011`; start API; set `APP_MODE=live` in `server/.env` |
| `EADDRINUSE :3011` | Change `PORT` in `server/.env` and both proxy targets in root `.env` |
| Login rejected | `npm --prefix server run db:reset` |
| Prisma client error | `npm --prefix server run generate` |
| PDF download does nothing | Sign in again (downloads send the bearer token) |
| `forecast HTTP 404` | Run the **full** ML app (`app.main:app`) on :8080, not `app.pricing:router`; Vite must have the `/ml` rewrite in `vite.config.ts` |
| `forecast HTTP 500` on known crops | Saved XGBoost artifact incompatible with installed version; the service now falls back to rule forecast—restart uvicorn after editing `forecast.py` |
| Quality router missing | torch/torchvision unavailable; service logs `Quality router disabled` and other routes keep working |
| Saathi fails with `DLL load failed ... _resampler` / `sentencex` | Windows policy blocks compiled extensions; start uvicorn from the `saathi/` directory so the two pure-Python shims are used |
| Build chunk-size warning | Harmless; build still succeeds |

Current known issues on this machine (not caused by the run commands):

- `npm run typecheck` reports `src/pages/NewRoutes.tsx(207,63): TS2345` — pre-existing.
- The full ML pytest suite has 10 failures from a Windows Application Control block on `torch_python.dll`; health/fair/forecast tests pass.
- `python --version` is 3.13, but the ML dependencies are installed under Python 3.12 at
  `C:/Users/darak/AppData/Local/Programs/Python/Python312/python.exe`. Use that path for ML commands.

---

## 11. Configuration and secrets

- Root `.env`: `API_PROXY_TARGET`, `VITE_API_ORIGIN`, `VITE_SAATHI_URL`, optional `ML_PROXY_TARGET`.
  Never set `VITE_API_BASE` locally — it bypasses the proxy and splits login from dashboards.
- `server/.env`: `PORT`, `DATABASE_URL`, `APP_MODE`, optional `GEMINI_API_KEY`,
  `AIHUBMIX_API_KEY`, `ROBOFLOW_API_KEY`. Without keys, AI falls back to labelled local logic.
- `.env.example` is the template with every Docker-stack variable.
- **The committed `server/.env` contains real-looking API keys. Never paste them into
  documentation, chat, screenshots or a public repository. Rotate them before deploying.**

---

## 12. Project map

```text
src/                 React 19 + Vite UI (pages, dashboards, system layer)
server/              Express/Prisma API, seeded SQLite dev.db
backend/             Optional FastAPI + PostgreSQL research API
ml-service/          Forecast, fair price, chatbot, advisory, quality, fraud
saathi/backend/      Optional voice assistant (Pipecat + Sarvam/Gemini)
iot/                 Raspberry Pi grading agent
contracts/           Hardhat smart contracts
nginx/ mosquitto/    Docker-stack infrastructure
scripts/dev.mjs      One-command local runner (npm run dev:all)
scripts/             seed, eval, backup, checklist utilities
docs/ reports/ tests/ documentation, generated metrics, test harnesses
```

For theory and report fixes see `README.md`, `RUNBOOK.md`, `RUN.md` and
`docs/ORIGINAL-README.md`.
