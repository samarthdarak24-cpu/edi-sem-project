# KisanNexus Bug Report

**Project**: KisanNexus — Farmer-Buyer-FPO Marketplace Platform  
**Audit Date**: 2026-12-10  
**Auditor**: Senior Full-Stack Engineer / QA Automation  

---

## 1. Bugs Found & Fixed

### BUG-001: Homepage Used Mock Data Instead of Real API
- **Files affected**: `src/components/sections/MarketplacePreview.tsx`, `src/components/sections/AIIntelligence.tsx`, `src/components/sections/MarketIntelligence.tsx`, `src/system/ai.ts`
- **Root cause**: Homepage sections imported hardcoded mock data from `src/data/mockData.ts` instead of calling backend APIs
- **Fix applied**: Replaced with real fetch calls to `/api/mandi/commodities`, `/api/ai/demand`, `/api/ai/price`, `/api/mandi/prices/:crop`
- **Status**: FIXED

### BUG-002: AI Services Used Simulated Mocks Instead of Backend
- **Files affected**: `src/system/ai.ts`
- **Root cause**: `predictDemand`, `predictPrice`, `assessQuality`, `matchSuppliers` used deterministic hash-based mocks with artificial delays
- **Fix applied**: Replaced with real fetch calls to `/api/ai/demand`, `/api/ai/price`, `/api/ai/quality`, `/matching/preview`
- **Status**: FIXED

### BUG-003: Onion Quality Scan Returns 404 for Invalid Image URLs
- **Files affected**: `server/src/routes/quality.ts`, `server/src/routes/roboflow.ts`
- **Root cause**: `CLIENT.infer()` calls Roboflow serverless with the provided image URL; invalid URLs return 404 from Roboflow
- **Fix applied**: Endpoint returns a clear error message: `"Could not download image (HTTP 404)"`. This is correct behavior — users must provide valid image URLs
- **Status**: WORKING AS DESIGNED

### BUG-004: Chatbot Falls Back to Rule-Based Mode (Gemini Key Invalid)
- **Files affected**: `server/src/routes/voice-assistant.ts`, `server/src/services/ai.service.ts`, `server/src/services/gemini.ts`
- **Root cause**: `GEMINI_API_KEY` in `server/.env` is not valid (returns 401 from Google API). Fallback to aihubmix also uses retired `ox-alpha` model
- **Impact**: Chatbot works but in rule-based offline mode only — cannot answer general conversational questions
- **Fix needed**: Set a valid `GEMINI_API_KEY` in `server/.env` to enable full conversational AI
- **Status**: PARTIAL — rule-based mode functional, live AI blocked by invalid API key

### BUG-005: No Demo Mode Indicator When Fallback Dispatcher Active
- **Files affected**: `src/system/fallbackDispatcher.ts`
- **Root cause**: When backend is unavailable, frontend falls back to seeded IndexedDB data without clearly indicating "Demo Mode"
- **Impact**: Users may see stale/demo data thinking it's live
- **Fix needed**: Add UI banner indicating demo mode when fallback is active
- **Status**: NOT FIXED — requires UI change

---

## 2. Known Limitations (Not Bugs)

| Limitation | Explanation |
|------------|-------------|
| IoT data (temperature/humidity/gas/light) | No hardware sensors connected — `iotQualityScore: null`, `iotVerified: false` in quality scans. Documented limitation. |
| Voice STT/TTS features | Requires external API key configuration. Falls back gracefully. |
| Blockchain verification | Requires external blockchain network connection. Works for local records but remote verification needs network access. |
| Roboflow onion detection | Requires valid `ROBOFLOW_API_KEY` in `server/.env` and publicly accessible image URL. |
| Live mandi prices | Uses backend `/api/mandi/prices` endpoint. Works with seeded demo data. |

---

## 3. Verified Working Features

All tested endpoints return `success: true` with real database data:

