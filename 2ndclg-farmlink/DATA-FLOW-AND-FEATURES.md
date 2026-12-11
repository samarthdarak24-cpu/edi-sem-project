# KisanNexus — Data Seeding, Backend Connectivity & Feature Reference

> **What this document answers**
> - How data is seeded into every feature of the Farmer, FPO and Buyer dashboards.
> - How the frontend is connected to the backend and why the dashboards are live.
> - Which backend route, service and database table power each screen.
> - Which numbers are real observations, which are seeded demo rows, and which are honestly labelled simulated/sandbox.
>
> Last verified: 2026-12-09 against the running local stack.

---

## 1. Data honesty statement (read this first)

The UI does **not** invent values at render time. Every displayed number comes from one of three explicitly identified sources:

| Source | Meaning | Where you see it |
|---|---|---|
| **Live backend rows** | Prisma/SQLite rows created by seed scripts or by user actions, served over REST | Orders, listings, payments, escrow, notifications, requirements, quality scans, shipments, blockchain records |
| **Deterministic derivation** | A real algorithm computed from stored rows (demand from `OrderItem`, price from `MarketPrice`, route distance from coordinates, match score from listings) | AI Insights, Live Mandi change/demand, route optimization, supplier matching |
| **Declared simulation / sandbox** | Data that is not a real-world observation and is labelled as such in the UI | `SIMULATED` mandi history in the ML service, `RAZORPAY_MOCK` escrow, synthetic-image quality training, SIMULATED tracking mode |

The demo database is **seeded fixture data**. It is deterministic and repeatable, not fetched from a live government API. When a real external integration is configured (`GEMINI_API_KEY`, `AIHUBMIX_API_KEY`, `ROBOFLOW_API_KEY`, Open-Meteo), the app uses it; otherwise it falls back to deterministic local logic and says so.

---

## 2. Architecture at a glance

```text
Browser (React 19 + Vite, SPA)
  │
  ├── /api/*  ──Vite proxy──▶ Express + Prisma :3011 ──▶ SQLite server/prisma/dev.db
  ├── /ws     ──Vite proxy──▶ Express WebSocketServer (push events)
  ├── /ml/*   ──Vite proxy──▶ FastAPI ML service :8080 (price, forecast, chat, advisory, fraud)
  └── external images/fonts, Open-Meteo via backend

Express backend
  ├── routes/         HTTP endpoints, auth/RBAC, validation (Zod)
  ├── services/       escrow, blockchain hash-chain, matching, routing, quality vision, weather, AI
  └── Prisma ORM      single system of record (37 models)

Frontend state
  ├── http.ts / api-client.ts   typed REST clients (Bearer token)
  ├── backend-sync.ts           REST → in-memory store projection
  ├── store.ts                  Dexie/IndexedDB cache + in-memory `db`
  └── realtime.ts               WebSocket client → syncNow() on server events
```

### 2.1 Ports and process roles

| Process | Port | Role |
|---|---|---|
| Vite dev server | 5173 | Serves SPA, proxies `/api`, `/ws`, `/ml` |
| Express API | 3011 | System of record, auth, WebSocket |
| FastAPI ML service | 8080 (local) / 8001 (Docker) | Forecast, fair price, chatbot, fraud |
| Saathi voice | 8001 | Optional Pipecat voice assistant |
| Nginx | 8080 | Only in the optional Docker stack |

### 2.2 Configuration that controls connectivity

Root `.env`:
```ini
API_PROXY_TARGET=http://localhost:3011
VITE_API_ORIGIN=http://localhost:3011
VITE_SAATHI_URL=http://localhost:8001
ML_PROXY_TARGET=http://localhost:8080   # optional override
```

`server/.env`:
```ini
DATABASE_URL="file:./dev.db"
PORT=3011
APP_MODE=demo|live
JWT_SECRET=...
GEMINI_API_KEY=...       # optional
AIHUBMIX_API_KEY=...     # optional
ROBOFLOW_API_KEY=...     # optional
```

`vite.config.ts` proxies:
- `/api` → `API_PROXY_TARGET`
- `/ws` → same host, WebSocket enabled
- `/ml` → `ML_PROXY_TARGET`, with rewrite `/ml/... → /...` so `/ml/ml/forecast` reaches FastAPI `/ml/forecast`.

---

## 3. How data is seeded

### 3.1 Seed entrypoints

```bash
npm run setup                 # npm install + server install + prisma generate
npm --prefix server run db:seed
# expands to:
#   tsx prisma/seed.ts
#   node prisma/seed-extend.mjs
npm --prefix server run db:reset   # destructive: migrate reset --force, then reseed
```

- `server/prisma/seed.ts` — **full rebuild**. `deleteMany()` on every table, then creates the canonical demo dataset.
- `server/prisma/seed-extend.mjs` — **additive and idempotent**. Upserts extra farmers, farms, plots, listings and buyers by natural keys. Re-running it is a no-op.
- `server/repair-demo-data.mjs` — **one-off data repair** added after the audit. Idempotent; fixes zero shipment distances, missing route stops, missing prior mandi observations, and seeds one demo order in each lifecycle state.
- `server/seed-all-accounts.mjs` — **per-account completion**. Every seeded Buyer gets at least 2 orders, 2 payments, escrow rows, shipments and 2 requirements/proposals; every FPO gets at least 2 aggregation batches for its member farmers. This prevents secondary demo logins (`krishna@…`, `vikram@…`, `deepa@…`, `rajesh@gmail.com`) from opening empty dashboards.

