import { PrismaClient } from './server/node_modules/@prisma/client/default.js';

const p = new PrismaClient();
const models = [
  'user', 'farmerProfile', 'farm', 'farmPlot', 'crop', 'produceListing',
  'market', 'marketPrice', 'buyer', 'order', 'orderItem', 'orderTimeline',
  'payment', 'qualityScan', 'qualityResult', 'qualityCertificate',
  'aIInsight', 'demandForecast', 'pricePrediction', 'notification',
  'farmTask', 'message', 'escrowTransaction', 'escrowAuditLog',
  'blockchainRecord', 'traceabilityBatch', 'traceabilityEvent', 'dispute',
];

for (const m of models) {
  if (typeof p[m]?.count !== 'function') { console.log(`${m}: (no model)`); continue; }
  try {
    const n = await p[m].count();
    console.log(`${n === 0 ? 'EMPTY' : '     '} ${m}: ${n}`);
  } catch (e) {
    console.log(`ERR   ${m}: ${e.message.split('\n')[0].slice(0, 90)}`);
  }
}
await p.$disconnect();
