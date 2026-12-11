# KisanNexus API Documentation

**Base URL**: `http://localhost:3011`  
**Auth**: JWT Bearer token in `Authorization: Bearer <token>` header

---

## 1. Authentication

### POST /api/auth/login
Login with an existing account email + password. Credentials are verified against the stored bcrypt hash; the response token carries the account's stored role.
**Body**: `{ email: string, password: string }`  
**Response**: `{ success: true, token: string, user: { id, role, name, email }, farmerId?, buyerId? }`  
**Auth**: None  
**Errors**: `400` missing email/password · `401 Invalid email or password` (wrong password or unknown email — no account enumeration) · `403 Account suspended`

Demo accounts (seeded with `password123`): `farmer@demo.com`, `buyer@demo.com`, `fpo@demo.com`, `admin@demo.com`. Login never auto-creates accounts and never changes an account's role.
### POST /api/auth/register
Register a new user.
**Body**: `{ email, password, role, name, ...role-specific fields }`  
**Auth**: None

### GET /api/auth/me
Get current user profile.
**Auth**: Required

### PUT /api/auth/profile
Update profile.
**Auth**: Required

### PUT /api/auth/password
Change password.
**Body**: `{ currentPassword, newPassword }`  
**Auth**: Required

### POST /api/auth/forgot-password
Request password reset.
**Body**: `{ email: string }`  
**Auth**: None

### POST /api/auth/reset-password
Reset password with token.
**Body**: `{ token, newPassword }`  
**Auth**: None

### POST /api/auth/otp/request
Request OTP for login.
**Body**: `{ email: string }`  
**Auth**: None

### POST /api/auth/otp/verify
Verify OTP and login.
**Body**: `{ email: string, otp: string }`  
**Auth**: None

---

## 2. Marketplace (Mandi Prices)

### GET /api/mandi/commodities
List all traded commodities.
**Auth**: None

### GET /api/mandi/states
List all states with active markets.
**Auth**: None

### GET /api/mandi/summary
Get market summary across all commodities.
**Auth**: None

### GET /api/mandi/prices?crop=<name>
Get price history for a commodity.
**Query**: `crop` (string)  
**Auth**: None

---

## 3. Quality Verification

### POST /api/quality/scan
Submit a produce image for quality analysis.
**Body**: `{ crop, variety, imageUrl }`  
**Auth**: Required (Farmer/FPO)

### POST /api/quality/onion/scan
Onion-specific quality scan using Roboflow YOLO.
**Body**: `{ crop, variety, imageUrl, imageBase64?, modelId?, confidence? }`  
**Auth**: Required (Farmer/FPO)

### GET /api/quality/scans
List user's quality scans.
**Auth**: Required

### GET /api/quality/scans/:id
Get scan detail with detections.
**Auth**: Required

### POST /api/quality/:id/certificate
Generate blockchain certificate for a scan.
**Auth**: Required

---

## 4. AI Services

### POST /api/ai/demand
Get demand forecast for a crop.
**Body**: `{ cropName: string, region?: string }`  
**Auth**: Required

### POST /api/ai/price
Get price prediction for a crop.
**Body**: `{ cropName: string, market?: string }`  
**Auth**: Required

### POST /api/ai/quality
Assess produce quality from image.
**Body**: `{ imageUrl: string }`  
**Auth**: Required

---

## 5. Buyer Procurement

### POST /api/buyer/requirements
Create a buying requirement (RFQ).
**Body**: `{ cropName, variety, quantity, unit, qualityRequired, minPrice, maxPrice, deliveryLocation, ... }`  
**Auth**: Required (Buyer)

### GET /api/buyer/requirements
List buyer's requirements.
**Auth**: Required (Buyer)

### POST /api/buyer/requirements/:id/match
Match suppliers to a requirement.
**Auth**: Required (Buyer)

### GET /api/buyer/requirements/:id/matches
Get supplier matches.
**Auth**: Required (Buyer)

### POST /api/buyer/requirements/:id/proposals
Build a procurement proposal.
**Auth**: Required (Buyer)

### GET /api/buyer/requirements/:id/proposals
List proposals.
**Auth**: Required (Buyer)

### POST /api/buyer/proposals/:id/accept
Accept proposal → create orders.
**Auth**: Required (Buyer)

### POST /api/buyer/proposals/:id/reject
Reject proposal.
**Auth**: Required (Buyer)

### GET /api/buyer/orders
List buyer's orders.
**Auth**: Required (Buyer)

### GET /api/buyer/orders/:id
Get order detail.
**Auth**: Required (Buyer)

### POST /api/buyer/orders/:id/cancel
Cancel order.
**Auth**: Required (Buyer)

### POST /api/buyer/orders/:id/confirm-delivery
Confirm delivery (release escrow).
**Auth**: Required (Buyer)

### GET /api/buyer/procurement
Procurement hub dashboard.
**Auth**: Required (Buyer)