### 3.2 Current seeded row counts (verified in dev.db)

| Model | Rows | Feeds |
|---|---:|---|
| User | 37 | Login, profile, role dashboards |
| FarmerProfile | 23 | Farmer/FPO farmer lists, profile cards |
| Farm / FarmPlot | 17 / 36 | My Farm, plot analytics |
| Crop | 17 | Crop dropdowns, produce, mandi, orders |
| ProduceListing | 66 | Marketplace, Produce, FPO inventory |
| Market / MarketPrice | 5 / 30 | Live Mandi, price prediction, fair price |
| Buyer | 9 | Buyer profile, orders, suppliers |
| Order / OrderItem / OrderTimeline | 90 / 99 / 296 | Orders, AI demand, payments, traceability |
| Payment | 41 | Payments, receipts, escrow |
| QualityScan / QualityResult / QualityCertificate | 46 / 46 / 16 | Quality Verify, FPO/Buyer Quality, certificates |
| AIInsight / DemandForecast / PricePrediction | 3 / 5 / 4 | AI Insights panels |
| Notification | 392 | Notification centre, bell badge |
| FarmTask / Message | 4 / 3 | Farm tasks, assistant history |
| EscrowTransaction | 38 | Escrow page, funds held/released |
| BlockchainRecord | 348 | Blockchain verify, hash chain |
| TraceabilityBatch / TraceabilityEvent | 23 / 44 | Traceability, batch certificates |
| Dispute | 2 | Escrow disputes |
| Requirement / RequirementMatch | 60 / 213 | Buyer Requirements, matching |
| ProcurementProposal / ProcurementAllocation | 44 / 87 | Supplier bids, allocations |
| Vehicle / Shipment / Route / RouteStop | 6 / 19 / 33 / 38 | Smart Logistics, route optimization |
| Fleet totals | — | 19 shipments, all with non-zero distance after repair |

### 3.3 What `seed.ts` creates, in order

1. **Users and profiles** — 6 farmers, 6 FPO users, 6 buyers, 2 admins (plus alternate-login twins), each with a bcrypt password `password123`.
2. **Crops** — Tomato, Onion, Wheat, Pomegranate, Potato, Soybean, Cotton, Grapes, Banana, with verified image URLs.
3. **Farms and plots** — plot C Bhagwa pomegranate, tomato plots, wheat plots; used by My Farm and FPO farmer panels.
4. **Markets and mandi prices** — Pune, Nashik, Mumbai, Ahmednagar, Solapur APMC with modal/min/max prices per crop. The repair script adds one prior observation per crop/market so day-on-day change and demand are derived from stored rows.
5. **Buyers** — FreshMart Foods (`buyer@demo.com`), AgroTrade India, GreenBasket, FreshRoots Retail, Star Agrofoods.
6. **Produce listings** — farmer and FPO listings with grade, quantity, expected price, location and images.
7. **Orders** — multiple states: PENDING_PAYMENT, CONFIRMED (displayed as **Accepted**), PREPARING, READY_FOR_DISPATCH, SHIPPED, IN_TRANSIT, DELIVERED, COMPLETED, CANCELLED. Order items, timelines and payments are created with them.
8. **Escrow transactions** — HELD / RELEASED records with gateway reference `RAZORPAY_MOCK` or `UPI · AUD-…`, held/verified/released timestamps.
9. **Blockchain records** — SHA-256 hash chain where each record stores `previousHash`; `verifyChain()` recomputes and detects tampering.
10. **Quality scans** — ResNet/OpenCV results, grades A/A+/B, `QualityResult` rows, and 16 issued certificates (`QualityCertificate`).
11. **Traceability batches/events** — batch codes `KNX-…`, `FPO-…`, `TB-E2E-…` with events and blockchain hashes.
12. **Disputes, notifications, farm tasks, AI insights, demand forecasts, price predictions, chat messages**.
13. **`seed-extend.mjs`** — tops up to 20 farmers / 8 buyers with farms, plots and listings.

All seed data is deterministic. IDs are cuid strings; natural keys (email, batch code, farmer code) make extension idempotent.

---

## 4. Connectivity layer — why dashboards show live data

### 4.1 Authentication

`POST /api/auth/login` returns `{ token, user }`. The token is stored in `localStorage` under `kisanexus_token` and `kn_token`; the user is stored under `kisanexus_user`.

- `src/system/http.ts` reads the token on **every request** (not memoised), adds `Authorization: Bearer <token>`, and calls `handleUnauthorized()` on 401.
- `src/system/api-client.ts` provides a second wrapper for downloads and legacy callers, using `VITE_API_BASE || '/api'`.
- Backend `authMiddleware` validates JWT; `requireRole()` enforces FARMER / FPO / BUYER / ADMIN scope.

