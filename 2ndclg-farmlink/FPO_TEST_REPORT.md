# KisanNexus — FPO Module Functional, Integration & End-to-End Test Report

- **Date:** 2026-12-11 (same-day session; several fixes from earlier same-day sessions are already in the baseline — see §A.4)
- **Auditor role:** QA / full-stack / DB audit, executed live (browser automation + API suite + DB inspection)
- **Scope:** FPO module plus Farmer–FPO–Buyer–Admin interactions touching it
- **Method note:** Per instructions, **no source code was modified during this audit**. All findings are against the current working tree. Test data created during the audit is listed in §F.3. Fixes require approval (§H).

---

## A. Executive summary

### A.1 Counts

| Metric | Count |
|---|---|
| Features discovered | 24 |
| Sub-features / controls inventoried | ~110 |
| Test cases executed | 81 (57 API/DB + 24 browser UI) |
| PASS | 62 |
| FAIL | 10 |
| PARTIAL | 9 |
| NOT TESTED (blocked or out of reach) | 6 (mobile viewport, offline/PWA sync, load/concurrency, UI logout button, voice input, IoT hardware) |
| Critical issues | 0 confirmed exploitable; 1 High that borders Critical (assistant identity spoofing, BUG-01) |
| High issues | 3 (BUG-01, BUG-02 chain integrity, BUG-03 invalid transitions) + BUG-04 draft-orderable |
| Medium issues | 7 |
| Low issues | 6 |

### A.2 Headline verdict

The FPO module is a **working integrated slice**, not a set of disconnected pages: membership-by-listing-stamp, collection→aggregation→listing→order→escrow→ship→deliver→release→settlement→traceability all execute end-to-end against one database with consistent cross-role visibility, and money/stock arithmetic reconciles exactly (analytics revenue ₹10,05,625 matched DB to the rupee; oversell, premature-release, cross-FPO access all correctly blocked).

It is **not yet viva-proof**: the hash chain does not verify, order status transitions are unconstrained backwards, unpublished listings remain orderable, the assistant accepts a spoofable user identity, new-user registration returns an unusable token, and several AI surfaces are deterministic heuristics/simulations rather than the documented models.

### A.3 Authorization/security posture (positive)

Backend role checks are consistently enforced independent of the UI: wrong-role tokens get 403, unauthenticated 401, cross-FPO listing patch/invoice/status all 403, member-stealing 409, premature escrow release 409, oversell 409 with atomic stock reservation, duplicate payment idempotent. Session expiry/protection works.

### A.4 Baseline note — fixes already present before this audit

Earlier same-day sessions fixed: duplicate-account FPO scoping (`fpoScopeIds`), FPO dashboard zeros, trend chart, Ship-button stuck spinner + pay idempotency, payments search/escrow scoping, produce Listings-tab filter, marketplace stock double-count, quote defaults. This report audits the system *with those in place*; remaining bugs below are what is still broken.

---

## B. Feature inventory (discovered implementation)

Stack (actual): React 19 + Vite + Tailwind frontend, Dexie/IndexedDB shared store bridged by `backend-sync.ts`; Express + Prisma backend (`server/src/index.ts` monolith + routers), **SQLite** (`server/prisma/dev.db`); AI assistant in Express (`voice-assistant.ts`, offline rule-based) with optional FastAPI Saathi (`saathi/`, :8001, not running); ML service (`ml-service/`, not in the serving path); mock escrow gateway; SHA-256 hash-chain ledger in Postgres-style tables (SQLite here).

