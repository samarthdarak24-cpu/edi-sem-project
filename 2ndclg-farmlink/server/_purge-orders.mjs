// Remove the throwaway orders created during manual API probing.
//
// Every one of these references a quarantined junk listing (AuditOnion*,
// TestTomato, FlowOnion*) and carries an unphysical total (₹204 / ₹1200).
// They are not part of the demo dataset and they pollute the farmer's order
// queue, the dashboard KPIs and the buyer's history.
//
// Real seeded orders (KNX-2026-*) are never touched.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const JUNK_CROPS = ['Audit', 'Test', 'Flow', 'BFLoc', 'zzz'];

const junkListings = await prisma.produceListing.findMany({
  where: { OR: JUNK_CROPS.map((c) => ({ cropName: { contains: c } })) },
  select: { id: true, cropName: true },
});
const junkIds = junkListings.map((l) => l.id);
console.log('junk listings:', junkIds.length);

const items = await prisma.orderItem.findMany({
  where: { listingId: { in: junkIds } },
  select: { orderId: true },
});
const orderIds = [...new Set(items.map((i) => i.orderId))];
console.log('candidate orders:', orderIds.length);

let removed = 0;
const kept = [];
for (const id of orderIds) {
  const o = await prisma.order.findUnique({
    where: { id },
    select: { orderNumber: true, totalAmount: true },
  });
  if (!o) continue;
  // Safety: only drop orders that are clearly probe artefacts. The seeded demo
  // orders are all KNX-2026-*, and none of them reference a junk listing.
  const isProbe = /^KNX-(OFR-)?\d+/.test(o.orderNumber) || /^KNX-\d+-[A-Z0-9]{4}$/.test(o.orderNumber);
  if (!isProbe) { kept.push(o.orderNumber); continue; }

  // Tear down EVERY child before the parent. The FK set was enumerated from
  // schema.prisma -- models holding an `orderId` FK are: OrderItem,
  // OrderTimeline, Payment, Notification, EscrowTransaction, Dispute,
  // ProcurementAllocation, Shipment (plus RouteStop -> Route -> Shipment).
  // Sequential, not batched, because EscrowAuditLog is keyed by escrowId and
  // RouteStop is keyed by routeId -- neither takes an orderId.

  // -- Shipment subtree: RouteStop references BOTH routeId and shipmentId, so
  //    drop stops by shipmentId first, then the orphaned routes. --
  const ships = await prisma.shipment.findMany({ where: { orderId: id }, select: { id: true } });
  if (ships.length) {
    const shipIds = ships.map((s) => s.id);
    const stops = await prisma.routeStop.findMany({
      where: { shipmentId: { in: shipIds } },
      select: { routeId: true },
    });
    const routeIds = [...new Set(stops.map((s) => s.routeId).filter(Boolean))];
    await prisma.routeStop.deleteMany({ where: { shipmentId: { in: shipIds } } });
    if (routeIds.length) {
      // Any stops still hanging off those routes must go before the route row.
      await prisma.routeStop.deleteMany({ where: { routeId: { in: routeIds } } });
      await prisma.route.deleteMany({ where: { id: { in: routeIds } } });
    }
    await prisma.shipment.deleteMany({ where: { orderId: id } });
  }

  // -- Ledger subtree (Escrow -> EscrowAuditLog) --
  const escrow = await prisma.escrowTransaction.findMany({ where: { orderId: id }, select: { id: true } });
  if (escrow.length) {
    await prisma.escrowAuditLog.deleteMany({ where: { escrowId: { in: escrow.map((e) => e.id) } } });
    await prisma.escrowTransaction.deleteMany({ where: { orderId: id } });
  }

  // -- Direct children --
  await prisma.orderTimeline.deleteMany({ where: { orderId: id } });
  await prisma.payment.deleteMany({ where: { orderId: id } });
  await prisma.notification.deleteMany({ where: { orderId: id } });
  await prisma.dispute.deleteMany({ where: { orderId: id } });
  await prisma.procurementAllocation.deleteMany({ where: { orderId: id } });
  await prisma.orderItem.deleteMany({ where: { orderId: id } });
  await prisma.order.delete({ where: { id } });
  removed++;
}
console.log('removed:', removed);
if (kept.length) console.log('kept (not probe-shaped):', kept.join(', '));

// Drop the quarantined listings now that nothing references them.
const stillRef = await prisma.orderItem.findMany({ where: { listingId: { in: junkIds } }, select: { listingId: true } });
const stillRefIds = new Set(stillRef.map((r) => r.listingId));
const deletable = junkIds.filter((id) => !stillRefIds.has(id));
if (deletable.length) {
  const d = await prisma.produceListing.deleteMany({ where: { id: { in: deletable } } });
  console.log('deleted junk listings:', d.count);
}
console.log('junk listings still referenced:', stillRefIds.size);

console.log('\nremaining orders:', await prisma.order.count());
const byStatus = await prisma.order.groupBy({ by: ['status'], _count: true });
console.log(byStatus.map((s) => `${s.status}=${s._count}`).join('  '));

await prisma.$disconnect();