### 4.2 REST → store bridge

`src/system/backend-sync.ts` is the critical bridge. The dashboards render from an in-memory `db` (mirrored to IndexedDB by `store.ts`). `syncFromBackend()` fetches the backend and projects responses onto the UI shapes:

```text
/auth/me → current user + role
/farmer/profile, /farmer/farms          (Farmer)
/fpo/profile, /fpo/farmers, /fpo/inventory, /fpo/aggregation  (FPO)
/buyer/profile                          (Buyer)
/crops, /marketplace?limit=200, /orders?limit=200
/payments?limit=200, /escrow/list
/notifications, /quality/scans, /mandi/prices?limit=200
/traceability, requirements (role-specific path), /logistics/shipments
```

It normalises 20 backend order states into 8 UI display states and reconciles buyer user IDs to buyer row IDs. It never throws: a failed fetch leaves the last known data in place.

`syncOnce()` runs on dashboard entry (lazy-loaded by `<BackendSync />` in `App.tsx`). `syncNow()` forces a refresh after mutations and WebSocket events.

### 4.3 Real-time push and fallback polling

- Backend `server/src/lib/websocket.ts` runs `WebSocketServer` on `/ws`. Events: `NEW_ORDER`, `ORDER_STATUS_UPDATE`, `PAYMENT_RECEIVED`, `QUALITY_COMPLETE`, `PRICE_ALERT`, `SHIPMENT_STATUS_UPDATE`, `BID_CREATED`, `NOTIFICATION`.
- Emitters are in `index.ts` (order status, escrow payment), `routes/gaps.ts` (farmer/FPO order transitions, payment processing), `routes/logistics.ts` (shipment status), `services/escrow.service.ts` (funds held/released).
- Frontend `src/system/realtime.ts` connects with `userId` + `role`, reconnects with exponential backoff (max 30 s), and calls `syncNow()` on any non-handshake frame.
- `DashboardLayout.tsx` opens the socket and also runs a **60-second safety-net poll** while the tab is visible.
- Additional focused polls: weather every **10 minutes** (`FarmerHeader.tsx`, `LiveFarmerDashboard.tsx`), FPO dashboard every **10 minutes**, notifications every **30 seconds**.

### 4.4 Mutation path

User action → `http.ts` POST/PATCH/PUT → Express route → Prisma write → backend emits WS event (where implemented) → frontend `syncNow()` → store updated → React re-render.

Examples: placing an order, accepting an order, publishing produce, holding/releasing escrow, adding a traceability event, creating a requirement, accepting a proposal, advancing a shipment, generating a quality certificate.

---

## 5. Backend services (what actually computes the numbers)

| Service | File | What it does |
|---|---|---|
| Matching | `server/src/services/matching.service.ts` | Scores listings against buyer requirements: quantity coverage, grade, price within band, road distance (haversine × 1.28), delivery deadline, real reliability from order history. Greedy multi-supplier allocation. |
| Route optimization | `server/src/services/route.service.ts` | Capacity-aware nearest-neighbour + 2-opt. Enforces pickup-before-delivery, perishability priority, dwell time, speed by vehicle type, fuel cost. `planShipmentRoute()` uses effective capacity `max(vehicle, load)` so an oversized demo load still gets a real route plus a warning. |
| Escrow | `server/src/services/escrow.service.ts` | Hold → verify delivery → release / refund / dispute. Records gateway reference and audit log; emits payment WS events. Sandbox provider is `RAZORPAY_MOCK` when no gateway is configured. |
| Blockchain | `server/src/services/blockchain.service.ts` | SHA-256 hash chain: `hash = sha256(previousHash + data + timestamp)`. `verifyChain()` recomputes every block and reports the first broken link. Traceability events are anchored here. |
| Quality vision | `server/src/services/quality-vision.ts` | Runs the Python Roboflow YOLO + OpenCV engine on the uploaded image, persists every detection. Generic crops use OpenCV heuristics; onion uses the trained detector. |
| Weather | `server/src/services/weather.service.ts` | Open-Meteo (no key), 5-minute cache, `?refresh=1` bypass. |
| AI provider | `server/src/services/ai.service.ts`, `gemini.ts` | Optional live Gemini/aihubmix completions with model rotation and circuit breaker. On failure returns `FALLBACK_NOTICE` and callers use deterministic local logic — never an invented value. |
| ML service | `ml-service/app/*.py` | `/price/fair` rule + GBR + SHAP, `/ml/forecast` XGBoost/LSTM/rule fallback, `/chat`, `/advisory`, `/fraud`, `/quality`. |

---

## 6. Feature-by-feature connectivity

Legend: **REST** = backend endpoint · **DB** = Prisma tables · **Live** = refresh mechanism · **Provenance** = where the value comes from.

### 6.1 Farmer dashboard