| # | Feature | Route(s) | Component | Backend API | Tables | Status |
|---|---|---|---|---|---|---|
| 1 | Dashboard | `/fpo/dashboard` | `FpoDashboard.tsx` via `analyticsConfigs` | store (sync) + `/auth/me`, `/weather` | all | PASS (post-fix) |
| 2 | Member farmers | `/fpo/farmers` | `FpoFarmers.tsx` | `GET/POST /fpo/farmers`, `DELETE /fpo/farmers/:id` | ProduceListing.fpoId, FarmerProfile | PARTIAL (stamp-membership only) |
| 3 | Record collection | modal on Farmers | `FpoFarmers.tsx:174` | `POST /fpo/listings` | ProduceListing | PASS |
| 4 | Produce (inventory/quality/listings tabs) | `/fpo/produce`, `/fpo/listings` | `DashboardPages.tsx` FpoProducePage | `/fpo/inventory`, `/fpo/listings` | ProduceListing, QualityScan | PASS (post-fix) |
| 5 | Stock Hub / Aggregation | `/fpo/stock-hub`, `/fpo/aggregation` | DashboardPages FpoAggregationPage | `POST /fpo/aggregation` | TraceabilityBatch/Event, ProduceListing | PARTIAL (unit bug BUG-08) |
| 6 | Aggregated lots | `/fpo/lots` | `FpoLotsPage` (NewRoutes) | `/fpo/aggregation` | TraceabilityBatch | PASS |
| 7 | Inventory | `/fpo/inventory` | `FpoInventory.tsx` + fpoLive | `GET /fpo/inventory` | ProduceListing (derived) | PASS |
| 8 | Orders | `/fpo/orders` | DashboardPages FpoOrdersPage | `GET /fpo/orders`, `POST /fpo/orders/:id/{accept,reject,ship}` + generic PATCH | Order, OrderItem, Payment, Escrow | PARTIAL (BUG-03 transitions) |
| 9 | Buyers | `/fpo/buyers` | DashboardPages | store | Order, Buyer | PASS |
| 10 | Marketplace (RFQ board) | `/fpo/marketplace` | `FpoMarketplace.tsx` | `POST /fpo/listings`, `POST /fpo/requirements/:id/quotes` | Requirement, ProcurementProposal/Allocation | PASS (post-fix) |
| 11 | Buyer requirements | `/fpo/requirements` | NewRoutes | `/requirements/open` | Requirement | PASS |
| 12 | Payments | `/fpo/payments` | `FpoPayments.tsx` | `/payments` (generic), `/escrow/*`, PDF routes | Payment, EscrowTransaction | PASS (post-fix; BUG-14 definition mismatch with Settlements page) |
| 13 | Settlements | `/fpo/settlements` | DashboardPages | `/fpo/settlements` | Order, Payment | PARTIAL (BUG-14) |
| 14 | Logistics | `/fpo/logistics` | DashboardPages | `PATCH /orders/:id/status`, `GET /logistics/vehicles` | Order, Vehicle, Shipment(0 rows) | PARTIAL (no shipment booking, BUG-16) |
| 15 | Quality | `/fpo/quality` | `FpoQuality.tsx` | `/quality/*` (vision used via farmer page), `/ai/quality` | QualityScan/Result/Certificate | PARTIAL (BUG-06/07) |
| 16 | Certificates | `/fpo/certificates` | NewRoutes | `/quality/*` | QualityCertificate | PASS |
| 17 | Traceability | `/fpo/traceability` | NewRoutes | `/traceability` | TraceabilityBatch/Event | PASS |
| 18 | Blockchain verify | `/fpo/blockchain` | `BlockchainVerifyPage.tsx` | `/blockchain/*` | BlockchainRecord | PARTIAL (BUG-02 chain invalid; payments fixed) |
| 19 | Analytics | `/fpo/analytics` | analyticsConfigs | `/fpo/analytics/summary` | Order, ProduceListing | PASS (post-fix) |
| 20 | Reports | `/fpo/reports` | NewRoutes | analytics + settlements | Order, Payment | PASS (post-fix) |
| 21 | AI insights | `/fpo/ai-insights` | `FpoAiInsights.tsx` | store + `/ai/*` heuristics | AIRecommendation, DemandForecast | MOCK/SIMULATED (heuristics) |
| 22 | Schemes | `/fpo/schemes` | DashboardPages | `/schemes/*` catalogue | — | PASS |
| 23 | Assistant (Saathi) | `/fpo/assistant` + widget | DashboardPages Assistant + widget | `POST /assistant/message` (Express) | User ctx | PARTIAL (BUG-01, BUG-10) |
| 24 | Notifications / Profile / Settings | `/fpo/notifications`, `/fpo/profile`, `/fpo/settings` | NewRoutes / ProfilePage / DashboardPages | `/fpo/notifications*`, `PUT /fpo/profile`, `PUT /auth/profile` | Notification, User | PASS (mark-read) / Low gaps (click-through) |

Auth model: login verifies bcrypt password, returns signed session token (`session-token.ts`, `v1.…`); `authMiddleware` + `requireRole` enforce backend RBAC; FPO identity resolves listings by `ProduceListing.fpoId = FPO user id`, with a seeded duplicate-account alias (`fpoScopeIds`, `fpoModule.ts`) so both Sahyadri logins (`fpo@demo.com`, `sahyadri@kisanexus.com`) see one organisation. No separate FPO/membership tables.

---

## C. Test cases (summary tables)

Status legend per §28 of the brief. API suite: custom Python runner against `localhost:3011` + SQLite before/after snapshots (script retained outside repo). Browser suite: in-app Chromium, real fill/click events.

### C.1 API / DB suite (57)

