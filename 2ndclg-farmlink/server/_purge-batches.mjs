// Purge stale TraceabilityBatch rows created by probe flows (Audit*/Test*/Flow*)
// plus their TraceabilityEvent / QualityCertificate children, in FK-safe order.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const JUNK = /^(audit|test|flow|probe)/i;

const crops = await prisma.crop.findMany({ select: { id: true, name: true } });
const junkCropIds = crops.filter((c) => JUNK.test(c.name)).map((c) => c.id);
console.log('junk crops:', crops.filter((c) => JUNK.test(c.name)).map((c) => c.name).join(', ') || '(none)');

const batches = await prisma.traceabilityBatch.findMany({
  select: { id: true, batchCode: true, cropId: true, quantity: true, farmerId: true },
});
const junkBatches = batches.filter(
  (b) => junkCropIds.includes(b.cropId) || JUNK.test(b.batchCode) || Number(b.quantity) <= 0,
);
console.log('total batches:', batches.length, '| junk:', junkBatches.length);

if (junkBatches.length) {
  const ids = junkBatches.map((b) => b.id);
  console.log('deleting:', junkBatches.map((b) => `${b.batchCode}(${b.quantity})`).join(', '));

  // FK-safe teardown of children.
  // QualityCertificate hangs off QualityScan (scanId) which links listings, not
  // batches — nothing to cascade there. Only TraceabilityEvent is a child.
  const ev = await prisma.traceabilityEvent.deleteMany({ where: { batchId: { in: ids } } });
  console.log('traceabilityEvent deleted:', ev.count);

  const del = await prisma.traceabilityBatch.deleteMany({ where: { id: { in: ids } } });
  console.log('traceabilityBatch deleted:', del.count);
}

// Also drop crops that only existed to back the probes.
if (junkCropIds.length) {
  const stillUsed = await prisma.produceListing.findMany({
    where: { cropId: { in: junkCropIds } }, select: { cropId: true },
  });
  const usedSet = new Set(stillUsed.map((l) => l.cropId));
  const removable = junkCropIds.filter((id) => !usedSet.has(id));
  if (removable.length) {
    const d = await prisma.crop.deleteMany({ where: { id: { in: removable } } });
    console.log('junk crops deleted:', d.count);
  }
}

const remaining = await prisma.traceabilityBatch.findMany({
  select: { batchCode: true, quantity: true, qualityGrade: true },
});
console.log('\n=== remaining batches ===');
for (const b of remaining) console.log(`${b.batchCode} | qty=${b.quantity} | ${b.qualityGrade}`);
console.log('total remaining:', remaining.length);

await prisma.$disconnect();
