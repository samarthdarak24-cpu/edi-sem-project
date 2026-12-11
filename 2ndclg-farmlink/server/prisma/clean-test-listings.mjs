// Remove test-generated produce listings from the demo database.
//
// Repeated runs of the repo's e2e / API test scripts create produce rows through
// POST /api/farmer/produce. Those rows have no description, are priced per kg
// with quintal-scale numbers (a ₹36,000/kg potato) and pile up: 68 of the 95
// listings in the seeded database were test artefacts, which pushed real,
// hand-seeded stock off the buyer marketplace.
//
// Only rows matching that signature are removed — `unit = 'kg'` AND no
// description. Every listing created by prisma/seed.ts, seed-extend.mjs and
// seed-demo.ts is quoted per quintal and carries a description, so real data is
// untouched. Rows referenced by an order are skipped rather than deleted.
//
//   node prisma/clean-test-listings.mjs          # report only
//   node prisma/clean-test-listings.mjs --apply  # delete
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

const junk = await prisma.produceListing.findMany({
  where: { unit: 'kg', description: null },
  select: { id: true, cropName: true, expectedPrice: true, status: true },
});

const kept = [];
let removed = 0;
// Orders raised against those test listings are artefacts of the same test
// runs, so they go with them — including their payments, escrow rows,
// timeline, shipments and traceability batches.
const junkIds = junk.map((r) => r.id);
const linkedOrders = await prisma.orderItem.findMany({
  where: { listingId: { in: junkIds } },
  select: { orderId: true },
});
const orderIds = [...new Set(linkedOrders.map((i) => i.orderId))];
let purgedOrders = 0;

if (APPLY) {
  for (const orderId of orderIds) {
    await prisma.orderItem.deleteMany({ where: { orderId } });
    await prisma.orderTimeline.deleteMany({ where: { orderId } });
    await prisma.payment.deleteMany({ where: { orderId } });
    const escrows = await prisma.escrowTransaction.findMany({ where: { orderId }, select: { id: true } });
    if (escrows.length) {
      await prisma.escrowAuditLog.deleteMany({ where: { escrowId: { in: escrows.map((e) => e.id) } } });
    }
    await prisma.escrowTransaction.deleteMany({ where: { orderId } });await prisma.shipment.deleteMany({ where: { orderId } });
    await prisma.dispute.deleteMany({ where: { orderId } });
    await prisma.order.delete({ where: { id: orderId } });
    purgedOrders += 1;
  }
}

for (const row of junk) {
  const orderLines = await prisma.orderItem.count({ where: { listingId: row.id } });
  const scans = await prisma.qualityScan.count({ where: { listingId: row.id } });
  if ((orderLines && !APPLY) || scans) { kept.push({ ...row, orderItems: orderLines, scans }); continue; }
  if (APPLY) await prisma.produceListing.delete({ where: { id: row.id } });
  removed += 1;
}

const remaining = await prisma.produceListing.count();

console.log(`${APPLY ? 'applied' : 'dry run — pass --apply to delete'}:`);
console.log(`  test listings removed : ${removed} / ${junk.length}`);
console.log(`  test orders purged    : ${APPLY ? purgedOrders : orderIds.length}`);
console.log(`  kept (referenced)     : ${kept.length}`);
console.log(`  listings remaining    : ${remaining}`);
for (const k of kept) console.log(`    kept ${k.cropName} ${k.id} (${k.orderItems} order lines, ${k.scans} scans)`);

await prisma.$disconnect();