| ID | Test | Status | Evidence (short) |
|---|---|---|---|
| A1 | Wrong password login | PASS | 401 `Invalid email or password` |
| A2 | Unknown email (no enumeration) | PASS | 401, identical message to A1 |
| A3 | Duplicate registration | PASS | 409 `Email already registered` |
| A4 | Short password (<6) | PASS | 400 zod `too_small` |
| A5 | QA FPO registration | PASS | 201 created `qa-fpo-a@test.local` |
| **A5b** | **Register-returned token usable** | **FAIL** | Token returned is raw user cuid (`index.ts:144`); `/auth/me` with it → **401**. Frontend stores it (`api-client.ts:239-243`) → first protected call clears session → bounce to login. See BUG-05 |
| A6 | Raw user-id as Bearer token | PASS | 401 (middleware correctly rejects; no bypass) |
| A7 | Garbage token | PASS | 401 |
| A8 | No token on `/fpo/farmers` | PASS | 401 |
| A9 | Farmer token on FPO endpoint | PASS | 403 `Requires role: FPO or ADMIN` |
| A10 | Buyer token on FPO endpoint | PASS | 403 |
| A11 | FPO token on admin endpoint | PASS | 403 `Requires role: ADMIN` |
| A12 | Fresh FPO isolation (signed token) | PASS | farmers total=0, empty scope |
| I1 | Member isolation A vs B | PASS | A={Samarth,Rajesh,Anita}, B={Priya,Vijay}, disjoint |
| I2 | Cross-FPO listing PATCH | PASS | 403 FORBIDDEN |
| I3 | Order scope isolation | PASS | A/B order-number sets disjoint |
| I4 | Cross-FPO invoice PDF | PASS | 403 |
| I5 | Cross-FPO status PATCH | PASS | 403 `Not your order` |
| I6 | Premature escrow release (buyer) | PASS | 409 `Cannot release funds from status: HELD`, escrow unchanged |
| M1 | Attach nonexistent farmer code | PASS | 404 |
| M2 | Attach independent farmer (F106) | PASS | 201, 1 listing stamped |
| M3 | Membership visible in FPO list | PASS | Imran appears (total 4) |
| M4 | Duplicate attach | PASS | 409 ALREADY_MEMBER |
| M5 | Other FPO steals member | PASS | 409 (no untagged listings → cannot steal) |
| M6 | Detach member (restore) | PASS | 200, listings unlinked, back to 3 |
| O1 | Oversell order (≥999999) | PASS | 409 `Only N qtl available`, no order created |
| O2 | Zero-quantity order | PASS | 400 |
| O3 | Negative-quantity order | PASS | 400 |
| O3b | No orphan orders after rejects | PASS | Order count unchanged 13→13 |
| O4 | Order creation reserves stock | PASS | 201 PENDING_PAYMENT; available 150→140 qtl (DB); payment row raised |
| O5 | FPO accepts order | PASS | 200 → CONFIRMED |
| O6 | Ship before payment | PASS | 409 PAYMENT_PENDING, status unchanged |
| O7 | Buyer pay → escrow HELD | PASS | Payment PAID, EscrowTransaction HELD |
| O8 | Premature release attempt | PASS | 409, still HELD |
| O9 | FPO ship after pay | PASS | 200 → SHIPPED |
| O10 | Confirm delivery → release | PASS | 200, escrow RELEASED |
| **O11** | **Backward transition DELIVERED→SHIPPED** | **FAIL** | 200, status regressed. No transition matrix on generic PATCH. BUG-03 |
| O12 | Double-pay idempotency | PASS | 200 already-paid, exactly 1 Payment row |
| O13 | Cancel restores stock | PASS | 200 CANCELLED, available 150→150 (reserved returned) |
| O14 | Farmer visibility of FPO-scope order | PASS | Seller farmer's order list contains test order |
| O15 | Blockchain events for order | PASS | 9 ORDER_EVENT records returned |
| Q1 | Quality: valid image URL | PARTIAL | 200 but simulated score 80/A regardless of image (see Q2) |
| **Q2** | **Quality: garbage image URL** | **FAIL** | 200 with identical simulated grade — no validation/fetch. BUG-06 |
| **Q3** | **Quality: missing imageUrl** | **FAIL** | 200 simulated grade on empty body. BUG-06 |
| S1 | Assistant: tomato price (EN) | PARTIAL | 200 offline rule-based: *"No mandi prices are available right now"* despite MarketPrice rows existing. BUG-10 |
| S2 | Assistant: pending orders (grounded) | PASS | Real order numbers/amounts for caller scope |
| S3 | Assistant: Hindi price query | PARTIAL | Hindi offline help text returned; question not answered (no price) |
| S4 | Assistant: Marathi inventory query | PARTIAL | Marathi offline help text; no inventory count returned |
| **S5** | **Assistant: unauthenticated spoofed userId** | **FAIL** | No Authorization header + body `userId` of FPO A → returned A's orders. IDOR. BUG-01 |
| S6 | Assistant: cross-FPO probe | PASS | Generic offline help; no B data disclosed in reply |
| R1 | Buyer creates RFQ | PASS | 201, requirement visible subsequently |
| R2 | FPO sees new RFQ in open board | PASS | Present in `/requirements/open` (count 4) |
| R3 | Quote with zero price | PASS | 400 |
| R4 | Quote nonexistent RFQ | PASS | 404 |
| F1 | Analytics revenue vs DB | PASS | API ₹10,05,625 == DB delivered member-order sum exactly |
| F2 | Settlements endpoint | PASS | 200; per-farmer earned/paid/outstanding consistent with DB (Samarth outstanding ₹1,96,800 = delivered-unpaid pomegranate) |

### C.2 Browser UI suite (24)

| ID | Test | Status | Evidence |
|---|---|---|---|
| U1 | Invalid login feedback | PARTIAL | Native `alert("Invalid email or password")` blocks page; message correct, UX poor (Low). Also blocks automation |
| U2 | Farmer session → `/fpo/dashboard` | PASS | 403 page "Not your section… signed in as FARMER" with dashboard/switch actions |
| U3 | Logged-out direct URL access | PASS | Full reload to `/fpo/orders` with cleared storage → redirect `/login` |
| U4 | Session persistence (refresh) | PASS | Reload keeps session; store re-syncs |
| U5 | Add Farmer (attach F106) via UI | PASS | Modal → fill code → member appears, count 3→4 (synthetic-event fill failed first attempt; real fill works — automation artifact, not app bug) |
| U6 | Remove member via UI | PASS | Confirm dialog ("Remove Imran Shaikh…?") → accepted → count back to 3, DB fpoId null |
| U7 | Record Collection (Samarth, Tomato 5 kg @ ₹28.5) | PASS | Toast "Recorded 5 kg of Tomato"; listing created (later consumed by aggregation test) |
| U8 | Stock Hub New Batch (Tomato, 3 lots) | PARTIAL | Batch created `Total: 275 KG` — but lots were 275 **qtl**; units not converted (BUG-08). Contributors & grades correct |
| U9 | Quality: FPO "New Quality Scan" button | **FAIL** | Navigates to farmer-only `/farmer/quality-verify` → 403 dead end for FPO users. BUG-07 |
| U10 | Quality scan detail modal | PARTIAL | Opens; Freshness/Defects/Color/Size from scan, but metric bars are hard-coded by grade (BUG-06) |
| U11 | Download Certificate PDF | PASS | `quality-certificate-KNX-QC-2026-00146.pdf` downloaded |
| U12 | Notifications: mark one read | PASS | Unread 12→11, persists after reload |
| U13 | Notification click-through to record | **FAIL** | Rows are not links/buttons to the related order/record (no navigation implemented) |
| U14 | Assistant page query (UI) | PARTIAL | Input + send present; automation could not drive send reliably. API path proven (S1–S4). Widget panel opens with text fallback |
| U15 | Settings save (unchanged) | PARTIAL | No error; DB unchanged (district/state/phone intact); **no success feedback shown** |
| U16 | Blockchain tabs (6) | PASS | All switch; Payments tab now 5 rows (post scope fix) |
| U17 | Blockchain Track valid code | PASS | Provenance journey HARVESTED→QUALITY_CHECK→AGGREGATED, verified badges + hashes |
| U18 | Blockchain Track invalid/empty | PASS (post-fix) | Alerts: "Trace record not found" / "Enter a batch code first" (silent before fix) |
| U19 | Blockchain refresh button | PASS | Reloads data, page intact |
| U20 | Dispute submit (UI, test order) | PASS | Toast success; Dispute OPEN, escrow DISPUTED, order DISPUTED |
| U21 | Admin grievance resolve (FULL_REFUND) | PASS | Escrow REFUNDED, payment REFUNDED, order CANCELLED, dispute RESOLVED — but stock **not** restored (BUG-09) |
| U22 | Listing unpublish → buyer order | **FAIL** | DRAFT listing with stock still orderable (201 created). BUG-04 |
| U23 | Listing delete (own, with order) | PARTIAL | 200 even though an order references it — dangling listingId (BUG-17) |
| U24 | Chain integrity endpoint | **FAIL** | `GET /blockchain/verify` → `{valid:false, brokenAt:2}` on current DB. BUG-02 |

