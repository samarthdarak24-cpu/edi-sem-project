// Remove artifacts created by the connectivity/workflow test suites
// (_workflow-test.mjs, _e2e-connectivity2.mjs) and restore stock they reserved.
//
//   node prisma/clean-connectivity-tests.mjs           # dry run
//   node prisma/clean-connectivity-tests.mjs --apply   # delete + restore
//
// Markers (all created by the automated suites, never by seed/user data):
//   - Listings: description 'E2E connectivity test lot',
//     'Aggregation batch FPO-*' created today, or location '…E2EChain'
//     (the connectivity suites' onion lots, e.g. 'NashikE2EChain').
//   - Orders: items on those listings, exact test delivery addresses,
//     procurement orders noted with the suite's RFQ codes, and their
//     KNX-ALLOC-* children.
//   - RFQs: requirements text containing 'E2E workflow C'.
//   - Batches: TB-* minted for those listings + FPO-* aggregation batches
//     created today; plus orphan 0-qty FPO batches (old audit runs).
//
// Stock restoration mirrors how each order reserved stock:
//   - direct marketplace orders decremented the listing by item.quantity;
//   - procurement-child (KNX-ALLOC) orders decremented by kg / unitFactor;
//   - parent KNX-PROC orders never decremented anything;
//   - cancelled orders already released their reservation;
//   - aggregation batches decremented their source lots by the kg recorded in
//     the AGGREGATED traceability event metadata.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');
const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);

const TEST_ADDRESSES = [
  'Pune E2E', 'Pune E2E2', 'Pune E2EChain2', 'Pune Dbg', 'Pune Dbg2',
  'Pune DemoMig', 'Pune AggTest', 'Pune P3',
];
const unitFactor = (unit) =>
  /qtl|quintal/i.test(String(unit || '')) ? 100 : 1;
const log = [];
const plan = { restores: [], orders: [], listings: [], reqs: [], batches: [] };

// --- identify ---------------------------------------------------------------
const testListings = await prisma.produceListing.findMany({
  where: {
    OR: [
      { description: { contains: 'E2E connectivity test lot' } },
      { description: { startsWith: 'Aggregation batch FPO-' }, createdAt: { gte: TODAY } },
      { location: { contains: 'E2EChain' } },
    ],
  },
  select: { id: true, cropName: true, batchCode: true, quantity: true, availableQuantity: true, unit: true, status: true, description: true },
});
const testListingIds = testListings.map((l) => l.id);

const testReqs = await prisma.requirement.findMany({
  where: { requirements: { contains: 'E2E workflow C' } },
  select: { id: true, requirementCode: true, proposals: { select: { id: true } } },
});
const testReqCodes = testReqs.map((r) => r.requirementCode);

// Parent procurement orders are found via their notes carrying a test RFQ code.
const parents = testReqCodes.length
  ? await prisma.order.findMany({
      where: { notes: { contains: 'Bulk procurement for' }, OR: testReqCodes.map((c) => ({ notes: { contains: c } })) },
      select: { id: true, orderNumber: true },
    })
  : [];
const parentIds = parents.map((o) => o.id);

const testOrders = await prisma.order.findMany({
  where: {
    OR: [
      ...(testListingIds.length ? [{ items: { some: { listingId: { in: testListingIds } } } }] : []),
      { shippingAddress: { in: TEST_ADDRESSES } },
      ...(parentIds.length ? [{ id: { in: parentIds } }, { parentProcurementId: { in: parentIds } }] : []),
    ],
  },
  select: {
    id: true, orderNumber: true, status: true, parentProcurementId: true,
    items: { select: { listingId: true, quantity: true, listing: { select: { id: true, unit: true, quantity: true, availableQuantity: true, cropName: true } } } },
  },
});
const testOrderIds = testOrders.map((o) => o.id);

// Test aggregation batches: referenced by a test listing description or event
// metadata pointing at one of the suite's source lots.
const testBatchCodes = new Set(
  testListings.map((l) => l.batchCode).filter(Boolean),
);
for (const l of testListings) {
  const m = /^Aggregation batch (FPO-\d+)$/.exec(l.description || '');
  if (m) testBatchCodes.add(m[1]);
}
const testBatches = await prisma.traceabilityBatch.findMany({
  where: {
    OR: [
      { batchCode: { in: [...testBatchCodes] } },
      { events: { some: { eventType: 'AGGREGATED', timestamp: { gte: TODAY } } } },
    ],
  },
  select: {
    id: true, batchCode: true,
    events: { where: { eventType: 'AGGREGATED' }, select: { metadata: true, timestamp: true } },
  },
});
const testBatchIds = testBatches.map((b) => b.id);

