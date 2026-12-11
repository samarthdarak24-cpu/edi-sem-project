import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const farmer = await p.user.findUnique({ where: { email: 'farmer@demo.com' } });
const fp = await p.farmerProfile.findUnique({ where: { userId: farmer.id } });
console.log('farmer user id   :', farmer.id);
console.log('farmerProfile id :', fp?.id, '| userId:', fp?.userId);

const batches = await p.traceabilityBatch.findMany({
  select: { id: true, batchCode: true, farmerId: true, cropId: true, origin: true },
});
console.log('\n=== traceabilityBatch rows ===');
for (const b of batches) {
  const match = b.farmerId === fp?.id ? 'MATCHES demo farmerProfile' : b.farmerId === farmer.id ? 'matches USER id (not profile)' : 'no match';
  console.log(`${b.batchCode.padEnd(22)} farmerId=${String(b.farmerId).padEnd(28)} ${match}`);
}

const listings = await p.produceListing.findMany({
  select: { id: true, title: true, farmerId: true, cropId: true },
  take: 30,
});
console.log('\n=== produceListing farmerIds (first 30) ===');
const set = new Set(listings.map((l) => l.farmerId));
for (const s of set) {
  const n = listings.filter((l) => l.farmerId === s).length;
  console.log(`${String(s).padEnd(28)} count=${n} ${s === fp?.id ? '<-- demo farmerProfile' : ''}`);
}

await p.$disconnect();
