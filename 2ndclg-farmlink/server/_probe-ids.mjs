import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const fps = await p.farmerProfile.findMany({ select: { farmerId: true, district: true, user: { select: { email: true, name: true } } } });
console.log('FARMER IDS:', fps.map(f => f.farmerId).join(', '));
const bs = await p.buyer.findMany({ select: { email: true, companyName: true } });
console.log('BUYERS:', bs.map(b => b.email).join(', '));
const crops = await p.crop.findMany({ select: { id: true, name: true, unit: true, category: true } });
console.log('CROPS:', JSON.stringify(crops));
await p.$disconnect();
