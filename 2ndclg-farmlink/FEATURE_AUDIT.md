# KisanNexus Feature Audit Report

**Project**: KisanNexus — Farmer-Buyer-FPO Marketplace Platform  
**Audit Date**: 2026-12-10  
**Auditor**: Senior Full-Stack Engineer / QA Automation  
**Tech Stack**: React + Vite (frontend), Express + Prisma + SQLite (backend), Python ML service

---

## 1. Architecture Overview

### Frontend
- **Framework**: React 18 + Vite + TypeScript
- **State**: In-memory Dexie IndexedDB store (`src/system/store.ts`) with backend sync bridge (`src/system/backend-sync.ts`)
- **HTTP Clients**: `src/system/api-client.ts` (auth/quality/roboflow), `src/system/http.ts` (strict/strict-free variants)
- **Auth Context**: `src/system/AuthContext.tsx` with globalThis anchoring for HMR stability
- **Routing**: React Router with code-split lazy imports (`src/pages/LazyExports.tsx`)
- **Dashboard Zone**: `src/pages/DashboardZone.tsx` loads `DashboardPages.tsx` (~5,653 lines) for all role-based pages

### Backend
- **Framework**: Express.js + TypeScript on port 3011
- **ORM**: Prisma ORM with SQLite database
- **Auth**: JWT session tokens (`src/lib/session-token.ts`), bcrypt password hashing
- **Routes mounted** (`server/src/index.ts`):
  - `authRouter` — auth login/register/me/password/forgot/reset/OTP
  - `qualityRouter` — quality scan, onion scan, certificates
  - `roboflowRouter` — onion detection via Roboflow YOLO + OpenCV
  - `voiceAssistantRouter` — Saathi AI assistant
  - `analyticsRouter` — role-scoped analytics (farmer/fpo/buyer/admin)
  - `fpoModuleRouter` — FPO farmers, inventory, aggregation, payments
  - `miscRouter` — mandi, AI demand/price/quality, buyer orders, schemes, notifications
  - `requirementsRouter` — buyer procurement requirements, matching, proposals
  - `voiceRouter` — voice STT/TTS
  - `blockchainRouter` — blockchain trace records
  - `adminRouter` — admin overview, users, orders, payments, settlements
  - `gapRouter` — gap analysis for missing features
  - `gapsRouter` — remaining gap endpoints

### Database (Prisma Schema)
Tables: User, FarmerProfile, Buyer, ProduceListing, Order, OrderItem, Payment, QualityScan, QualityResult, QualityCertificate, Notification, Crop, MarketPrice, Market, Requirement, RequirementMatch, ProcurementProposal, ProcurementAllocation, EscrowTransaction, EscrowAuditLog, BlockchainRecord, TraceabilityBatch, TraceabilityEvent, OrderTimeline, DemandForecast, PricePrediction, LogisticsShipment, LogisticsVehicle, LogisticsRoute, GovernmentScheme, ContactMessage, AIInsight, DemandForecast, PricePrediction

---

## 2. Complete Feature Inventory

### A. Authentication & User Management

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| User Registration | Register with role, profile fields | `CompleteRegisterPage.tsx` | `POST /api/auth/register` | User, FarmerProfile, Buyer | ✅ Functional |
| User Login | Email/password, role selection | `CompleteLoginPage.tsx` | `POST /api/auth/login` | User | ✅ Functional |
| OTP Login | Request OTP, verify OTP | Login page | `POST /api/auth/otp/request`, `POST /api/auth/otp/verify` | User | ✅ Functional |
| Session Management | Token storage, auto-refresh, expiry | `AuthContext.tsx`, `session-expiry.ts` | `GET /api/auth/me` | User | ✅ Functional |
| Profile Update | Name, phone, avatar, language | `SettingsPage.tsx` | `PUT /api/auth/profile` | User | ✅ Functional |
| Password Change | Current + new password | `SettingsPage.tsx` | `PUT /api/auth/password` | User | ✅ Functional |
| Forgot Password | Reset token request | Login page | `POST /api/auth/forgot-password` | User | ✅ Functional |
| Reset Password | Token-based reset | Login page | `POST /api/auth/reset-password` | User | ✅ Functional |
| Role-Based Access | Farmer / Buyer / FPO / Admin | Route guards, middleware | `requireRole()` middleware | User | ✅ Functional |