// Old audit orphans: 0-qty FPO batches with a fabricated crop id.
const cropIds = new Set((await prisma.crop.findMany({ select: { id: true } })).map((c) => c.id));
const orphanBatches = (await prisma.traceabilityBatch.findMany({ select: { id: true, batchCode: true, cropId: true, quantity: true } }))
  .filter((b) => b.batchCode.startsWith('FPO-') && Number(b.quantity ?? 0) === 0 && !cropIds.has(b.cropId));

// --- plan stock restoration -------------------------------------------------
const restoreMap = new Map();
const addRestore = (listingId, amount, why) => {
  if (!listingId || !(amount > 0)) return;
  const key = listingId;
  const prev = restoreMap.get(key) || { amount: 0, reasons: [] };
  prev.amount += amount;
  prev.reasons.push(why);
  restoreMap.set(key, prev);
};

for (const o of testOrders) {
  if (o.status === 'CANCELLED') continue; // cancel already released stock
  const isParent = !o.parentProcurementId && /^KNX-PROC-/.test(o.orderNumber);
  if (isParent) continue; // parent orders never reserved stock
  for (const item of o.items) {
    if (!item.listingId) continue;
    const amount = o.parentProcurementId
      ? item.quantity / unitFactor(item.listing?.unit)
      : item.quantity;
    addRestore(item.listingId, amount, `${o.orderNumber} ${o.status}`);
  }
}

for (const b of testBatches) {
  for (const e of b.events) {
    try {
      const meta = JSON.parse(e.metadata || '{}');
      if (!meta.produceId || !(meta.quantity > 0)) continue;
      const source = await prisma.produceListing.findUnique({
        where: { id: meta.produceId },
        select: { id: true, unit: true, quantity: true, availableQuantity: true, status: true },
      });
      if (!source || testListingIds.includes(source.id)) continue;
      addRestore(source.id, Number(meta.quantity) / unitFactor(source.unit), `aggregation ${b.batchCode}`);
    } catch { /* ignore malformed metadata */ }
  }
}