| Feature / screen | Frontend | REST / service | DB tables | Live behaviour | Provenance |
|---|---|---|---|---|---|
| Dashboard | `LiveFarmerDashboard.tsx` | `/api/dashboard`, `/api/weather`, `/api/ai/price`, `/api/mandi/prices` | Order, ProduceListing, Payment, MarketPrice | WS sync + 60 s poll + 10 min weather | Real backend rows + Open-Meteo |
| My Farm | `DashboardPages.tsx` → `httpFarmer.getFarms()` | `/api/farmer/farms` | Farm, FarmPlot | sync on entry | Seeded farm/plot rows |
| My Produce / Add Produce | `ProducePage.tsx` | `/api/farmer/produce`, `/api/produce`, `/api/ai/price` | ProduceListing, Crop, MarketPrice | sync on entry + refresh button | Seeded listings; fair price from live mandi + stored outlook |
| Orders | `DashboardPages.tsx`, `httpFarmer.getOrders()` | `/api/farmer/orders`, `/api/farmer/orders/:id/accept|reject|ship` | Order, OrderItem, OrderTimeline, ProduceListing | WS `ORDER_STATUS_UPDATE` + poll | Real seeded order states incl. Accepted/Preparing/Ready/In Transit/Delivered/Cancelled |
| Smart Logistics | `FarmerLogisticsPage.tsx`, `logistics-service.ts` | `/api/logistics/dashboard|shipments|shipments/:id/optimize` | Shipment, Route, RouteStop, Vehicle | WS `SHIPMENT_STATUS_UPDATE` + poll | Coordinate-derived distances; real solver output; tracking mode declared SIMULATED |
| AI Intelligence | `FarmerAIIntelligencePage.tsx`, `ai-intelligence-service.ts` | `/api/ai/demand`, `/api/ai/price`, `/api/ai/insights`, `/quality/analyze` | OrderItem, MarketPrice, PricePrediction, AIInsight, QualityScan | On demand via Analyze/Predict buttons | Demand from 90-day order volume; price from mandi + stored outlook; quality from uploaded pixels |
| AI Insights | `DashboardPages.tsx` AIInsightsPage | `/api/ai/demand`, `/api/ai/price` | OrderItem, MarketPrice | Crop chip change triggers reload | Deterministic derivation with sample counts shown |
| Demand Forecast | `DemandForecastPage` | `/api/ai/demand/history` | DemandForecast, OrderItem | Reload on crop change | Real order history + seeded seasonal outlook |
| Price Prediction | Price page | `/api/ai/price/history`, `/api/ai/price` | MarketPrice, PricePrediction | Reload on crop/market change | Recorded mandi closes + dashed projection |
| Quality Verify | `CropQualityPage.tsx` | `/api/quality/analyze`, `/api/quality/scans`, `/api/quality/:scanId/certificate.pdf` | QualityScan, QualityResult, QualityCertificate, QualityDetection | Load on entry; auto-select latest scan | Real vision engine on uploaded image; certificate PDF from stored scan |
| Traceability | `DashboardPages.tsx` / `httpTrace` | `/api/traceability`, `/api/traceability/:batchCode` | TraceabilityBatch, TraceabilityEvent, BlockchainRecord | sync on entry | Seeded batches + real hash chain |
| Payments | `PaymentsPage.tsx`, `httpPayments` | `/api/payments`, `/api/payments/:id/receipt.pdf` | Payment, Order, EscrowTransaction | WS payment events + poll | Real seeded payments; modal shows real fields |
| Live Mandi | `LiveMandiPage.tsx` (`/admin/mandi` route, sidebar link) | `/api/mandi/prices`, `/mandi/commodities`, `/mandi/states` | MarketPrice, Market, Crop | Refresh button + sync | Change/demand computed from stored prior observation |
| Government Schemes | `httpSchemes` | `/api/schemes` | Scheme-like seeded rows | Reload on filter | Seeded scheme data |
| Settings / Assistant / Blockchain Verify | `DashboardPages.tsx`, `httpBlockchain` | `/api/auth/me`, `/api/assistant/:userId/chat`, `/api/blockchain/verify` | User, Message, BlockchainRecord | On demand | Real auth + hash verification |

### 6.2 FPO dashboard