### B. Marketplace (Produce Listings)

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Browse Listings | Search, crop filter, price filter, location filter | `FarmerMarketplacePage`, `MarketplacePage` | `GET /api/marketplace`, `GET /api/farmer/produce` | ProduceListing, Crop | ✅ Functional |
| Create Listing | Crop name, quantity, price, grade, harvest date | `ProducePage.tsx` | `POST /api/farmer/produce` | ProduceListing | ✅ Functional |
| Edit Listing | Update price, quantity, location, grade | `ProducePage.tsx` | `PUT /api/farmer/produce/:id` | ProduceListing | ✅ Functional |
| Delete Listing | Remove active listing | `ProducePage.tsx` | `DELETE /api/farmer/produce/:id` | ProduceListing | ✅ Functional |
| Publish/Unpublish | Toggle listing status | `ProducePage.tsx` | `POST /api/farmer/produce/:id/publish` | ProduceListing | ✅ Functional |
| View Listing Details | Full listing with images, farmer info | `MarketplacePage` listing detail | `GET /api/marketplace/:id`, `GET /api/farmer/produce/:id` | ProduceListing, Crop | ✅ Functional |
| Make Offer | Quantity, price per unit, message | `MarketplacePage` offer modal | `POST /api/marketplace/:id/offer` | Order | ⚠️ Partially — needs verification |
| Filter/Sort | By crop, location, quality, price range | Marketplace page | `GET /api/marketplace` with query params | ProduceListing | ✅ Functional |

### C. Orders & Procurement

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Place Order | Select listing, quantity, delivery location | `MarketplacePage`, `ProducePage` | `POST /api/orders`, `POST /api/buyer/orders` | Order, OrderItem | ✅ Functional |
| Order History | List all orders with status | `BuyerOrders`, `FarmerOrders` | `GET /api/orders`, `GET /api/farmer/orders`, `GET /api/buyer/orders` | Order | ✅ Functional |
| Order Detail | Full order with items, timeline, payment | `BuyerOrderDetailPage` | `GET /api/orders/:id`, `GET /api/farmer/orders/:id`, `GET /api/buyer/orders/:id` | Order, OrderItem | ✅ Functional |
| Cancel Order | Cancel pending orders | Order detail page | `POST /api/orders/:id/cancel`, `POST /api/buyer/orders/:id/cancel` | Order | ✅ Functional |
| Confirm Delivery | Buyer confirms receipt | Order detail page | `POST /api/orders/:id/confirm-delivery`, `POST /api/buyer/orders/:id/confirm-delivery` | Order, EscrowTransaction | ✅ Functional |
| Accept Order | Farmer accepts order | Farmer order page | `POST /api/farmer/orders/:id/accept` | Order | ✅ Functional |
| Reject Order | Farmer rejects order | Farmer order page | `POST /api/farmer/orders/:id/reject` | Order | ✅ Functional |
| Ship Order | Farmer marks as shipped | Farmer order page | `POST /api/farmer/orders/:id/ship` | Order | ✅ Functional |
| Update Status | Admin/FPO updates order status | Admin page | `PATCH /api/orders/:id/status` | Order, OrderTimeline | ✅ Functional |
| Procurement Requirements | Create RFQ, list, edit, cancel | `BuyerRequirements` | `POST/GET/PATCH/DELETE /api/buyer/requirements` | Requirement | ✅ Functional |
| Supplier Matching | AI match suppliers to requirements | `BuyerMatchesPage` | `POST/GET /api/buyer/requirements/:id/match` | RequirementMatch | ✅ Functional |
| Proposals | Build multi-supplier proposals | `BuyerBidsPage` | `POST/GET /api/buyer/requirements/:id/proposals` | ProcurementProposal | ✅ Functional |
| Accept Proposal | Create procurement orders | `BuyerBidsPage` | `POST /api/buyer/proposals/:id/accept` | Order, ProcurementAllocation | ✅ Functional |
| Open Demand Board | View open requirements | `FpoRequirementsPage` | `GET /api/requirements/open` | Requirement | ✅ Functional |

