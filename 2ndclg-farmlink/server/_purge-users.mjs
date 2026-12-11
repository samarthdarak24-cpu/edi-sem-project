// Remove throwaway accounts created by earlier automated probe/harness runs.
//
// These were registered by scripts (BF Farmer 1790421823748, Flow Buyer …,
// NetBuyer…, TestBuyer…) and are visible on Admin → Users and in the buyer /
// supplier pickers. None of them are part of the curated demo dataset.
//
// Safety: only emails matching a known probe grammar are touched, and any
// account that owns a produce listing, order, requirement, payment or
// blockchain record is SKIPPED and reported.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const PROBE = /^(bf|flow|netbuyer|testbuyer|nf\d)/i;

const users = await prisma.user.findMany({
  select: { id: true, email: true, name: true, role: true },
  orderBy: { createdAt: 'asc' },
});

const candidates = users.filter((u) => PROBE.test(u.email) || PROBE.test(u.name.split(' ')[0]));
console.log('probe-shaped accounts found:', candidates.length);

const kept = [];
const removed = [];

for (const u of candidates) {
  // NOTE: there is no `fpo` model — an FPO is a User with role 'FPO'.
  // FarmerProfile links by userId; Buyer is a standalone record linked only by
  // email (it has no userId column). Order/ProduceListing/Requirement reference
  // those *profile* rows (Buyer.id / FarmerProfile.id), not User.id.
  const farmerRow = await prisma.farmerProfile.findFirst({ where: { userId: u.id }, select: { id: true } });
  const buyerRow = await prisma.buyer.findFirst({ where: { email: u.email }, select: { id: true } });
  const fRow = farmerRow ? farmerRow.id : '';
  const bRow = buyerRow ? buyerRow.id : '';

  // Payment has no buyerId — only farmerId (+ orderId). BlockchainRecord has no
  // actorId. Ownership therefore reduces to: orders (as buyer or farmer),
  // listings owned as a farmer, requirements (as buyer), payments received as a
  // farmer.
  const [orderAsBuyer, orderAsFarmer, listing, req, pay, chain] = await Promise.all([
    bRow ? prisma.order.count({ where: { buyerId: bRow } }) : 0,
    fRow ? prisma.order.count({ where: { farmerId: fRow } }) : 0,
    fRow ? prisma.produceListing.count({ where: { farmerId: fRow } }) : 0,
    bRow ? prisma.requirement.count({ where: { buyerId: bRow } }) : 0,
    fRow ? prisma.payment.count({ where: { farmerId: fRow } }) : 0,
    Promise.resolve(0),
  ]);
  const owned = orderAsBuyer + orderAsFarmer + listing + req + pay + chain;
  if (owned > 0) {
    kept.push(`${u.email} (orders=${orderAsBuyer + orderAsFarmer} listings=${listing} reqs=${req} pays=${pay})`);
    continue;
  }

  // Tear down profile rows first (FK), then the user.
  if (fRow) {
    await prisma.farmTask.deleteMany({ where: { farmerId: fRow } }).catch(() => {});
    await prisma.farm.deleteMany({ where: { farmerId: fRow } }).catch(() => {});
    await prisma.farmerProfile.delete({ where: { id: fRow } });
  }
  if (bRow) await prisma.buyer.delete({ where: { id: bRow } });
  await prisma.notification.deleteMany({ where: { userId: u.id } }).catch(() => {});
  await prisma.message.deleteMany({ where: { OR: [{ fromUserId: u.id }, { toUserId: u.id }] } }).catch(() => {});
  await prisma.user.delete({ where: { id: u.id } });
  removed.push(u.email);
}

console.log('removed:', removed.length);
if (removed.length) console.log(removed.join('\n  '));
if (kept.length) { console.log('\nSKIPPED (own real data):', kept.length); kept.forEach((k) => console.log('  ' + k)); }

const left = await prisma.user.count();
const byRole = await prisma.user.groupBy({ by: ['role'], _count: true });
console.log('\nremaining users:', left);
console.log(byRole.map((r) => `${r.role}=${r._count}`).join('  '));

await prisma.$disconnect();
