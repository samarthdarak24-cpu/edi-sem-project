// Remove audit/test-generated data from the demo database.
//
// Targets (all created by automated test scripts, never by seed data):
//   - ProduceListing rows named AuditOnion* or QA-*
//   - ProduceListing rows matching the legacy test signature (unit='kg' AND
//     no description) — printed in the dry run for eyeball review
//   - Orders raised against those listings, with every dependent row
//     (notifications, blockchain records, quality scans + children, escrow +
//     audit logs, payments, items, timeline, shipments, disputes)
//   - Requirements for QA crops (+ proposals/allocations via cascade)
//   - BuyerSubscription / SettlementBatch rows created today by audit checks
//   - Audit*/QA-* Crop rows left with no listings
//
//   node prisma/clean-audit-data.mjs           # dry run (report only)
//   node prisma/clean-audit-data.mjs --apply   # delete
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');
const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);

const allListings = await prisma.produceListing.findMany({
  select: { id: true, cropName: true, unit: true, description: true, expectedPrice: true, status: true, createdAt: true },
});
const isAuditNamed = (name) => /^AuditOnion/i.test(name) || /^QA-/i.test(name);
const junkListings = allListings.filter(
  (l) => isAuditNamed(l.cropName) || (l.unit === 'kg' && !l.description),
);
const junkIds = junkListings.map((l) => l.id);

const linkedItems = junkIds.length
  ? await prisma.orderItem.findMany({ where: { listingId: { in: junkIds } }, select: { orderId: true } })
  : [];
const orderIds = [...new Set(linkedItems.map((i) => i.orderId))];

const junkScans = junkIds.length
  ? await prisma.qualityScan.findMany({ where: { listingId: { in: junkIds } }, select: { id: true } })
  : [];
const scanIds = junkScans.map((s) => s.id);

const junkPayments = orderIds.length
  ? await prisma.payment.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } })
  : [];
const junkShipments = orderIds.length
  ? await prisma.shipment.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } })
  : [];
const junkEscrows = orderIds.length
  ? await prisma.escrowTransaction.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } })
  : [];

const certIds = scanIds.length
  ? (await prisma.qualityCertificate.findMany({ where: { scanId: { in: scanIds } }, select: { id: true } })).map((c) => c.id)
  : [];

const entityIds = [...junkIds, ...orderIds, ...junkShipments.map((s) => s.id), ...scanIds, ...certIds];
const junkBlockchain = entityIds.length
  ? await prisma.blockchainRecord.count({ where: { entityId: { in: entityIds } } })
  : 0;
const junkNotifications = await prisma.notification.count({
  where: {
    OR: [
      ...(orderIds.length ? [{ orderId: { in: orderIds } }] : []),
      ...(junkPayments.length ? [{ paymentId: { in: junkPayments.map((p) => p.id) } }] : []),
      { id: '__never__' },
    ],
  },
});

const qaRequirements = await prisma.requirement.findMany({
  where: { cropName: { startsWith: 'QA-' } },
  select: { id: true, requirementCode: true, cropName: true, status: true },
});
// Orphan traceability batches: aggregation test runs minted batches with
// fabricated cropIds (no such Crop row) and quantity 0.
const allCropIds = new Set((await prisma.crop.findMany({ select: { id: true } })).map((c) => c.id));
const orphanBatches = (await prisma.traceabilityBatch.findMany({ select: { id: true, batchCode: true, cropId: true, quantity: true } }))
  .filter((b) => Number(b.quantity ?? 0) === 0 && !allCropIds.has(b.cropId));

const todaySubs = await prisma.buyerSubscription.count({ where: { createdAt: { gte: TODAY } } });
const todayBatches = await prisma.settlementBatch.count({ where: { createdAt: { gte: TODAY } } });
const junkCrops = await prisma.crop.findMany({
  where: { OR: [{ name: { startsWith: 'Audit' } }, { name: { startsWith: 'QA-' } }] },
  select: { id: true, name: true },
});