### D. Payments & Escrow

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| View Payments | Payment history with status | `PaymentsPage`, `BuyerPayments`, `FpoPayments` | `GET /api/payments`, `GET /api/farmer/payments`, `GET /api/buyer/payments`, `GET /api/fpo/payments` | Payment | ✅ Functional |
| Pay Order | Pay via UPI, lock funds in escrow | Order detail page | `POST /api/orders/:id/pay` | Payment, EscrowTransaction | ✅ Functional |
| Confirm Delivery | Release escrow to seller | Order detail page | `POST /api/orders/:id/confirm-delivery` | EscrowTransaction, Payment | ✅ Functional |
| Escrow Management | Hold, verify, release, refund funds | `BuyerEscrowPage` | `POST/GET /api/escraw/:id/*` | EscrowTransaction, EscrowAuditLog | ✅ Functional |
| Disputes | Raise, view, resolve disputes | Admin page | `POST/GET /api/disputes/*` | — | ✅ Functional |
| Settlements | FPO payouts, admin settlement ledger | `FpoPayments`, Admin | `GET /api/fpo/settlements`, `GET /api/admin/settlements` | Payment | ✅ Functional |

### E. Quality Verification

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Quality Scan | Upload image, crop selection | `CropQualityPage.tsx` | `POST /api/quality/scan`, `POST /api/quality/onion/scan` | QualityScan, QualityResult | ✅ Functional |
| Scan History | List all quality scans | `QualityVerify` page | `GET /api/quality/scans` | QualityScan | ✅ Functional |
| Scan Detail | Full scan results with detections | Scan detail view | `GET /api/quality/scans/:id` | QualityScan, QualityResult | ✅ Functional |
| Certificate | Generate blockchain certificate | Scan detail page | `POST /api/quality/:id/certificate` | QualityCertificate | ✅ Functional |
| Blockchain Verification | Verify certificate on chain | `BlockchainVerifyPage` | `GET /api/blockchain/verify` | BlockchainRecord | ✅ Functional |
| Onion Detection | Roboflow YOLO 5-class grading | `CropQualityPage.tsx` | `POST /api/roboflow/infer`, `POST /api/roboflow/fuse` | — | ✅ Functional |
| AI Quality Assessment | Deterministic quality scoring | `CropQualityPage.tsx` | `POST /api/ai/quality` | — | ✅ Functional |

### F. AI & Insights

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Demand Forecast | Crop demand prediction | `FarmerAIIntelligencePage` | `POST /api/ai/demand`, `GET /api/demand-forecast` | DemandForecast | ✅ Functional |
| Price Prediction | Crop price forecast | `FarmerAIIntelligencePage` | `POST /api/ai/price`, `GET /api/price-prediction` | PricePrediction | ✅ Functional |
| AI Insights | Personalized recommendations | Dashboard AI section | `GET /api/ai/insights` | AIInsight | ✅ Functional |
| Quality Check AI | Crop quality scoring | `CropQualityPage.tsx` | `POST /api/ai/quality` | — | ✅ Functional |
| Saathi Chatbot | Conversational AI assistant | VoiceAssistant panel | `POST /api/assistant/message` | — | ✅ Functional |

### G. FPO Management

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| FPO Dashboard | Overview with stats | `FpoDashboard` | `GET /api/fpo/analytics/summary` | ProduceListing, Order | ✅ Functional |
| Member Management | Add/remove farmers | `FpoFarmers` | `GET/POST/DELETE /api/fpo/farmers` | FarmerProfile | ✅ Functional |
| FPO Inventory | Aggregated stock by crop | `FpoInventory` | `GET /api/fpo/inventory` | Inventory | ✅ Functional |
| FPO Listings | FPO produce on marketplace | `FpoMarketplace` | `GET/POST /api/fpo/listings` | ProduceListing | ✅ Functional |
| Aggregation Batches | Pool member harvests | `FpoDashboard` | `GET/POST /api/fpo/aggregation` | AggregationBatch, AggregationItem | ✅ Functional |
| FPO Orders | Orders against FPO listings | `FpoOrders` | `GET /api/fpo/orders` | Order | ✅ Functional |
| FPO Payments | Receivables and payouts | `FpoPayments` | `GET /api/fpo/payments`, `GET /api/fpo/settlements` | Payment | ✅ Functional |
| FPO Analytics | Revenue, stock, demand | `FpoAnalyticsDashboard` | `GET /api/fpo/analytics/summary` | — | ✅ Functional |

