// Second pass: the remaining probe accounts still own orders / listings /
// requirements. Those are equally throwaway (BF*/Flow*/NetBuyer*), so tear
// their data down first, then the account.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const PROBE = /^(bf|flow|netbuyer|testbuyer|nf\d)/i;

const users = await prisma.user.findMany({ select: { id: true, email: true, name: true } });
const targets = users.filter((u) => PROBE.test(u.email) || PROBE.test(u.name.split(' ')[0]));
console.log('probe accounts to clear:', targets.length);

let removedOrders = 0, removedListings = 0, removedReqs = 0, removedUsers = 0;

for (const u of targets) {
  const farmerRow = await prisma.farmerProfile.findFirst({ where: { userId: u.id }, select: { id: true } });
  const buyerRow = await prisma.buyer.findFirst({ where: { email: u.email }, select: { id: true } });
  const fRow = farmerRow ? farmerRow.id : '';
  const bRow = buyerRow ? buyerRow.id : '';

  // --- orders where this user is buyer or seller ---
  const orders = await prisma.order.findMany({
    where: { OR: [...(bRow ? [{ buyerId: bRow }] : []), ...(fRow ? [{ farmerId: fRow }] : [])] },
    select: { id: true },
  });
  for (const o of orders) {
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
  }

  // --- listings owned as a farmer ---
  if (fRow) {
    const listings = await prisma.produceListing.findMany({ where: { farmerId: fRow }, select: { id: true } });
    for (const l of listings) {
      await prisma.qualityResult.deleteMany({ where: { scan: { listingId: l.id } } }).catch(() => {});
      await prisma.qualityScan.deleteMany({ where: { listingId: l.id } }).catch(() => {});
      await prisma.orderItem.updateMany({ where: { listingId: l.id }, data: { listingId: null } }).catch(() => {});
      await prisma.produceListing.delete({ where: { id: l.id } });
      removedListings++;
    }
    await prisma.payment.deleteMany({ where: { farmerId: fRow } }).catch(() => {});
  }

  // --- requirements as a buyer ---
  if (bRow) {
    const reqs = await prisma.requirement.findMany({ where: { buyerId: bRow }, select: { id: true } });
    for (const r of reqs) {
      await prisma.requirementMatch.deleteMany({ where: { requirementId: r.id } }).catch(() => {});
      const props = await prisma.procurementProposal.findMany({ where: { requirementId: r.id }, select: { id: true } });
      for (const p of props) {
        await prisma.procurementAllocation.deleteMany({ where: { proposalId: p.id } }).catch(() => {});
        await prisma.procurementProposal.delete({ where: { id: p.id } }).catch(() => {});
      }
      await prisma.requirement.delete({ where: { id: r.id } });
      removedReqs++;
    }
  }

  // --- profile rows + the user ---
  if (fRow) {
    await prisma.farmTask.deleteMany({ where: { farmerId: fRow } }).catch(() => {});
    await prisma.farm.deleteMany({ where: { farmerId: fRow } }).catch(() => {});
    await prisma.aIInsight.deleteMany({ where: { farmerId: fRow } }).catch(() => {});
    await prisma.farmerProfile.delete({ where: { id: fRow } });
  }
  if (bRow) await prisma.buyer.delete({ where: { id: bRow } });
  await prisma.notification.deleteMany({ where: { userId: u.id } }).catch(() => {});
  await prisma.message.deleteMany({ where: { OR: [{ fromUserId: u.id }, { toUserId: u.id }] } }).catch(() => {});
  await prisma.user.delete({ where: { id: u.id } });
  removedUsers++;
}

console.log(`removed -> users:${removedUsers} orders:${removedOrders} listings:${removedListings} requirements:${removedReqs}`);
const byRole = await prisma.user.groupBy({ by: ['role'], _count: true });
console.log('remaining users:', await prisma.user.count());
console.log(byRole.map((r) => `${r.role}=${r._count}`).join('  '));
console.log('remaining orders:', await prisma.order.count(), '| listings:', await prisma.produceListing.count());

await prisma.$disconnect();