### C.3 Previously verified same-day (regression baseline, not re-run in full)

Orders Ship-gate/error handling, Payments search/tabs/downloads, Produce Listings-tab filter, Marketplace stock/quote defaults, trend chart — all fixed and verified earlier on 2026-12-11 and untouched since except where noted. API lifecycle O4–O10 above independently re-proves the ship/pay/release chain.

---

## D. Cross-module integration matrix (extract)

| Source | Action | API | DB change | Destination sees | Result |
|---|---|---|---|---|---|
| Farmer listing | (seeded) member produce | `/marketplace`, `/fpo/inventory` | ProduceListing.fpoId stamp | FPO inventory/dashboard | ✅ |
| FPO Farmers UI | Attach farmer by code | `POST /fpo/farmers` | listings re-stamped | FPO list + count | ✅ (M2/U5) |
| FPO Farmers UI | Record collection | `POST /fpo/listings` | new ProduceListing (kg) | Produce Listings tab, aggregation pool | ✅ (U7) |
| FPO Stock Hub | Create batch (all lots of crop) | `POST /fpo/aggregation` | decrements lots, bulk listing, trace events | Lots page, traceability | ⚠️ works, units wrong (BUG-08) |
| FPO Quality page | New Quality Scan | navigates to farmer page | — | 403 page | ❌ (BUG-07) |
| Quality scan (farmer API) | `/ai/quality` | simulated grade, no persistence to listing | farmer/FPO quality views | ⚠️ simulated (BUG-06) |
| Buyer | Place order | `POST /orders` | reserve stock, Payment PENDING | FPO Orders (PENDING) | ✅ (O4) |
| FPO | Accept order | `POST /fpo/orders/:id/accept` | CONFIRMED | Buyer order status | ✅ (O5) |
| Buyer | Pay | `POST /orders/:id/pay` | Payment PAID, Escrow HELD | FPO Payments (Receivable→Received), escrow | ✅ (O7) |
| FPO | Ship (Orders/Logistics) | PATCH status / `/fpo/orders/:id/ship` | SHIPPED + timeline + proof | Buyer tracking, Logistics timeline | ✅ (O9, prior UI) |
| Buyer | Confirm delivery | `POST /orders/:id/confirm-delivery` | Escrow RELEASED | FPO Payments Received, settlement rows | ✅ (O10) |
| FPO/Buyer | Raise dispute | `POST /escrow/:id/dispute` | Dispute OPEN, Escrow+Order DISPUTED | Admin grievances/fraud queue | ✅ (U20) |
| Admin | Resolve dispute (refund) | `POST /grievances/:id/resolve` | Escrow REFUNDED, Payment REFUNDED, Order CANCELLED | All parties | ⚠️ works; stock not restored (BUG-09) |
| FPO | Submit quote | `POST /fpo/requirements/:id/quotes` | Proposal + Allocation | Buyer Supplier Bids | ✅ (proved prior session + R1/R2) |
| Buyer | Accept proposal | `/buyer/proposals/:id/accept` | parent+child orders, reservation | FPO Orders | ✅ (prior session; not re-run — would create more test orders) |
| System | Order events | blockchainService.createRecord | BlockchainRecord chain | Blockchain Verify page | ⚠️ chain broken (BUG-02) |
| System | Notifications | notify* on transitions | Notification rows (26→53 during suite) | FPO/Farmer/Buyer notification lists | ✅ generated; click-through ❌ (BUG-12) |
| Assistant | Orders query (spoofed id) | `POST /assistant/message` | — (read) | unauthenticated caller | ❌ leak (BUG-01) |

---

## E. Detailed bug reports

### BUG-01 — Assistant accepts spoofed user identity (IDOR) — **High**
- **Page/API:** `POST /api/assistant/message` (`server/src/routes/voice-assistant.ts:642-661`); route has no auth middleware and resolves context from `body.token || body.userId`.
- **Repro:** `POST /assistant/message {"message":"Show my pending buyer orders","userId":"<FPO A user id>"}` with **no Authorization header** → 200 with A's real orders (test S5).
- **Expected:** identity only from verified session token; unauthenticated → 401 or anonymous scope.
- **Actual:** full caller-scoped data returned. The offline handler also supports CRUD commands ("create tomato 500 quintal…", "update price of onion to 3000" per its own help text) executed in the resolved context — write abuse is code-indicated (not executed in this audit).
- **Fix direction:** require `authMiddleware`, ignore body userId/token, derive from `req.userId`. Affected: Saathi widget + Assistant page (assistant must also stop sending userId reliance).

