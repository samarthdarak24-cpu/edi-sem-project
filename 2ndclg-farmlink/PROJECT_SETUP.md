# KisanNexus Project Setup Guide

**Project**: KisanNexus — Farmer-Buyer-FPO Marketplace Platform  
**Version**: 1.0.0  
**Last Updated**: 2026-12-11

---

## 1. Technology Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Frontend | React 18 + TypeScript + Vite | Latest |
| Backend | Express.js + TypeScript | Latest |
| Database | SQLite via Prisma ORM | Latest |
| ML Service | Python FastAPI (optional) | Latest |
| AI Provider | Gemini / Aihubmix | External API |
| Object Detection | Roboflow Serverless | External API |

---

## 2. Prerequisites

- **Node.js** 18+ and npm
- **Python** 3.9+ (for ML service, optional)
- **Git**
- **SQLite** (included with Prisma)

---

## 3. Installation

```bash
# Clone the repository
git clone https://github.com/samarthdarak24-cpu/2ndclg-farmlink.git
cd 2ndclg-farmlink

# Install frontend dependencies
npm install

# Install backend dependencies
cd server && npm install && cd ..

# Install ML service dependencies (optional)
cd ml-service && pip install -r requirements.txt && cd ..
```

---

## 4. Environment Configuration

### Backend (`.env` in `server/`)

```env
# Database
DATABASE_URL="file:./dev.db"

# JWT Secret (change in production)
JWT_SECRET=your_jwt_secret_here

# API Keys (get your own — these are placeholders)
ROBOFLOW_API_KEY=your_roboflow_api_key
ROBOFLOW_MODEL_ID=onion-detection-final-tpnik/2
ROBOFLOW_CONFIDENCE=0.15
GEMINI_API_KEY=your_gemini_api_key
AIHUBMIX_API_KEY=your_aihubmix_api_key

# CORS
CORS_ORIGIN=http://localhost:5173
```

**Important**: API keys are NOT committed to the repository. You must obtain your own keys:
- **Roboflow**: https://roboflow.com (for onion detection)
- **Gemini**: https://aistudio.google.com/app/apikey (for chatbot AI)
- **Aihubmix**: https://aihubmix.com (for chatbot fallback)

### Frontend

No `.env` required — frontend calls backend at `http://localhost:3011` via Vite proxy.

---

## 5. Running the Application

### Option A: Run Both Servers (Recommended)

**Terminal 1 — Backend:**
```bash
cd server
npx tsx src/index.ts
```
Server starts at `http://localhost:3011`

**Terminal 2 — Frontend:**
```bash
$env:API_PROXY_TARGET="http://localhost:3011"; npx vite --port 5173 --host
```
Frontend starts at `http://localhost:5173`

### Option B: Build for Production

```bash
npm run build
npm run preview
```

---

## 6. Demo Accounts

| Role | Email | Password |
|------|-------|----------|
| Farmer | farmer@demo.com | password123 |
| Buyer | buyer@demo.com | password123 |
| FPO | fpo@demo.com | password123 |
| Admin | admin@demo.com | password123 |
Password login is **credential-checked**: these seeded accounts work, unknown emails or wrong passwords return 401, and login never auto-creates users or changes roles. Register a new account from the login screen if you need one.

---

## 7. Database Setup

Prisma ORM manages the SQLite database automatically. On first server start:
- Database `dev.db` is created in `server/`
- Schema is applied from `server/prisma/schema.prisma`
- Seed data is populated (demo users, orders, listings, etc.); mandi observations are seeded with the current date

To reset the database:
```bash
cd server
npx prisma migrate reset
```
### Cleaning automated-test data

The audit suites create temporary listings/orders/RFQs. Two idempotent cleanups remove them (dry-run first, then `--apply`):

```bash
cd server
node prisma/clean-audit-data.mjs            # legacy audit artifacts
node prisma/clean-connectivity-tests.mjs    # connectivity/workflow suite artifacts + stock restore
# re-run each with --apply to delete
```

Neither script touches seeded demo accounts, seed listings/orders or user-created data; both print exactly what they will delete.

---

## 8. API Documentation

See `API_DOCUMENTATION.md` for complete endpoint reference.

---

## 9. Project Structure

```
2ndclg-farmlink/
├── src/                    # Frontend (React + Vite)
│   ├── pages/              # Page components
│   ├── components/         # Reusable components
│   ├── system/             # API clients, auth, store, backend-sync
│   ├── data/               # Data files
│   └── App.tsx             # App entry point
├── server/                 # Backend (Express + TypeScript)
│   ├── src/
│   │   ├── routes/         # API route modules
│   │   ├── lib/            # Prisma, session, HTTP utils
│   │   ├── services/       # Business logic services
│   │   └── middleware/     # Auth, validation middleware
│   ├── prisma/
│   │   └── schema.prisma   # Database schema
│   └── .env                # Environment variables (NOT committed)
├── ml-service/             # Python ML service (optional)
├── public/                 # Static assets
├── reports/                # Test reports
├── package.json            # Frontend dependencies
└── README.md
```

---

## 10. Troubleshooting

| Issue | Solution |
|-------|----------|
| Frontend can't connect to backend | Ensure backend is running on :3011, check `API_PROXY_TARGET` env var |
| API returns 401 | Verify JWT token is valid and not expired |
| Chatbot returns demo mode | Set valid `GEMINI_API_KEY` in `server/.env` |
| Onion scan fails | Provide valid image URL (not localhost/example.com) |
| Database errors | Run `npx prisma migrate reset` in `server/` |

---

## 11. Test Credentials

All demo accounts use password `password123`:
- `farmer@demo.com` — Farmer role
- `buyer@demo.com` — Buyer role  
- `fpo@demo.com` — FPO role
- `admin@demo.com` — Admin role

---

## 12. Second-Audit Schema & Verification Notes (2026-12-10)

Two models were added during the second audit — after pulling these changes run:

```bash
cd server
npx prisma generate
npx prisma db push   # additive only: BuyerSubscription, SettlementBatch
```

- Stop the API server before `prisma generate` on Windows (the running server
  locks `query_engine-windows.dll.node` → EPERM), then restart it.
- `npm run dev` in `server/` (tsx watch, :3011) and `npm run dev:web` (Vite,
  :5173) is the supported local pair; the optional FastAPI ML service is not
  required for the fair-price/demand features (Express computes them).
- OTP sign-in is server-verified but delivered inline (`devCode`) because no
  SMS gateway is configured — the login UI discloses this. Password login is
  intentionally permissive in this demo deployment (see `BUG_REPORT.md` §5).
- Audit test-data cleanup (dry-run first): `node prisma/clean-audit-data.mjs`
  / `--apply`. Verification suites: `node _write-flow-audit.mjs` (re-clean
  afterwards) and `node _audit-live-sweep.mjs` (99-route browser sweep;
  results in `reports/`). Note tsx watch restarts the API on edits — don't
  run the sweep concurrently with edits or transient 502s will appear.
