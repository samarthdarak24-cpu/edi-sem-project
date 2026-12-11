# Plan — `/admin/settlements` (Administrator Commission & Settlement View)

## 1. Scope interpretation

Requested target: `/admin/settlements` — a settlement view for the **administrator** role.

Ground truth from the repo:

| Check | Result |
|---|---|
| `AdminPages` keys (`src/pages/DashboardPages.tsx` 5300-5315) | `Dashboard, Users, Farmers, Fpos, Buyers, Produce, Orders, Payments, Verification, Reports, Schemes, Analytics, MarketPrices, Blockchain` — **no `Settlements`** |
| `subRoutes.admin` (`src/App.tsx` 88-96) | no `settlements` segment → no route is generated |
| `routeMap.admin` (`src/App.tsx` 296-303) | no `settlements` entry |
| Express admin router (`server/src/routes/admin.ts`) | no `settlements`/`commissions` endpoint |

So **`/admin/settlements` does not exist today** and falls through to
`<Route path="*" element={<HomePage />} />`. This is a build job, not a bug fix.

Consequence of the missing segment: `/admin/settlements` currently renders the
**public HomePage** while the user is logged in as admin (outside any
`DashboardLayout`), so the admin chrome disappears too.

### What the admin actually has today

- `AdminPaymentsPage` — platform-wide payment rows (`httpAdmin.getPayments`), already `DataTable`-based with check-all + bulk "prepare statement".
- `FpoSettlementsPage` (`/fpo/settlements`) — farm-level payouts derived from
  `fpoOrderScope()` with a hardcoded `FPO_COMMISSION_RATE = 0.05`.
- **There is no platform-commission concept anywhere in the data model.** `FPO_COMMISSION_RATE` lives only in the FPO page; `fpoLive.ts:325` narrates a "2% platform commission" but nothing persists it.

### Interpretation taken

Build the missing admin screen as the **platform-side counterpart** of
`/fpo/settlements`: per-FPO settlement + commission ledger that the admin
supervises/marks as settled. This matches the natural reading of
"settlements page for administrator" and reuses the existing
`fpoOrderScope` → commission → payout model.

---

## 2. Data model — what exists vs what is needed

**Existing (read-only, no schema change):**

```
ProduceListing { id, farmerId, fpoId?, cropId, cropName, quantity, availableQuantity,
                 unit, expectedPrice, qualityGrade, qualityScore, status, createdAt }
Order          { id, orderNumber, buyerId, farmerId, status, subtotal, transportCost,
                 totalAmount, deliveredAt, createdAt }   // note: NO sellerId/sellerType
OrderItem      { orderId, listingId, cropId, quantity, pricePerUnit, total }
Payment        { id, orderId, farmerId, amount, status, method, createdAt }
User           { id, role: FPO, ... }                     // an FPO *is* a User with role FPO
```

**Missing:** no `commission` rate column, no `settlement`/`payout` table, no
admin-settlement status field.

### Decision point (needs sign-off)

- **Option A (recommended) — derived view, no schema change.**
  Admin settlements are computed on read from `Order` + `OrderItem` + `ProduceListing.fpoId`,
  exactly as `fpoOrderScope` does. Commission = `totalAmount * PLATFORM_COMMISSION_RATE`
  (constant). "Mark settled" is a UI/local-store action with an audit notice.
  *Pros:* zero migration, ships fast, consistent with the FPO page and with
  `fallbackDispatcher`. *Cons:* settlement state is not persisted server-side.

- **Option B — persist it.** Add `Settlement` model (or `Order.settledAt` +
  `commissionAmount`) plus `POST /api/admin/settlements/:id/settle`. Real audit
  trail. *Cons:* Prisma migration + re-seed, larger blast radius.

Recommendation: **A now, B if persistence is required.**

---

## 3. Files to change

### Backend

| File | Change |
|---|---|
| `server/src/routes/admin.ts` | **new** `GET /api/admin/settlements` — returns `{ settlements, total, totalCommission, totalOutstanding }`, plus `PLATFORM_COMMISSION_RATE` constant |
| `server/src/routes/admin.ts` | *(Option B only)* `POST /api/admin/settlements/:id/settle` |

Derivation sketch (mirrors `fpoOrderScope`; see §7 for the pitfall):

```ts
const REALISED = ['DELIVERED', 'PAYMENT_RELEASED', 'COMPLETED'];

// orders raised against listings attributed to an FPO
const fpos = await prisma.user.findMany({ where: { role: 'FPO' }, select: { id, name, email } });
const orders = await prisma.order.findMany({
  where: { status: { in: REALISED } },
  include: { items: { include: { listing: { select: { fpoId: true } } } }, farmer: { include: { user: true } } },
});
// group by the order's FPO, falling back to the farmer's user for direct sales
```

### Frontend

| File | Change |
|---|---|
| `src/pages/DashboardPages.tsx` | **new** `AdminSettlementsPage` + `ADMIN_SETTLEMENT_COLUMNS`; register in `AdminPages` |
| `src/App.tsx` | add `{ seg: 'settlements', label: 'Settlements' }` to `subRoutes.admin` (88-96) **and** the `routeMap.admin` entry (296-303) |
| `src/system/http.ts` | add `httpAdmin.getSettlements()` next to `getPayments` |
| `src/pages/Dashboards.tsx` | add the admin quick-action tile (`Landmark` / `bg-purple-50 text-purple-700`, `to: '/admin/settlements'`) — mirrors the existing FPO tile at line 605 |
| `src/system/fallbackDispatcher.ts` | `if (cleanPath === '/admin/settlements')` offline branch, mirroring the `/fpo/settlements` handler at line 699 |