---

## 6. Farmer APIs

### POST /api/farmer/produce
Create a produce listing.
**Auth**: Required (Farmer)

### GET /api/farmer/produce
List farmer's produce.
**Auth**: Required (Farmer)

### PUT /api/farmer/produce/:id
Update listing.
**Auth**: Required (Farmer)

### DELETE /api/farmer/produce/:id
Delete listing.
**Auth**: Required (Farmer)

### POST /api/farmer/produce/:id/publish
Toggle publish status.
**Auth**: Required (Farmer)

### GET /api/farmer/orders
List farmer's orders.
**Auth**: Required (Farmer)

### POST /api/farmer/orders/:id/accept
Accept order.
**Auth**: Required (Farmer)

### POST /api/farmer/orders/:id/reject
Reject order.
**Auth**: Required (Farmer)

### POST /api/farmer/orders/:id/ship
Mark order as shipped.
**Auth**: Required (Farmer)

### GET /api/farmer/payments
List farmer's payments.
**Auth**: Required (Farmer)

---

## 7. FPO APIs

### GET /api/fpo/analytics/summary
FPO dashboard analytics.
**Auth**: Required (FPO)

### GET /api/fpo/farmers
List FPO member farmers.
**Auth**: Required (FPO)

### GET /api/fpo/inventory
FPO aggregated inventory.
**Auth**: Required (FPO)

### GET /api/fpo/listings
FPO produce listings.
**Auth**: Required (FPO)

### GET /api/fpo/orders
FPO orders.
**Auth**: Required (FPO)

### GET /api/fpo/payments
FPO payments.
**Auth**: Required (FPO)

### GET /api/fpo/settlements
FPO settlement ledger.
**Auth**: Required (FPO)

---

## 8. Admin APIs

### GET /api/admin/overview
Platform overview stats.
**Auth**: Required (Admin)

### GET /api/admin/users
List all users.
**Auth**: Required (Admin)

### PUT /api/admin/users/:id/status
Update user status.
**Auth**: Required (Admin)

### GET /api/admin/orders
All platform orders.
**Auth**: Required (Admin)

### GET /api/admin/payments
All platform payments.
**Auth**: Required (Admin)

### GET /api/admin/settlements
Settlement ledger.
**Auth**: Required (Admin)

---

## 9. Traceability & Blockchain

### GET /api/traceability
List traceability batches.
**Auth**: Required

### GET /api/traceability/:id
Get batch detail with events.
**Auth**: Required

### POST /api/traceability/:id/events
Add trace event.
**Auth**: Required

### POST /api/blockchain/trace/:id/verify
Verify batch on blockchain.
**Auth**: Required

### GET /api/blockchain/dashboard
Blockchain dashboard.
**Auth**: Required (Admin)

---

## 10. Smart Logistics

### GET /api/logistics/dashboard
Logistics overview.
**Auth**: Required

### GET /api/logistics/shipments
List shipments.
**Auth**: Required

### POST /api/logistics/shipments
Create shipment.
**Auth**: Required

### POST /api/logistics/routes/plan
Optimize routes.
**Auth**: Required

---

## 11. Government Schemes

### GET /api/schemes
List all schemes.
**Auth**: None

### GET /api/schemes/:id
Get scheme detail.
**Auth**: None

### GET /api/:role/schemes
Get role-specific schemes.
**Auth**: Required

---

## 12. Contact

### POST /api/contact
Send contact enquiry.
**Auth**: None

### GET /api/admin/contact-messages
List contact messages (admin).
**Auth**: Required (Admin)

---

## 13. Error Response Format

```json
{
  "success": false,
  "error": "Error message",
  "errorCode": "ERROR_CODE",
  "timestamp": "2026-12-10T..."
}
```

## 14. Success Response Format

```json
{
  "success": true,
  "data": { ... },
  "timestamp": "2026-12-10T..."
}
```

---

## 15. Second-Audit Additions (2026-12-10)

### Farmer quotation against a buyer RFQ
- `POST /api/farmer/requirements/:id/quotes` — auth: FARMER. Body `{ pricePerKg, quantityKg, listingId?, notes? }`. Creates a `ProcurementProposal` (PROPOSED) + `FARMER` allocation against the farmer's own ACTIVE listing of the same crop, flips the requirement to `PROPOSALS_AVAILABLE`, and notifies the buyer. Errors: 404 unknown requirement, 409 closed requirement / duplicate quote (`DUPLICATE_QUOTE`) / no active stock (`NO_STOCK`). Response `201` with the proposal incl. `proposalCode`.

