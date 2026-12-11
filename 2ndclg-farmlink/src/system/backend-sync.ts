// ============================================================================
// BACKEND → STORE SYNC
//
// The dashboards render from the in-memory `db` store (store.ts), while the
// REST backend is the system of record. Without a bridge the two never meet:
// every screen shows seeded fixture data and the API is called but ignored.
//
// This module is that bridge. It pulls the live API and projects each response
// onto the `db` shapes the UI already reads, then emits a single change so the
// dashboards re-render with real rows.
//
// Design notes
// ------------
// • Never throws. A failed fetch leaves the seeded data in place so the UI is
//   still usable when the backend is down.
// • Order status is NORMALISED. The backend models 20 states; the UI filters and
//   badges understand 8. `normalizeOrderStatus()` collapses them so the status
//   chips render and the "All / New / Accepted / …" filters actually match.
// • Buyer identity is reconciled. The UI keys orders by *user* id, the backend
//   keys them by *Buyer* row id, so we map one onto the other.
// ============================================================================

import { db, emit } from './store';
import { isEphemeralSessionExpired } from './session-expiry';
import type {
  Order, OrderItem, OrderStatus, Payment, ProduceListing, FarmerProfile,
  Fpo, Crop, MarketPrice, AppNotification, NotificationType, TraceabilityBatch,
  TraceabilityEvent, TraceEvent, QualityAssessment, User, Role,
  BlockchainRecord, EscrowTransaction, Requirement, Shipment,
} from './types';

const API = '/api';

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

function token(): string | null {
  try {
    if (isEphemeralSessionExpired()) return null;
    return localStorage.getItem('kn_token') || localStorage.getItem('kisanexus_token');
  } catch { return null; }
}