Screen shape (reuse, do not hand-roll):

- Wrap in `<DashboardLayout role="admin">`.
- 3 KPI cards: **Total Commission**, **Settled**, **Outstanding**.
- Tabs `All | Pending | Settled`, matching `FpoSettlementsPage`'s tab strip (3076-3080).
- Table via the shared **`DataTable`** (`src/components/dashboard/DataTable.tsx`) so check-all comes for free:
  - `testIdPrefix="admin-settlements"`
  - columns: FPO · Orders · GMV · Commission · Net to FPO · Status · Period
  - `bulkActions={(ids, clear) => <Button data-testid="admin-settlements-bulk-settle" …>}` → notice `admin-settlements-bulk-notice`, **must call `clear()`** (app-wide convention).
- "Showing N of TOTAL" line (`data-testid="admin-settlements-total"`) — same
  pagination-disclosure fix already applied to the other six admin pages.

---

## 4. Implementation steps

1. Backend: add `GET /api/admin/settlements` to `server/src/routes/admin.ts`.
2. `http.ts`: add `getSettlements()` to the `httpAdmin` surface.
3. `DashboardPages.tsx`: add `ADMIN_SETTLEMENT_COLUMNS` + `AdminSettlementsPage`.
4. Register `Settlements: AdminSettlementsPage` in `AdminPages`.
5. `App.tsx`: add the `subRoutes.admin` segment **and** the `routeMap.admin` entry (both are required — the route is generated from `subRoutes`).
6. `Dashboards.tsx`: add the admin tile.
7. `fallbackDispatcher.ts`: offline branch so jsdom tests can mount it.
8. `npm run build` (`tsc --noEmit && vite build`) — must pass clean.

---

## 5. Verification

**Unit / jsdom** — extend `checkall-test.mjs` using the existing
`exerciseTable(label, prefix, el, route, opts)` helper:

```js
await exerciseTable('admin settlements', 'admin-settlements',
  dash.AdminPages.Settlements, '/admin/settlements', {
    bulkTestId: 'admin-settlements-bulk-settle',
    noticeTestId: 'admin-settlements-bulk-notice',
  });
```

Plus a mount check in the existing "live-API admin screens mount without throwing" loop.
Baseline to preserve: **251 checks / 0 failures**.

**Browser** — extend `checkall-browser.mjs`'s `ADMIN CONSOLE TABLES` loop with
`/admin/settlements` (one-click select-all, header tri-state, partial →
indeterminate, counter, clear, bulk end-to-end).

**Data audit** — extend `data-audit-browser.mjs` with an admin-settlements
section asserting `api total` vs DOM rows vs disclosed count, then
`node data-audit-browser.mjs` must report **0 failures** (currently 31/2 — see §7).

**Contract** — add `['admin.settlements', 'GET', '/admin/settlements', 'ADMIN']`
to `contract-audit.mjs` and `endpoint-audit.mjs`.

---

## 6. Risks

- `App.tsx` needs **two** edits (`subRoutes` *and* `routeMap`); adding only one
  silently yields `DashboardPlaceholder`.
- Two commission constants will exist (`FPO_COMMISSION_RATE = 0.05` in
  `DashboardPages.tsx:3000`, new platform rate in `admin.ts`). Define the
  platform rate once and import it, or the two screens will disagree.
- `DataTable` bulk actions **must** call `clear()` — three unit tests enforce this.
- Do not add a "Settlements" tile to FPO/Buyer navs by accident.

---

## 7. Carried-over defect this screen would inherit

`fpoOrderScope` (`src/system/relations.ts:63-72`) matches via
`db.fpoFarmers` (members) and `o.sellerType === 'FPO'`. For the demo FPO
`sahyadri@kisanexus.com`:

- All 6 of its listings have `farmerId` = **its own** auto-created profile
  (`FPO-7wfpl9td`, created by `fpoModule.ts:189`), not a member farmer's.
- The Prisma `Order` model has **no** `sellerType`/`sellerId` — only
  `buyerId`/`farmerId`; `backend-sync.ts` synthesises `sellerType` from
  `Boolean(listing.fpoId)`.

Net effect: `/fpo/settlements` and `/fpo/procurement` render **0 rows** live
(confirmed by `data-audit-browser.mjs`, 2 failures). An admin settlements view
derived the same way would render 0 rows for the same reason.

**Fix first (choose one):**

- **(a)** Repair the seed so the demo FPO's listings are attributed to real
  member farmers (`server/prisma/seed.ts:249-260` already *intends* this — the
  comments say "Farmer 1 … member of Sahyadri FPO", but `fpoUser1` is
  `fpo@demo.com`, while the login used in tests is the second FPO row
  `sahyadri@kisanexus.com` at line 89-91, which gets no listings).
- **(b)** Make the read path tolerate an FPO that owns its own listings
  (`memberIds()` → also accept `farmerProfile.userId === fpoUserId`).

**(a) is the honest fix** — the seed's own comments describe the intended
topology, so the data is simply wrong/duplicated. After fixing, re-verify with
`node data-audit-browser.mjs`.

---

## 8. Open questions

1. Is `/admin/settlements` meant to be **FPO-level settlement supervision**
   (my recommendation) or a **platform-wide commission report**?
2. Commission rate — keep 5% (mirroring the FPO page) or introduce a distinct
   platform rate?
3. Persist settlement state (Option B) or derived-only (Option A)?
4. Should "mark settled" require an admin role guard + audit-log entry
   (`EscrowAuditLog` exists and is currently unused by this path)?
