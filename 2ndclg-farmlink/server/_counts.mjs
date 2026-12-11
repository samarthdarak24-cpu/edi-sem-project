import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const models = ['user','farmerProfile','farm','farmPlot','crop','produceListing','market','marketPrice','buyer','order','orderItem','orderTimeline','payment','qualityScan','qualityResult','qualityCertificate','aIInsight','demandForecast','pricePrediction','notification','escrowTransaction','escrowAuditLog','blockchainRecord','traceabilityBatch','traceabilityEvent','dispute','message','farmTask'];
for (const m of models) {
  try { console.log(m.padEnd(24), await p[m].count()); } catch (e) { console.log(m.padEnd(24), 'ERR', e.message.slice(0, 60)); }
}
await p.$disconnect();