console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} — pass --apply to delete`);
console.log(`  junk listings        : ${junkListings.length}`);
for (const l of junkListings) {
  console.log(`    - ${l.cropName} [${l.status}] unit=${l.unit} price=${l.expectedPrice} desc=${l.description ? 'yes' : 'no'} created=${new Date(l.createdAt).toISOString().slice(0, 10)}`);
}
console.log(`  linked orders        : ${orderIds.length}`);
console.log(`  quality scans        : ${scanIds.length}`);
console.log(`  payments / escrows   : ${junkPayments.length} / ${junkEscrows.length}`);
console.log(`  shipments            : ${junkShipments.length}`);
console.log(`  notifications        : ${junkNotifications}`);
console.log(`  blockchain records   : ${junkBlockchain}`);
console.log(`  QA requirements      : ${qaRequirements.length} (${qaRequirements.map((r) => r.requirementCode).join(', ') || 'none'})`);
console.log(`  orphan batches       : ${orphanBatches.length} (${orphanBatches.slice(0, 3).map((b) => b.batchCode).join(', ')}${orphanBatches.length > 3 ? ', …' : ''})`);
console.log(`  subscriptions today  : ${todaySubs}`);
console.log(`  settlement batches today: ${todayBatches}`);
console.log(`  audit crops          : ${junkCrops.length} (${junkCrops.map((c) => c.name).join(', ') || 'none'})`);

if (APPLY) {
  const del = async (label, fn) => {
    const r = await fn();
    console.log(`  deleted ${label}: ${r.count ?? ''}`);
    return r;
  };

  if (orderIds.length || junkPayments.length) {
    await del('notifications', () => prisma.notification.deleteMany({
      where: { OR: [{ orderId: { in: orderIds } }, { paymentId: { in: junkPayments.map((p) => p.id) } }] },
    }));
  }
  if (entityIds.length) {
    await del('blockchain records', () => prisma.blockchainRecord.deleteMany({ where: { entityId: { in: entityIds } } }));
  }
  if (scanIds.length) {
    await del('quality detections', () => prisma.qualityDetection.deleteMany({ where: { scanId: { in: scanIds } } }));
    await del('quality certificates', () => prisma.qualityCertificate.deleteMany({ where: { scanId: { in: scanIds } } }));
    await del('quality results', () => prisma.qualityResult.deleteMany({ where: { scanId: { in: scanIds } } }));
    await del('quality scans', () => prisma.qualityScan.deleteMany({ where: { id: { in: scanIds } } }));
  }
  if (junkEscrows.length) {
    await del('escrow audit logs', () => prisma.escrowAuditLog.deleteMany({ where: { escrowId: { in: junkEscrows.map((e) => e.id) } } }));
    await del('escrow transactions', () => prisma.escrowTransaction.deleteMany({ where: { orderId: { in: orderIds } } }));
  }
  if (orderIds.length) {
    await del('order items', () => prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } }));
    await del('order timeline', () => prisma.orderTimeline.deleteMany({ where: { orderId: { in: orderIds } } }));
    await del('shipments', () => prisma.shipment.deleteMany({ where: { orderId: { in: orderIds } } }));
    await del('disputes', () => prisma.dispute.deleteMany({ where: { orderId: { in: orderIds } } }));
    await del('payments', () => prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } }));
    await del('orders', () => prisma.order.deleteMany({ where: { id: { in: orderIds } } }));
  }
  if (junkIds.length) {
    await del('listings', () => prisma.produceListing.deleteMany({ where: { id: { in: junkIds } } }));
  }
  for (const r of qaRequirements) {
    await prisma.requirementMatch.deleteMany({ where: { requirementId: r.id } }).catch(() => {});
    await prisma.requirement.delete({ where: { id: r.id } });
  }
  if (qaRequirements.length) console.log(`  deleted QA requirements: ${qaRequirements.length} (proposals/allocations cascade)`);
  if (orphanBatches.length) {
    const obIds = orphanBatches.map((b) => b.id);
    await del('orphan batch events', () => prisma.traceabilityEvent.deleteMany({ where: { batchId: { in: obIds } } }));
    await del('orphan batches', () => prisma.traceabilityBatch.deleteMany({ where: { id: { in: obIds } } }));
  }
  await del('subscriptions created today (audit)', () => prisma.buyerSubscription.deleteMany({ where: { createdAt: { gte: TODAY } } }));
  await del('settlement batches created today (audit)', () => prisma.settlementBatch.deleteMany({ where: { createdAt: { gte: TODAY } } }));

  // Audit crops only go once nothing references them.
  for (const c of junkCrops) {
    const refs =
      (await prisma.produceListing.count({ where: { cropId: c.id } })) +
      (await prisma.marketPrice.count({ where: { cropId: c.id } })) +
      (await prisma.qualityScan.count({ where: { cropId: c.id } })) +
      (await prisma.farmPlot.count({ where: { cropId: c.id } }));
    if (refs === 0) {
      await prisma.crop.delete({ where: { id: c.id } });
      console.log(`  deleted audit crop: ${c.name}`);
    } else {
      console.log(`  kept audit crop ${c.name} (${refs} remaining references)`);
    }
  }
  console.log(`  listings remaining: ${await prisma.produceListing.count()}`);
}

await prisma.$disconnect();