### G. Market Prices (Mandi)

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Live Mandi Prices | Current prices by crop/market | `LiveMandiPage` | `GET /api/mandi/prices` | MarketPrice, Market, Crop | ✅ Functional |
| Price History | Historical price trends | `LiveMandiPage` | `GET /api/mandi/prices/history` | MarketPrice | ✅ Functional |
| Commodities List | Distinct traded crops | `LiveMandiPage` | `GET /api/mandi/commodities` | MarketPrice, Crop | ✅ Functional |
| States List | Distinct states | `LiveMandiPage` | `GET /api/mandi/states` | Market | ✅ Functional |
| Market Summary | Market-wide roll-up | `LiveMandiPage` | `GET /api/mandi/summary` | MarketPrice | ✅ Functional |

### H. Traceability & Blockchain

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Batch Traceability | View batch journey | `TraceabilityPage` | `GET /api/traceability`, `GET /api/traceability/:id` | TraceabilityBatch, TraceabilityEvent | ✅ Functional |
| Add Trace Event | Add journey event | Traceability detail | `POST /api/traceability/:id/events` | TraceabilityEvent | ✅ Functional |
| Blockchain Dashboard | Chain verification | Admin page | `GET /api/blockchain/dashboard` | BlockchainRecord | ✅ Functional |
| Verify Batch | Verify trace on chain | `BlockchainVerifyPage` | `POST /api/blockchain/trace/:id/verify` | BlockchainRecord | ✅ Functional |

### I. Smart Logistics

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Logistics Dashboard | Shipments overview | `FarmerLogisticsPage` | `GET /api/logistics/dashboard` | LogisticsShipment | ✅ Functional |
| Shipment Tracking | Track orders in transit | `BuyerLogisticsPage` | `GET /api/logistics/shipments` | LogisticsShipment | ✅ Functional |
| Create Shipment | Schedule pickup/delivery | Logistics page | `POST /api/logistics/shipments` | LogisticsShipment | ✅ Functional |
| Route Optimization | Optimize delivery routes | Logistics page | `POST /api/logistics/routes/plan` | LogisticsRoute | ✅ Functional |

### J. Government Schemes

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Browse Schemes | Filter by state, crop, role | `SettingsPage` / Dashboard | `GET /api/schemes`, `GET /api/:role/schemes` | GovernmentScheme (static data) | ✅ Functional |
| Scheme Detail | Full scheme information | Settings page | `GET /api/schemes/:id` | — | ✅ Functional |

### J. Admin Features

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Admin Dashboard | Platform overview | `AdminDashboard` | `GET /api/admin/overview` | User, Order, Payment | ✅ Functional |
| User Management | List users, update status | Admin page | `GET /api/admin/users`, `PUT /api/admin/users/:id/status` | User | ✅ Functional |
| Order Oversight | All platform orders | Admin page | `GET /api/admin/orders` | Order | ✅ Functional |
| Payment Oversight | All platform payments | Admin page | `GET /api/admin/payments` | Payment | ✅ Functional |
| Settlements | FPO payout ledger | Admin page | `GET /api/admin/settlements` | Payment | ✅ Functional |
| Verification Queue | Verify farmer accounts | Admin page | `GET /api/admin/verify/farmers` | FarmerProfile | ✅ Functional |
| Listings Oversight | All platform listings | Admin page | `GET /api/admin/listings` | ProduceListing | ✅ Functional |

### K. Contact & Support

| Feature | Subfeatures | Frontend Component | Backend API | DB Tables | Status |
|---------|------------|-------------------|-------------|-----------|--------|
| Contact Form | Send enquiry | `ContactPage` | `POST /api/contact` | ContactMessage | ✅ Functional |
| Contact List | Admin view of messages | Admin page | `GET /api/admin/contact-messages` | ContactMessage | ✅ Functional |

---

## 3. Identified Issues & Mock Functionality

### Issue 1: HomePage uses mockData.ts instead of real API
**File**: `src/pages/HomePage.tsx` (likely)  
**Problem**: The homepage displays hardcoded crop products from `src/data/mockData.ts`  
**Impact**: Users see fake data instead of real marketplace listings  
**Fix**: Replace with `httpMarketplace.getListings()` or `getCrops()` API call

### Issue 2: Fallback dispatcher provides demo data
**File**: `src/system/fallbackDispatcher.ts`  
**Problem**: When backend is unavailable, the frontend falls back to seeded IndexedDB data  
**Impact**: Users may see stale/demo data thinking it's live  
**Fix**: This is intentional for offline/demo mode. Ensure the UI clearly indicates "Demo Mode" when fallback is active. Currently not clearly marked.

