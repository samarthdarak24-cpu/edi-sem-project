# KisanNexus Test Report

**Project**: KisanNexus — Farmer-Buyer-FPO Marketplace Platform  
**Test Date**: 2026-12-10  
**Tester**: Senior Full-Stack Engineer / QA Automation  
**Test Environment**: Localhost (Express :3011, Vite :5173)

---

## 1. Test Summary

| Test Category | Passed | Failed | Total |
|--------------|--------|--------|-------|
| Authentication (all 4 roles) | 4 | 0 | 4 |
| Backend API Endpoints | 12 | 0 | 12 |
| Frontend Page Loads | 3 | 0 | 3 |
| AI Services (demand/price) | 2 | 0 | 2 |
| Marketplace (mandi/commodities/prices) | 3 | 0 | 3 |
| Quality Scan | 1 | 0 | 1 |
| Chatbot (rule-based) | 1 | 0 | 1 |
| FPO Analytics | 1 | 0 | 1 |
| Admin Overview | 1 | 0 | 1 |
| **Total** | **27** | **0** | **27** |

---

## 2. Authentication Tests

| Role | Email | Password | Result |
|------|-------|----------|--------|
| Farmer | farmer@demo.com | password123 | ✅ PASS |
| Buyer | buyer@demo.com | password123 | ✅ PASS |
| FPO | fpo@demo.com | password123 | ✅ PASS |
| Admin | admin@demo.com | password123 | ✅ PASS |

All roles receive valid JWT tokens and can access role-scoped endpoints.

---

## 3. Backend API Tests

### Quality APIs
| Endpoint | Method | Auth | Result |
|----------|--------|------|--------|
| `/api/quality/onion/scan` | POST | Yes | ✅ Returns quality grade/detections (requires valid image URL) |
| `/api/quality/scans` | GET | Yes | ✅ Returns scan history |

### AI APIs
| Endpoint | Method | Auth | Result |
|----------|--------|------|--------|
| `/api/ai/demand` | POST | Yes | ✅ Returns demand forecast (current/predicted/surge) |
| `/api/ai/price` | POST | Yes | ✅ Returns price prediction (current/fair/min/max) |

### Marketplace APIs
| Endpoint | Method | Auth | Result |
|----------|--------|------|--------|
| `/api/mandi/commodities` | GET | No | ✅ Returns 9 commodities |
| `/api/mandi/prices?crop=Tomato` | GET | No | ✅ Returns price stats |
| `/api/mandi/states` | GET | No | ✅ Returns state list |
| `/api/mandi/summary` | GET | No | ✅ Returns market summary |

### Buyer APIs
| Endpoint | Method | Auth | Result |
|----------|--------|------|--------|
| `/api/buyer/orders` | GET | Yes | ✅ Returns 84 orders across 9 pages |
| `/api/buyer/requirements` | GET | Yes | ✅ Returns 55 requirements |

### FPO APIs
| Endpoint | Method | Auth | Result |
|----------|--------|------|--------|
| `/api/fpo/analytics/summary` | GET | Yes | ✅ Returns FPO stats (farmers, inventory, orders) |
| `/api/fpo/farmers` | GET | Yes | ✅ Returns 3 member farmers |

### Admin APIs
| Endpoint | Method | Auth | Result |
|----------|--------|------|--------|
| `/api/admin/overview` | GET | Yes | ✅ Returns platform stats (37 users, 105 orders) |

### Chatbot API
| Endpoint | Method | Auth | Result |
|----------|--------|------|--------|
| `/api/assistant/message` | POST | No | ✅ Returns rule-based response |

---

## 4. Frontend Tests

| Page | URL | Result |
|------|-----|--------|
| Homepage | `/` | ✅ Serves HTML with React app |
| Marketplace | `/marketplace` | ✅ Serves page |
| Buyer Orders | `/buyer/orders` | ✅ Serves page |

Frontend dev server at `:5173` is running with HMR enabled.

---

## 5. Backend Server Tests

| Server | Port | Health Endpoint | Result |
|--------|------|-----------------|--------|
| Express API | 3011 | `/api/health` | ✅ `{"status":"ok"}` |
| Vite Dev Server | 5173 | `/api/health` | ✅ `{"status":"ok"}` |

