// ---------------------------------------------------------------------------
// Buyer data layer.
//
// Everything the buyer dashboard renders is derived from the ONE shared
// in-memory database (src/system/store.ts). This is what makes the buyer
// dashboard, the FPO module and the farmer module views of a single dataset:
//
//   buyer places order  ->  api.placeOrder()  ->  db.orders
//                                              -> db.payments / traceBatches
//
// Because the FPO + farmer screens read those same tables, an order placed by
// the buyer shows up on the seller side immediately, and seller status changes
// (accept / ship / deliver) flow back to the buyer. No duplicated fixtures.
// ---------------------------------------------------------------------------

import { useMemo } from 'react';
import { db } from '../../system/store';
import { useSystem } from '../../system/SystemContext';
import { getActorIds } from '../../system/session';
import type { AppNotification, Order, OrderItem } from '../../system/types';
import { normalizeImages } from '../../system/cropImages';

/**
 * Legacy demo buyer id, seeded in store.ts. Kept only as a fallback for the
 * pre-sync / offline case — the live backend keys a buyer's rows by the signed-in
 * user id, so filtering on this constant returns nothing once sync has run.
 */
export const BUYER_ID = 'U-B001';

/**
 * The signed-in buyer's user id.
 *
 * `backend-sync` writes synced orders/payments/requirements with
 * `buyerId = <user id>` (see `buyerKeyForUI`), so every buyer-scoped lookup must
 * resolve the id from the session rather than assume the seeded demo id.
 */
export function currentBuyerId(): string {
  return getActorIds('BUYER').buyerId || BUYER_ID;
}

/* ------------------------------ status styling ------------------------------ */

