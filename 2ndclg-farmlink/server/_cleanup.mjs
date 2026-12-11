// Remove leftover ad-hoc test listings that distort matching and marketplace
// displays. These were created during manual API probing and carry unphysical
// prices (e.g. ₹20/qtl onion) with no description.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const SUSPECTS = ['cmuhjgd6y000kyi50zq0vl68x'];

for (const id of SUSPECTS) {
  const l = await prisma.produceListing.findUnique({ where: { id } });
  if (!l) { console.log('skip (missing)', id); continue; }
  const pricePerKg = Number(l.expectedPrice) / (l.unit === 'qtl' ? 100 : 1);
  if (pricePerKg >= 1) { console.log('skip (price plausible)', id, pricePerKg); continue; }
  // Keep the row if a real order references it; otherwise drop it.
  const items = await prisma.orderItem.count({ where: { listingId: id } });
  if (items > 0) {
    await prisma.produceListing.update({
      where: { id },
      data: { status: 'CANCELLED', availableQuantity: 0, description: 'Quarantined: implausible unit price' },
    });
    console.log('quarantined (has orders)', id);
  } else {
    await prisma.produceListing.delete({ where: { id } });
    console.log('deleted', id);
  }
}

const remaining = await prisma.produceListing.findMany({
  where: { status: 'ACTIVE' },
  select: { id: true, cropName: true, expectedPrice: true, unit: true },
});
console.log('\nActive listings:', remaining.length);
for (const l of remaining) {
  const perKg = Number(l.expectedPrice) / (l.unit === 'qtl' ? 100 : 1);
  if (perKg < 1) console.log('  STILL IMPLAUSIBLE:', l.cropName, l.expectedPrice, l.unit, perKg.toFixed(3));
}
await prisma.$disconnect();