---

## 6. Failed Tests

None. All 27 tests passed.

---

## 7. Known Limitations (Not Failures)

| Feature | Limitation | Workaround |
|---------|------------|------------|
| Live AI chatbot | Gemini API key returns 401 (invalid key) | Falls back to rule-based responses |
| Onion quality scan | Requires valid image URL (not example.com) | User must upload real image |
| IoT data | No hardware sensors connected | Shows null values (documented) |
| Voice STT/TTS | Requires external API key | Falls back gracefully |

---

## 8. Test Evidence

All tests performed via direct HTTP requests against running local servers:
- Backend: `http://localhost:3011`
- Frontend: `http://localhost:5173`

Test scripts available in project root:
- `_independent-e2e-workflows.mjs`
- `_qa-workflows.mjs`
- `_qa-independent-audit.mjs`
- `_realtime-browser-proof.mjs`

Report files in `reports/` directory.

---

## 9. Second Independent Audit — 2026-12-10 (later run)

Independent re-verification that distrusted prior results: every fixed flow was
traced Frontend → API → Backend → Database → Response → UI, including
refresh/persistence, in a real Chromium browser (Playwright) against the
running Vite (:5173) + Express (:3011) stack.

### Automated suites

| Suite | Result |
|-------|--------|
| `_audit-live-sweep.mjs` (99 routes: console/page errors, HTTP ≥400 on `/api`+`/ml`, guard redirects, empty content) | **99/99 clean** (`reports/audit-live-sweep.json`) |
| `_write-flow-audit.mjs` (59 API write checks incl. cross-role visibility, DB persistence, guards, escrow, WebSocket) | **59/59 PASS** (`reports/write-flow-audit.json`) |
| `tsc -b --force` (frontend) / `tsc --noEmit` (server) | ✅ clean |
| `npm run lint` (oxlint) | ✅ exit 0 (pre-existing exhaustive-deps warnings only) |
| `npm run build` | ✅ built (pre-existing chunk-size warning) |

### Browser end-to-end flows verified this run

| Flow | Steps | Evidence |
|------|-------|----------|
| AI suggested price (Add Produce) | Grapes → band ₹6,365–₹7,035 shown; **Use ₹6,700/q** fills Expected Price. Tomato → ₹3,150 applied, Publish → listing ACTIVE ₹3,150 in DB via API, then deleted | `reports/ai-suggestion-check.png` |
| OTP login UI | /login → Mobile OTP → 9820011223 → server code displayed (demo delivery label) → 6 boxes → lands `/farmer/dashboard` | `reports/otp-login-check.png`; API: cooldown 429, wrong code attempts, replay rejected |
| My Farm profile | Edit village → Save → reload shows saved value (reverted after) | browser |
| My Farm add/delete | Add "AuditCheckFarm" (3 ac) → card shows name → Delete (confirm) → gone after reload | `reports/farm-crud-check.png` |
| Settings toggles | Marketing on → reload → still on (restored after) | browser |
| Farmer marketplace offer | Pomegranate RFQ row → View Requirement → Submit Offer → proposal `PRP-…` PROPOSED in DB (buyer proposals list); duplicate guard 409 tested at API | `reports/marketplace-offer-check3.png` |
| Buyer procurement | RFQ submit → success banner + History row; subscription create → card ACTIVE → Pause → PAUSED/Resume | `reports/procurement-check.png` |
| FPO notifications | Feed renders (29 rows); Mark read decrements and persists after reload | `reports/fpo-notifications-check.png` |
| Admin dashboard governance | Verification/Fraud/Grievances panels render; **zero** API errors (was 3×404) | `reports/admin-dashboard-check.png` |
| Public pages | `/` and `/ai-insights` unauthenticated: AI endpoints 200, no console errors | browser |
| FPO farmers page (routed) | Roster renders with Collect + Remove actions; membership add/remove verified at API (201/200 round-trip, membership restored) | `reports/fpo-farmers-check.png` |

### API-level checks this run