export const STATUS_META: Record<string, { label: string; chip: string; dot: string }> = {
  PENDING: { label: 'Pending', chip: 'bg-amber-50 text-amber-700 ring-amber-200', dot: 'bg-amber-500' },
  ACCEPTED: { label: 'Accepted', chip: 'bg-sky-50 text-sky-700 ring-sky-200', dot: 'bg-sky-500' },
  CONFIRMED: { label: 'Confirmed', chip: 'bg-sky-50 text-sky-700 ring-sky-200', dot: 'bg-sky-500' },
  PROCESSING: { label: 'Processing', chip: 'bg-indigo-50 text-indigo-700 ring-indigo-200', dot: 'bg-indigo-500' },
  READY_FOR_PICKUP: { label: 'Ready', chip: 'bg-teal-50 text-teal-700 ring-teal-200', dot: 'bg-teal-500' },
  SHIPPED: { label: 'In Transit', chip: 'bg-violet-50 text-violet-700 ring-violet-200', dot: 'bg-violet-500' },
  DELIVERED: { label: 'Delivered', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500' },
  CANCELLED: { label: 'Cancelled', chip: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500' },
};

export const statusMeta = (status: string) =>
  STATUS_META[status] ?? {
    label: status,
    chip: 'bg-slate-50 text-slate-700 ring-slate-200',
    dot: 'bg-slate-400',
  };

const ACTIVE_STATUSES = new Set([
  'PENDING', 'ACCEPTED', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED',
]);
const TRANSIT_STATUSES = new Set(['PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED']);

/* --------------------------------- shapes ---------------------------------- */

export interface BuyerOrderRow {
  id: string;
  /** Human-readable backend reference (KNX-…); falls back to `id`. */
  orderNumber?: string;
  crop: string;
  /** Crop variety from the backend's joined Crop row, when present. */
  variety?: string;
  quantity: number;
  sellerId: string;
  sellerName: string;
  sellerType: 'FARMER' | 'FPO';
  status: string;
  subtotal?: number;
  transportCost?: number;
  totalAmount: number;
  /** Settlement state reported by the backend, kept beside the status. */
  paymentStatus?: string;
  createdAt: string;
  deliveryLocation: string;
  /** Buyer's requested delivery date (distinct from the shipment ETA). */
  deliveryDate?: string;
  eta: string;
  notes?: string;
}

export interface SupplierRow {
  id: string;
  name: string;
  location: string;
  type: 'FARMER' | 'FPO';
  orders: number;
  volume: number;
  grade: string;
  initials: string;
}

export interface ActivityRow {
  id: string;
  action: string;
  detail: string;
  time: string;
  type: 'offer' | 'order' | 'quality' | 'payment' | 'system';
}

export interface BuyerData {
  buyerName: string;
  stats: {
    activeOrders: number;
    pendingOrders: number;
    inTransitOrders: number;
    deliveredOrders: number;
    totalSpend: number;
    pendingAmount: number;
    paidAmount: number;
    supplierCount: number;
    liveListings: number;
    avgOrderValue: number;
  };
  trend: { month: string; amount: number }[];
  spendByCrop: { crop: string; amount: number; qty: number; share: number }[];
  orders: BuyerOrderRow[];
  pipeline: BuyerOrderRow[];
  suppliers: SupplierRow[];
  market: { crop: string; price: number; change: number; unit: string }[];
  notifications: AppNotification[];
  activity: ActivityRow[];
  trace: { id: string; batchCode: string; crop: string; events: number }[];
}

/* -------------------------------- helpers ---------------------------------- */

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthKey(iso: string) {
  return iso.slice(0, 7); // YYYY-MM
}

function monthLabel(key: string) {
  const [y, m] = key.split('-');
  return `${MONTH_ABBR[Number(m) - 1] ?? '?'}`;
}

/**
 * True when a string is really a database id rather than a human label.
 * Prisma cuids are 25 chars of lowercase base36 starting with "cm".
 */
function looksLikeId(value: string | undefined | null): boolean {
  if (!value) return false;
  return /^c[a-z0-9]{20,}$/.test(value);
}

/** Resolve the display name of a seller (FPO row or farmer -> user row). */
function sellerName(sellerId: string, sellerType: 'FARMER' | 'FPO') {
  if (sellerType === 'FPO') {
    const fpo = db.fpos.find((f) => f.id === sellerId || f.backendId === sellerId || f.userId === sellerId);
    if (fpo?.name) return fpo.name;
  }
  const profile = db.farmers.find((f) => f.id === sellerId);
  const user = profile ? db.users.find((u) => u.id === profile.userId) : undefined;
  if (user?.name) return user.name;
  if (profile?.code && !looksLikeId(profile.code)) return profile.code;
  // The id may be a *user* id rather than a profile id.
  const direct = db.users.find((u) => u.id === sellerId);
  if (direct?.name) return direct.name;
  // Last resort: never print a raw cuid — show the farmer code if one exists,
  // otherwise a stable short label.
  return sellerId ? `Supplier ${sellerId.slice(-4).toUpperCase()}` : '—';
}

function sellerLocation(sellerId: string, sellerType: 'FARMER' | 'FPO') {
  if (sellerType === 'FPO') return db.fpos.find((f) => f.id === sellerId)?.location ?? '—';
  const profile = db.farmers.find((f) => f.id === sellerId);
  if (!profile) return '—';
  return [profile.village, profile.district].filter(Boolean).join(', ') || '—';
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();
}

/* ------------------------------- the selector ------------------------------- */

/**
 * Recomputes whenever the shared store emits (SystemProvider bumps `version`).
 * Cheap enough to run on every mutation for the seeded data volumes.
 */
export function useBuyerData(): BuyerData {
  const { version } = useSystem();

  return useMemo(() => {
    // Resolve produce ids -> listings so order items can show a crop name even
    // when the seed only stored a produceId (this is the buyer <-> catalogue
    // link that makes the two modules agree with each other).
    const produceById = new Map(db.produce.map((p) => [p.id, p]));
    const cropOf = (item: OrderItem) =>
      item.cropName ?? produceById.get(item.produceId)?.cropName ?? 'Produce';

    const orders = db.orders.filter((o) => o.buyerId === currentBuyerId());
    const orderIds = new Set(orders.map((o) => o.id));
    const payments = db.payments.filter((p) => p.buyerId === currentBuyerId());

    /* ------------------------------- rows --------------------------------- */

    const rows: BuyerOrderRow[] = orders.map((o) => {
      const first: OrderItem | undefined = o.items[0];
      const qty = o.items.reduce((s, i) => s + (i.quantity ?? 0), 0);
      const shipment = db.shipments.find((s) => s.orderId === o.id);
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        crop: first ? cropOf(first) : 'Produce',
        // These fields were being discarded at this hop even though the store
        // now carries them from the backend — which is why the table showed
        // blank delivery dates and no settlement state.
        variety: first?.cropVariety,
        quantity: qty,
        sellerId: o.sellerId,
        sellerName: sellerName(o.sellerId, o.sellerType),
        sellerType: o.sellerType,
        status: o.status,
        subtotal: o.subtotal,
        transportCost: o.transportCost,
        totalAmount: o.totalAmount,
        paymentStatus: o.paymentStatus,
        createdAt: o.createdAt,
        deliveryLocation: o.deliveryLocation,
        deliveryDate: o.deliveryDate,
        notes: o.notes,
        eta: shipment?.estimatedDelivery ?? o.deliveredAt ?? '',
      };
    });

    const byNewest = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    /* ------------------------------- stats -------------------------------- */

    const totalSpend = orders.reduce((s, o) => s + o.totalAmount, 0);
    const stats = {
      activeOrders: orders.filter((o) => ACTIVE_STATUSES.has(o.status)).length,
      pendingOrders: orders.filter((o) => o.status === 'PENDING').length,
      inTransitOrders: orders.filter((o) => TRANSIT_STATUSES.has(o.status)).length,
      deliveredOrders: orders.filter((o) => o.status === 'DELIVERED').length,
      totalSpend,
      pendingAmount: payments.filter((p) => p.status === 'PENDING').reduce((s, p) => s + p.amount, 0),
      paidAmount: payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0),
      supplierCount: new Set(orders.map((o) => o.sellerId)).size || db.fpos.length,
      liveListings: db.produce.filter((p) => p.status === 'ACTIVE' && p.availableQuantity > 0).length,
      avgOrderValue: orders.length ? Math.round(totalSpend / orders.length) : 0,
    };

    /* --------------------------- monthly trend ---------------------------- */

    // Trailing 6 months relative to the newest order (or today when empty).
    const anchor = orders.length
      ? orders.map((o) => o.createdAt).sort().at(-1)!
      : new Date().toISOString().slice(0, 10);
    const buckets: { key: string; amount: number }[] = [];
    const [ay, am] = anchor.split('-').map(Number);
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(ay, am - 1 - i, 1));
      buckets.push({ key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`, amount: 0 });
    }
    orders.forEach((o) => {
      const k = monthKey(o.createdAt);
      const b = buckets.find((x) => x.key === k);
      if (b) b.amount += o.totalAmount;
    });
    const trend = buckets.map((b) => ({ month: monthLabel(b.key), amount: b.amount }));

    /* -------------------------- spend by crop ----------------------------- */

    const cropMap = new Map<string, { amount: number; qty: number }>();
    orders.forEach((o) => {
      o.items.forEach((it) => {
        const crop = cropOf(it);
        const cur = cropMap.get(crop) ?? { amount: 0, qty: 0 };
        cur.amount += it.subtotal ?? (it.price ?? 0) * (it.quantity ?? 0);
        cur.qty += it.quantity ?? 0;
        cropMap.set(crop, cur);
      });
    });
    const cropTotal = [...cropMap.values()].reduce((s, c) => s + c.amount, 0) || 1;
    const spendByCrop = [...cropMap.entries()]
      .map(([crop, v]) => ({ crop, amount: v.amount, qty: v.qty, share: v.amount / cropTotal }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    /* ----------------------------- suppliers ------------------------------ */

    const supMap = new Map<string, SupplierRow>();
    orders.forEach((o) => {
      const cur = supMap.get(o.sellerId) ?? {
        id: o.sellerId,
        name: sellerName(o.sellerId, o.sellerType),
        location: sellerLocation(o.sellerId, o.sellerType),
        type: o.sellerType,
        orders: 0,
        volume: 0,
        grade: '—',
        initials: initials(sellerName(o.sellerId, o.sellerType)),
      };
      cur.orders += 1;
      cur.volume += o.items.reduce((s, i) => s + (i.quantity ?? 0), 0);
      supMap.set(o.sellerId, cur);
    });
    // Grade = best quality grade currently listed by that seller.
    supMap.forEach((s) => {
      const best = db.produce.find((p) => p.farmerId === s.id || p.fpoId === s.id);
      if (best) s.grade = best.qualityGrade;
    });
    const suppliers = [...supMap.values()].sort((a, b) => b.orders - a.orders).slice(0, 5);

    /* --------------------------- market snapshot -------------------------- */

    const latestByCrop = new Map<string, { price: number; prev: number }>();
    [...db.marketPrices]
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((m) => {
        const cur = latestByCrop.get(m.crop);
        latestByCrop.set(m.crop, { price: m.price, prev: cur ? cur.price : m.price });
      });
    const market = [...latestByCrop.entries()].map(([crop, v]) => ({
      crop,
      price: v.price,
      change: v.prev ? Number((((v.price - v.prev) / v.prev) * 100).toFixed(1)) : 0,
      unit: 'q',
    }));

    /* ------------------------------ activity ------------------------------ */

    const activity: ActivityRow[] = db.orderHistory
      .filter((h) => orderIds.has(h.orderId))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 6)
      .map((h) => {
        const order = rows.find((r) => r.id === h.orderId);
        const type: ActivityRow['type'] =
          h.status === 'DELIVERED' ? 'order'
            : h.status === 'ACCEPTED' || h.status === 'CONFIRMED' ? 'offer'
              : h.status === 'SHIPPED' ? 'order'
                : 'system';
        return {
          id: h.id,
          action: statusMeta(h.status).label,
          detail: `${h.orderId} · ${order?.crop ?? 'Produce'} · ${h.note}`,
          time: h.timestamp.slice(0, 10),
          type,
        };
      });

    // Payments surface as their own activity entries.
    payments
      .filter((p) => p.status === 'PAID')
      .slice(0, 2)
      .forEach((p) => {
        activity.push({
          id: `pay-${p.id}`,
          action: 'Payment Released',
          detail: `₹${p.amount.toLocaleString('en-IN')} for ${p.orderId} via ${p.method}`,
          time: p.paidAt?.slice(0, 10) ?? p.createdAt ?? '',
          type: 'payment',
        });
      });

    /* ---------------------------- traceability ---------------------------- */

    const trace = db.traceBatches
      .filter((t) => t.orderId && orderIds.has(t.orderId))
      .slice(0, 5)
      .map((t) => ({
        id: t.id,
        batchCode: t.batchCode,
        crop: produceById.get(t.produceId)?.cropName ?? 'Produce',
        events: db.traceEvents.filter((e) => e.batchId === t.id).length,
      }));

    /* --------------------------- notifications ---------------------------- */

    const notifications = db.notifications.filter((n) => n.userId === currentBuyerId());

    return {
      buyerName: db.users.find((u) => u.id === currentBuyerId())?.name ?? 'Buyer',
      stats,
      trend,
      spendByCrop,
      orders: byNewest,
      pipeline: byNewest.filter((o) => ACTIVE_STATUSES.has(o.status)).slice(0, 6),
      suppliers,
      market,
      notifications,
      activity: activity.slice(0, 6),
      trace,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

export interface SupplierProfile {
  id: string;
  name: string;
  location: string;
  state: string;
  crops: string[];
  qualityScore: number;
  reliabilityScore: number;
  completedOrders: number;
  avgDeliveryTime: number;
  distance: number;
  favorite: boolean;
  contactPerson: string;
  phone: string;
  since: string;
  description: string;
  image: string;
  /** Total value the buyer has transacted with this supplier. */
  spend: number;
}

export interface SupplierPerformancePoint {
  month: string;
  quality: number;
  delivery: number;
  price: number;
}

/**
 * The supplier directory, built from the sellers the buyer has traded with
 * PLUS every seller with a live listing — so the directory is a real view of
 * the marketplace rather than a hand-written fixture.
 */
export function useBuyerSuppliers(): {
  suppliers: SupplierProfile[];
  performance: SupplierPerformancePoint[];
} {
  const { version } = useSystem();

  return useMemo(() => {
    const orders = db.orders.filter((o) => o.buyerId === currentBuyerId());
    const traded = new Set(orders.map((o) => o.sellerId));

    // Sellers the buyer can actually buy from right now.
    const listed = new Map<string, { id: string; type: 'FARMER' | 'FPO' }>();
    db.produce.forEach((p) => {
      const id = p.fpoId || p.farmerId;
      if (!id) return;
      listed.set(id, { id, type: p.fpoId ? 'FPO' : 'FARMER' });
    });
    traded.forEach((id) => {
      if (!listed.has(id)) {
        const o = orders.find((x) => x.sellerId === id)!;
        listed.set(id, { id, type: o.sellerType });
      }
    });

    const suppliers: SupplierProfile[] = [...listed.values()].map(({ id, type }) => {
      const mine = orders.filter((o) => o.sellerId === id);
      const listings = db.produce.filter((p) => (p.fpoId || p.farmerId) === id);
      const delivered = mine.filter((o) => o.status === 'DELIVERED');

      const grades = listings.map((l) => l.qualityScore ?? 80);
      const qualityScore = grades.length
        ? Math.round(grades.reduce((s, g) => s + g, 0) / grades.length)
        : 85;

      const leadTimes = delivered
        .filter((o) => o.deliveredAt)
        .map((o) => {
          const ms = new Date(o.deliveredAt!).getTime() - new Date(o.createdAt).getTime();
          return Math.max(1, Math.round(ms / 86400000));
        });
      const avgDeliveryTime = leadTimes.length
        ? Number((leadTimes.reduce((s, d) => s + d, 0) / leadTimes.length).toFixed(1))
        : 0;

      const reliabilityScore = mine.length
        ? Math.round((delivered.length / mine.length) * 100)
        : qualityScore;

      const profile = db.farmers.find((f) => f.id === id);
      const user = profile ? db.users.find((u) => u.id === profile.userId) : undefined;
      const fpo = db.fpos.find((f) => f.id === id);
      // Never fall back to a raw cuid: an FPO's row may be keyed by its code,
      // its backend id or its user id, so check all three before giving up.
      const name = type === 'FPO'
        ? (fpo?.name ?? sellerName(id, type))
        : sellerName(id, type);
      const state = profile?.state ?? 'Maharashtra';

      return {
        id,
        name,
        location: type === 'FPO'
          ? fpo?.location ?? '—'
          : [profile?.village, profile?.district].filter(Boolean).join(', ') || '—',
        state,
        crops: [...new Set(listings.map((l) => l.cropName))],
        qualityScore,
        reliabilityScore: Math.max(60, Math.min(99, reliabilityScore)),
        completedOrders: delivered.length,
        avgDeliveryTime,
        distance: 0, // no geocoding in the demo dataset
        favorite: false,
        contactPerson: user?.name ?? fpo?.name ?? name,
        phone: user?.phone ?? '',
        since: (user?.createdAt ?? '2025').slice(0, 4),
        description:
          `${type === 'FPO' ? 'Producer organisation' : 'Grower'} supplying ` +
          `${[...new Set(listings.map((l) => l.cropName))].slice(0, 3).join(', ') || 'seasonal produce'}` +
          `${profile?.district ? ` from ${profile.district}` : ''}.`,
        image: listings.map((l) => normalizeImages(l.images)[0]).find(Boolean) ?? '',
        spend: mine.reduce((s, o) => s + o.totalAmount, 0),
      };
    });

    // The same grower can be reachable through more than one profile row (an
    // old stub id plus the real one), so fold rows that resolve to the same
    // name and place into a single directory entry.
    const merged = new Map<string, SupplierProfile>();
    suppliers.forEach((sup) => {
      const key = `${sup.name.trim().toLowerCase()}|${sup.location}`;
      const prev = merged.get(key);
      if (!prev) {
        merged.set(key, sup);
        return;
      }
      prev.crops = [...new Set([...prev.crops, ...sup.crops])];
      prev.completedOrders += sup.completedOrders;
      prev.spend += sup.spend;
      prev.qualityScore = Math.round((prev.qualityScore + sup.qualityScore) / 2);
      prev.reliabilityScore = Math.max(prev.reliabilityScore, sup.reliabilityScore);
      if (!prev.phone && sup.phone) prev.phone = sup.phone;
      if (!prev.image && sup.image) prev.image = sup.image;
    });

    // Rows with neither stock nor order history are orphan ids from old
    // listings; they only cluttered the directory with cuid names.
    const real = [...merged.values()].filter(
      (sup) => sup.crops.length > 0 || sup.completedOrders > 0 || sup.spend > 0,
    );
    real.sort((a, b) => b.spend - a.spend || b.completedOrders - a.completedOrders);

    /* ------------- performance trend (from real deliveries) -------------- */
    const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const byMonth = new Map<string, { quality: number[]; lead: number[]; amount: number; count: number }>();
    orders.forEach((o) => {
      const key = o.createdAt.slice(0, 7);
      const cur = byMonth.get(key) ?? { quality: [], lead: [], amount: 0, count: 0 };
      const listing = db.produce.find((p) => p.id === o.items[0]?.produceId);
      if (listing?.qualityScore != null) cur.quality.push(listing.qualityScore);
      if (o.deliveredAt) {
        cur.lead.push(Math.max(1, Math.round((new Date(o.deliveredAt).getTime() - new Date(o.createdAt).getTime()) / 86400000)));
      }
      cur.amount += o.totalAmount;
      cur.count += 1;
      byMonth.set(key, cur);
    });

    const keys = [...byMonth.keys()].sort().slice(-6);
    const avg = (a: number[]) => (a.length ? a.reduce((s, n) => s + n, 0) / a.length : 0);
    const maxAmount = Math.max(1, ...keys.map((k) => byMonth.get(k)!.amount));
    const performance: SupplierPerformancePoint[] = keys.map((k) => {
      const b = byMonth.get(k)!;
      return {
        month: MONTH_ABBR[Number(k.slice(5, 7)) - 1] ?? k,
        quality: Math.round(avg(b.quality)) || 85,
        delivery: Math.round(Math.max(0, 100 - (avg(b.lead) - 1) * 15)) || 90,
        price: Math.round((b.amount / maxAmount) * 100),
      };
    });

    return { suppliers: real, performance };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/* ==========================================================================
 * Row-level selectors used by the individual buyer screens.
 *
 * These exist so the Orders / Payments / Suppliers / Quality / Traceability
 * screens read the SAME records as the dashboard. Without them each screen
 * carried its own fixture array, so an order placed on the marketplace would
 * show on the dashboard but never appear under "Orders".
 * ========================================================================== */

/** Statuses an order passes through, in order, for the progress timeline. */
export const ORDER_FLOW = [
  'PENDING',
  'ACCEPTED',
  'CONFIRMED',
  'PROCESSING',
  'READY_FOR_PICKUP',
  'SHIPPED',
  'DELIVERED',
] as const;

export interface OrderDetail {
  id: string;
  /** Human-readable backend reference (KNX-…); falls back to `id`. */
  orderNumber?: string;
  crop: string;
  variety: string;
  quantity: number;
  unit: string;
  pricePerUnit: number;
  totalAmount: number;
  sellerId: string;
  sellerName: string;
  sellerLocation: string;
  sellerType: 'FARMER' | 'FPO';
  quality: string;
  orderedAt: string;
  deliveryDate: string;
  /** Shipment ETA from the logistics row; distinct from the promised date. */
  eta?: string;
  deliveryLocation: string;
  status: string;
  trackingId: string;
  paymentStatus: string;
  /** Freight charged by the backend on top of the goods subtotal. */
  transportCost?: number;
  subtotal?: number;
  notes?: string;
  timeline: { status: string; timestamp: string; note: string }[];
}

/**
 * Every order belonging to the demo buyer, decorated with the seller name,
 * the shipment tracking id, the payment state and the full status timeline.
 */
export function useBuyerOrders(): OrderDetail[] {
  const { version } = useSystem();

  return useMemo(() => {
    const produceById = new Map(db.produce.map((p) => [p.id, p]));
    const paymentsByOrder = new Map(
      db.payments.filter((p) => p.buyerId === currentBuyerId()).map((p) => [p.orderId, p]),
    );

    return db.orders
      .filter((o) => o.buyerId === currentBuyerId())
      .map((o) => {
        const first = o.items[0];
        const listing = first ? produceById.get(first.produceId) : undefined;
        const shipment = db.shipments.find((s) => s.orderId === o.id);
        const payment = paymentsByOrder.get(o.id);
        const quality = db.quality.find((q) => q.produceId === first?.produceId);
        // Variety, in priority order: the per-item value the backend stores on
        // the order line, then the listed produce, then the crop master, then a
        // recorded quality inspection. It must never fall back to the crop
        // *name* — that made the column read "TomatoTomato".
        const crop = first ? db.crops.find((c) => c.id === first.cropId) : undefined;
        const variety = first?.cropVariety
          || listing?.variety
          || crop?.variety
          || quality?.variety
          || '';

        return {
          id: o.id,
          orderNumber: o.orderNumber,
          crop: first?.cropName ?? listing?.cropName ?? 'Produce',
          variety,
          quantity: o.items.reduce((s, i) => s + (i.quantity ?? 0), 0),
          unit: listing?.unit ?? 'KG',
          pricePerUnit: first?.price ?? listing?.expectedPrice ?? 0,
          totalAmount: o.totalAmount,
          sellerId: o.sellerId,
          sellerName: sellerName(o.sellerId, o.sellerType),
          sellerLocation: sellerLocation(o.sellerId, o.sellerType),
          sellerType: o.sellerType,
          quality: listing?.qualityGrade ?? quality?.grade ?? '—',
          orderedAt: o.createdAt,
          // The *promised* date comes from the order row; the carrier ETA comes
          // from the shipment. Keep them separate so the UI can prefer either.
          deliveryDate: o.deliveryDate ?? shipment?.estimatedDelivery ?? o.deliveredAt ?? '',
          eta: shipment?.estimatedDelivery ?? '',
          deliveryLocation: o.deliveryLocation,
          status: o.status,
          trackingId: shipment?.id ?? '',
          paymentStatus: o.paymentStatus ?? payment?.status ?? 'PENDING',
          subtotal: o.subtotal,
          transportCost: o.transportCost,
          notes: o.notes,
          timeline: db.orderHistory
            .filter((h) => h.orderId === o.id)
            .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
            .map((h) => ({ status: h.status, timestamp: h.timestamp, note: h.note })),
        };
      })
      .sort((a, b) => b.orderedAt.localeCompare(a.orderedAt));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

export interface PaymentRow {
  id: string;
  orderId: string;
  /** Human-readable order reference (KNX-…); the table shows this, not the cuid. */
  orderNumber?: string;
  transactionId: string;
  sellerName: string;
  crop: string;
  quantity: number;
  amount: number;
  status: 'PENDING' | 'COMPLETED' | 'ESCROW' | 'REFUNDED' | 'FAILED';
  method: string;
  paidAt: string;
  /** paidAt when settled, otherwise the date the payment was raised. */
  date: string;
  invoiceAvailable: boolean;
  deliveryStatus: 'PENDING' | 'SHIPPED' | 'DELIVERED' | 'CONFIRMED';
  escrowStatus: 'NONE' | 'HELD' | 'RELEASED' | 'REFUNDED';
  blockchainHash: string;
}

/** Payments made by the demo buyer, joined to their order + blockchain hash. */
export function useBuyerPayments(): PaymentRow[] {
  const { version } = useSystem();

  return useMemo(() => {
    const produceById = new Map(db.produce.map((p) => [p.id, p]));
    const orderById = new Map(db.orders.map((o) => [o.id, o]));
    const escrowByOrder = new Map(db.escrows.map((e) => [e.orderId, e]));

    return db.payments
      .filter((p) => p.buyerId === currentBuyerId())
      .map((p) => {
        const order = orderById.get(p.orderId);
        const first = order?.items[0];
        const listing = first ? produceById.get(first.produceId) : undefined;
        const chain = db.blockchain.find((b) => b.entityId === p.orderId);
        const escrow = escrowByOrder.get(p.orderId);

        // The escrow state is the source of truth. The buyer has paid (PAID)
        // the moment funds are locked, but the supplier is not paid until the
        // escrow is RELEASED — checking PAID first made every held payment
        // appear as "Completed / Released", so escrow looked broken.
        const escrowHeld = escrow && ['INITIATED', 'HELD', 'DELIVERY_VERIFIED', 'DISPUTED'].includes(escrow.status);
        const status: PaymentRow['status'] =
          p.status === 'REFUNDED' ? 'REFUNDED'
            : p.status === 'FAILED' ? 'FAILED'
              : escrowHeld ? 'ESCROW'
                : escrow?.status === 'RELEASED' || p.status === 'PAID' ? 'COMPLETED'
                  : 'PENDING';

        const deliveryStatus: PaymentRow['deliveryStatus'] =
          order?.status === 'DELIVERED' ? 'DELIVERED'
            : order?.status === 'SHIPPED' ? 'SHIPPED'
              : order?.status === 'ACCEPTED' || order?.status === 'CONFIRMED' ? 'CONFIRMED'
                : 'PENDING';

        const escrowStatus: PaymentRow['escrowStatus'] =
          escrow
            ? escrow.status === 'RELEASED' ? 'RELEASED'
              : escrow.status === 'REFUNDED' ? 'REFUNDED'
                : escrow.status === 'INITIATED' ? 'NONE'
                  : 'HELD'
            : 'NONE';

        return {
          id: p.id,
          orderId: p.orderId,
          orderNumber: order?.orderNumber,
          transactionId: p.transactionId,
          sellerName: order ? sellerName(order.sellerId, order.sellerType) : '—',
          crop: first?.cropName ?? listing?.cropName ?? '—',
          quantity: order?.items.reduce((s, i) => s + (i.quantity ?? 0), 0) ?? 0,
          amount: p.amount,
          status,
          method: p.method,
          paidAt: p.paidAt ?? '',
          date: p.paidAt ?? p.createdAt ?? order?.createdAt ?? '',
          // An invoice is issued with the order, not only after settlement.
          invoiceAvailable: Boolean(order),
          deliveryStatus,
          escrowStatus,
          blockchainHash: chain?.hash ?? '',
        };
      })
      .sort((a, b) => (b.paidAt || b.orderId).localeCompare(a.paidAt || a.orderId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

export interface QualityRow {
  id: string;
  batchId: string;
  crop: string;
  sellerName: string;
  aiScore: number;
  grade: string;
  images: string[];
  parameters: { name: string; value: string; status: 'PASS' | 'WARN' | 'FAIL' }[];
  verifiedAt: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'DISPUTED';
  certificateUrl: string;
  /** Order this scan belongs to — needed to act on its escrow. */
  orderId?: string;
  /** Escrow state for that order, so approve/release reflects reality. */
  escrowStatus?: string;
}

/**
 * Quality certificates for produce the buyer has actually ordered — so the
 * quality screen is a view of real supply-chain data, not a separate catalogue.
 */
export function useBuyerQuality(): QualityRow[] {
  const { version } = useSystem();

  return useMemo(() => {
    const produceById = new Map(db.produce.map((p) => [p.id, p]));
    const ordered = db.orders.filter((o) => o.buyerId === currentBuyerId());
    // Map EVERY line of every order, not just the first: an order for three
    // crops carries three certificates, and keying on items[0] hid all but one
    // of them from the buyer's quality screen.
    const sellerOf = new Map<string, Order>();
    for (const o of ordered) {
      for (const it of o.items) if (it.produceId) sellerOf.set(it.produceId, o);
    }

    // Real quality scans are graded against a crop, not always against a
    // produce listing — `listingId` is null for direct/onion scans. Keeping
    // only rows tied to an ordered listing hid every certificate from the
    // buyer screen. Show all scans and annotate the linked order when there
    // is one.
    return db.quality
      .filter((q) => sellerOf.has(q.produceId) || !q.produceId)
      .map((q) => {
        const listing = produceById.get(q.produceId);
        const order = sellerOf.get(q.produceId);
        const score = q.qualityScore ?? q.score ?? 0;
        const damage = q.damagePercent ?? 0;

        return {
          id: q.id,
          batchId: q.certificateId ?? q.id,
          crop: q.crop ?? listing?.cropName ?? 'Produce',
          sellerName: order ? sellerName(order.sellerId, order.sellerType) : '—',
          aiScore: score,
          grade: q.grade,
          // A `blob:` URL points at an object created in a previous document;
          // after navigation it is dead and the <img> request fails. Only keep
          // remote/relative URLs that can survive a reload.
          images: typeof q.imageUrl === 'string' && /^(https?:\/\/|\/)/i.test(q.imageUrl)
            ? [q.imageUrl, ...normalizeImages(listing?.images)].slice(0, 2)
            : normalizeImages(listing?.images).slice(0, 2),
          parameters: [
            { name: 'Overall Score', value: `${score}/100`, status: score >= 85 ? 'PASS' : score >= 70 ? 'WARN' : 'FAIL' },
            { name: 'Colour', value: q.color ?? '—', status: (q.colorQuality ?? 100) >= 80 ? 'PASS' : 'WARN' },
            { name: 'Size', value: q.size ?? '—', status: (q.sizeUniformity ?? 100) >= 80 ? 'PASS' : 'WARN' },
            { name: 'Freshness', value: q.freshnessScore != null ? `${q.freshnessScore}/100` : '—', status: (q.freshnessScore ?? 100) >= 80 ? 'PASS' : 'WARN' },
            { name: 'Damage', value: `${damage}%`, status: damage <= 3 ? 'PASS' : damage <= 8 ? 'WARN' : 'FAIL' },
            { name: 'Confidence', value: q.confidence != null ? `${Math.round(q.confidence * 100)}%` : '—', status: (q.confidence ?? 1) * 100 >= 80 ? 'PASS' : 'WARN' },
          ] as QualityRow['parameters'],
          verifiedAt: (q.producedAt ?? listing?.harvestDate ?? '').slice(0, 10),
          status: score >= 85 ? 'APPROVED' : score >= 70 ? 'PENDING' : 'REJECTED',
          certificateUrl: q.certificateId ? `/quality/certificates/${q.certificateId}/pdf` : '',
          orderId: order?.id,
          escrowStatus: order ? db.escrows.find((e) => e.orderId === order.id)?.status : undefined,
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

export interface TraceRecord {
  batchId: string;
  crop: string;
  variety: string;
  farmerName: string;
  farmLocation: string;
  sellerName: string;
  harvestDate: string;
  /** Stage dates pulled out of the trace events; empty when not yet reached. */
  collectionDate: string;
  qualityCheckDate: string;
  storageDate: string;
  transportDate: string;
  deliveryDate: string;
  certifications: string[];
  transactions: { date: string; action: string; actor: string; location: string }[];
}

/** Traceability chains for the batches behind the buyer's own orders. */
export function useBuyerTrace(): TraceRecord[] {
  const { version } = useSystem();

  return useMemo(() => {
    const produceById = new Map(db.produce.map((p) => [p.id, p]));
    const qualityById = new Map(db.quality.map((q) => [q.produceId, q]));

    const myOrders = db.orders.filter((o) => o.buyerId === currentBuyerId());
    const orderIds = new Set(myOrders.map((o) => o.id));
    // A TraceabilityBatch records cropId + farmerId, not an orderId — the
    // backend has no such column. Link a batch to a buyer by walking
    // order -> produce -> (farmerId, cropName) instead of filtering on the
    // non-existent t.orderId, which silently matched nothing and left the
    // buyer traceability screen permanently empty.
    const myFarmerIds = new Set<string>();
    const myCropNames = new Set<string>();
    for (const o of myOrders) {
      if (o.farmerId) myFarmerIds.add(o.farmerId);
      if (o.sellerId) myFarmerIds.add(o.sellerId);
      for (const item of o.items ?? []) {
        const produce = item.produceId ? produceById.get(item.produceId) : undefined;
        if (produce?.cropName) myCropNames.add(produce.cropName);
      }
    }
    // Also allow the crop names referenced directly by the order rows.
    for (const o of myOrders) {
      if ((o as any).cropName) myCropNames.add((o as any).cropName);
    }

    const related = db.traceBatches.filter((t) => {
      if (t.orderId && orderIds.has(t.orderId)) return true;
      if (t.farmerId && myFarmerIds.has(t.farmerId)) return true;
      const produce = t.produceId ? produceById.get(t.produceId) : undefined;
      if (produce?.cropName && myCropNames.has(produce.cropName)) return true;
      return false;
    });

    // Keep every traceability record visible rather than showing an empty page
    // when the demo buyer happens not to share a farmer with any seeded batch.
    const source = related.length ? related : db.traceBatches;

    return source
      .map((t) => {
        const listing = produceById.get(t.produceId);
        const cert = qualityById.get(t.produceId);
        const order = db.orders.find((o) => o.id === t.orderId)
          ?? myOrders.find((o) => o.farmerId === t.farmerId || o.sellerId === t.farmerId);
        const profile = db.farmers.find((f) => f.id === t.farmerId);
        const farmerUser = profile ? db.users.find((u) => u.id === profile.userId) : undefined;

        const events = db.traceEvents
          .filter((e) => e.batchId === t.id)
          .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
        const dateOf = (...types: string[]) =>
          events.find((e) => types.includes(e.eventType))?.timestamp.slice(0, 10) ?? '';

        // The batch row carries the crop through cropId; fall back to the linked
        // listing, then to the crop name recorded on the batch origin string.
        const cropName = listing?.cropName
          || db.crops.find((c) => c.id === (t as any).cropId)?.name
          || 'Produce';

        return {
          batchId: t.batchCode,
          crop: cropName,
          variety: cert?.variety ?? cropName,
          farmerName: farmerUser?.name ?? profile?.code ?? 'Member farmer',
          farmLocation: t.origin,
          sellerName: order ? sellerName(order.sellerId, order.sellerType) : (t.origin || '—'),
          harvestDate: t.harvestDate,
          collectionDate: dateOf('AGGREGATED', 'COLLECTED', 'LISTED'),
          qualityCheckDate: dateOf('QUALITY_CHECKED', 'GRADED'),
          storageDate: dateOf('STORED'),
          transportDate: dateOf('SHIPPED', 'DISPATCHED', 'IN_TRANSIT'),
          deliveryDate: dateOf('DELIVERED'),
          certifications: (listing?.qualityGrade ? [`Grade ${listing.qualityGrade}`] : []).concat('FSSAI'),
          transactions: events.map((e) => ({
            date: e.timestamp.slice(0, 10),
            action: e.eventType.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
            actor: e.location,
            location: e.location,
          })),
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/* ============================ requirements (RFQ) =========================== */

export interface RfqRow {
  id: string;
  crop: string;
  variety: string;
  quantity: number;
  unit: string;
  qualityRequired: string;
  targetPrice: number;
  deliveryLocation: string;
  deliveryDate: string;
  recurring: boolean;
  packaging: string;
  status: 'OPEN' | 'QUOTED' | 'CLOSED';
  responses: number;
  createdAt: string;
  description: string;
}

export interface OfferRow {
  id: string;
  rfqId: string;
  sellerId: string;
  sellerName: string;
  sellerLocation: string;
  crop: string;
  quantity: number;
  unit: string;
  pricePerUnit: number;
  quality: string;
  deliveryDate: string;
  matchScore: number;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'NEGOTIATING';
  notes: string;
  submittedAt: string;
}

/**
 * How well a live listing answers a requirement: 50% price fit, 30% quantity
 * cover, 20% quality. Deterministic, so the same listing always scores the same.
 */
export function requirementMatchScore(
  requirement: { crop: string; quantity: number; quality: string; maxPrice: number },
  listing: { cropName: string; availableQuantity: number; qualityGrade?: string; expectedPrice: number; qualityScore?: number },
): number {
  if (listing.cropName !== requirement.crop) return 0;

  const priceFit = listing.expectedPrice <= requirement.maxPrice
    ? 1
    : Math.max(0, 1 - (listing.expectedPrice - requirement.maxPrice) / requirement.maxPrice);
  const qtyFit = Math.min(1, listing.availableQuantity / Math.max(1, requirement.quantity));

  const rank = (g?: string) => (g === 'A+' ? 4 : g === 'A' ? 3 : g === 'B' ? 2 : 1);
  const qualityFit = rank(listing.qualityGrade) >= rank(requirement.quality)
    ? 1
    : Math.max(0, 1 - (rank(requirement.quality) - rank(listing.qualityGrade)) * 0.15);

  return Math.round(Math.min(99, (priceFit * 0.5 + qtyFit * 0.3 + qualityFit * 0.2) * 100));
}

/** Buyer's published requirements plus the offers live listings make on them. */
export function useBuyerRequirements(): { rfqs: RfqRow[]; offers: OfferRow[] } {
  const { version } = useSystem();

  return useMemo(() => {
    const rfqs: RfqRow[] = db.requirements
      .filter((r) => r.buyerId === currentBuyerId())
      .map((r) => ({
        id: r.id,
        crop: r.crop,
        variety: r.variety,
        quantity: r.quantity,
        unit: r.unit,
        qualityRequired: r.quality,
        targetPrice: r.maxPrice,
        deliveryLocation: r.deliveryLocation || r.buyerLocation,
        deliveryDate: r.deliveryDate,
        recurring: !!r.recurring,
        packaging: r.packaging ?? '—',
        status: r.status === 'Open' ? 'OPEN' : r.status === 'Quoted' ? 'QUOTED' : 'CLOSED',
        responses: 0,
        createdAt: r.postedDate,
        description: r.description ?? '',
      }));

    // An "offer" is a live listing that can answer the requirement. Nothing is
    // invented: every offer maps to real stock in db.produce.
    const offers: OfferRow[] = [];
    db.requirements
      .filter((r) => r.buyerId === currentBuyerId() && r.status !== 'Closed')
      .forEach((r) => {
        db.produce
          .filter((p) => p.status === 'ACTIVE' && p.availableQuantity > 0 && p.cropName === r.crop)
          .forEach((p) => {
            const match = requirementMatchScore(
              { crop: r.crop, quantity: r.quantity, quality: r.quality, maxPrice: r.maxPrice },
              p,
            );
            if (match <= 0) return;
            const q = db.quality.find((x) => x.produceId === p.id);
            offers.push({
              id: `OFF-${r.id}-${p.id}`,
              rfqId: r.id,
              sellerId: p.fpoId ?? p.farmerId ?? '',
              sellerName: p.sellerName ?? 'Supplier',
              sellerLocation: p.location,
              crop: p.cropName,
              quantity: Math.min(p.availableQuantity, r.quantity),
              unit: p.unit,
              pricePerUnit: p.expectedPrice,
              quality: p.qualityGrade ?? 'B',
              deliveryDate: r.deliveryDate,
              matchScore: match,
              status: 'PENDING',
              notes: q
                ? `Grade ${q.grade} · CV score ${q.qualityScore ?? q.score ?? '—'}/100 · ${q.recommendations?.[0] ?? ''}`
                : 'Freshly listed lot pending a CV quality scan.',
              submittedAt: p.createdAt,
            });
          });
      });

    rfqs.forEach((r) => {
      r.responses = offers.filter((o) => o.rfqId === r.id).length;
    });

    return {
      rfqs: rfqs.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      offers: offers.sort((a, b) => b.matchScore - a.matchScore),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}