/** GET helper. Returns `null` on any failure so callers can skip gracefully. */
async function apiGet<T = any>(path: string): Promise<T | null> {
  try {
    const t = token();
    const res = await fetch(`${API}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(t ? { Authorization: `Bearer ${t}` } : {}),
      },
    });
    if (!res.ok) return null;
    const json = await res.json();
    // Unwrap the { success, data } envelope when present.
    if (json && typeof json === 'object' && 'success' in json) {
      return (json.success ? json.data : null) as T;
    }
    return json as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Status normalisation — backend's 20 states → the UI's 8 display states
// ---------------------------------------------------------------------------

const STATUS_MAP: Record<string, OrderStatus> = {
  PENDING_PAYMENT: 'PENDING',
  PAYMENT_PROCESSING: 'PENDING',
  ESCROW_FUNDED: 'CONFIRMED',
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  QUALITY_VERIFIED: 'PROCESSING',
  PREPARING: 'PROCESSING',
  PROCESSING: 'PROCESSING',
  PICKUP_SCHEDULED: 'READY_FOR_PICKUP',
  READY_FOR_DISPATCH: 'READY_FOR_PICKUP',
  READY_FOR_PICKUP: 'READY_FOR_PICKUP',
  SHIPPED: 'SHIPPED',
  IN_TRANSIT: 'SHIPPED',
  DELIVERED: 'DELIVERED',
  BUYER_CONFIRMATION: 'DELIVERED',
  PAYMENT_RELEASED: 'DELIVERED',
  COMPLETED: 'DELIVERED',
  RESOLVED: 'DELIVERED',
  DISPUTED: 'PROCESSING',
  UNDER_REVIEW: 'PROCESSING',
  ACCEPTED: 'ACCEPTED',
  CANCELLED: 'CANCELLED',
};

/** Collapse a backend order status onto one the UI can render and filter. */
export function normalizeOrderStatus(raw: string | undefined | null): OrderStatus {
  if (!raw) return 'PENDING';
  return STATUS_MAP[String(raw).toUpperCase()] ?? 'PENDING';
}

const PAYMENT_STATUSES = ['PENDING', 'PROCESSING', 'PAID', 'FAILED', 'REFUNDED'];

function normalizePaymentStatus(raw: string | undefined | null): Payment['status'] {
  const s = String(raw ?? '').toUpperCase();
  return (PAYMENT_STATUSES.includes(s) ? s : 'PENDING') as Payment['status'];
}

const NOTIFICATION_TYPES: NotificationType[] = [
  'NEW_ORDER', 'ORDER_ACCEPTED', 'ORDER_SHIPPED', 'ORDER_DELIVERED',
  'DEMAND_UP', 'PRICE_UPDATE', 'QUALITY_DONE', 'PAYMENT_RECEIVED',
  'FARMER_JOINED', 'BULK_ORDER', 'INVENTORY_LOW', 'SUPPLIER_MATCH',
];

/** Backend notification kinds (ORDER/PAYMENT/AI/…) → UI notification types. */
function mapNotificationType(kind: string | undefined, message: string): NotificationType {
  const k = String(kind ?? '').toUpperCase();
  const m = (message || '').toLowerCase();
  if (k === 'ORDER') {
    if (m.includes('delivered')) return 'ORDER_DELIVERED';
    if (m.includes('ship') || m.includes('dispatch')) return 'ORDER_SHIPPED';
    if (m.includes('accept') || m.includes('confirm')) return 'ORDER_ACCEPTED';
    return 'NEW_ORDER';
  }
  if (k === 'PAYMENT') return 'PAYMENT_RECEIVED';
  if (k === 'QUALITY') return 'QUALITY_DONE';
  if (k === 'MARKET') return 'PRICE_UPDATE';
  if (k === 'AI') return 'DEMAND_UP';
  return NOTIFICATION_TYPES.includes(m as any) ? (m as NotificationType) : 'PRICE_UPDATE';
}

const TRACE_EVENTS: TraceEvent[] = [
  'HARVESTED', 'QUALITY_CHECKED', 'AGGREGATED', 'ORDERED', 'LISTED',
  'PACKED', 'PICKED_UP', 'IN_TRANSIT', 'SHIPPED', 'DELIVERED',
];

function normalizeTraceEvent(raw: string | undefined): TraceEvent {
  const e = String(raw ?? '').toUpperCase();
  if (TRACE_EVENTS.includes(e as TraceEvent)) return e as TraceEvent;
  if (e.includes('QUALITY')) return 'QUALITY_CHECKED';
  if (e.includes('SHIP')) return 'SHIPPED';
  if (e.includes('DELIVER')) return 'DELIVERED';
  if (e.includes('PACK')) return 'PACKED';
  if (e.includes('HARVEST')) return 'HARVESTED';
  if (e.includes('AGGREGAT')) return 'AGGREGATED';
  if (e.includes('LIST')) return 'LISTED';
  return 'ORDERED';
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function parseImages(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw as string[];
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try { const p = JSON.parse(raw); return Array.isArray(p) ? p : []; } catch { return []; }
  }
  return [];
}

function iso(v: unknown, fallback = new Date().toISOString()): string {
  if (!v) return fallback;
  try { return new Date(v as string).toISOString(); } catch { return fallback; }
}

function day(v: unknown, fallback = new Date().toISOString().slice(0, 10)): string {
  if (!v) return fallback;
  try { return new Date(v as string).toISOString().slice(0, 10); } catch { return fallback; }
}

/**
 * Date-only string that stays EMPTY when the backend has no date.
 *
 * `day()` defaults to today, which is wrong for optional fields: a listing with
 * no harvest date would claim to have been harvested today. Use this where
 * "unknown" must render as blank rather than as a fabricated date.
 */
function dayOrEmpty(v: unknown): string {
  if (!v) return '';
  try { return new Date(v as string).toISOString().slice(0, 10); } catch { return ''; }
}

/** Replace a table's contents wholesale, then let the store flush once. */
function replaceTable<T>(table: T[], rows: T[]) {
  // `table` is a PArr table instance; mutating its length directly bypasses the
  // emit hook so a 20-table sync doesn't fire 20 separate React renders.
  table.length = 0;
  if (rows.length) Array.prototype.push.apply(table as any, rows as any);
}

// ---------------------------------------------------------------------------
// Main sync
// ---------------------------------------------------------------------------

export interface SyncResult {
  ok: boolean;
  role: Role | null;
  counts: Record<string, number>;
  errors: string[];
}

/**
 * Pull the live API and project it onto the store.
 * Safe to call on every login / mode switch.
 */
export async function syncFromBackend(): Promise<SyncResult> {
  const counts: Record<string, number> = {};
  const errors: string[] = [];

  // Nothing to sync without a session.
  //
  // This runs on EVERY page via <BackendSync />, including the public landing
  // and login pages. Probing /auth/me while signed out guaranteed a 401, which
  // the browser logs to the console as a red network error — the "HTTP 401"
  // that made a perfectly healthy app look broken. A missing token already
  // answers the question, so don't ask.
  if (!token()) {
    return { ok: false, role: null, counts, errors: ['No session token'] };
  }

  // ---- who am I -----------------------------------------------------------
  const me = await apiGet<any>('/auth/me');
  if (!me?.id) {
    return { ok: false, role: null, counts, errors: ['Not authenticated to backend'] };
  }
  const meUser = me.user ?? me;
  const role: Role = String(meUser.role ?? 'FARMER').toUpperCase() as Role;

  // ---- current user -------------------------------------------------------
  const currentUser: User = {
    id: meUser.id,
    name: meUser.name ?? 'User',
    email: meUser.email ?? '',
    phone: meUser.phone ?? '',
    role,
    status: (String(meUser.status ?? 'ACTIVE').toUpperCase() === 'PENDING' ? 'PENDING' : 'ACTIVE'),
    avatar: meUser.avatar ?? undefined,
    createdAt: day(meUser.createdAt),
  };

  // Merge rather than replace: buyer rows added for order display must survive.
  const existingUser = db.users.findIndex((u) => u.id === currentUser.id);
  if (existingUser >= 0) db.users[existingUser] = currentUser;
  else db.users.push(currentUser);
  counts.users = 1;

  // ---- role profile -------------------------------------------------------
  let farmerProfileId = '';
  let fpoId = '';
  let buyerRowId = '';

  // `/auth/me` intentionally omits `phone`, so pull it from whichever profile
  // endpoint the role has. Without this the user's phone renders blank in every
  // header and profile card even though the backend has it.
  let profilePhone: string | undefined;

  if (role === 'FARMER') {
    const prof = await apiGet<any>('/farmer/profile');
    const p = prof?.profile ?? prof?.farmer ?? prof;
    profilePhone = p?.user?.phone ?? p?.phone ?? undefined;
    if (p?.id) {
      farmerProfileId = p.id;
      const fp: FarmerProfile = {
        id: p.id,
        userId: p.userId ?? currentUser.id,
        code: p.farmerId ?? p.code ?? p.id,
        village: p.village ?? '',
        district: p.district ?? '',
        state: p.state ?? '',
        pincode: p.pincode ?? undefined,
        landArea: p.totalLandArea ?? undefined,
        landUnit: p.landUnit ?? undefined,
        phone: p.user?.phone ?? p.phone ?? undefined,
        verificationStatus: (String(p.verificationStatus ?? '').toUpperCase() === 'VERIFIED' ? 'VERIFIED' : 'PENDING'),
      };
      const i = db.farmers.findIndex((f) => f.id === fp.id);
      if (i >= 0) db.farmers[i] = fp; else db.farmers.push(fp);
      counts.farmers = 1;
    }
    // Farms
    const farms = await apiGet<any>('/farmer/farms');
    const list = farms?.farms ?? farms ?? [];
    // null means the fetch FAILED (apiGet never throws) — replacing the table
    // with the derived [] would wipe good rows and persist the empty result.
    if (farms !== null && Array.isArray(list)) {
      replaceTable(db.farms, list.map((f: any) => ({
        id: f.id,
        farmerId: f.farmerId ?? farmerProfileId,
        name: f.name ?? '',
        location: f.location ?? f.name ?? '',
        latitude: Number(f.latitude ?? 0),
        longitude: Number(f.longitude ?? 0),
        landArea: Number(f.totalArea ?? f.landArea ?? 0),
        soilType: f.soilType ?? '',
        irrigationType: f.irrigationType ?? '',
      })));
      counts.farms = db.farms.length;
    }
  }

  if (role === 'FPO') {
    const prof = await apiGet<any>('/fpo/profile');
    const p = prof?.profile ?? prof;
    if (p?.id || p?.userId) {
      // Keep the seeded fixture id as `id` so existing joins keep working, but
      // record the backend's own id: listings store *that* as farmerId, and
      // without it resolveSellerName() cannot find this row and prints a cuid.
      const fpo: Fpo = {
        id: (p.code ?? p.id ?? currentUser.id) as string,
        backendId: p.id ?? currentUser.id,
        userId: p.userId ?? currentUser.id,
        name: p.name ?? p.fpoName ?? currentUser.name,
        code: p.code ?? p.farmerId ?? p.id ?? currentUser.id,
        // The backend has no address field; fall back through the location
        // fields it does send instead of rendering an empty cell.
        location: p.location ?? p.address ?? p.district ?? '',
        state: p.state ?? '',
        listings: p.listings,
        ordersCount: p.orders,
        inventoryQuantity: p.inventoryQuantity,
      };
      fpoId = fpo.id;
      const i = db.fpos.findIndex((f) => f.id === fpo.id || (f.backendId && f.backendId === fpo.backendId));
      if (i >= 0) db.fpos[i] = fpo; else db.fpos.push(fpo);
      counts.fpos = 1;
    }
  }

  if (role === 'BUYER') {
    const prof = await apiGet<any>('/buyer/profile');
    const p = prof?.profile ?? prof;
    buyerRowId = p?.id ?? '';
    profilePhone = p?.phone ?? p?.user?.phone ?? undefined;
  }

  // Fill in the phone the /auth/me payload omits.
  if (profilePhone && !currentUser.phone) {
    currentUser.phone = profilePhone;
    const i = db.users.findIndex((u) => u.id === currentUser.id);
    if (i >= 0) db.users[i] = currentUser;
  }

  // ---- crops --------------------------------------------------------------
  const crops = await apiGet<any>('/crops');
  const cropList = crops?.crops ?? crops ?? [];
  if (Array.isArray(cropList) && cropList.length) {
    replaceTable(db.crops, cropList.map((c: any) => ({
      id: c.id,
      name: c.name,
      category: c.category ?? 'GENERAL',
      // Both were being dropped, which is why every screen that looked up a
      // crop's variety fell back to repeating the crop name instead.
      variety: c.variety ?? '',
      unit: c.unit ?? '',
    })));
    counts.crops = db.crops.length;
  }

  // ---- listings (marketplace) --------------------------------------------
  // Fetch once; both the marketplace and the produce screens read db.produce.
  const mkt = await apiGet<any>('/marketplace?limit=200');
  const listings = mkt?.listings ?? mkt?.produce ?? [];
  // The marketplace feed is ACTIVE-only, so a sold-out/draft listing the
  // signed-in farmer (or FPO) owns never reaches the store — order and
  // traceability screens then cannot resolve its uploaded photo and fall
  // back to the stock crop image. Merge own stock (all statuses) in.
  if (mkt !== null && Array.isArray(listings)) {
    try {
      const ownPath = role === 'FARMER' ? '/farmer/produce?limit=200' : role === 'FPO' ? '/fpo/listings?limit=200' : null;
      if (ownPath) {
        const own = await apiGet<any>(ownPath);
        const ownRows: any[] = own?.data?.produce ?? own?.data ?? own?.produce ?? (Array.isArray(own) ? own : []);
        const known = new Set(listings.map((l: any) => l.id));
        for (const row of ownRows) {
          if (row?.id && !known.has(row.id)) { listings.push(row); known.add(row.id); }
        }
      }
    } catch { /* marketplace rows alone still populate the store */ }
  }
  if (mkt !== null && Array.isArray(listings)) {
    const mapped: ProduceListing[] = listings.map((l: any) => {
      const farmerName = l.farmer?.user?.name ?? l.farmer?.name ?? '';

      // Whether this is FPO stock or an individual farmer's listing must be
      // decided by the SELLER'S ROLE, never by the mere presence of `fpoId`.
      //
      // The demo fixtures stamp `fpoId` onto farmer-owned rows too (sometimes an
      // FPO *code* like "FPO-…7474zy", sometimes an FPO user id), and
      // `Boolean(l.fpoId)` therefore classified every listing as FPO stock. The
      // sync then wrote `farmerId: ''`, so a farmer's own crops disappeared from
      // My Produce and the page showed "No produce added yet" despite the store
      // holding all 15 rows.
      // FPO when the seller's account says so, or when the payload has no
      // farmer profile at all but does carry an fpoId (pure
      // collective/institutional stock). A farmer-owned row keeps farmerId even
      // though the fixtures also stamp an fpoId on it.
      const sellerRole = String(l.farmer?.user?.role ?? '').toUpperCase();
      const isFpo = sellerRole === 'FPO' || (!l.farmerId && Boolean(l.fpoId));

      // An FPO listing points at the FPO's *user* id via farmer.userId; a farmer
      // listing points at the FarmerProfile id. Resolve to the id the store
      // uses for each so nothing downstream has to guess.
      const sellerId = isFpo
        ? (l.farmer?.userId ?? l.farmerId)
        : (l.farmerId ?? l.farmer?.id);

      // The listing is the only payload that carries the seller's *profile*
      // (name, village, district, phone). Persist it before returning so orders
      // — which arrive with nothing but a bare `farmerId` — can resolve a
      // human name later instead of printing the cuid.
      const sellerUserId = l.farmer?.userId ?? l.farmer?.user?.id ?? '';
      const sellerDisplay = l.farmer?.user?.name ?? l.farmer?.name ?? farmerName;
      if (sellerUserId && sellerDisplay && !db.users.some((u) => u.id === sellerUserId)) {
        db.users.push({
          id: sellerUserId,
          name: sellerDisplay,
          email: l.farmer?.user?.email ?? l.farmer?.email ?? '',
          phone: l.farmer?.user?.phone ?? l.farmer?.phone ?? '',
          role: isFpo ? 'FPO' : 'FARMER',
          status: 'ACTIVE',
          createdAt: day(l.farmer?.createdAt ?? l.createdAt),
        });
      }
      if (l.farmer?.id && !db.farmers.some((f) => f.id === l.farmer.id)) {
        db.farmers.push({
          id: l.farmer.id,
          userId: sellerUserId,
          code: l.farmer.farmerId ?? l.farmer.code ?? l.farmer.id,
          phone: l.farmer.phone ?? l.farmer.user?.phone ?? '',
          village: l.farmer.village ?? '',
          district: l.farmer.district ?? '',
          state: l.farmer.state ?? '',
          verificationStatus: String(l.farmer.verificationStatus ?? '').toUpperCase() === 'VERIFIED'
            ? 'VERIFIED' : 'PENDING',
        });
      }

      return {
        id: l.id,
        // For FPO stock the offering entity is the FPO, not the member profile.
        farmerId: isFpo ? '' : sellerId,
        fpoId: isFpo ? (sellerId ?? l.fpoId) : undefined,
        cropId: l.cropId,
        cropName: l.cropName ?? l.crop?.name ?? 'Produce',
        variety: l.crop?.variety ?? l.variety ?? undefined,
        quantity: Number(l.quantity ?? 0),
        availableQuantity: Number(l.availableQuantity ?? l.quantity ?? 0),
        unit: l.unit ?? l.crop?.unit ?? 'qtl',
        expectedPrice: Number(l.expectedPrice ?? 0),
        minimumPrice: l.minimumPrice ?? undefined,
        minimumOrderQuantity: l.minimumOrderQuantity ?? undefined,
        description: l.description ?? undefined,
        location: l.location ?? '',
        sellerLocation: l.location ?? '',
        harvestDate: dayOrEmpty(l.harvestDate),
        qualityGrade: l.qualityGrade ?? 'B',
        qualityScore: Number(l.qualityScore ?? 0),
        status: (l.status ?? 'ACTIVE') as ProduceListing['status'],
        images: parseImages(l.images),
        batchCode: l.batchCode ?? undefined,
        createdAt: day(l.createdAt),
        sellerType: isFpo ? 'FPO' : 'FARMER',
        sellerName: farmerName || (isFpo ? 'FPO Collective' : 'Farmer'),
      };
    });
    replaceTable(db.produce, mapped);
    counts.produce = db.produce.length;
  }

  // ---- orders -------------------------------------------------------------
  // Endpoint differs per role; /orders is role-scoped on the server.
  const ord = await apiGet<any>('/orders?limit=200');
  const orders = ord?.orders ?? ord ?? [];
  if (ord !== null && Array.isArray(orders)) {
    // Buyers see only their own orders, so the UI's buyerId must be the *user* id.
    const buyerKeyForUI = role === 'BUYER' ? currentUser.id : null;

    const mappedOrders: Order[] = [];
    const mappedItems: OrderItem[] = [];

    for (const o of orders) {
      const rawStatus = o.status ?? o.orderStatus;
      const sellerId = o.farmerId ?? o.farmer?.id ?? '';
      const sellerIsFpo = false; // listings carry fpoId; resolved via produce below

      // Resolve the seller type from the listing when available.
      const firstItem = Array.isArray(o.items) ? o.items[0] : null;
      const listing = firstItem?.listingId
        ? db.produce.find((p) => p.id === firstItem.listingId)
        : undefined;
      const isFpoSale = Boolean(listing?.fpoId);

      const uiBuyerId = buyerKeyForUI
        ?? o.buyerId
        ?? o.buyer?.id
        ?? 'unknown-buyer';

      // Make the buyer's display name resolvable through db.users.
      if (!buyerKeyForUI && o.buyer) {
        const name = o.buyer.companyName || o.buyer.contactPerson || 'Buyer';
        if (!db.users.some((u) => u.id === uiBuyerId)) {
          db.users.push({
            id: uiBuyerId,
            name,
            email: o.buyer.email ?? '',
            phone: o.buyer.phone ?? '',
            role: 'BUYER',
            status: 'ACTIVE',
            createdAt: day(o.createdAt),
          });
        }
      }

      // `/orders` returns a bare `farmerId` with no nested profile, so the
      // Seller column had nothing to resolve against and printed the cuid.
      // Register the seller (and, when the payload carries one, their user row)
      // in the same shape /fpo/farmers uses.
      if (sellerId) {
        const f = o.farmer;
        const sellerUserId = f?.userId ?? f?.user?.id ?? '';
        const sellerName = f?.user?.name ?? f?.name ?? (o.farmerName as string | undefined) ?? '';
        if (sellerName && sellerUserId && !db.users.some((u) => u.id === sellerUserId)) {
          db.users.push({
            id: sellerUserId,
            name: sellerName,
            email: f?.user?.email ?? f?.email ?? '',
            phone: f?.phone ?? f?.user?.phone ?? '',
            role: 'FARMER',
            status: 'ACTIVE',
            createdAt: day(f?.createdAt ?? o.createdAt),
          });
        }
        // Backfill an existing stub row too. Earlier passes registered sellers
        // from orders that carried only a bare id, leaving rows whose `code`
        // was the cuid — which is what printed as the supplier's name.
        const existingFarmer = db.farmers.find((x) => x.id === sellerId);
        const profilePatch = {
          userId: sellerUserId || existingFarmer?.userId || '',
          code: f?.farmerId ?? f?.code ?? existingFarmer?.code ?? sellerId,
          phone: f?.phone ?? existingFarmer?.phone ?? '',
          village: f?.village ?? existingFarmer?.village ?? '',
          district: f?.district ?? existingFarmer?.district ?? '',
          state: f?.state ?? existingFarmer?.state ?? '',
          verificationStatus: (String(f?.verificationStatus ?? '').toUpperCase() === 'VERIFIED'
            ? 'VERIFIED' : existingFarmer?.verificationStatus ?? 'PENDING') as 'VERIFIED' | 'PENDING',
        };
        if (existingFarmer) Object.assign(existingFarmer, profilePatch);
        else db.farmers.push({ id: sellerId, ...profilePatch });
      }

      const items: OrderItem[] = (Array.isArray(o.items) ? o.items : []).map((it: any) => ({
        id: it.id,
        orderId: o.id,
        produceId: it.listingId ?? it.listing?.id ?? it.cropId ?? '',
        cropName: it.crop?.name ?? it.cropName ?? listing?.cropName ?? 'Produce',
        cropVariety: it.crop?.variety ?? undefined,
        quantity: Number(it.quantity ?? 0),
        unit: it.unit ?? 'qtl',
        price: Number(it.pricePerUnit ?? it.price ?? 0),
        subtotal: Number(it.total ?? it.subtotal ?? 0),
      }));
      mappedItems.push(...items);

      mappedOrders.push({
        id: o.id,
        orderNumber: o.orderNumber ?? o.reference ?? undefined,
        buyerId: uiBuyerId,
        buyerName: o.buyer?.companyName ?? o.buyer?.contactPerson ?? undefined,
        // For an FPO sale the seller is the FPO, but the order still names the
        // member farmer who supplied the stock. Keep both ids: the FPO screen
        // scopes on sellerId, the farmer screen on farmerId — without the
        // latter, a farmer could not see orders raised on produce they
        // supplied through their FPO.
        sellerId: isFpoSale ? (listing?.fpoId ?? sellerId) : sellerId,
        farmerId: sellerId,
        sellerType: isFpoSale ? 'FPO' : 'FARMER',
        status: normalizeOrderStatus(rawStatus),
        subtotal: Number(o.subtotal ?? 0) || undefined,
        transportCost: Number(o.transportCost ?? 0) || undefined,
        totalAmount: Number(o.totalAmount ?? o.subtotal ?? 0),
        // Kept separate from `status`: the UI shows "paid / pending" alongside
        // the fulfilment stage, and it was previously thrown away.
        paymentStatus: o.paymentStatus ?? o.payment?.status ?? undefined,
        deliveryLocation: o.shippingAddress ?? o.deliveryLocation ?? '',
        deliveryDate: o.deliveryDate ? iso(o.deliveryDate) : undefined,
        notes: o.notes ?? undefined,
        createdAt: day(o.createdAt),
        deliveredAt: o.deliveredAt ? iso(o.deliveredAt) : undefined,
        items,
      });

      // Order timeline → orderHistory so the detail drawer shows real steps.
      if (Array.isArray(o.timeline) && o.timeline.length) {
        for (const t of o.timeline) {
          db.orderHistory.push({
            id: t.id ?? `OSH-${o.id}-${t.createdAt}`,
            orderId: o.id,
            status: normalizeOrderStatus(t.status),
            timestamp: iso(t.createdAt),
            note: t.note ?? `Status → ${t.status}`,
          });
        }
      }
    }

    replaceTable(db.orders, mappedOrders);
    counts.orders = db.orders.length;

    // ---- payments (derived from orders + payment rows) -------------------
    const pay = await apiGet<any>('/payments?limit=200');
    const payments = pay?.payments ?? pay ?? [];
    if (pay !== null && Array.isArray(payments)) {
      replaceTable(db.payments, payments.map((p: any) => {
        const parent = mappedOrders.find((o) => o.id === p.orderId);
        // The payment row is nested under its order, which is the only place
        // the crop name lives — without it the payments table has no description.
        const cropName =
          p.order?.items?.[0]?.crop?.name
          ?? parent?.items?.[0]?.cropName
          ?? '';
        return {
          id: p.id,
          orderId: p.orderId,
          orderNumber: p.order?.orderNumber ?? parent?.orderNumber,
          buyerId: parent?.buyerId ?? '',
          sellerId: parent?.sellerId ?? p.farmerId ?? '',
          cropName,
          amount: Number(p.amount ?? 0),
          // Prefer the gateway reference; only invent one when the backend sent none.
          transactionId: p.transactionId ?? `TXN-${String(p.id).slice(-8)}`,
          status: normalizePaymentStatus(p.status),
          method: String(p.method ?? 'UPI'),
          paidAt: p.paidAt ? iso(p.paidAt) : undefined,
          createdAt: day(p.createdAt),
        } as Payment;
      }));
      counts.payments = db.payments.length;
    }

    // ---- escrow ----------------------------------------------------------
    // The buyer payment screens read `db.escrows`; without this bridge every
    // order looked like it had no escrow even when the backend had locked the
    // funds. The endpoint is role-aware, so the same call works for buyers and
    // farmers.
    const esc = await apiGet<any>('/escrow/list');
    // The endpoint answers { success, data: [...] }. Reading only `.escrows`
    // (or the whole envelope) left db.escrows empty, so both buyer and farmer
    // screens claimed there was no escrow even for funded orders.
    const escrows = esc?.data ?? esc?.escrows ?? esc ?? [];
    if (esc !== null && Array.isArray(escrows)) {
      replaceTable(db.escrows, escrows.map((e: any) => {
        const parent = mappedOrders.find((o) => o.id === e.orderId);
        return {
          id: e.id,
          orderId: e.orderId,
          paymentId: e.paymentId ?? undefined,
          buyerId: parent?.buyerId ?? '',
          sellerId: parent?.sellerId ?? '',
          amount: Number(e.amount ?? 0),
          status: String(e.status ?? 'INITIATED').toUpperCase() as EscrowTransaction['status'],
          heldAt: e.heldAt ? iso(e.heldAt) : undefined,
          deliveryVerifiedAt: e.deliveryVerifiedAt ? iso(e.deliveryVerifiedAt) : undefined,
          releasedAt: e.releasedAt ? iso(e.releasedAt) : undefined,
          refundedAt: e.refundedAt ? iso(e.refundedAt) : undefined,
          refundReason: e.refundReason ?? undefined,
          createdAt: day(e.createdAt),
        } as EscrowTransaction;
      }));
      counts.escrows = db.escrows.length;
    }
  }

  // ---- notifications ------------------------------------------------------
  const notif = await apiGet<any>('/notifications');
  const notifications = notif?.notifications ?? notif ?? [];
  if (notif !== null && Array.isArray(notifications)) {
    replaceTable(db.notifications, notifications.map((n: any) => ({
      id: n.id,
      userId: currentUser.id,
      role,
      type: mapNotificationType(n.type, n.message ?? n.title ?? ''),
      message: n.message ?? n.title ?? '',
      linkTo: (n as any).linkTo ?? undefined,
      read: Boolean(n.read),
      createdAt: day(n.createdAt),
    })) as AppNotification[]);
    counts.notifications = db.notifications.length;
  }

  // ---- quality scans ------------------------------------------------------
  const scans = await apiGet<any>('/quality/scans');
  const scanList = scans?.scans ?? scans ?? [];
  if (Array.isArray(scanList) && scanList.length) {
    replaceTable(db.quality, scanList.map((s: any) => ({
      id: s.id,
      produceId: s.listingId ?? '',
      farmerId: s.farmerId ?? undefined,
      grade: s.grade ?? 'B',
      imageUrl: s.imageUrl,
      qualityScore: Number(s.overallScore ?? 0),
      confidence: Number(s.confidence ?? 0),
      crop: s.crop?.name ?? s.cropName,
      certificateId: s.certificate?.certificateNumber,
      blockchainHash: s.certificate?.verificationHash,
      producedAt: day(s.createdAt),
      // Per-parameter metrics live on the scan's result row. They were not
      // carried across at all, so every quality card rendered Colour / Size /
      // Freshness as "—" and Damage as 0% even though the backend had graded
      // them. `damage` on the result is a 0–100 soundness score (higher is
      // better), whereas the UI shows damage as a percentage of affected
      // produce, hence the inversion.
      color: s.result?.color != null ? `${Math.round(Number(s.result.color))}/100` : undefined,
      colorQuality: s.result?.color != null ? Number(s.result.color) : undefined,
      size: s.result?.size != null ? `${Math.round(Number(s.result.size))}/100` : undefined,
      sizeUniformity: s.result?.size != null ? Number(s.result.size) : undefined,
      freshnessScore: s.result?.freshness != null ? Number(s.result.freshness) : undefined,
      damagePercent: s.result?.damage != null ? Math.max(0, 100 - Number(s.result.damage)) : 0,
      appearanceScore: s.result?.appearance != null ? Number(s.result.appearance) : undefined,
    })) as QualityAssessment[]);
    counts.quality = db.quality.length;
  }

  // ---- mandi / market prices ---------------------------------------------
  const mandi = await apiGet<any>('/mandi/prices?limit=200');
  const prices = mandi?.prices ?? mandi?.marketPrices ?? mandi ?? [];
  if (Array.isArray(prices) && prices.length) {
    replaceTable(db.marketPrices, prices.map((m: any) => ({
      id: m.id ?? `${m.cropId}-${m.marketId}-${m.date ?? m.arrivalDate}`,
      // /mandi/prices flattens rows to { commodity, market: "<name>", arrivalDate };
      // the nested crop/market objects only appear on raw Prisma-shaped rows.
      // Reading only the nested shape stored an empty crop/mandi for every row,
      // which is why the Add Produce AI suggestion banner never populated.
      crop: m.crop?.name ?? m.cropName ?? m.commodity ?? '',
      region: m.market?.state ?? m.state ?? m.district ?? '',
      mandi: (typeof m.market === 'string' ? m.market : m.market?.name) ?? m.marketName ?? '',
      price: Number(m.modalPrice ?? m.price ?? 0),
      date: day(m.date ?? m.arrivalDate),
    })) as MarketPrice[]);
    counts.marketPrices = db.marketPrices.length;
  }

  // ---- traceability -------------------------------------------------------
  const trace = await apiGet<any>('/traceability');
  const batches = trace?.batches ?? trace ?? [];
  if (Array.isArray(batches) && batches.length) {
    replaceTable(db.traceBatches, batches.map((b: any) => ({
      id: b.id,
      batchCode: b.batchCode,
      produceId: '',
      // cropId is what actually links a batch to a crop; orderId does not exist
      // on TraceabilityBatch, so carry the real key through instead.
      cropId: b.cropId ?? '',
      farmerId: b.farmerId ?? '',
      fpoId: b.fpoId ?? undefined,
      orderId: b.orderId ?? undefined,
      quantity: Number(b.quantity ?? 0),
      unit: b.unit ?? 'qtl',
      harvestDate: day(b.harvestDate),
      origin: b.origin ?? '',
      destination: b.destination ?? '',
      qualityGrade: b.qualityGrade,
    })) as TraceabilityBatch[]);
    counts.traceBatches = db.traceBatches.length;
  }

  // ---- FPO members + inventory -------------------------------------------
  if (role === 'FPO') {
    const members = await apiGet<any>('/fpo/farmers');
    const memberList = members?.farmers ?? members ?? [];
    if (members !== null && Array.isArray(memberList) && fpoId) {
      // Register each member so resolveSellerName() can label their orders.
      for (const m of memberList) {
        const uid = m.userId ?? m.user?.id;
        // `/fpo/farmers` assigns the phone to the *farmer* row, not the user
        // row, and omits it from the nested user — read both shapes or the
        // member detail modal renders an empty "Phone" field.
        const phone = m.phone ?? m.user?.phone ?? m.contactPhone ?? '';
        const named = m.user?.name ?? m.name ?? m.farmerName ?? 'Farmer';
        if (uid && !db.users.some((u) => u.id === uid)) {
          db.users.push({
            id: uid,
            name: named,
            email: m.user?.email ?? m.email ?? '',
            phone: String(phone || ''),
            role: 'FARMER',
            status: 'ACTIVE',
            createdAt: day(m.createdAt),
          });
        } else if (uid && phone) {
          // The user row may already exist from an earlier sync pass that ran
          // before this endpoint was reachable — backfill the phone.
          const existing = db.users.find((u) => u.id === uid);
          if (existing && !existing.phone) existing.phone = String(phone);
        }
        // The list row renders `farmer.farmerId`; when the backend sends a
        // generated stub (e.g. "FPO-7wfpl9td") prefer it over the raw cuid.
        const code = m.farmerId ?? m.code ?? m.farmerCode ?? '';
        if (m.id && !db.farmers.some((f) => f.id === m.id)) {
          db.farmers.push({
            id: m.id,
            userId: uid ?? '',
            code: String(code || m.id),
            phone: String(phone || ''),
            village: m.village ?? '',
            district: m.district ?? '',
            state: m.state ?? '',
            verificationStatus: (String(m.verificationStatus ?? '').toUpperCase() === 'VERIFIED' ? 'VERIFIED' : 'PENDING'),
          });
        }
      }
      replaceTable(db.fpoFarmers, memberList
        .filter((m: any) => m.id)
        .map((m: any) => ({ fpoId, farmerId: m.id })));
      counts.fpoFarmers = db.fpoFarmers.length;
    }

    const inv = await apiGet<any>('/fpo/inventory');
    const invList = inv?.inventory ?? inv ?? [];
    if (inv !== null && Array.isArray(invList) && fpoId) {
      replaceTable(db.inventory, invList.map((i: any) => ({
        fpoId,
        cropId: i.cropId ?? i.id,
        cropName: i.cropName ?? i.crop?.name ?? 'Produce',
        available: Number(i.available ?? i.availableQuantity ?? 0),
        reserved: Number(i.reserved ?? 0),
        sold: Number(i.sold ?? 0),
        damaged: Number(i.damaged ?? 0),
        // Null avgGrade means ungraded — falling back to the crop category
        // displayed e.g. "Grade VEGETABLE" in the inventory table.
        avgGrade: i.avgGrade ?? '',
        // `/fpo/inventory` returns the total stock value but not a unit price.
        // Derive the per-kg rate so screens that multiply quantity by
        // `pricePerKg` (Produce overview, inventory table) show real money
        // instead of ₹0.
        pricePerKg: i.pricePerKg
          ?? (Number(i.available) > 0 && i.value != null ? Number(i.value) / Number(i.available) : 0),
        // Stock value in rupees — previously dropped, so the inventory screen
        // had no way to show what the stock is worth.
        value: i.value !== undefined ? Number(i.value) : undefined,
        storageLocation: i.storageLocation ?? i.storageType ?? undefined,
      })));
      counts.inventory = db.inventory.length;
    }

    const aggregation = await apiGet<any>('/fpo/aggregation');
    const batchList = aggregation?.batches ?? aggregation ?? [];
    if (aggregation !== null && Array.isArray(batchList)) {
      replaceTable(db.aggregationBatches, batchList.map((b: any) => ({
        id: b.id,
        batchCode: b.batchCode ?? undefined,
        fpoId,
        cropId: b.cropId ?? b.items?.[0]?.cropId ?? '',
        cropName: b.cropName ?? b.items?.[0]?.crop ?? 'Produce',
        totalQuantity: Number(b.totalQuantity ?? 0),
        qualityGrade: b.qualityGrade ?? 'B',
        status: b.status ?? 'LISTED',
        createdAt: day(b.createdAt),
      })));
      replaceTable(db.aggregationItems, batchList.flatMap((b: any) =>
        (b.items ?? []).map((item: any, index: number) => ({
          id: `${b.id}-${index}`,
          batchId: b.id,
          farmerId: item.farmerId ?? '',
          produceId: item.produceId ?? '',
          quantity: Number(item.quantity ?? 0),
          qualityGrade: item.qualityGrade ?? b.qualityGrade ?? 'B',
        }))
      ));
      counts.aggregation = db.aggregationBatches.length;
    }
  }

  // ---- procurement requirements (RFQs) ------------------------------------
  // The board is role-split on the server: buyers see their own RFQs
  // (`/buyer/requirements`), while farmers/FPOs/admin browse the shared demand
  // board (`/requirements/open`). Calling the buyer endpoint as a farmer returns
  // 403 and used to log a failed request on every single dashboard route, so we
  // pick the endpoint that matches the caller.
  const reqPath = role === 'BUYER' ? '/buyer/requirements' : '/requirements/open';
  const reqs = await apiGet<any>(reqPath);
  const reqList = reqs?.requirements ?? reqs ?? [];
  if (Array.isArray(reqList) && reqList.length) {
    replaceTable(db.requirements, reqList.map((r: any) => ({
      id: r.requirementCode ?? r.id,
      backendId: r.id,
      buyerId: r.buyerId ?? '',
      // `/requirements/open` exposes `companyName` on a flat `buyer` select,
      // the buyer endpoint nests `buyer.user.name` — accept both.
      buyerName: r.buyer?.companyName ?? r.buyer?.businessName ?? r.buyer?.user?.name ?? r.buyerName ?? 'Buyer',
      buyerLocation: r.deliveryLocation ?? r.buyer?.location ?? r.buyer?.district ?? 'Maharashtra',
      crop: r.cropName ?? r.crop?.name ?? 'Produce',
      variety: r.variety ?? '',
      quantity: Number(r.quantity ?? 0),
      unit: String(r.unit ?? 'KG').toUpperCase(),
      quality: r.qualityRequired ?? r.minGrade ?? 'A',
      maxPrice: Number(r.maxPrice ?? r.targetPrice ?? 0),
      deliveryDate: day(r.deliveryDate ?? r.requiredBy ?? r.deadline ?? r.createdAt),
      deliveryLocation: r.deliveryLocation ?? r.dropLocation ?? '',
      packaging: r.packaging ?? undefined,
      recurring: Boolean(r.recurring),
      description: r.notes ?? r.additionalRequirements ?? r.description ?? '',
      status: normalizeRequirementStatus(r.status),
      postedDate: day(r.createdAt),
    })) as Requirement[]);
    counts.requirements = db.requirements.length;
  }

  // ---- shipments (orders in motion) ---------------------------------------
  const ship = await apiGet<any>('/logistics/shipments');
  const shipList = ship?.shipments ?? ship ?? [];
  if (ship !== null && Array.isArray(shipList)) {
    replaceTable(db.shipments, shipList.map((s: any) => ({
      id: s.id,
      orderId: s.orderId,
      pickupLocation: s.pickupName ?? '',
      deliveryLocation: s.dropName ?? '',
      status: normalizeShipmentStatus(s.status),
      estimatedDelivery: day(s.scheduledFor ?? s.createdAt),
      actualDelivery: s.deliveredAt ? day(s.deliveredAt) : undefined,
    })));
    counts.shipments = db.shipments.length;
  }

  emit();
  return { ok: true, role, counts, errors };
}

/** Backend requirement lifecycle → the UI's three-state chip. */
function normalizeRequirementStatus(s: unknown): Requirement['status'] {
  switch (String(s ?? '').toUpperCase()) {
    case 'OPEN':
    case 'MATCHING':
      return 'Open';
    case 'PROPOSALS_AVAILABLE':
    case 'ACCEPTED':
    case 'FULFILLED':
      return 'Quoted';
    case 'EXPIRED':
    case 'CANCELLED':
    case 'CLOSED':
      return 'Closed';
    default:
      return 'Open';
  }
}

/** Backend ShipmentStatus → the UI's ShipmentStatus union. */
function normalizeShipmentStatus(s: unknown): Shipment['status'] {
  switch (String(s ?? '').toUpperCase()) {
    case 'DELIVERED':
      return 'DELIVERED';
    case 'IN_TRANSIT':
    case 'AT_RISK':
    case 'PICKED_UP':
      return 'IN_TRANSIT';
    case 'OUT_FOR_DELIVERY':
      return 'OUT_FOR_DELIVERY';
    case 'PICKUP_SCHEDULED':
    case 'PLANNED':
      return 'PENDING';
    default:
      return 'PENDING';
  }
}

/**
 * Sync once per browser session after login. Guarded so a page that mounts
 * several times does not hammer the API.
 */
let inFlight: Promise<SyncResult> | null = null;
export function syncOnce(): Promise<SyncResult> {
  if (!inFlight) {
    inFlight = syncFromBackend().finally(() => { inFlight = null; });
  }
  return inFlight;
}

/** Force a refresh (used by the "Refresh" affordance and after mutations). */
export function syncNow(): Promise<SyncResult> {
  inFlight = null;
  return syncOnce();
}