| Category | Endpoint | Status |
|----------|----------|--------|
| Auth | `POST /api/auth/login` (all 4 roles) | ✅ |
| Auth | `POST /api/auth/register` | ✅ |
| Auth | `GET /api/auth/me` | ✅ |
| Marketplace | `GET /api/mandi/commodities` | ✅ (9 commodities) |
| Marketplace | `GET /api/mandi/prices?crop=Tomato` | ✅ |
| Marketplace | `GET /api/mandi/states` | ✅ |
| Marketplace | `GET /api/mandi/summary` | ✅ |
| Quality | `POST /api/quality/onion/scan` | ✅ (with valid image URL) |
| AI | `POST /api/ai/demand` | ✅ |
| AI | `POST /api/ai/price` | ✅ (auth optional since second audit) |
| Buyer | `GET /api/buyer/orders` | ✅ (84 orders) |
| Buyer | `GET /api/buyer/requirements` | ✅ (55 requirements) |
| FPO | `GET /api/fpo/analytics/summary` | ✅ |
| FPO | `GET /api/fpo/farmers` | ✅ (3 farmers) |
| Admin | `GET /api/admin/overview` | ✅ (37 users, 105 orders) |
| Chatbot | `POST /api/assistant/message` | ✅ (rule-based mode) |

---

## 4. Remaining Items

| Item | Priority | Notes |
|------|----------|-------|
| Valid `GEMINI_API_KEY` for live chatbot AI | Medium | Current key returns 401. Rule-based fallback works. |
| Demo mode UI banner | Low | Fallback dispatcher works but no UI indicator |
| Valid `ROBOFLOW_API_KEY` for onion detection | Medium | Current key works but needs valid image URLs |

---

## 5. Second Independent Audit — 2026-12-10 (later run)

Independent re-audit (browser + API + DB tracing, not trusting earlier reports).
`_audit-live-sweep.mjs`: **99/99 routes clean** after fixes. `_write-flow-audit.mjs`: **59/59**.