| Feature / screen | Frontend | REST / service | DB tables | Live behaviour | Provenance |
|---|---|---|---|---|---|
| FPO Dashboard | `FpoDashboard.tsx` | `/api/fpo/profile`, `/api/fpo/inventory`, `/api/fpo/analytics/summary` | FarmerProfile, ProduceListing, Order | 10 min poll + WS | Real backend rows |
| Marketplace | `FpoMarketplace.tsx` | `/api/marketplace/listings`, `/api/fpo/listings` | ProduceListing | sync on entry | Seeded FPO/farmer listings |
| Farmers | `FpoFarmers.tsx`, `httpFpo.getFarmers()` | `/api/fpo/farmers` | FarmerProfile, Farm | sync on entry | Seeded members from `seed-extend.mjs` |
| Produce | `FpoProduce.tsx` | `/api/fpo/listings`, `/api/farmer/produce` | ProduceListing | sync on entry | Seeded rows |
| Inventory | `FpoInventory.tsx` | `/api/fpo/inventory` | ProduceListing | sync on entry | Aggregated real listing quantities |
| Stock Hub / Aggregated Lots | `NewRoutes.tsx` `FpoLotsPage` | `/api/fpo/aggregation`, `/api/fpo/aggregation/:id/items` | Aggregation batch + items | sync on entry | Mixed units normalised to kg; supplier counted. Empty seeded batches shown honestly |
| Orders | `FpoOrders.tsx` | `/api/fpo/orders`, `/accept|reject|ship` | Order, OrderItem | WS order events + poll | Real order states |
| Quality | `FpoQuality.tsx` | `/api/quality/scans`, `/api/quality/analyze` | QualityScan, QualityResult | sync on entry | Real vision results; no simulated grades |
| Certificates | `FpoQuality.tsx` | `/api/quality/certificates/:certNumber/pdf` | QualityCertificate | Download on click | Issued certificate rows |
| Payments / Settlements | `FpoPayments.tsx` | `/api/fpo/payments`, `/api/fpo/settlements` | Payment, Order | WS payment events | Real payment states |
| Logistics | `FpoDashboard`/logistics pages | `/api/logistics/*` | Shipment, Route, Vehicle | WS shipment events | Real solver output |
| AI Insights | `FpoAiInsights.tsx` | `/api/ai/demand`, `/api/ai/price`, `/api/fpo/analytics/summary` | OrderItem, MarketPrice | On demand | Derived from real rows |
| Blockchain | `httpBlockchain` | `/api/blockchain/verify`, `/records` | BlockchainRecord | On demand | Hash chain verification |
| Requirements / quotes | `httpFpo.submitQuote()` | `/api/fpo/requirements/:id/quote` | Requirement, RequirementMatch, ProcurementProposal | WS bid events | Real matching scores |
| Reports / Assistant / Settings | `NewRoutes.tsx`, `DashboardPages.tsx` | `/api/fpo/analytics/summary`, `/api/fpo/settlements`, `/api/assistant/:userId/chat`, `/api/auth/me` | Order, Payment, FarmerProfile, Message | On demand | Real aggregation and settlement rows |

### 6.3 Buyer dashboard

| Feature / screen | Frontend | REST / service | DB tables | Live behaviour | Provenance |
|---|---|---|---|---|---|
| Dashboard | `BuyerDashboard.tsx` | `/api/dashboard`, `/api/buyer/analytics/summary` | Order, Payment, Requirement | WS + poll | Real rows |
| Marketplace | `BuyerMarketplace.tsx`, `httpBuyer` | `/api/buyer/marketplace`, `/api/marketplace/:id` | ProduceListing, FarmerProfile | sync on entry | Seeded listings |
| Requirements | `BuyerRequirements.tsx`, `httpRequirements` | `/api/buyer/requirements`, `/match`, `/proposals` | Requirement, RequirementMatch, ProcurementProposal | WS bid events + reload | Real scoring from matching.service |
| Orders | `BuyerOrders.tsx` | `/api/buyer/orders`, `/orders/:id/pay`, `/confirm-delivery` | Order, Payment, EscrowTransaction | WS order/payment events | Real order states |
| Quality | `BuyerQuality.tsx`, `buyerLive.ts` | `/api/quality/scans`, `/api/quality/:scanId` | QualityScan, QualityResult | sync on entry | Real scans; stale blob URLs filtered |
| Payments | `BuyerPayments.tsx` | `/api/buyer/payments`, `/api/payments/:id/receipt.pdf` | Payment | WS payment events | Real payments, escrow state |
| Suppliers | `BuyerSuppliers.tsx` | `/api/buyer/suppliers` | FarmerProfile, Fpo, Order | sync on entry | Reliability derived from order history |
| Traceability | `BuyerTraceability.tsx` | `/api/traceability/:batchCode` | TraceabilityBatch, TraceabilityEvent | On demand | Real hash-anchored events |
| AI Insights | `BuyerAiInsights.tsx` | `/api/ai/demand`, `/api/ai/price`, `/api/buyer/analytics/summary` | OrderItem, MarketPrice | On demand | Derived from real rows; no fabricated confidence |
| Blockchain | `httpBlockchain` | `/api/blockchain/*` | BlockchainRecord | On demand | Hash chain |
| Procurement Hub | `httpRequirements.procurement()` | `/api/buyer/procurement` | Requirement, Proposal, Allocation | Reload | Real multi-supplier allocation |
| Supplier Matches / Bids | `httpRequirements.getMatches()/getProposals()` | `/api/buyer/requirements/:id/matches|proposals` | RequirementMatch, Proposal | WS `BID_CREATED` | Deterministic scores + real proposals |
| Escrow | `BuyerEscrow.tsx`, `httpEscrow` | `/api/escrow/list`, `/hold`, `/verify-delivery`, `/release`, `/dispute` | EscrowTransaction, EscrowAuditLog, Dispute | WS + reload | Real state machine; provider labelled `RAZORPAY_MOCK` when sandbox |
| Inbound Logistics | `BuyerLogisticsPage.tsx` | `/api/logistics/*` | Shipment, Route, RouteStop | WS shipment events | Real solver, tracking mode declared |
| Assistant / Settings | `httpAI.assistant`, `httpAuth` | `/api/assistant/:userId/chat`, `/api/auth/me` | Message, User | On demand | Live LLM when configured, deterministic fallback otherwise |

