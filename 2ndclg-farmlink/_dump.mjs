import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const ord = await p.order.findFirst({ where: { orderNumber: 'KNX-PROC-704064' }, select: { id: true, farmerId: true, buyerId: true, status: true, totalAmount: true } });
console.log('ORDER:', JSON.stringify(ord));
const fpoUser = await p.user.findFirst({ where: { email: 'fpo@demo.com' }, select: { id: true } });
console.log('fpo@demo.com id:', fpoUser?.id, '| order.farmerId:', ord?.farmerId, '| match:', ord?.farmerId === fpoUser?.id);
const batches = await p.traceabilityBatch.findMany({ select: { batchCode: true, cropName: true, sourceType: true } });
console.log('batches:'); batches.forEach(b => console.log('  ', b.batchCode, b.cropName, b.sourceType));
await p.$disconnect();