// --- report -----------------------------------------------------------------
console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} — connectivity test cleanup`);
console.log(`  test listings      : ${testListings.length}`);
for (const l of testListings) console.log(`    - ${l.cropName} qty=${l.quantity} avail=${l.availableQuantity} ${l.status} | ${(l.description || '').slice(0, 50)}`);
console.log(`  test orders        : ${testOrders.length}`);
console.log(`  test RFQs          : ${testReqs.length} (${testReqCodes.join(', ') || 'none'})`);
console.log(`  test batches       : ${testBatches.length} (${testBatches.map((b) => b.batchCode).join(', ')})`);
console.log(`  orphan 0-qty batch : ${orphanBatches.length} (${orphanBatches.map((b) => b.batchCode).join(', ') || 'none'})`);
console.log(`  stock restores     : ${restoreMap.size}`);
for (const [id, r] of restoreMap) {
  const l = await prisma.produceListing.findUnique({ where: { id }, select: { cropName: true, unit: true, quantity: true, availableQuantity: true } });
  if (!l) continue;
  console.log(`    - ${l.cropName} ${l.availableQuantity} -> ${Math.min(l.quantity, l.availableQuantity + r.amount)} ${l.unit} (${r.amount}${l.unit === 'qtl' ? ' qtl' : ' kg'}; ${r.reasons.slice(0, 3).join('; ')}${r.reasons.length > 3 ? '…' : ''})`);
}

if (!APPLY) {
  console.log('\nRun with --apply to delete these artifacts and restore the stock above.');
  await prisma.$disconnect();
  process.exit(0);
}

// --- apply (one transaction) ------------------------------------------------
await prisma.$transaction(async (tx) => {
  // 1. restore stock
  for (const [id, r] of restoreMap) {
    const l = await tx.produceListing.findUnique({ where: { id }, select: { quantity: true, availableQuantity: true, status: true } });
    if (!l) continue;
    const next = Math.min(l.quantity, Math.round((l.availableQuantity + r.amount) * 1e6) / 1e6);
    await tx.produceListing.update({
      where: { id },
      data: {
        availableQuantity: next,
        ...(l.status === 'SOLD_OUT' && next > 0 ? { status: 'ACTIVE' } : {}),
      },
    });
  }

  // 2. RFQs (+ proposals/allocations cascade, matches first)
  if (testReqs.length) {
    const proposalIds = testReqs.flatMap((r) => r.proposals.map((p) => p.id));
    if (proposalIds.length) {
      await tx.procurementAllocation.deleteMany({ where: { proposalId: { in: proposalIds } } });
      await tx.procurementProposal.deleteMany({ where: { id: { in: proposalIds } } });
    }
    const reqIds = testReqs.map((r) => r.id);
    await tx.requirementMatch.deleteMany({ where: { requirementId: { in: reqIds } } });
    await tx.requirement.deleteMany({ where: { id: { in: reqIds } } });
  }

  // 3. notifications tied to test orders / RFQs / FPO test listings
  await tx.notification.deleteMany({
    where: {
      OR: [
        ...(testOrderIds.length ? [{ orderId: { in: testOrderIds } }] : []),
        ...testReqCodes.map((c) => ({ message: { contains: c } })),
        { message: { contains: 'Pune E2E' }, createdAt: { gte: TODAY } },
        { title: 'New produce linked to your FPO', createdAt: { gte: TODAY } },
        { title: 'New buyer requirement', message: { contains: 'Pune E2E' }, createdAt: { gte: TODAY } },
      ],
    },
  });

  // 4. blockchain proofs for everything being deleted
  const entityIds = [...testOrderIds, ...testListingIds, ...testBatchIds, ...orphanBatches.map((b) => b.id)];
  if (entityIds.length) await tx.blockchainRecord.deleteMany({ where: { entityId: { in: entityIds } } });

  // 5. order dependents
  if (testOrderIds.length) {
    const escrows = await tx.escrowTransaction.findMany({ where: { orderId: { in: testOrderIds } }, select: { id: true } });
    if (escrows.length) {
      await tx.escrowAuditLog.deleteMany({ where: { escrowId: { in: escrows.map((e) => e.id) } } });
      await tx.escrowTransaction.deleteMany({ where: { id: { in: escrows.map((e) => e.id) } } });
    }
    const shipments = await tx.shipment.findMany({ where: { orderId: { in: testOrderIds } }, select: { id: true } });
    if (shipments.length) {
      await tx.routeStop.deleteMany({ where: { shipmentId: { in: shipments.map((s) => s.id) } } });
      await tx.shipment.deleteMany({ where: { id: { in: shipments.map((s) => s.id) } } });
    }
    await tx.dispute.deleteMany({ where: { orderId: { in: testOrderIds } } });
    await tx.payment.deleteMany({ where: { orderId: { in: testOrderIds } } });
    await tx.orderItem.deleteMany({ where: { orderId: { in: testOrderIds } } });
    await tx.orderTimeline.deleteMany({ where: { orderId: { in: testOrderIds } } });
    await tx.order.deleteMany({ where: { id: { in: testOrderIds } } });
  }

  // 6. batches (test + orphan)
  const batchIds = [...testBatchIds, ...orphanBatches.map((b) => b.id)];
  if (batchIds.length) {
    await tx.traceabilityEvent.deleteMany({ where: { batchId: { in: batchIds } } });
    await tx.traceabilityBatch.deleteMany({ where: { id: { in: batchIds } } });
  }

  // 7. quality scans on test listings (if any) then the listings
  if (testListingIds.length) {
    const scans = await tx.qualityScan.findMany({ where: { listingId: { in: testListingIds } }, select: { id: true } });
    if (scans.length) {
      const scanIds = scans.map((s) => s.id);
      await tx.qualityCertificate.deleteMany({ where: { scanId: { in: scanIds } } });
      await tx.qualityResult.deleteMany({ where: { scanId: { in: scanIds } } });
      await tx.qualityDetection.deleteMany({ where: { scanId: { in: scanIds } } });
      await tx.qualityScan.deleteMany({ where: { id: { in: scanIds } } });
    }
    await tx.produceListing.deleteMany({ where: { id: { in: testListingIds } } });
  }
}, { timeout: 120_000 });

console.log('\nAPPLIED.');
console.log(`  deleted: ${testOrders.length} orders, ${testReqs.length} RFQs, ${testListings.length} listings, ${testBatches.length + orphanBatches.length} batches`);
for (const [id, r] of restoreMap) {
  const l = await prisma.produceListing.findUnique({ where: { id }, select: { cropName: true, unit: true, availableQuantity: true } });
  if (l) console.log(`  restored ${r.amount} ${l.unit} to ${l.cropName} (now ${l.availableQuantity} ${l.unit})`);
}
console.log('  listings remaining:', await prisma.produceListing.count(), '| orders remaining:', await prisma.order.count());
await prisma.$disconnect();