---

## 7. Cross-cutting flows explained end-to-end

### 7.1 Placing an order (Buyer → Farmer → FPO)
1. Buyer selects a listing and POSTs `/api/orders` (or `/api/buyer/orders`).
2. Backend creates `Order`, `OrderItem`, `OrderTimeline`; stock may be reserved.
3. WS `NEW_ORDER` / `ORDER_STATUS_UPDATE` is emitted to the farmer.
4. Farmer accepts → status `ACCEPTED` (stored as `CONFIRMED`), then `PREPARING`, `READY_FOR_DISPATCH`, `SHIPPED`, `IN_TRANSIT`, `DELIVERED`.
5. Each transition is an ordered PATCH guarded by the backend state machine and written to `OrderTimeline`.
6. Frontend `realtime.ts` receives the event, calls `syncNow()`, and both dashboards update without a reload.

### 7.2 Payment and escrow
1. `POST /api/orders/:id/pay` or `/api/payments/:id/initiate` creates a `Payment`.
2. `EscrowService.holdFunds()` creates an `EscrowTransaction` with HELD state and gateway reference.
3. On delivery verification, `verifyDelivery()` records the timestamp; `releaseFunds()` moves to RELEASED and creates `EscrowAuditLog`.
4. `refundFunds()` and `raiseDispute()` create Dispute rows. A scheduled job auto-releases delivered orders older than 48 h.
5. Without a configured gateway the provider is `RAZORPAY_MOCK` and the UI says no real money moves.

### 7.3 Quality verification and certificate
1. User uploads a photo; frontend converts it to base64 and calls `/api/quality/analyze`.
2. `quality-vision.ts` writes a temp file and runs the Python Roboflow YOLO + OpenCV engine.
3. `QualityScan`, `QualityResult`, `QualityDetection` rows are persisted with score, grade and model version.
4. Certificate generation creates `QualityCertificate` with a unique certificate number and verification hash.
5. `/api/quality/:scanId/certificate.pdf` renders an aesthetic PDF from the stored scan; `CropQualityPage` and `FpoQuality` download it.

### 7.4 AI Insights
- **Demand**: `POST /api/ai/demand` resolves crop name → cropId, reads up to 2000 `OrderItem` rows, uses a fixed 90-day denominator for kg/day, compares last 30 days to prior 30 days for direction, requires ≥8 order rows before trusting momentum, otherwise falls back to the stored seasonal outlook and reports `samplesUsed`.
- **Price**: `POST /api/ai/price` averages modal mandi prices per day, uses `PricePrediction` when present, otherwise extrapolates the observed daily drift, and returns `priceHistory` with recorded closes plus a dashed 7-day projection.
- **Fair Price card**: calls `/api/ai/price` first (live mandi data), falls back to FastAPI `/price/fair` + `/ml/forecast` only if the API is unreachable. Badge explicitly says `Live mandi data`, `SIMULATED data`, or `Rule-based estimate`.
- **Assistant**: optional Gemini/aihubmix with function calling; on quota/network failure, deterministic domain replies with a fallback notice.

### 7.5 Route optimization
`POST /api/logistics/shipments/:id/optimize` builds pickup/delivery stops from the shipment coordinates, passes effective capacity, runs nearest-neighbour + 2-opt, replaces `RouteStop` rows, updates `Shipment.distanceKm/etaMinutes`, and returns the measured `naiveDistanceKm`, `totalDistanceKm`, fuel cost and warnings. The UI compares current vs optimized rather than showing a fixed saving.

### 7.6 Supplier matching
`matching.service.ts` scores every ACTIVE listing on quantity, grade, price band, road distance, delivery deadline and historical reliability. `RequirementMatch` rows store the scores; `ProcurementProposal` and `ProcurementAllocation` record the greedy fewest-supplier allocation.

### 7.7 Traceability and blockchain
Each `TraceabilityBatch` gets a batch code and events. `BlockchainService.addRecord()` hashes `previousHash + data + timestamp` with SHA-256, stores `hash` and `previousHash`, and anchors traceability events. `/api/blockchain/verify` recomputes the whole chain and reports `valid` plus `brokenAt` if tampered.

### 7.8 Notifications
`Notification` rows are seeded and created by order/payment/quality/requirement events. `FarmerHeader` polls `/api/notifications` every 30 s; WS pushes trigger a store refresh. Mark-read endpoints update rows.

---

## 8.ML service detail (local FastAPI)

| Endpoint | Purpose | Model / fallback |
|---|---|---|
| `POST /price/fair` | Fair price + band + reasons | GBR residual (±10% clamp) + MSP rule; SHAP or feature-importance explanation; `rule-v1` when model absent |
| `POST /ml/forecast` | 4-week price forecast | XGBoost + optional tuned LSTM ensemble; rule fallback when artifacts incompatible; flat mandi projection for crops absent from the 3-year series |
| `POST /chat` | Intent classification | joblib intent model + rapidfuzz rules |
| `POST /advisory` | RAG advisory | advisory KB chunks, keyword retrieval |
| `POST /quality/grade` | Image quality | ResNet-50/TFLite when available |
| `POST /fraud/score` | Fraud score | Isolation Forest joblib |
| `GET /health` | Liveness | static |

