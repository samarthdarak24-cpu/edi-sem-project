import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const ls = await p.produceListing.findMany({
  select: { cropName: true, quantity: true, unit: true, expectedPrice: true },
  orderBy: { unit: 'asc' },
});
console.log('=== all listings: unit vs price ===');
const byUnit = {};
for (const l of ls) {
  const k = l.unit;
  byUnit[k] = byUnit[k] ?? [];
  byUnit[k].push(l.expectedPrice);
}
for (const [u, prices] of Object.entries(byUnit)) {
  console.log(`${u}: n=${prices.length} min=${Math.min(...prices)} max=${Math.max(...prices)} prices=${[...new Set(prices)].sort((a,b)=>a-b).join(',')}`);
}
console.log('\n=== detail ===');
for (const l of ls) {
  console.log(`${l.cropName.padEnd(14)} unit=${String(l.unit).padEnd(4)} qty=${String(l.quantity).padEnd(6)} price=${l.expectedPrice}`);
}
await p.$disconnect();