### Buyer subscriptions (recurring procurement)
- `GET /api/buyer/subscriptions` — auth: BUYER. Own subscriptions, each with computed `nextDelivery` (ACTIVE only).
- `POST /api/buyer/subscriptions` — body `{ cropName, quantity (kg), frequency: weekly|biweekly|monthly, startDate?, endDate?, deliveryLocation }`. `pricePerQtl` is snapshotted server-side from the latest mandi modal prices for the crop (0 when none).
- `PATCH /api/buyer/subscriptions/:id` — partial fields incl. `status` (`ACTIVE|PAUSED|CANCELLED`); ownership enforced (403 cross-buyer).
- `DELETE /api/buyer/subscriptions/:id` — soft-cancel (status `CANCELLED`), enabling reorder from History.

### Admin governance queues (mounted at `/api` from `governance.ts`)
- `GET /api/admin/verification-queue` — ADMIN. Users with pending farmer/buyer verification.
- `POST /api/admin/verify/:userId` — ADMIN. Verifies the account (user ACTIVE + profile VERIFIED + notification).
- `GET /api/admin/fraud-queue` — ADMIN. Orders with open/under-review disputes + rule-based `fraud_score` (documented heuristic, not an ML model).
- `POST /api/admin/orders/:id/review` — ADMIN. `{ decision: APPROVE|REJECT, reason? }` resolves the order's dispute through the escrow service.
- `GET /api/grievances` — ADMIN. Disputes in dashboard shape (`order_id`, `reason`, `status` OPEN/UNDER_REVIEW/RESOLVED).
- `POST /api/grievances/:id/resolve` — ADMIN. `{ resolution?, refundAmount?, releaseAmount?, notes? }` via escrow service; unknown resolution → 400, unknown id → 404.

### Admin settlement batches
- `POST /api/admin/settlements/batch` — ADMIN. Body `{ fpoIds: string[] }`. Recomputes each FPO's gross/commission/net server-side and persists a `SettlementBatch` (idempotent: already-settled FPOs skipped). `GET /admin/settlements` overlays `status: SETTLED|PENDING`, `settledAt`, `batchId`, and `totalSettledNet`.

### FPO listing grade
- `PATCH /api/fpo/listings/:id` — FPO owner. Accepts `qualityGrade` (A/B/C) among other fields. `GET /api/fpo/inventory` now returns a computed `avgGrade` per crop (null = ungraded).

### Scheme links & matching (second-audit update)
- Every scheme now carries three distinct links: `applyUrl` (application portal website — never a PDF), `officialUrl` (scheme's official website), and `guidelinesUrl` (guideline/notification PDF when the source only publishes documents). Live-catalogue rows whose dataset `apply_url` is a PDF have it moved to `guidelinesUrl` with the apply link falling back to the official page. Curated apply URLs were individually HTTP-verified (soilhealth.dac.gov.in, mofpi.gov.in, myscheme.gov.in/schemes/pkvy replaced dead/404 predecessors).
- `GET /api/schemes/recommendations` additionally enriches the profile with the user's actual crops (farmer/FPO listings, buyer order items) and FPO member count, parses the dataset's JSON-array `eligibility_state`, and scores crop fit (scheme crop / crop-relevant text) on top of role/state/rules gates. Response profile includes `crops` and `memberCount` where applicable.

### Fleet route optimization
- `POST /api/logistics/optimize-fleet` — any authenticated role (shipments scoped to the caller: farmer's orders / FPO member listings / buyer's orders / admin all). Body `{ persist?: boolean }`. Pools all ACTIVE shipments' pickup+delivery stops, groups them onto fleet vehicles by capacity (first-fit decreasing), and sequences each vehicle with the NN+2-opt solver (best of NN vs precedence-repaired entered order). `totals.naiveKm` is the separate-trips baseline (depot→pickup→drop per shipment); savings are never claimed when stops could not all be sequenced. With `persist:true`, each shipment's `RouteStop`s, `distanceKm` and `etaMinutes` are written back from its vehicle tour. Oversized loads are routed on the largest vehicle with an explicit warning. Per-shipment `POST /logistics/shipments/:id/optimize` remains for single-leg re-planning (its plan now also returns `stops` + `warnings`, and `savingsPct` is measured against the as-entered order).

### AI outlook endpoints — auth optional
- `POST /api/ai/demand` and `POST /api/ai/price` no longer require a token (public read-only aggregates over mandi/order data); a valid token still attaches the user when present. `/ai/price` response adds `latestObservationDate` and caps drift extrapolation to ±15% (≥3 daily closes required, else predicts the latest price).

### Authentication, demo data & payments (2026-12-11)
- `POST /api/auth/login` is strict (see §1): bcrypt verify, 401 for bad credentials, 403 for suspended users, no auto-create and no role rewrite.
- Mandi demo observations were rolled to 2026-12-11 preserving spacing; `MarketPrice.date` remains the authoritative freshness signal shown in the UI.
- Payments/escrow are a **simulated development workflow** (`RAZORPAY_MOCK` ledger entries in the database). Payment and escrow screens state this explicitly; no real money moves and no bank settlement is claimed.