The shipped weekly mandi CSV is labelled `SIMULATED`; crops missing from it (Pomegranate, Soybean, Cotton, Grapes) get a clearly labelled `RULE` projection from the live mandi rate.

---

## 9. Honest limitations

- Seed data is demo fixture data, not live government mandi feeds. Live ingestion would need `DATA_GOV_IN_API_KEY`.
- ML training history is `SIMULATED`; quality training images were synthetic. Do not treat those accuracy numbers as real-world performance.
- Escrow is a sandbox state machine (`RAZORPAY_MOCK`) without a licensed payment gateway.
- Some demo aggregation batches legitimately have no member items and show `0 kg / ₹0` with “No member lots recorded against this batch yet”.
- Tracking mode on seeded shipments is `SIMULATED`; coordinates and distances are real geometry, not GPS telemetry.
- Optional external providers (Gemini/aihubmix/Roboflow) require keys; without them the app uses deterministic local logic and labels the fallback.

---

## 10. Verification commands

```bash
# Stack health
curl http://localhost:3011/api/health
curl http://localhost:5173/
curl http://localhost:8080/health
curl http://localhost:8001/health

# Auth + data
curl -X POST http://localhost:3011/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"farmer@demo.com","password":"password123"}'

curl -H "Authorization: Bearer $TOKEN" http://localhost:3011/api/dashboard
curl -H "Authorization: Bearer $TOKEN" http://localhost:3011/api/orders?limit=5
curl -H "Authorization: Bearer $TOKEN" http://localhost:3011/api/mandi/prices
curl -H "Authorization: Bearer $TOKEN" http://localhost:3011/api/quality/scans
curl -H "Authorization: Bearer $TOKEN" http://localhost:3011/api/logistics/shipments
curl -H "Authorization: Bearer $TOKEN" http://localhost:3011/api/blockchain/verify

# Live price + forecast through Vite
curl -X POST http://localhost:5173/api/ai/price \
  -H 'Content-Type: application/json' -H "Authorization: Bearer $TOKEN" \
  -d '{"cropName":"Pomegranate","market":"Pune","quality":"B"}'
curl -X POST http://localhost:5173/ml/ml/forecast \
  -H 'Content-Type: application/json' \
  -d '{"crop":"Pomegranate","market":"Pune","weeks":4,"mandi":6200}'

# Frontend quality and audit
npm run typecheck
node _audit-all-dashboards.mjs
cat reports/dashboard-audit.json
```

Demo logins (all password `password123`): `farmer@demo.com`, `buyer@demo.com`, `fpo@demo.com`, `admin@demo.com`.

---

## 11. Where to look in the code

```text
server/prisma/schema.prisma          37 Prisma models
server/prisma/seed.ts                canonical demo dataset
server/prisma/seed-extend.mjs        additive idempotent top-up
server/repair-demo-data.mjs          one-off data repair
server/seed-all-accounts.mjs         fills every FPO/Buyer/Farmer login (idempotent)
server/src/index.ts                  core REST routes + WS init
server/src/routes/*.ts               role modules, logistics, requirements, quality, blockchain
server/src/services/*.ts             escrow, matching, routing, quality vision, weather, AI
src/system/http.ts                   primary REST client
src/system/api-client.ts             legacy REST + downloads
src/system/backend-sync.ts           REST → store projection
src/system/realtime.ts               WebSocket client
src/system/store.ts                  in-memory + IndexedDB store
src/components/dashboard/*           3 role dashboards
src/pages/NewRoutes.tsx              detailed role routes (lots, requirements, etc.)
ml-service/app/*.py                  FastAPI ML endpoints
```

---

## 12. Write paths and cross-role propagation (verified 2026-12-09)

This section answers "if I send data, will it reach the other dashboards correctly?" The answer is verified by `_write-flow-audit.mjs`, which performs real POST/PUT/PATCH calls as each role and then checks SQLite, the other roles' APIs and two live WebSocket clients.

### 12.1 Who writes what, and who sees it

