import { prisma } from './prisma.js';

// Seller-side order lifecycle shared by the generic status PATCH and the
// role-scoped action endpoints (farmer/FPO accept/reject/ship). Previously
// every endpoint accepted any enum value, so a DELIVERED order could be
// moved backwards to SHIPPED (verified in audit O11) and cancelled orders
// leaked reserved stock on some paths but not others.
export const SELLER_TRANSITIONS: Record<string, string[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  PAYMENT_PROCESSING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'QUALITY_VERIFIED', 'PREPARING', 'READY_FOR_DISPATCH', 'PICKUP_SCHEDULED', 'SHIPPED', 'CANCELLED'],
  ESCROW_FUNDED: ['PROCESSING', 'QUALITY_VERIFIED', 'PREPARING', 'READY_FOR_DISPATCH', 'PICKUP_SCHEDULED', 'SHIPPED', 'CANCELLED'],
  QUALITY_VERIFIED: ['PROCESSING', 'READY_FOR_DISPATCH', 'PICKUP_SCHEDULED', 'SHIPPED', 'CANCELLED'],
  PREPARING: ['READY_FOR_DISPATCH', 'PICKUP_SCHEDULED', 'SHIPPED', 'CANCELLED'],
  PROCESSING: ['READY_FOR_DISPATCH', 'PICKUP_SCHEDULED', 'SHIPPED', 'CANCELLED'],
  READY_FOR_DISPATCH: ['PICKUP_SCHEDULED', 'SHIPPED', 'CANCELLED'],
  PICKUP_SCHEDULED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['IN_TRANSIT', 'DELIVERED'],
  IN_TRANSIT: ['DELIVERED'],
  // Terminal / buyer-managed states have no seller-side outgoing transitions.
  DELIVERED: [],
  COMPLETED: [],
  CANCELLED: [],
  PAYMENT_RELEASED: [],
  RESOLVED: [],
  DISPUTED: [],
  UNDER_REVIEW: [],
  BUYER_CONFIRMATION: [],
};

export function canSellerTransition(from: string, to: string): boolean {
  return (SELLER_TRANSITIONS[String(from).toUpperCase()] || []).includes(String(to).toUpperCase());
}

/**
 * Return reserved stock for an order's items to their listings (capped at the
 * listing's total quantity, and reviving SOLD_OUT listings that hold stock
 * again). `fraction` supports partial refunds (0..1 of each item returns).
 */
export async function restockOrderItems(orderId: string, fraction = 1): Promise<void> {
  if (!(fraction > 0)) return;
  const items = await prisma.orderItem.findMany({ where: { orderId } });
  for (const it of items) {
    if (!it.listingId) continue;
    const qty = Math.round(it.quantity * fraction * 100) / 100;
    if (!(qty > 0)) continue;
    const l = await prisma.produceListing.findUnique({
      where: { id: it.listingId },
      select: { quantity: true, availableQuantity: true, status: true },
    });
    if (!l) continue;
    const nextAvail = Math.min(l.quantity, Math.round((l.availableQuantity + qty) * 100) / 100);
    await prisma.produceListing.update({
      where: { id: it.listingId },
      data: {
        availableQuantity: nextAvail,
        ...(l.status === 'SOLD_OUT' && nextAvail > 0 ? { status: 'ACTIVE' as const } : {}),
      },
    });
  }
}

const COORDS: Record<string, [number, number]> = {
  nashik: [19.9975, 73.7898],
  pune: [18.5204, 72.8778],
  mumbai: [19.076, 72.8777],
  ahmednagar: [19.0948, 74.748],
  sangli: [16.8524, 74.5815],
  solapur: [17.6599, 75.9064],
  satara: [17.6805, 74.0183],
};

function coordsFor(place: string): [number, number] {
  const p = String(place || '').toLowerCase();
  for (const key of Object.keys(COORDS)) {
    if (p.includes(key)) return COORDS[key];
  }
  return COORDS.nashik;
}

function kgFactor(unit: string | null | undefined): number {
  const u = String(unit ?? 'kg').toLowerCase();
  if (u.includes('qtl') || u.includes('quintal')) return 100;
  if (u.includes('ton') || u.includes('tonne')) return 1000;
  return 1;
}

/**
 * Book (or advance) the Shipment row for an order when the seller ships /
 * delivers it. Ship actions previously only flipped the order status, so the
 * Shipment table stayed empty and every ETA read "Not scheduled".
 * Tracking remains SIMULATED (no GPS feed on this deployment).
 */
export async function ensureShipmentForOrder(orderId: string, status: 'SHIPPED' | 'DELIVERED'): Promise<void> {
  const existing = await prisma.shipment.findFirst({ where: { orderId } });
  if (status === 'DELIVERED') {
    if (existing) {
      await prisma.shipment.update({
        where: { id: existing.id },
        data: { status: 'DELIVERED', deliveredAt: new Date() },
      });
    }
    return;
  }
  if (existing) {
    if (existing.status !== 'PICKED_UP' && existing.status !== 'IN_TRANSIT') {
      await prisma.shipment.update({
        where: { id: existing.id },
        data: { status: 'PICKED_UP', pickedUpAt: existing.pickedUpAt ?? new Date() },
      });
    }
    return;
  }
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: {
        include: {
          crop: { select: { name: true } },
          listing: { select: { cropName: true, location: true, unit: true } },
        },
      },
    },
  });
  if (!order) return;
  const first = order.items[0];
  const loadKg = order.items.reduce(
    (s, it) => s + it.quantity * kgFactor((it as any).listing?.unit),
    0,
  );
  const pickupName = first?.listing?.location || 'FPO Collection Hub';
  const dropName = order.shippingAddress || 'Buyer';
  const [pickupLat, pickupLng] = coordsFor(pickupName);
  const [dropLat, dropLng] = coordsFor(dropName);
  const vehicle = await prisma.vehicle.findFirst({ where: { status: 'AVAILABLE' } });
  await prisma.shipment.create({
    data: {
      shipmentCode: `SHP-${Date.now().toString(36).toUpperCase()}`,
      orderId,
      vehicleId: vehicle?.id ?? null,
      status: 'PICKED_UP',
      cropName: first?.listing?.cropName ?? first?.crop?.name ?? 'Produce',
      loadKg,
      pickupName,
      pickupLat,
      pickupLng,
      dropName,
      dropLat,
      dropLng,
      scheduledFor: new Date(Date.now() + 86400000),
      pickedUpAt: new Date(),
      trackingMode: 'SIMULATED',
    },
  });
  if (vehicle) {
    await prisma.vehicle.update({ where: { id: vehicle.id }, data: { status: 'ON_ROUTE' } });
  }
}
