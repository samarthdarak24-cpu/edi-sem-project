import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const tally = (rows, key) => {
  const m = {};
  for (const r of rows) { const k = String(r[key] ?? 'null'); m[k] = (m[k] || 0) + 1; }
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
};

console.log('=== COUNTS vs PHASE 21 TARGETS ===');
const targets = [
  ['farmerProfile', 20], ['fpoProfile', 3], ['buyer', 8], ['market', 5],
  ['produceListing', 20], ['requirement', 10], ['requirementMatch', 30],
  ['order', 15], ['payment', 15], ['escrowTransaction', 15],
  ['qualityCertificate', 5], ['shipment', 10], ['traceabilityEvent', 30],
  ['marketPrice', 10], ['notification', 20], ['demandForecast', 5],
];
for (const [m, want] of targets) {
  let n = 0;
  try { n = await p[m].count(); } catch { n = -1; }
  const flag = n < 0 ? 'ERR' : n >= want ? 'ok ' : 'LOW';
  console.log(`${flag} ${m.padEnd(22)} have=${String(n).padStart(4)} want>=${want}`);
}

console.log('\n=== ORDER STATUS SPREAD ===');
console.log(tally(await p.order.findMany({ select: { status: true } }), 'status').map(([k, v]) => `${k}=${v}`).join('  '));

console.log('\n=== ORDER PAYMENT STATUS SPREAD ===');
console.log(tally(await p.order.findMany({ select: { paymentStatus: true } }), 'paymentStatus').map(([k, v]) => `${k}=${v}`).join('  '));

console.log('\n=== ESCROW STATUS SPREAD ===');
console.log(tally(await p.escrowTransaction.findMany({ select: { status: true } }), 'status').map(([k, v]) => `${k}=${v}`).join('  '));

console.log('\n=== SHIPMENT STATUS SPREAD ===');
console.log(tally(await p.shipment.findMany({ select: { status: true } }), 'status').map(([k, v]) => `${k}=${v}`).join('  '));

console.log('\n=== REQUIREMENT STATUS SPREAD ===');
console.log(tally(await p.requirement.findMany({ select: { status: true } }), 'status').map(([k, v]) => `${k}=${v}`).join('  '));

console.log('\n=== LISTING STATUS SPREAD ===');
console.log(tally(await p.produceListing.findMany({ select: { status: true } }), 'status').map(([k, v]) => `${k}=${v}`).join('  '));

console.log('\n=== DISPUTE ===');
console.log(tally(await p.dispute.findMany({ select: { status: true } }), 'status').map(([k, v]) => `${k}=${v}`).join('  '));

console.log('\n=== CROPS ===');
console.log((await p.crop.findMany({ select: { name: true } })).map((c) => c.name).join(', '));

console.log('\n=== DISTRICTS (farmer profiles) ===');
console.log([...new Set((await p.farmerProfile.findMany({ select: { district: true } })).map((f) => f.district))].join(', '));

console.log('\n=== FARM LOCATIONS ===');
console.log([...new Set((await p.farm.findMany({ select: { location: true } })).map((f) => f.location))].slice(0, 12).join(' | '));

console.log('\n=== INTEGRITY CHECKS ===');
const oversold = await p.orderItem.findMany({
  include: { order: { select: { orderNumber: true } }, crop: { select: { name: true } } },
});
console.log(`order items: ${oversold.length}`);

// Delivered orders must have a shipment
const delivered = await p.order.findMany({ where: { status: { in: ['DELIVERED', 'BUYER_CONFIRMATION', 'COMPLETED', 'PAYMENT_RELEASED'] } }, select: { id: true, orderNumber: true } });
let noShip = 0;
for (const o of delivered) {
  const s = await p.shipment.count({ where: { orderId: o.id } });
  if (!s) noShip++;
}
console.log(`delivered-family orders: ${delivered.length}, without shipment: ${noShip}`);

// Released payments must map to a valid order
const released = await p.escrowTransaction.findMany({ where: { status: 'RELEASED' }, select: { orderId: true } });
let badEscrow = 0;
for (const e of released) {
  const o = await p.order.count({ where: { id: e.orderId } });
  if (!o) badEscrow++;
}
console.log(`released escrows: ${released.length}, orphaned: ${badEscrow}`);

// Aggregated procurement allocations must reference a parent
const allocs = await p.procurementAllocation.findMany({ select: { proposalId: true } });
console.log(`procurement allocations: ${allocs.length}`);
const props = await p.procurementProposal.count();
console.log(`procurement proposals: ${props}`);

await p.$disconnect();