| Action (sender) | Endpoint | Persisted to | Immediately visible to |
|---|---|---|---|
| Farmer adds/edits produce or listing | `POST /api/marketplace/listings`, `POST /api/produce`, `POST /api/farmer/produce`, `PUT /api/farmer/produce/:id/quantity`, `POST /api/farmer/produce/:id/publish`, `PATCH /api/marketplace/listings/:id` | `ProduceListing` | Buyer marketplace (`/api/buyer/marketplace`), public `/api/marketplace/listings`, FPO inventory |
| Farmer uploads a quality image | `POST /api/quality/analyze` | `QualityScan` + `QualityResult` + `QualityCertificate` + `QualityDetection` | Farmer/Buyer/FPO quality and certificate screens; `QUALITY_COMPLETE` push |
| Farmer creates a traceability batch/event | `POST /api/traceability/batches`, `.../events`, `POST /api/traceability/:batchCode/events` | `TraceabilityBatch`, `TraceabilityEvent`, `BlockchainRecord` | Public QR lookup by batch code (buyer), FPO Stock Hub / Aggregation |
| Buyer publishes an RFQ | `POST /api/buyer/requirements` | `Requirement` + FPO `Notification` rows | `/api/requirements/open` (FPO), FPO requirements screen, FPO notification bell; `POST .../match` persists scored `RequirementMatch` |
| Buyer places an order | `POST /api/orders`, `POST /api/marketplace/:id/offer` | `Order`, `OrderItem`, `Payment`, `OrderTimeline`, `BlockchainRecord`, decremented `ProduceListing.availableQuantity`, seller `Notification` | Farmer and FPO order feeds, buyer orders, dashboards |
| Buyer pays | `POST /api/orders/:id/pay`, `POST /api/payments/:id/initiate` | `Payment` (PAID), `EscrowTransaction` (HELD), `Order.status=CONFIRMED`, timeline | Farmer payments + escrow screens, buyer escrow; `PAYMENT_RECEIVED` push |
| Farmer/FPO accept / dispatch / cancel | `POST /api/{farmer,fpo}/orders/:id/{accept,reject,ship}`, `POST /api/orders/:id/cancel`, `PATCH /api/orders/:id/status` | `Order.status`, `OrderTimeline`, stock returned on cancel, escrow refunded | Both parties' order screens via `ORDER_STATUS_UPDATE` |
| Farmer/FPO create shipment / advance status | `POST /api/logistics/shipments`, `PATCH /api/logistics/shipments/:id/status` | `Shipment`, `Route`, `RouteStop`, synced `Order.status` (pre-dispatch only) | Buyer logistics/tracking, farmer/FPO logistics; `SHIPMENT_STATUS_UPDATE` push |
| Buyer confirms delivery | `POST /api/orders/:id/confirm-delivery` | Escrow `RELEASED`, `Order.deliveredAt`, blockchain proof | Farmer payments, buyer escrow; `PAYMENT_RELEASED` push |
| FPO aggregates into a batch | `POST /api/fpo/aggregation/:batchId/items`, `PUT /api/fpo/aggregation/:batchId/status` | Batch quantity, `TraceabilityEvent`, verified flag | FPO Stock Hub / Lots / Aggregation, buyer traceability |
| Any role updates profile / notifications | `PUT /api/{farmer,fpo,buyer}/profile`, `PATCH /api/notifications/...` | corresponding `User` / `FPO` / `Buyer` / `Notification` rows | that user's settings and notification bell |

### 12.2 Real-time wiring

`src/components/dashboard/DashboardLayout.tsx` opens `ws://<host>/ws?userId=<User.id>&role=<ROLE>` through `src/system/realtime.ts`. Every non-handshake frame calls `syncNow()` (`src/system/backend-sync.ts`), which re-fetches all role-scoped REST endpoints and replaces the store tables; React re-renders immediately. A 60-second visible-tab poll is only a fallback.

The server helper `notifyOrderParties(orderId, data)` in `server/src/lib/websocket.ts` resolves the real `User.id` of the farmer and buyer (an `Order` stores `FarmerProfile.id` and `Buyer.id`, which are **different id spaces**) and pushes to both. It is called from order creation, status changes, payment/escrow events, delivery confirmation, gap-router actions and shipment transitions. This is why a buyer's write now appears on the farmer's screen without a reload.

### 12.3 Guards that protect the writes

- Zod validation on all create/update payloads; overselling a listing returns 409 and refuses to create the order.
- `authMiddleware` + `requireRole` on role-specific routes; a buyer cannot create a farmer listing (403), a farmer cannot publish an RFQ (403).
- `fpoOrderWhere()` scopes FPO order actions and reads to orders raised against that FPO's own listings (403 otherwise).
- Shipment planning only advances a **pre-dispatch** order; it can no longer drag a SHIPPED/IN_TRANSIT/DELIVERED order backwards and strand the escrow.
- Escrow transitions follow the state machine in `server/src/services/escrow.service.ts`, with `EscrowAuditLog` rows for auditability.

### 12.4 Reproduction

```bash
node _write-flow-audit.mjs          # 59 write + cross-role + WS checks; self-cleaning
node _realtime-browser-proof.mjs   # browser re-sync without reload + screenshot
node _e2e-api-verify.mjs           # 68 read API checks
node _scan-all-empty.mjs           # 65 page main-content checks
node _db-model-audit.mjs           # all Prisma model row counts
node _secondary-accounts-check.mjs # all 35 logins x role endpoints
cd server && node seed-all-accounts.mjs   # idempotent top-up for empty accounts
```

Evidence: `reports/write-flow-audit.json`, `reports/realtime-browser-proof.json`, `reports/realtime-browser-proof.png`, `reports/db-model-audit.json`, `reports/all-empty-scan-final.log`, `reports/e2e-api-run-new.log`.
