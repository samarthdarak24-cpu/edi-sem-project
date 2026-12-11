# Running FarmLink — Full Stack Setup

Everything needed to run this project: the three services, the database, the
environment files, the exact commands, and the traps that actually bite on this
machine.

---

## 1. What runs

FarmLink is **three services**, not one. Two of them (web + API) are required;
Saathi (voice) is optional — the app degrades to a text assistant without it.

| # | Service | Tech | Port | Required? |
|---|---------|------|------|-----------|
| 1 | **API server** | Node + Express + Prisma (SQLite) | **3011** | Yes |
| 2 | **Web app** | Vite + React 19 + TypeScript | **5173** | Yes |
| 3 | **Saathi** (voice AI) | Python + FastAPI + Pipecat | **8001** | Optional |

```
Browser ──▶ :5173  Vite dev server
                │  proxies /api  ──▶  :3011  Express API  ──▶  SQLite (dev.db)
                │
                └──▶ :8001  Saathi voice (direct, not proxied)
```

The browser only ever calls the API on the **relative** path `/api`. In dev, Vite
proxies that to `:3011`. This matters — see [§7 Single-origin mode](#7-single-origin-mode-one-port).

---

## 2. Prerequisites

Versions this project was verified against:

| Tool | Version |
|---|---|
| Node.js | **v22.22.2** |
| npm | **10.9.7** |
| Python (Saathi only) | **3.11.8** |

Node 18+ should work. Python is only needed if you want the voice assistant.

---

## 3. Ports — read this first

**This machine has an unrelated project occupying ports 3001 and 8000.** FarmLink
is therefore configured for **3011** and **8001**.

This is the single most common source of confusion. If you start a service on the
wrong port it dies with `EADDRINUSE` while *something else* answers on that port —
so the app looks broken or silently shows mock data.

| Service | FarmLink port | Occupied by another project |
|---|---|---|
| API | **3011** | ~~3001~~ |
| Web | **5173** | — |
| Saathi | **8001** | ~~8000~~ |

The ports are wired together in three places that must agree:

| File | Setting | Value |
|---|---|---|
| `.env` (root) | `API_PROXY_TARGET` | `http://localhost:3011` |
| `.env` (root) | `VITE_SAITHI_URL` | `http://localhost:8001` |
| `server/.env` | `PORT` | `3011` |

`start-all.sh` and `stop-all.sh` read these from `.env` automatically.

---

## 4. One-time setup

### 4.1 Install dependencies

```bash
# Web app (repo root)
npm install

# API server
cd server && npm install && npx prisma generate && cd ..

# Saathi (optional — voice assistant)
cd saathi/backend
python -m venv .venv
.venv/Scripts/activate          # Windows
# source .venv/bin/activate     # macOS / Linux
pip install -r requirements.txt
cd ../..
```

> `npx prisma generate` is **required** after installing the server. Without it
> the API fails at boot with a Prisma client error.

### 4.2 Environment files

All three `.env` files already exist in this repo. You only need to touch them if
keys change.

**`.env`** (repo root) — proxy targets, read by Vite:

```ini
API_PROXY_TARGET=http://localhost:3011
VITE_API_ORIGIN=http://localhost:3011
VITE_SAITHI_URL=http://localhost:8001
```

**`server/.env`** — API server:

```ini
DATABASE_URL="file:./dev.db"
PORT=3011
NODE_ENV=development
AI_PROVIDER=aihubmix
APP_MODE=demo
AIHUBMIX_API_KEY=...      # AI insights / price prediction
GEMINI_API_KEY=...        # Saathi conversational LLM
GEMINI_MODEL=...
```

**`saathi/backend/.env`** — voice assistant:

```ini
SARVAM_API_KEY=...        # STT + TTS (required for voice)
STT_MODEL=...
FARMILINK_API_URL=http://localhost:3011/api
FARMILINK_API_KEY=...
LLM_API_KEY=...
GEMINI_API_KEY=...
GEMINI_MODEL=...
WS_ALLOWED_ORIGINS=http://localhost:5173
PIPECAT_LOG_LEVEL=...
SESSION_TIMEOUT_SECS=...
PORT=8001
```

> Leave `GEMINI_API_KEY` blank in `server/.env` to run the assistant in offline
> rule-based mode.

### 4.3 Database

SQLite, already created and seeded at `server/prisma/dev.db`. No server to install.

It ships with realistic demo data — dozens of users, ~95 produce listings, ~114
orders with payments, escrow transactions, blockchain records and notifications.
Exact counts drift as you use the app (logging in can auto-create accounts, and
the dashboards write real rows), so treat any number as a snapshot. To see the
current totals:

```bash
cd server && node _counts.mjs
```

Only needed if the DB is missing or you want to reset it:

```bash
cd server
npm run db:push      # create/sync schema
npm run db:seed      # seed demo data
npm run db:reset     # wipe and rebuild (destructive)
npm run db:studio    # browse the data in a GUI
```

---

## 5. Start everything (recommended)

From the repo root:

```bash
./start-all.sh
```

This starts all three services, waits for readiness, then **health-checks each
one** and fails loudly if something did not come up.

Expected output:

```
==> API server on :3011
==> Web app on :5173 (proxy -> :3011)
==> Saathi voice AI on :8001
==> Waiting for services.........
==> Health checks
  OK    API    http://localhost:3011/api/health
  OK    Web    http://localhost:5173/
  OK    Proxy  http://localhost:5173/api/health
  OK    Saathi http://localhost:8001/health
==> All services up.
```

Then open **http://localhost:5173**

To stop everything:

```bash
./stop-all.sh
```

Override ports if needed:

```bash
API_PORT=3011 WEB_PORT=5173 SAATHI_PORT=8001 ./start-all.sh
```

> `start-all.sh` **refuses to start** if something is already listening on the API
> or web port. That is deliberate: starting on top of a live stack used to produce
> `EADDRINUSE` failures that still looked like a success. Run `./stop-all.sh` first.

---

## 6. Start services manually

Useful when you want separate terminals and live logs.

### 6.1 API server (`:3011`)

```bash
cd server
npx tsx src/index.ts          # one-shot
npm run dev                   # watch mode (auto-restart on change)
```

Expect:

```
🔌 WebSocket server ready on /ws
🚀 KisanNexus API running on http://localhost:3011
```

### 6.2 Web app (`:5173`)

```bash
# from the repo root
API_PROXY_TARGET=http://localhost:3011 npm run dev
```

The `API_PROXY_TARGET` prefix matters — without it Vite falls back to `:3001`,
which on this machine belongs to another project, and every dashboard silently
renders mock data instead of your database.

### 6.3 Saathi voice AI (`:8001`)

**Must be run from inside `saathi/`.** `backend/main.py` uses package-relative
imports, so uvicorn must be pointed at `backend.main`, not `main`.

```bash
cd saathi
PORT=8001 \
FARMILINK_API_URL="http://localhost:3011/api" \
WS_ALLOWED_ORIGINS="http://localhost:5173" \
./backend/.venv/Scripts/python.exe -m uvicorn backend.main:app \
  --host 127.0.0.1 --port 8001
```

macOS / Linux: replace the python path with `./backend/.venv/bin/python`.

---

## 7. Single-origin mode (one port)

Sometimes you need the **UI and API on a single port** — for deployment, for a
tunnel, or to test the production bundle. The Express server can serve both.

```bash
# 1. build the frontend
npm run build

# 2. copy the bundle where the server can find it
mkdir -p server/public
cp -r dist/. server/public/

# 3. start the API — it now also serves the web app
cd server && npx tsx src/index.ts
```

Everything is then on **http://localhost:3011**:

| Path | Served by |
|---|---|
| `/` | built SPA |
| `/buyer/orders` (any deep link) | SPA fallback → `index.html` |
| `/api/*` | Express API |
| `/ws` | WebSocket |

Unknown `/api/*` paths still return a JSON 404 rather than the SPA, so a broken
endpoint never silently returns HTML.

This works because the frontend calls `/api` **relatively** — no origin is baked
into the bundle, so it follows whatever host serves it.

> The `server/public` directory is generated. It is not source code — rebuild and
> re-copy it after changing the frontend.

---

## 8. Demo accounts

All demo accounts use the password **`password123`**.

| Email | Role |
|---|---|
| `farmer@demo.com` | Farmer |
| `buyer@demo.com` | Buyer |
| `fpo@demo.com` | FPO |
| `admin@demo.com` | Admin |

Other seeded accounts exist (`farmer2@demo.com`, `buyer2@demo.com`,
`anita@farm.in`, `rajesh@freshmart.com`, …) — see `npm run db:studio`.

> **Authentication is demo-grade.** The "token" is literally the user's ID and any
> password is accepted (`server/src/middleware/auth.ts`). Do not expose this to
> real data without replacing the auth layer.

---

## 9. Verify it works

Quick health check:

```bash
curl http://localhost:3011/api/health     # {"status":"ok",...}
curl http://localhost:5173/api/health     # same, via the Vite proxy
curl http://localhost:8001/health         # {"status":"ok","service":"farmilink-saathi"}
```

A proxy check is worth doing explicitly — it proves the web app and API are
actually connected rather than the app quietly using mock data.

End-to-end checks (browser-driven — these need Google Chrome installed, and they
resolve Playwright through the shared `_harness.mjs`; they are already working on
this machine but may need adjusting elsewhere):

```bash
node _run-smoke.mjs        # landing + all 4 role dashboards render
node _verify-session.mjs   # logout / stale token / redirect-loop behaviour
node _verify-401.mjs       # dead-session recovery
node _verify-fix.mjs       # login → correct role → correct dashboard
node _sweep-features.mjs   # all 44 feature routes, every role
node _verify-prod.mjs      # the production build on :3011
```

Project test suites:

```bash
npm test              # unit / DOM smoke
npm run test:api      # API contract + flow audits
npm run test:live     # live-backend checks
npm run test:all      # everything
```

---

## 10. Troubleshooting

### `EADDRINUSE` — address already in use

Another process owns the port. Almost always a leftover instance.

```bash
./stop-all.sh
netstat -ano | grep LISTENING | grep -E ":(3011|5173|8001) "
```

If something is still there, kill it by PID:

```bash
MSYS_NO_PATHCONV=1 taskkill /F /PID <pid>
```

Note that `start-all.sh` prints `LISTENING` for whatever is on the port — which
may not be *your* process. Always trust the health-check output, not the port list.

### Everything 401s / no data anywhere

A **stale token** in the browser. The token is the user ID; if the database was
reseeded, old IDs no longer exist and every request is rejected.

Fix: hard-refresh (**Ctrl+Shift+R**). The app now detects a dead session, clears
it, and redirects to `/login` automatically. To force it, open DevTools →
Application → Local Storage and delete all of:

```
kisanexus_token   kisanexus_user   kn_token   kn_user   kn_role
```

### Dashboards show "403 — Not your section"

The signed-in account's role doesn't match the section. Log out and back in as the
right demo account. The login page's role tabs are **cosmetic** — they only change
the panel copy; your account's stored role always wins.

### Dashboards show numbers that aren't in your database

Vite is proxying `/api` to the wrong backend. Confirm the proxy:

```bash
curl http://localhost:5173/api/health
```

If that doesn't match `:3011`, restart Vite with
`API_PROXY_TARGET=http://localhost:3011 npm run dev`. This is why `:3001` matters
— it's owned by an unrelated project on this machine.

### `Cannot find module '.prisma/client'`

```bash
cd server && npx prisma generate
```

### Saathi won't start

- Run it **from inside `saathi/`**, not from the repo root.
- Point uvicorn at `backend.main:app`, not `main:app`.
- Check the venv exists: `saathi/backend/.venv`.
- Voice needs a valid `SARVAM_API_KEY`. Without it the app still works — the
  widget falls back to text mode via the API.

### Port 5174 is listening

Vite silently moves to the next free port when 5173 is taken. That means a stale
Vite is still running. `./stop-all.sh` cleans up 5174 too.

---

## 11. Deployment notes

`server/` is deployable as a single HTTP service: it serves the API, the built UI
(`server/public`), and WebSockets on one port. It honours the `PORT` environment
variable and binds `0.0.0.0`.

Two constraints worth knowing:

1. **Only one public port.** Anything needing its own port must be proxied behind
   it. Saathi is *not* part of the current deployment for this reason — and because
   its URL is baked into the bundle at build time as `localhost:8001`, which for a
   remote visitor points at their own machine. The chat widget still works in text
   mode.
2. **SQLite is a local file.** The deployed database is a copy, independent of your
   local one. Changes do not sync either way.

---

## 12. Quick reference

```bash
# Start / stop everything
./start-all.sh
./stop-all.sh

# Manual
cd server && npx tsx src/index.ts                    # API      :3011
API_PROXY_TARGET=http://localhost:3011 npm run dev   # Web      :5173
cd saathi && ./backend/.venv/Scripts/python.exe \
  -m uvicorn backend.main:app --port 8001            # Saathi   :8001

# Database
cd server && npm run db:seed | db:reset | db:studio

# Build + serve on one port
npm run build && mkdir -p server/public && cp -r dist/. server/public/

# URLs
#   App     http://localhost:5173
#   API     http://localhost:3011/api/health
#   Saathi  http://localhost:8001/health
```