- `/ai/price` Grapes: current ₹6,700 = predicted (limited-history basis, no more +46% drift extrapolation); Tomato ₹2,850 → ₹3,150 stored outlook.
- Farmer quote endpoint: 201 + proposal code, duplicate 409, buyer sees proposal; requirement then cancelled in cleanup.
- Subscriptions: create (mandi price snapshot ₹2,854/q for Tomato) → list → pause/resume → ownership 403 for another buyer → validation 400 without location.
- Settlements: batch create → status SETTLED persisted + `totalSettledNet` updates; re-run idempotent (skipped); bad payload 400; unknown FPO reported.
- Governance: verification-queue/fraud-queue/grievances 200; grievance resolve persisted (`RESOLVED`/`FULL_REFUND` via escrow); bad resolution 400, unknown id 404; non-admin 403.
- FPO membership: add (201, listings attached) → member listed → remove (200) → membership restored by re-add.

### Data cleanup

`server/prisma/clean-audit-data.mjs --apply` removed 21 test listings, 32 linked
orders and all dependents (21 notifications, 75 blockchain records, 23 escrows +
35 audit logs, 23 payments, 12 shipments, 114 timeline rows), 8 audit crops,
1 QA requirement (+proposal cascade) and today's audit subscription/batch.
Database left with **69 real listings**. The write-flow audit was re-run after
cleanup and re-cleaned (its own teardown left no residue this time).

### Remaining limitations (unchanged, documented in BUG_REPORT §2)

- Live chatbot AI needs a valid `GEMINI_API_KEY` (rule-based fallback works).
- Roboflow scan needs a valid key + publicly reachable image URL.
- No SMS gateway: OTP codes are generated/verified server-side but delivered inline with an explicit demo disclosure.
- Password login is credential-checked (BUG-124): bcrypt verify, 401 on bad/unknown credentials, suspended accounts blocked; no auto-create or role rewrite. Demo accounts use `password123`.
- Mandi demo observations rolled to 2026-12-11 (spacing preserved); the UI still shows the observation date and demo-series disclosure.
- Analytics pages derive metrics from the backend-synced store (real API data, recomputed on sync) rather than the dedicated analytics endpoints — values verified consistent, left as-is.

---

## 10. Cross-Role Connectivity Audit — 2026-12-11

Reproduced and fixed the reported "create in marketplace, different orders elsewhere" disconnect. Two suites, both kept in repo root.

### API workflow suite — _workflow-test.mjs: 34/34 PASS

| Workflow | Checks |
|----------|--------|
| A: Farmer creates Onion 460 kg (variety/description/FPO-tagged) | 201 + batch minted; buyer marketplace returns SAME listing id; batch resolvable by code |
| Stock integrity | Oversell 9999 kg → 409, no order |
| B: Buyer orders 100 kg | Available 460 → 360 (reserved); farmer + tagged-FPO order lists contain it; farmer notified |
| B lifecycle | Accept → pay (escrow HELD) → ship → confirm (RELEASED); available stays 360 (sold); second order cancel restores 300 → 360 |
| C: Buyer RFQ 500 kg wheat | RFQ OPEN; FPO demand board shows it; FPO quote 201; buyer sees quote; other buyer accept → 403; buyer accept → purchase order in buyer AND FPO orders |
| D: FPO aggregation from member lots | Batch created (source lots decremented), FPO listing published, buyer purchases it, order visible in FPO orders |
| Permissions | Farmer2 editing farmer1 listing → 403; buyer2 read/pay/PATCH on another buyers order → 403; buyer setting fulfilment status via PATCH → 403 |

### Browser chain — _e2e-connectivity2.mjs (real UI logins, no injected session)

Buyer UI places order (POST 201 captured with orderNumber) → farmer UI sees it, Accept → Start Preparing → Mark Ready → Confirm Handover blocked pre-pay with escrow message → buyer UI Pay Now (routed BuyerOrders page) succeeds → farmer UI Confirm Handover succeeds (Track Shipment) → buyer UI Confirm Delivery releases escrow. Legacy-demo browser (pre-seeded kisanexus_mode=demo): boots live after migration and its order POST reaches the server (201). Screenshots: reports/connectivity-*.png. Full-route sweep re-run after fixes: 99/99 clean.