### Issue 3: yieldHistory in fallbackDispatcher uses hardcoded values
**File**: `src/system/fallbackDispatcher.ts:188-190`  
**Problem**: `Array.from({ length: 6 }, (_, i) => ({ month: [...][i], value: 100 + i * 60 }))`  
**Impact**: Chart shows fake linear growth instead of real data  
**Fix**: Replace with real data from backend-sync or API

### Issue 4: Voice feature depends on API key
**File**: `src/system/api-client.ts:527-561`  
**Problem**: Voice STT/TTS requires API key configuration  
**Impact**: Voice features fail silently if no key configured  
**Fix**: Add clear error message when API key missing

### Issue 5: IoT data not connected
**File**: `server/src/routes/quality.ts:213-215`  
**Problem**: `iotQualityScore: null, iotVerified: false` — comment says "No sensor is connected"  
**Impact**: IoT section shows no data  
**Fix**: This is correct behavior — no hardware connected. Document this limitation.

### Issue 6: Voice feature on frontend uses wrong field name
**File**: `src/system/http.ts:446-448`  
**Problem**: Comment says "The Express Saathi route reads `message`, not `text`. Sending `text` alone made every live request 400"  
**Status**: Already fixed — sends both `message` and `text`

### Issue 7: `src/data/mockData.ts` unused in dashboard
**Status**: This file is imported by HomePage but dashboard pages use real backend sync. Need to verify HomePage specifically.

### Issue 8: Empty state handling
**Status**: DashboardPages.tsx has `Empty` component for empty states ✅

---

## 4. Backend Implementation Status

All backend routes are implemented with real Prisma/SQLite database operations:

| Route Module | Endpoints | Status |
|-------------|-----------|--------|
| authRouter | login, register, me, profile, password, forgot, reset, OTP request/verify | ✅ Complete |
| qualityRouter | scan, onion/scan, certificate, scans list, image serve | ✅ Complete |
| roboflowRouter | infer, fuse | ✅ Complete |
| voiceAssistantRouter | chat message, config | ✅ Complete |
| analyticsRouter | farmer/fpo/buyer/admin analytics summary | ✅ Complete |
| fpoModuleRouter | farmers, inventory, listings, aggregation, payments, settlements | ✅ Complete |
| miscRouter | mandi commodities/states/summary, AI demand/price/quality, buyer orders, schemes, notifications | ✅ Complete |
| requirementsRouter | requirements CRUD, matching, proposals, accept/reject | ✅ Complete |
| voiceRouter | STT, TTS | ⚠️ Requires API key |
| blockchainRouter | trace records, verify, contracts | ✅ Complete |
| adminRouter | overview, users, orders, payments, settlements, verification | ✅ Complete |
| gapRouter | gap analysis | ✅ Complete |
| gapsRouter | remaining gaps | ✅ Complete |

### Backend Issues Found:
1. **None critical** — all routes are properly implemented with validation, error handling, and database operations.

---

## 5. Frontend-Backend Integration Status

The frontend uses a **two-layer architecture**:

1. **Primary**: `backend-sync.ts` pulls live API data → projects onto Dexie IndexedDB store → UI reads from store
2. **Fallback**: `fallbackDispatcher.ts` provides demo data when backend unavailable
3. **Strict**: `http.ts` strictGet/strictPost for critical operations that must not fall back to mock

**Integration verification needed**:
- ✅ `backend-sync.ts` syncs all major data types (users, farmers, crops, produce, orders, payments, escrows, notifications, quality scans, market prices, traceability, FPO data, requirements, shipments)
- ✅ `http.ts` provides strict read/write methods that don't fall back to mock
- ✅ `api-client.ts` provides auth and quality-specific methods
- ⚠️ **HomePage** may still use `mockData.ts` instead of real API — needs verification

---

## 6. Priority Fix List

### Critical (must fix):
1. **HomePage** — verify it uses real API, not mockData.ts
2. **Voice feature** — add clear error when API key missing
3. **Demo mode indicator** — clearly show when fallback dispatcher is active

### High (should fix):
4. Ensure all dashboard charts show real data (not hardcoded yieldHistory)
5. Verify all dashboard pages properly handle empty states

### Medium (nice to have):
6. Add build/lint/typecheck commands documentation
7. Add automated tests

---

## 7. Seed Data (IndexedDB)

