import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const models = [
  'user','farmerProfile','farm','farmPlot','crop','produceListing','market','marketPrice',
  'buyer','order','orderItem','orderTimeline','payment','qualityScan','qualityResult',
  'qualityCertificate','aIInsight','demandForecast','pricePrediction','notification',
  'farmTask','message','escrowTransaction','escrowAuditLog','blockchainRecord',
  'traceabilityBatch','traceabilityEvent','dispute','requirement','requirementMatch',
  'procurementProposal','procurementAllocation','vehicle','shipment','route','routeStop',
];
const out = {};
for (const m of models) {
  try { out[m] = await p[m].count(); } catch (e) { out[m] = 'ERR'; }
}
console.log(JSON.stringify(out, null, 2));

const users = await p.user.findMany({ select: { id: true, email: true, name: true, role: true, status: true } });
console.log('\n=== USERS ===');
for (const u of users) console.log(`${u.role.padEnd(10)} ${u.email.padEnd(28)} ${u.name}`);
await p.$disconnect();