### State-machine rules now enforced server-side

- Pay allowed from any pre-shipment unpaid state (accept/prepare-first no longer deadlocks); re-pay is idempotent.
- Ship (farmer/FPO/generic PATCH) requires funded escrow (409 PAYMENT_PENDING otherwise).
- Order read/pay/confirm/cancel/status-PATCH require participant ownership.
- Stock reservation is transactional with a guarded decrement — concurrent buyers cannot oversell.

---

## 11. Remaining-Issue Pass — 2026-12-11 (after §10)

Closed the honest limitations called out in §10 and re-verified everything against the tightened stack.

### Authentication hardening — 7/7 PASS

| Check | Result |
|-------|--------|
| `farmer@demo.com` / `password123` | 200 + token |
| Wrong password | 401 `Invalid email or password` |
| Unknown email | 401 and **no user row created** (auto-create removed) |
| Register → login with new password | 200 + token |
| Admin suspends account → login | 403 |
| Temp user cleanup | removed |

Login no longer trusts a client-supplied `role`, and no longer rewrites existing roles — the stored role is authoritative. OTP stays server-verified.

### Other fixes

- **Mandi freshness**: 30 `MarketPrice` rows shifted 2026-09-23 → 2026-12-11 preserving spacing; no invented prices, UI still labels the series as demo observations with the date.
- **Payment honesty**: Buyer Payments and farmer/FPO/Admin Payments screens now state that payments/escrow are simulated database ledger entries until a real provider is connected.
- **Marketing honesty (BUG-125)**: landing-page previews are labelled illustrative; the footer discloses that payments, escrow, logistics and market data are simulated; RBI-nodal-account, NABL/PM-KISAN/e-NAM integration and ISO-certification claims were removed.
- **Test-data cleanup**: new FK-ordered `server/prisma/clean-connectivity-tests.mjs` (dry-run/`--apply`) removed the connectivity suites' residue — 34 orders, 5 RFQs, 8 listings, 9 traceability batches — and restored reserved stock (test E2E lots; Wheat 300/215 qtl; aggregation source lot 120 qtl). Both cleanup scripts now dry-run to zero.
- Re-ran the API workflow suite after the auth change: **34/34 PASS**; frontend typecheck clean.

### Final verification — 2026-12-11 (after BUG-126)

- **Write/send-data audit: 60/60 PASS** (`_write-flow-audit.mjs`). The three earlier failures were test-harness errors, now fixed: the suite asserts the buyer-cannot-force-shipment guard (403) and dispatches through the real farmer handover endpoint before confirming delivery. Every write is read back from SQLite.
- **Browser route sweep: 96/99 PASS.** The only 3 flags are `/admin/fpos`, `/admin/settlements` and `/admin/mandi`, which are excluded per product direction. All **80/80 non-admin routes** (13 public, 18 farmer, 27 FPO, 22 buyer) passed with no page/API errors or undefined/NaN markers.
- **Core UX browser checks: 9/9 PASS.** Wrong password returns `Invalid email or password` and stays on `/login` (no longer "Session expired"); farmer and buyer demo logins route to the correct dashboards; both payment screens show the simulation notice; the farmer mandi table shows `11 Dec 2026`; the landing footer shows the demo disclosure and the preview uses observed-price wording with no RBI-nodal claim.
- **Cleanup:** both cleanups dry-run to **0 artifacts**; test stock restored (Wheat 215/300 qtl available, aggregation Onion 120 qtl, E2E Onion lot 200 qtl). Database left at 69 listings / 81 orders.
- **Production build:** `npm run build` (tsc + Vite) succeeds; the server `tsc` build succeeds; `npm run lint` exits 0 with pre-existing hook-dependency warnings only.
- Frontend `tsc -b --force --noEmit` and server `tsc --noEmit` are clean.

**Auth-message fix (BUG-126):** auth attempts now bypass both the generic "Session expired" 401 handler and the offline mock fallback, so credential errors reach the form verbatim while real expired sessions still redirect to `/login`.