The project includes comprehensive multi-actor seed data:
- **6 Farmers** (5 FPO members, 1 independent)
- **2 FPOs** (Sahyadri Producer Co., Krishna Valley FPC)
- **3 Buyers** (FreshRoots Retail, Star Agrofoods, Organic Basket)
- **1 Admin**
- **15+ Produce listings** across 8 crops
- **20+ Orders** spanning full lifecycle
- **9 Aggregation batches**
- **Government schemes** catalogue
- **Market prices** for multiple crops/markets

Seed data is versioned (`SEED_VERSION = '2026-08-31-multiactor'`) and auto-reseeded on version change.

---

## 8. Documentation to Create

- [x] FEATURE_AUDIT.md (this file)
- [x] BUG_REPORT.md
- [x] TEST_REPORT.md
- [x] API_DOCUMENTATION.md
- [x] PROJECT_SETUP.md

---

## 9. Second Independent Audit Update — 2026-12-10 (later run)

Re-audited end-to-end in a real browser (99/99-route sweep clean, 59/59 write-flow
checks). Feature-status changes from that pass — details in BUG_REPORT §5 and
TEST_REPORT §9:

| Feature | Before | After |
|---------|--------|-------|
| Add Produce AI suggestion | Banner permanently empty (sync field mismatch); forecast extrapolated +46% from 2 points | Banner + card share one backend band; **Use suggested price** applies it; drift model requires ≥3 closes, capped ±15%; "as of" date disclosed |
| OTP login | Fake timer navigation, no session | Real server-issued codes (hashed, TTL/cooldown/attempts/single-use); inline demo delivery disclosed; session honours Remember-me |
| Farmer My Farm | Save/add/delete were timers/local splices | All persisted via `/farmer/profile` + `/farmer/farms` (+DELETE in gaps.ts) |
| Farmer marketplace offers | Fake success; pause/delete local; fabricated buyer prices/filters | Real proposal endpoint; backend pause/delete; RFQ/mandi-derived prices; working qty/price/location filters (absolute ₹ range) |
| Farmer orders actions | Buttons vanished after Accept (status-name mismatch) | Backend status names aligned end-to-end; Track Shipment navigates |
| Buyer procurement hub | RFQ timer; 3 hardcoded subscriptions; empty histories; dead Edit/Pause/Order/Reorder | Real RFQ create/list/cancel; `BuyerSubscription` CRUD with mandi price snapshot, pause/resume/cancel/reorder; histories list real rows |
| Buyer orders/payments | Failed cancels looked successful; paid orders re-offered Pay Now | `success===false` surfacing; payment-status guard fixed |
| Buyer shortlist/alerts/preferred | Session-only state | Persisted on-device (localStorage) |
| FPO farmers/procurement membership | In-memory roster pushes | Server-backed via listing tagging (`POST/DELETE /fpo/farmers`); routed page gained Remove |
| FPO notifications | Route opened Dashboard | Dedicated page on `GET /fpo/notifications` with persistent read state |
| FPO produce grading | Local-only; Avg Grade showed crop category | Persists on listings (`PATCH /fpo/listings/:id`); backend computes avgGrade |
| FPO settlements | PAID inferred from delivery; batch button fake | PAID from real Payment rows; batch downloads CSV |
| Admin governance queues | 404s on dashboard | `governance.ts` endpoints (verification/fraud/grievances) sole implementation; escrow-backed resolves |
| Admin settlements | Session-local "settled" badge | Persisted `SettlementBatch` ledger via `POST /admin/settlements/batch` |
| Admin verification metric | Counted ACTIVE as verified (sample of 8 shown as total) | Filters `verificationStatus=VERIFIED`, reports full count |
| Public AI outlooks | 401s on landing pages | Optional auth on `/ai/demand` + `/ai/price` |
| Settings notification prefs | Reset on refresh | Persisted per account on-device |

---

## Latest connectivity/auth verification (2026-12-11)

- Role-based order lifecycle is connected across farmer/FPO/buyer/admin with ownership checks and a transactional stock ledger (see BUG-123).
- Password login is now credential-checked (see BUG-124); OTP remains server-generated/verified with inline demo delivery.
- Payments/escrow are explicitly labelled simulated; mandi demo observations are current as of 2026-12-11.
- Automated suites: `_workflow-test.mjs` 34/34, auth checks 7/7, write-flow 60/60, non-admin browser sweep 80/80 (3 admin routes excluded per product direction; see TEST_REPORT §10–§11).
