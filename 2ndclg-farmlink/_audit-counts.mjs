import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const models = [
  'user','farmerProfile','fpoProfile','buyerProfile','farm','crop','produceLot',
  'qualityReport','listing','buyerRequirement','supplierMatch','order','orderItem',
  'payment','escrowTransaction','payout','shipment','traceabilityEvent','notification',
  'mandiPrice','demandHistory',
];
const out = {};
for (const m of models) {
  try { out[m] = await p[m].count(); } catch (e) { out[m] = 'ERR:' + e.message.slice(0, 40); }
}
console.log(JSON.stringify(out, null, 2));
await p.$disconnect();
