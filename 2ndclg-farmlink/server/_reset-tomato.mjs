// Idempotent demo supply reset for the hero Tomato journey.
//
// Goal: guarantee that a 10,000kg Tomato requirement MUST aggregate across
// multiple suppliers (no single listing >= 10,000kg), so the buyer procurement
// demo shows MULTI_SUPPLIER matching. We keep exactly three canonical ACTIVE
// Tomato listings (2000 + 3000 + 5000 = 10,000kg; max single = 5000) and push
// every other Tomato listing to SOLD_OUT so it cannot match.
//
// Run from server/ with: node _reset-tomato.mjs
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

async function main() {
  const toms = await p.produceListing.findMany({ where: { cropName: { contains: 'Tomato' } } });

  // Neutralise every Tomato listing first (prior seed + any from earlier runs).
  // This also clears last run's canonical three, so we never accumulate active
  // supply and the matcher always sees exactly the controlled set below.
  for (const t of toms) {
    await p.produceListing.update({ where: { id: t.id }, data: { status: 'SOLD_OUT', availableQuantity: 0 } });
  }

  const farmers = await p.farmerProfile.findMany({ take: 2, orderBy: { createdAt: 'asc' } });
  const fpo = await p.user.findFirst({ where: { role: 'FPO' } });
  if (farmers.length < 2 || !fpo) throw new Error('need >=2 farmers and 1 FPO to seed');

  const crops = await p.crop.findMany({ where: { name: { contains: 'Tomato' } } });
  const cropId = crops[0]?.id;
  const mk = (farmerId, qty, price, fpoId = null) => ({
    farmerId, fpoId, cropId, cropName: 'Tomato',
    quantity: qty, availableQuantity: qty, unit: 'kg',
    expectedPrice: price, status: 'ACTIVE', qualityGrade: 'A', qualityScore: 90,
    location: 'Pune, Maharashtra', harvestDate: new Date().toISOString().split('T')[0],
  });
  await p.produceListing.createMany({
    data: [
      mk(farmers[0].id, 2000, 32),
      mk(farmers[1].id, 3000, 34),
      mk(farmers[0].id, 5000, 35, fpo.id),
    ],
  });
  console.log('seeded 3 canonical Tomato listings (2000/3000/5000 = 10,000kg; max single seller 7000)');
}

main().then(() => p.$disconnect()).catch((e) => { console.error(e); process.exit(1); });
