import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const batches = await p.aggregationBatch.findMany();
console.log('aggregationBatch count:', batches.length);
for (const b of batches) {
  const items = await p.aggregationItem.findMany({ where: { batchId: b.id } });
  const listingIds = [...new Set(items.map((i) => i.listingId).filter(Boolean))];
  const listings = listingIds.length
    ? await p.produceListing.findMany({ where: { id: { in: listingIds } }, select: { cropName: true } })
    : [];
  console.log(
    ' batch ' + (b.batchCode || b.id) +
    ' | crop=' + (b.cropName || '-') +
    ' | items=' + items.length +
    ' | listings=[' + listings.map((l) => l.cropName).join(',') + ']' +
    ' | total=' + (b.totalQuantity ?? '-'),
  );
}
await p.$disconnect();
