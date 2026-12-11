// Final hygiene pass:
//  a) delete leftover probe orders (KNX-OFR-*, KNX-<digits>-XXXX short totals)
//  b) delete the junk listing(s) they reference
//  c) delete duplicate listings (same crop + qty + price + location + status)
//  d) delete leftover ad-hoc accounts (bigbasket / buyer / buyer1 / ramesh /
//     farmer / demo@farmlink.local / brand.new.user / demo.farmer)
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const isProbeOrder = (n) =>
  /^KNX-OFR-/.test(n) || /^KNX-\d+-[A-Z0-9]{4}$/.test(n) || /^KNX-(PROC|ALLOC)-\d+$/.test(n);

// --- (a)+(b) probe orders ------------------------------------------------
const orders = await prisma.order.findMany({
  select: { id: true, orderNumber: true, totalAmount: true },
});
const probeOrders = orders.filter((o) => {
  if (/^KNX-2026-/.test(o.orderNumber)) return false;           // curated seed
  if (/^KNX-(PROC|ALLOC)-/.test(o.orderNumber)) {
    // Procurement chains we created in verification are legitimate but the
    // short-total duplicates are not; keep ones above ₹1,00,000.
    return o.totalAmount < 100000;
  }
  return isProbeOrder(o.orderNumber);
});

let removedOrders = 0;
for (const o of probeOrders) {
  const ships = await prisma.shipment.findMany({ where: { orderId: o.id }, select: { id: true } });
  const shipIds = ships.map((s) => s.id);
  if (shipIds.length) {
    const stops = await prisma.routeStop.findMany({ where: { shipmentId: { in: shipIds } }, select: { routeId: true } });
    const routeIds = [...new Set(stops.map((s) => s.routeId).filter(Boolean))];
    await prisma.routeStop.deleteMany({ where: { shipmentId: { in: shipIds } } });
    if (routeIds.length) {
      await prisma.routeStop.deleteMany({ where: { routeId: { in: routeIds } } });
      await prisma.route.deleteMany({ where: { id: { in: routeIds } } });
    }
    await prisma.shipment.deleteMany({ where: { orderId: o.id } });
  }
  const esc = await prisma.escrowTransaction.findMany({ where: { orderId: o.id }, select: { id: true } });
  if (esc.length) {
    await prisma.escrowAuditLog.deleteMany({ where: { escrowId: { in: esc.map((e) => e.id) } } });
    await prisma.escrowTransaction.deleteMany({ where: { orderId: o.id } });
  }
  await prisma.orderTimeline.deleteMany({ where: { orderId: o.id } });
  await prisma.payment.deleteMany({ where: { orderId: o.id } });
  await prisma.notification.deleteMany({ where: { orderId: o.id } });
  await prisma.dispute.deleteMany({ where: { orderId: o.id } });
  await prisma.procurementAllocation.deleteMany({ where: { orderId: o.id } });
  await prisma.orderItem.deleteMany({ where: { orderId: o.id } });
  await prisma.order.delete({ where: { id: o.id } });
  removedOrders++;
  console.log('  order removed:', o.orderNumber, '₹' + o.totalAmount);
}
console.log('probe orders removed:', removedOrders);

// --- junk listings (implausible price) -----------------------------------
const junkListings = await prisma.produceListing.findMany({
  where: { OR: [{ cropName: { contains: 'Audit' } }, { cropName: { contains: 'Test' } }, { cropName: { contains: 'Flow' } }, { expectedPrice: { lt: 100 } }] },
  select: { id: true, cropName: true, expectedPrice: true },
});
let removedListings = 0;
for (const l of junkListings) {
  await prisma.qualityResult.deleteMany({ where: { scan: { listingId: l.id } } }).catch(() => {});
  await prisma.qualityScan.deleteMany({ where: { listingId: l.id } }).catch(() => {});
  const refs = await prisma.orderItem.count({ where: { listingId: l.id } });
  if (refs) { console.log('  KEEP (has order items):', l.cropName, l.expectedPrice); continue; }
  await prisma.produceListing.delete({ where: { id: l.id } });
  removedListings++;
  console.log('  listing removed:', l.cropName, '₹' + l.expectedPrice);
}
console.log('junk listings removed:', removedListings);

// --- (c) duplicate listings ----------------------------------------------
const all = await prisma.produceListing.findMany({
  select: { id: true, cropName: true, quantity: true, expectedPrice: true, location: true, status: true, createdAt: true },
  orderBy: { createdAt: 'asc' },
});
const seen = new Map();
const dups = [];
for (const l of all) {
  const k = [l.cropName, l.quantity, l.expectedPrice, l.location, l.status].join('|');
  if (seen.has(k)) dups.push(l.id); else seen.set(k, l.id);
}
let removedDups = 0;
for (const id of dups) {
  const refs = await prisma.orderItem.count({ where: { listingId: id } });
  if (refs) continue;
  await prisma.qualityScan.deleteMany({ where: { listingId: id } }).catch(() => {});
  await prisma.produceListing.delete({ where: { id } });
  removedDups++;
}
console.log('duplicate listings removed:', removedDups);

// --- (d) leftover ad-hoc accounts ----------------------------------------
const JUNK_EMAILS = [
  'bigbasket@kisanexus.com', 'bigbasket@buyer.com', 'buyer@kisanexus.com',
  'buyer1@kisanexus.com', 'ramesh@demo.com', 'farmer@kisanexus.com',
  'demo@farmlink.local', 'brand.new.user@example.com', 'demo.farmer@kisannexus.in',
];
let removedUsers = 0;
for (const email of JUNK_EMAILS) {
  const u = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  if (!u) continue;
  const fRow = await prisma.farmerProfile.findFirst({ where: { userId: u.id }, select: { id: true } });
  const bRow = await prisma.buyer.findFirst({ where: { email }, select: { id: true } });
  const fid = fRow ? fRow.id : '';
  if (fid) {
    const ownOrders = await prisma.order.count({ where: { farmerId: fid } });
    const ownListings = await prisma.produceListing.count({ where: { farmerId: fid } });
    if (ownOrders || ownListings) { console.log('  KEEP (owns data):', email, ownOrders, ownListings); continue; }
    await prisma.farmTask.deleteMany({ where: { farmerId: fid } }).catch(() => {});
    await prisma.farm.deleteMany({ where: { farmerId: fid } }).catch(() => {});
    await prisma.farmerProfile.delete({ where: { id: fid } });
  }
  if (bRow) {
    const ownOrders = await prisma.order.count({ where: { buyerId: bRow.id } });
    const ownReqs = await prisma.requirement.count({ where: { buyerId: bRow.id } });
    if (ownOrders || ownReqs) { console.log('  KEEP (owns data):', email, ownOrders, ownReqs); continue; }
    await prisma.buyer.delete({ where: { id: bRow.id } });
  }
  await prisma.notification.deleteMany({ where: { userId: u.id } }).catch(() => {});
  await prisma.message.deleteMany({ where: { OR: [{ fromUserId: u.id }, { toUserId: u.id }] } }).catch(() => {});
  await prisma.user.delete({ where: { id: u.id } });
  removedUsers++;
  console.log('  user removed:', email);
}
console.log('leftover accounts removed:', removedUsers);

console.log('\n=== AFTER ===');
const byRole = await prisma.user.groupBy({ by: ['role'], _count: true });
console.log('users:', await prisma.user.count(), '|', byRole.map((r) => `${r.role}=${r._count}`).join(' '));
console.log('orders:', await prisma.order.count());
console.log('listings:', await prisma.produceListing.count());

await prisma.$disconnect();