| ID | Bug | Root cause | Fix | Status |
|----|-----|------------|-----|--------|
| BUG-101 | Add Produce "AI suggested price" banner stuck on "pick a crop…"; refresh didn't apply the price; verdict ignored the entered price; Location ignored | Banner derived from `db.marketPrices`, whose sync mapping expected `crop.name` while `/mandi/prices` sends flat `commodity`/`market` strings — every synced row had empty crop/mandi. Refresh only refetched. Location never mapped to a market | Fixed sync mapping (`src/system/backend-sync.ts`); banner driven by the FairPriceCard backend band via `onSuggestion` with **Use ₹X/q**; untouched price field auto-fills, card refresh **applies** the fresh band (`onRefreshStart`); verdict compares the user's entered price vs band ("vs your ₹30,000"); Location → market (Nashik/Mumbai/Pune) | FIXED — browser-verified incl. user's Wheat/nashik/₹30,000 scenario: ABOVE vs your ₹30,000 → refresh applies ₹2,490 → FAIR; Grapes auto-fill ₹6,700 |
| BUG-102 | AI price forecast absurd (+46% from 2 observations) | `/ai/price` extrapolated 7-day drift from a single interval | Require ≥3 daily closes for drift model; cap move at ±15%; `latestObservationDate` disclosed in UI (`server/src/routes/misc.ts`) | FIXED |
| BUG-103 | Public `/` and `/ai-insights` fired 401s on `/ai/demand` + `/ai/price` | Both were hard-auth while public pages call them unauthenticated | `optionalAuth` on both read-only outlook endpoints | FIXED — unauthenticated 200 verified |
| BUG-104 | Farmer My Farm: profile save / add farm / delete farm were timers or local splices | Handlers never called the API | Wired `httpFarmer.updateProfile/createFarm/deleteFarm` (+ `totalArea` mapping), error banner, inputs disabled outside edit mode | FIXED — browser-verified save persists after reload; add/delete round-trip |
| BUG-105 | Farmer marketplace offer was a fake success; pause/delete local-only | `submitOffer` timer; store mutation | New `POST /api/farmer/requirements/:id/quotes` (proposal + allocation + buyer notification, duplicate guard); pause/delete call backend + resync; buyer cards now derive qty/price from real RFQs/mandi | FIXED — browser+DB verified (`PRP-…` proposal created, duplicate → 409) |
| BUG-106 | Farmer orders: Accept → next actions disappeared | UI checked `ACCEPTED`/`READY_FOR_PICKUP`; backend returns `CONFIRMED`/`READY_FOR_DISPATCH` | Aligned tabs, metrics, card + drawer actions; Track Shipment navigates; real notes/shipment status; PENDING payment no longer labelled "Secured in Escrow" | FIXED |
| BUG-107 | Price-range sliders hid premium crops | ₹20–80 × ₹45 capped at ₹4,500 | Absolute ₹/qtl sliders 0–10,000 on farmer + buyer marketplaces, actually applied to filters | FIXED |
| BUG-108 | Buyer order failures shown as "Order placed!"; paid orders still offered Pay Now | Checked `res.error` (doesn't exist); payment guard used non-existent `COMPLETED`/`ESCROW` statuses | `res.success === false` checks everywhere (buyer marketplace, FPO orders/logistics, buyer cancel/confirm); Pay guard uses `PAID/PROCESSING/REFUNDED` | FIXED |
| BUG-109 | Buyer procurement: RFQ submit was a timer; subscriptions were 3 hardcoded rows; RFQ/Subscription history permanently empty | No calls made; no subscription model | RFQ → `POST /buyer/requirements`; new `BuyerSubscription` model + CRUD endpoints (price snapshot from mandi, pause/resume/cancel/reorder); history lists real rows | FIXED — browser-verified create/pause/history |
| BUG-110 | FPO membership add/remove mutated in-memory roster only | `db.fpoFarmers.push/splice` | `httpFpo.addFarmer/removeFarmer` + resync; routed `FpoFarmers.tsx` gained the missing Remove action | FIXED — API round-trip verified (add 201 → remove 200) |
| BUG-111 | `/fpo/notifications` opened the FPO Dashboard | Route mapped to Dashboard | New `FpoNotificationsPage` (real feed, mark-read/read-all persist) | FIXED — browser-verified (29 rows, read persists after reload) |
| BUG-112 | `/admin/dashboard` governance panels 404'd | Endpoints existed in `governance.ts` but duplicate implementations shadowed/misrouted in an earlier pass | Single governance implementation kept (`governance.ts`); duplicate drafts removed; dashboard UI treats `UNDER_REVIEW` as open | FIXED — 0 API errors on dashboard; grievance resolve persisted via escrow |
| BUG-113 | Admin "Prepare settlement batch" was session-only React state | No ledger | New `SettlementBatch` model + `POST /admin/settlements/batch` (server-recomputed amounts, idempotent); list overlays persisted status | FIXED — API-verified create → SETTLED → re-run skips |
| BUG-114 | Statement/digest/collection-plan buttons only set notices | No output produced | Real CSV downloads (payments statement, buyer digest, payout batch, collection plan) with truthful notices | FIXED |
| BUG-115 | FPO grade save was local-only; inventory "Avg Grade" showed crop category | Store mutation; `/fpo/inventory` never returned a grade | Grade persists via `PATCH /fpo/listings/:id` per lot; backend computes avgGrade from listing grades; sync no longer falls back to category | FIXED |
| BUG-116 | Settings notification toggles reset on refresh | `useState` only | Persist per-account in localStorage (`kn_notif_prefs_<email>`), matching the on-page disclosure | FIXED — browser-verified across reload |
| BUG-117 | Buyer shortlist / price alerts / preferred suppliers reset on reload | `useState` only | localStorage persistence (`kn_buyer_saved`, `kn_buyer_alerts`, `kn_buyer_preferred`) | FIXED |
| BUG-118 | Fake ETA invented from order-id hash; ungraded suppliers showed 4 filled stars | Deterministic fabrication | ETA shows "Not scheduled" without a shipment record; stars use real rating (0 when ungraded) | FIXED |
| BUG-119 | Test-data pollution (21 junk listings, 32 orders + dependents) | Repeated audit-script runs | `server/prisma/clean-audit-data.mjs` (dry-run + FK-ordered purge incl. notifications/blockchain/escrow/scans); DB left with 69 real listings | FIXED |
| BUG-120 | Farm name entered in Add Farm never displayed | Store Farm type dropped `name`; card titled by location | `name` carried through sync + card prefers name | FIXED — browser-verified |

### Notes on intentional demo behaviours (unchanged, documented)

- **Password login is now credential-checked** (BUG-124): `POST /api/auth/login` verifies the bcrypt hash, returns 401 for wrong passwords and unknown emails (no account enumeration), 403 for suspended accounts, and never auto-creates accounts or rewrites roles. Demo accounts keep `password123`.
- **OTP has no SMS gateway**: the server returns the code inline (`devCode`) and the login UI labels it as demo delivery. Verification itself is fully server-side.
- **Mandi demo series is current**: the 30 seeded observations were rolled forward to 2026-12-11 preserving intra-series spacing; the UI still discloses the observation date and that this is a demo series, not a live feed.
- One seed dispute was resolved during verification (escrow FULL_REFUND) and one FPO settlement batch was prepared then removed by cleanup; F101's FPO membership was restored after the remove-request test.

| BUG-121 | AI Route Optimization always reported 0% savings; fleet planning claimed 100% from an empty plan; modal showed no route | Naive baseline measured the NN-constructed tour (`route.service.ts` used `ordered`, not the as-entered order); greedy NN alone can lose to the entered order; per-shipment optimize has exactly one legal sequence; fleet grouping dumped oversized loads onto a vehicle whose capacity gate then sequenced nothing (0 km plan → fake 100% saving); shipment list was unscoped so UI/fleet counts disagreed | Baseline = original input order; solver now tries **both** NN and precedence-repaired entered-order candidates (each 2-opt improved) and keeps the shorter legal tour; new `POST /logistics/optimize-fleet` pools all active shipments onto fleet vehicles (`planFleet` + per-vehicle optimize) with separate-trips baseline, oversized-load warnings, and a guard that never claims savings from a partial plan; shipment list + fleet share one role scope; modal renders the optimized stop sequence, warnings, fleet totals/groups and Save-fleet-plan | FIXED — API-verified: poor entered order 1,498.8 → 1,064.9 km (29%); farmer fleet 369.9 → 187 km (49.4%, 2 shipments, overload warned); browser-verified modal incl. fleet CTA/panel, FPO+buyer logistics pages unaffected |

| BUG-122 | Scheme "Apply" links opened PDFs instead of portals (2,391/4,693 live schemes); dead/wrong curated links; matcher returned 0 eligible for everyone | Live catalogue merged `apply_url`+`official_url` (apply_url is usually a guideline PDF); curated S10 soilhealthcard.gov.in dead, S11 MoFPI deep path 404, S15 pkvy.dac.gov.in dead (all HTTP-verified); `eligibility_state` is a JSON-array string (`["Maharashtra"]`) compared by equality → never matched; profile lacked crops/member-count so crop fit and FPO gates could never pass | Links split into `applyUrl` (website only) / `officialUrl` / `guidelinesUrl` (PDFs) server-side; curated URLs replaced with verified-live homes (soilhealth.dac.gov.in, mofpi.gov.in, myscheme.gov.in/schemes/pkvy — all probed HTTP 200); matcher parses JSON-array states, enriches profile with actual crops (farmer/FPO/buyer) + FPO member count, adds crop-fit/text-relevance scoring; cards gained direct Apply buttons; detail modal shows all three link types | FIXED — API: 0 PDF applyUrls on page 1, 69 eligible (farmer, crops incl. Pomegranate matched), FPO 44, buyer 115; browser: Top Matches render, 24 card Apply buttons, modal Official links with portal/PDF split, 0 errors |

| BUG-123 | Cross-role order deadlock + invisible listings + stuck demo mode (user-reported: create in marketplace, different orders in farmer/FPO) | (1) Pay endpoint only accepted PENDING_PAYMENT: farmer accept/prep first, order unpayable forever, no escrow, confirm-delivery impossible. (2) Routed BuyerOrders page (components/) was read-only — fake Refresh/Track/Invoice buttons, no Pay/Confirm/Cancel at all. (3) Buyer marketplace ×45 price heuristic computed kg-unit listings as ~₹126,000/q, filtering every UI-created listing out. (4) Browsers that stored demo mode before live became default stayed in demo forever (local-only orders overwritten by sync = different orders). (5) Post-commit side effect in order create referenced block-scoped sellerListing → committed orders returned 400. (6) GET /orders/:id, PATCH status, pay/confirm/cancel had no ownership checks; FPO orders scope leaked member farmers direct orders | Pay payable from any pre-shipment unpaid state (deny-list), idempotent re-pay, fulfilment status preserved on payment; ship blocked until escrow funded (farmer/FPO/generic-PATCH); routed BuyerOrders gained real Pay/Confirm/Cancel (syncNow refresh), working Invoice PDF download + Track navigation; price filter uses displayed ₹/q directly; demo-mode v2 migration (legacy stored demo → live, explicit toggle honored); order-create reservation atomic ($transaction + guarded decrement, 409 on race) with fail-safe post-commit notifications/proofs; ownership checks on order read/pay/confirm/PATCH/cancel; FPO scope = own-tagged listings (+ tag-on-accept for quoted member listings, quote candidates exclude other FPOs tagged listings); farmer order search includes orderNumber; Add Produce gained variety/description/unit/FPO/image fields + publish mints traceability batch (listing.batchCode), reserved/sold derived from live orders | FIXED — API suite 34/34 (_workflow-test.mjs): create→reserve 460→360→accept→pay HELD→ship→confirm RELEASED→cancel restores stock; RFQ→quote→accept→orders on both sides; aggregation→FPO listing→purchase; permissions 403s. Browser chain (_e2e-connectivity2.mjs): buyer UI order → farmer UI sees/actions → handover blocked pre-pay → buyer UI Pay → farmer handover → buyer UI Confirm; legacy-demo browser boots live and POSTs to server. Sweep 99/99 |

| BUG-124 | Remaining demo-quality gaps: password login accepted any credentials and auto-created accounts; mandi demo series was 79 days stale; payment screens implied real escrow | Demo shortcut in `/api/auth/login` (auto-create + role inference); seed `marketPrice.date` fixed at 2026-09-23; payment UI copy said "secured in escrow" with no simulation disclosure | Login now verifies the stored bcrypt hash (400 missing fields, 401 bad credentials, 403 suspended), never creates users or changes roles; mandi observations rolled to 2026-12-11 with spacing preserved; buyer + farmer/FPO/Admin payments screens carry an explicit "simulated payments, no real money moves" notice; connectivity test artifacts purged with stock restored via new `prisma/clean-connectivity-tests.mjs` | FIXED — auth suite 7/7 (correct login 200, wrong password 401, unknown email 401 + no row created, register→login 200, suspend→403, cleanup ok); mandi max date 2026-12-11; API workflow suite re-run 34/34; both cleanup scripts dry-run to zero artifacts |

| BUG-125 | Landing/marketing previews overstated real-world protections and freshness | Static mock marketplace labelled "Real-Time Farm Direct Exchange" and "LIVE STREAM"; copy claimed "100% funds secured in RBI regulated nodal account", "RBI authorized nodal accounts", NABL/PM-KISAN/e-NAM integrations, and ISO 9001 certification | Added a site-wide footer disclosure (payments, escrow, logistics and market data are simulated; no certification or regulatory approval claimed); rewrote escrow copy to "escrow-style ... simulated in this demo"; removed RBI/NABL/integration claims; labelled the dashboard, FPO and marketplace previews "illustrative"/"sample"; the real `/marketplace` route and payment screens are unchanged | FIXED — frontend + server typecheck clean; copy-only change covered by the non-admin browser sweep |

| BUG-126 | Wrong-password login showed "Session expired" and could fall through to a tokenless mock login | Both HTTP layers treated every 401 as an expired session; the auth client also ran the offline fallback on login 401s, returning a mock success without a token | 401s from auth attempts now surface the server's `Invalid email or password` without clearing or redirecting; auth endpoints bypass the mock fallback; genuine expired-session redirects are unchanged | FIXED — browser checks 9/9: wrong password stays on `/login` with the credential message, farmer/buyer demo logins route correctly, payment notices and mandi date verified |