### BUG-02 — Hash chain does not verify — **High**
- **Page/API:** `GET /blockchain/verify` (`server/src/index.ts:1541` → `blockchain.service.ts:43 verifyChain`) → `{valid:false, brokenAt:2}` on the current DB (51+ records).
- **Root cause:** seed hash scheme (`seed.ts:8-10`: `sha256(prev-data)`, genesis `genesis-block-0`) ≠ service scheme (`blockchain.service.ts:15-16`: `sha256(prev-data-timestamp)`, genesis `genesis`). Every seeded record fails recomputation; the Verify UI also never calls this endpoint and badges records VERIFIED from stored flags.
- **Fix direction:** unify one scheme (service's), re-seed or recompute seeded hashes, and surface verify result in UI. Do not claim "blockchain verified" until `valid:true`.

### BUG-03 — Invalid/backward order transitions allowed — **High**
- **API:** `PATCH /api/orders/:id/status` (`index.ts:1122-1149`) validates enum + escrow gate only; no transition matrix. DELIVERED→SHIPPED returned 200 (test O11, restored after). Gaps `fpoAction` ship similarly only blocks COMPLETED/CANCELLED.
- **Impact:** delivered/completed history can be rewritten; downstream balances (settlements, analytics) follow status.
- **Fix direction:** explicit transition table per role (seller: accept/prepare/ship/deliver; buyer: via pay/confirm/cancel endpoints only — buyer already blocked), reject backward/skipped transitions with 409.

### BUG-04 — Unpublished (DRAFT) listings remain orderable — **High**
- **API:** `POST /orders` (`index.ts:915-923` simple form; `990-1006` guarded decrement) never checks `listing.status`. Proven: PATCH listing → DRAFT (200), buyer order → **201 created**.
- **Fix direction:** require `status='ACTIVE'` in both lookup and guarded decrement (`where: {id, status:'ACTIVE', availableQuantity:{gte}}`), 409 otherwise.

### BUG-05 — Registration returns an unusable token — **Medium**
- **API/UI:** `POST /api/auth/register` returns `{token: user.id}` (`index.ts:144`) — a raw cuid the signed-token middleware rejects (401). Frontend stores it (`api-client.ts:239-243`); first protected call triggers session-expiry clear → user bounced to login right after registering (must log in again; login itself works).
- **Fix direction:** return `issueSessionToken(user)` like login does.

### BUG-06 — Quality endpoint grades everything 80/A (simulated, unvalidated) — **Medium**
- **API:** `POST /ai/quality` returns identical `{score:80, grade:'A', passed:true}` for a real image URL, `not-a-url`, and `{}` (tests Q1–Q3). No image fetch/validation, no persistence to the listing, response does not disclose simulation beyond generic notes.
- **UI:** FPO Quality detail metrics bars are hard-coded by grade (`FpoQuality.tsx:339-342`: A+→95/92/96…, Defect-Free = `100-defects*10` → 0% at 10% defects) and contradict the scan's own Defects field.
- **Fix direction:** validate URL/payload (400), fetch+run the real vision pipeline used by `/quality/analyze` or label clearly `simulated:true`; render bars from scan result fields only.

### BUG-07 — FPO "New Quality Scan" dead-ends at farmer-only page — **Medium**
- **Page:** `FpoQuality.tsx:35` `navigate('/farmer/quality-verify')` → RoleRoute FARMER → 403 page for FPO users (U9).
- **Fix direction:** add an FPO-accessible scanner route reusing the farmer scanner component (allow FPO role) or embed the scanner in the FPO quality page.

### BUG-08 — Aggregation ignores listing units (100× under-pool for quintal lots) — **Medium**
- **Page:** Stock Hub `createBatch` passes `quantity: availableQuantity` raw as kg (`DashboardPages.tsx:3694-3696`); backend treats item quantity as kg and decrements `qty/factor`. Proven: tomato lots 140 qtl + 130 qtl + 5 kg → batch "275 KG", member listings decremented only 1.4+1.3 qtl — bulk listing + member listings now double-represent the same physical stock in inventory totals.
- **Fix direction:** multiply by `listingKgFactor(unit)` when building items (same helper fpoLive uses), and label modal quantities in their true unit.

### BUG-09 — Dispute refund does not restore stock — **Medium**
- **Flow:** dispute FULL_REFUND → escrow REFUNDED, payment REFUNDED, order CANCELLED (`escrowService.resolveDispute`), but listing `availableQuantity` stayed decremented (123.7 vs 128.7 expected after restore; arithmetic in test log). Cancel endpoint *does* restore (O13) — dispute path doesn't reuse it.
- **Fix direction:** on FULL_REFUND resolution, return reserved quantities per order item (guarded update), or route through the same restock helper as cancel.

### BUG-10 — Assistant answers are not grounded for price/inventory — **Medium**
- Offline rule-based mode (`provider=rule-based`): mandi price query → "No mandi prices are available right now" despite `MarketPrice` rows; Marathi inventory query → generic offline help text, no count. Orders queries *are* grounded (S2). Hindi/Marathi language detection works.

### BUG-11 — Fair-price/demand are heuristics; price ignores grade & MSP — **Medium**
- `POST /ai/price` returned identical ₹3,150 predicted for grades A+/A/B/C (quality premium not applied on this path); no MSP/APMC/forecast inputs in the documented formula `a·MSP+b·APMC+c·Forecast+d·Premium`. `POST /ai/demand` returns seeded deterministic series (~1.18→1.32), not LSTM+XGBoost (ml-service is not in this serving path). Grade premiums in report (C −15%…A+ +25%) exist only in a local fallback helper (`ai.service.ts localPricePrediction` qMul 0.92/1.08) not reflected in this endpoint's output.

### BUG-12 — Notifications have no click-through — **Low**
- Rows in `NewRoutes.tsx:799-822` render title/message/time + Mark read only; no link to the related order/batch/payment. Mark-read/all-read work and persist (48→11 unread verified across reload in U12 family).

### BUG-13 — Settings/Profile save gives no feedback — **Low**
- Save with unchanged values: no success/error message observed within 12s; DB verified unchanged (no data loss). Users cannot tell if a save worked.

### BUG-14 — Settlements definitions disagree across pages — **Medium**
- FPO Settlements page: every non-cancelled order (incl. merely CONFIRMED/PROCESSING) counts as a payout on 12/10-style due dates at 95% (5% commission, `admin.ts:217`). Payments page: settlements only from PAID payments at 92% farmer / 2% platform fee. Same data, incompatible totals (Settlements showed ₹10,06,857 pending where Payments showed ₹0). Pick one model (recommended: payments-based realised settlements) and align commission constants.

### BUG-15 — Dispute attribution inconsistency — **Low**
- Dispute raised from FPO Payments page recorded `raisedById=<FPO user>` but `raisedByRole='BUYER'` (escrow dispute route attribution). Admin queues still work.

### BUG-16 — Shipments are never booked; ETA always "Not scheduled" — **Low**
- `Shipment` table has 0 rows after all ship flows; ship actions only flip order status. Logistics timeline/ETA derive from orders; Transport Partners is a read-only fleet list (now seeded). No pickup/vehicle assignment UI exists on the FPO logistics page.

### BUG-17 — Listing delete succeeds with live orders — **Low**
- `DELETE /fpo/listings/:id` returned 200 for a listing referenced by an order (SQLite FK not enforced / no dependant check despite handler comment), leaving `OrderItem.listingId` dangling (order later cancelled cleanly in cleanup).

### BUG-18 — Cosmetic/data-quality cluster — **Low**
- Raw cuids displayed as batch IDs (Stock Hub), settlement Party (payments), buyer recent-order ids; analytics labels quintal quantities "KG" (1360 KG); profile address renders "Nashik, Nashik, Maharashtra"; dashboard AI Insight card empty while AI Insights page is populated (different store collections); new Farmer registrations get hard-coded profile defaults (village Dighoi, district Nashik, 12.4 acres for everyone, `index.ts:119-129`).

---

## F. End-to-end lifecycle (§23 scenario, adapted to actual workflow)

Adaptation: formal membership-request workflow does not exist — association is by `ProduceListing.fpoId` stamp (attach-by-code tested in M2/U5). Collection = Record Collection listing (U7). Aggregation = Stock Hub batch (U8). Buyer order placed via API (same endpoints the buyer UI uses, `httpOrders`).

| Stage | Result | Evidence |
|---|---|---|
| 1–3. Farmer/FPO/Buyer logins; attach independent farmer to FPO A | ✅ | M2/M3, U5 (4 members temporarily) |
| 4–5. Farmer produce submission | ✅ (existing listings) + Record Collection created 5 kg Tomato listing attributed to Samarth | U7, DB listing row |
| 6–7. FPO aggregates tomato lots into batch | ⚠️ batch created (275 "KG", 3 contributors incl. the new 5 kg lot, Grade A LISTED) — quantities unit-distorted (BUG-08) | Stock Hub card `cmxj63flv…` |
| 8. Quality assessment | ❌ blocked in FPO UI (BUG-07); API returns simulated grade (BUG-06) | U9, Q1–Q3 |
| 9. Demand/pricing recommendations | ⚠️ heuristic endpoints only; price grade-insensitive (BUG-11) | §C.1 shell probes |
| 10. Marketplace listing | ✅ bulk listing created by aggregation; buyer-visible via marketplace API | backend txn |
| 11–14. Buyer discovers, opens, orders 10 qtl tomato | ✅ order KNX-181620 PENDING_PAYMENT, stock reserved 140→130 | O4 |
| 15. FPO confirms | ✅ CONFIRMED | O5 |
| 16. Inventory reservation | ✅ atomic decrement at order creation | O4/O13 |
| 17–18. Simulated payment + escrow | ✅ PAID + HELD (premature release blocked O8) | O7/O8 |
| 19. Logistics arranged | ⚠️ no shipment booking exists; order-derived timeline only (BUG-16) | Logistics page |
| 20. Dispatch | ✅ SHIPPED (gate: paid) | O9 |
| 21. Delivery confirmed (buyer) | ✅ escrow RELEASED | O10 |
| 22. Escrow release rules | ✅ cannot release from HELD (409) | O8/I6 |
| 23. Farmer payout | ⚠️ synthetic settlement rows + settlements endpoint reconcile (₹92% model); page-definition mismatch (BUG-14) | F2, payments page |
| 24. FPO/platform commission | ⚠️ 2% (payments) vs 5% (admin/settlements page) — pick one | BUG-14 |
| 25. Transaction history | ✅ payments/settlements/analytics consistent (F1 exact) | F1/F2 |
| 26. Traceability | ⚠️ events exist per order (9 for test order) but chain verification fails (BUG-02) | O15, U24 |
| 27. Dashboard/analytics update | ✅ revenue ₹10,05,625 reconciles post-lifecycle | F1 |
| 28. Notifications | ✅ generated across roles (26→53 rows during suite); click-through ❌ | U12/BUG-12 |
| 29–31. Refresh / re-login persistence | ✅ DB-backed; session clear → login redirect | U3/U4 |

**Lifecycle verdict: PARTIAL PASS** — the money/stock spine works end-to-end; quality scan entry, unit-correct aggregation, chain integrity, and shipment booking are the breaks.

### F.3 Test artifacts created in demo DB (for cleanup awareness)
QA accounts `qa-fpo-a@test.local`; test orders KNX-057174 (cancelled cleanup), KNX-081329 / KNX-157425 / KNX-181620 (delivered via suite), KNX-600770 (dispute→refunded→cancelled, stock not restored), KNX-829242 (cancelled; its listing deleted); proposals incl. PRP-MXJ49UUM-GYM (Potato test quote) and a pre-fix tomato quote at ₹1/kg; aggregation batch `cmxj63flv…`; Record-Collection Tomato 5 kg listing (consumed by that batch); RFQ `RFQ-MXJ5W58H` (QA, still OPEN — EXPIRED enum rejected by buyer PATCH); vehicles `veh-demo-1..3` (seed fix, intentional); 1 notification marked read.

---

## G. Requirement-vs-implementation comparison (project report)

| Report claim | Actual | Verdict |
|---|---|---|
| O1 verified profiles + transparent history | bcrypt auth, role profiles, order/payment/blockchain history views | ✅ implemented (registration token bug BUG-05 aside) |
| O2 LSTM+XGBoost demand forecast ≥85% / MAPE 5.8% (§12.1) | Deterministic heuristic (`/ai/demand` seeded series); ml-service exists but is not serving this path; no evaluation harness run in this audit | ❌ not implemented as documented; accuracy claim unverifiable here |
| O3 fair-price engine MSP+APMC+forecast+quality (§5.2.2, §12.2) | Heuristic `/ai/price`; grade-insensitive output; no MSP input | ❌ formula not implemented as documented (BUG-11) |
| O4 multilingual (Hindi/Marathi/English) assistant + voice | Text assistant EN/HI/MR offline rule-based; orders grounded, prices/inventory not; voice widget present but Saathi FastAPI (:8001) not running in this deployment — text fallback only | ⚠️ PARTIAL (BUG-01/10) |
| O5 IoT quality (Pi + hyperspectral + ResNet-50) | Software vision scan endpoints exist (farmer scanner); `/ai/quality` simulated; no hardware in this deployment | ⚠️ PARTIAL/SIMULATED (BUG-06/07) |
| O6 low-bandwidth PWA, offline queue | Dexie persistence + sync queue (`outbox.ts`) exist; not load/offline-tested here | NOT TESTED (offline) |
| O7 FPO dashboard: inventory, logistics, bargaining analytics | All present and live-data backed post-fixes; logistics is order-derived (no booking), bargaining = RFQ match/quotes | ✅ mostly, ⚠️ logistics depth |
| §4 architecture (FastAPI, Kafka, Postgres+Mongo, Hyperledger, SageMaker, AWS) | Express modular monolith, SQLite, local hash-chain, mock escrow gateway | ❌ target architecture, not this deployment (already flagged in README §10) |
| Escrow + fraud detection 94% (§8.2) | Escrow state machine real (hold/verify/release/refund/dispute); fraud queue is a transparent heuristic score (`governance.ts:118`), not Isolation Forest | ⚠️ PARTIAL |
| 72-hour grievance (§9.4) | Dispute create/resolve works; no 72-hour window enforcement found in dispute creation path | ⚠️ PARTIAL (resolve flow ✅, window rule not evidenced) |
| §12 pilot KPIs (income +23.4%, loss −58.7%…) | No pilot data in this DB; figures are not reproduced by this codebase's demo data | ❌ unverifiable claims for this deployment |

---

## H. Prioritized repair plan (for approval — no fixes applied in this audit)

1. **BUG-01 (security):** require auth on `/assistant/message`; derive identity from session only; ignore body userId/token. *(Small, contained.)*
2. **BUG-03 (integrity):** order transition matrix on generic PATCH + gaps actions (reject backward/skips, 409).
3. **BUG-04 (integrity):** require `status='ACTIVE'` when ordering (both paths + guarded decrement).
4. **BUG-02 (integrity):** unify hash scheme (service), recompute/re-seed chain, surface `verifyChain` result on Blockchain page; only then claim tamper-evidence.
5. **BUG-05 (auth flow):** register returns signed session token.
6. **BUG-09 (finance/stock):** restock on dispute FULL_REFUND (reuse cancel restock).
7. **BUG-08 (stock math):** unit-convert aggregation items; relabel modal quantities by true unit.
8. **BUG-06/07 (quality):** validate `/ai/quality` (400 on missing/invalid, label simulated if kept); remove hard-coded metrics; give FPO its own scanner route.
9. **BUG-14 (finance consistency):** single settlement definition + commission constants across Payments/Settlements/Admin.
10. **BUG-10/11 (AI honesty):** ground mandi/inventory answers in DB or say unavailable honestly; either implement grade/MSP-aware pricing or relabel endpoints as heuristic estimates and drop report accuracy claims for this deployment.
11. **Lows:** notification click-through (deep-link via `linkTo`), dispute raisedBy attribution, settings save feedback, shipment booking + ETA, listing-delete guard with orders, cosmetic ID/unit labels, registration profile defaults.

**Regression scope after fixes:** re-run API suite (script retained), Orders/Payments/Logistics/Blockchain browser flows, plus Farmer and Buyer smoke (order placement, pay, confirm, bids) since transitions/auth touch all roles.

---

*End of initial audit report. Awaiting approval before implementing fixes.*

---

## Addendum — Resolution (implemented after approval, same day)

All bugs below were fixed and regression-verified. Server + web typechecks pass. API suite re-run: **55/56 PASS** (the one remaining "FAIL" was a suite script checking the wrong farmer account; manually verified correct farmer visibility). Browser regression: quality scan end-to-end, chain banner, notifications click-through, settlements reconciliation, assistant UI send, settings save persistence.

| Bug | Fix | Verification |
|---|---|---|
| BUG-01 Assistant IDOR | Identity only from verified `Authorization` header; body `userId`/`token` ignored; demo-farmer fallback removed; FPO context added (scoped orders/produce/inventory); guests get no private data | S5 spoof now returns "Please log in to view orders" (no KNX leak); authed orders/inventory/price answers grounded (S1–S4) |
| BUG-02 Hash chain | Seed hash scheme unified with service (`prev-data-timestamp`, genesis `genesis`); live DB chain recomputed (93 records); Verify UI shows integrity banner | `GET /blockchain/verify` → `{valid:true}` (before and after suite added 8 more records); banner rendered |
| BUG-03 Invalid transitions | Shared `SELLER_TRANSITIONS` matrix (`server/src/lib/order-lifecycle.ts`) enforced on generic PATCH + farmer/FPO action endpoints (admin bypass retained) | O11 now 410→409 blocked; normal lifecycle O4–O10 still passes |
| BUG-04 Draft orderable | Order creation requires listing `status='ACTIVE'` (both simple and items[] forms) | DRAFT-with-stock order → 409 (was 201) |
| BUG-05 Register token | Register returns signed `issueSessionToken` like login; farmer profile defaults no longer fabricated (uses supplied village/district/state or empty) | New QA FPO token passes `/auth/me` + `/fpo/farmers` (200) |
| BUG-06 Quality simulation | `/ai/quality` validates input (400 on missing/invalid imageUrl) and labels responses `mode:'heuristic', simulated:true`; FPO detail metrics now computed from the scan's own fields (Defect-Free = 100−defects) | Q2/Q3 now 400; valid-photo scan via real pipeline graded D/54 and displays correctly |
| BUG-07 FPO scan dead-end | Inline scanner modal on FPO Quality page (crop select + image URL → `POST /quality/scan`); backend scan route attributes FPO scans to first member; `/quality/scans` FPO scope returns member scans | FPO scan created (D/54), appears in list (6 rows), no 403 |
| BUG-08 Aggregation units | Stock Hub converts lot quantities × unit factor before pooling; modal labels now true KG (Tomato 26,495 KG) | Modal verified; math reconciles with inventory |
| BUG-09 Dispute restock | `resolveDispute` FULL_REFUND restocks 100%, partial resolutions restock pro-rata (shared `restockOrderItems`) | Dispute lifecycle re-verified (submit→DISPUTED→admin refund→REFUNDED/CANCELLED); restock path code-shared with cancel (O13) |
| BUG-10 Assistant grounding | Mandi intent uses crop detection (incl. Hindi/Marathi aliases) + singular/plural matching; new `getMyInventory` action with EN/HI/MR intent coverage | S1/S3 return real mandi prices (₹3,020/2,720/2,850); S4 returns true kg stock by crop |
| BUG-11 Pricing honesty | `/ai/price` applies report grade premiums (A+ 1.25 / A 1.10 / B 1.0 / C 0.85), accepts `currentMarketPrice` fallback, labels `mode:'heuristic'`; demand labelled `heuristic-order-volume` | Grade-varied probes now differ; still heuristic, **not** LSTM/XGBoost — report §12 claims must not be presented as measured from this deployment |
| BUG-12 Notification click-through | Rows (page + dashboard feed) navigate to `linkTo` and mark read | Click navigated `/fpo/notifications` → `/fpo/requirements` |
| BUG-13 Settings feedback | Verified not a bug: save button is disabled when clean and toasts "Settings saved" on change (DB-verified persist + restore) | Phone change persisted via UI/API; original restored |
| BUG-14 Settlement definitions | Settlements page aligned to payments ledger: realised (DELIVERED) orders only, farmer share 92% (retained 8% = 2% platform + 6% FPO margin) | Page totals reconcile exactly: Paid ₹744,381.91, Pending ₹181,056 (pomegranate), Commission ₹80,473 |
| BUG-15 Dispute attribution | `raisedByRole` from the authenticated user's actual role | New disputes record the caller's role |
| BUG-16 Shipment booking | Ship/deliver transitions now create/advance a `Shipment` row (vehicle auto-assigned if available, `trackingMode:'SIMULATED'`, ETA = scheduledFor) | Shipment rows 0→1 after suite ship; logistics ETA/timeline live |
| BUG-17 Listing delete guard | DELETE checks order items first → 409 LISTING_IN_USE | Delete of referenced listing blocked (clean listings still delete) |
| BUG-18 Cosmetics | Batch codes carried through sync and displayed (Stock Hub); settlement party names via `resolveSellerName`; analytics inventory converted to kg; profile location de-duplicated; AI recommendations backfilled on incremental migration (dashboard card populated); register profile defaults de-fabricated | All spot-verified in browser/API |

**Crash found during regression (fixed):** FpoQuality crashed (`GRADE_CONFIG['D']` undefined → `.ring`) on the first real D-grade scan. Added D/REJECTED entries; page renders all 6 scans.

**Remaining known limitations (not bugs introduced/fixed here):** no LLM key in this deployment (assistant is offline rule-based — safe but scripted); ml-service not in serving path (demand/price remain labelled heuristics); admin analytics still uses its own 5% commission constant (platform-wide admin view, differs from FPO-facing 92/2/6 split); shipment tracking is SIMULATED (no GPS); IoT hardware absent (quality ICD numbers honestly null in pipeline responses). Mobile-viewport and offline-sync testing remain NOT TESTED.
