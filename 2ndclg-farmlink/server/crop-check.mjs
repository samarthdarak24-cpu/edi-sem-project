import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const scans = await prisma.qualityScan.findMany({ select: { id: true, cropId: true, farmerId: true } });
const cropIds = [...new Set(scans.map(s => s.cropId))];
const crops = await prisma.crop.findMany({ where: { id: { in: cropIds } }, select: { id: true, name: true } });
const names = new Map(crops.map(c => [c.id, c.name]));
console.log('scans', scans.length, 'distinct cropIds', cropIds.length, 'resolved', crops.length);
console.log(cropIds.map(id => ({ id, name: names.get(id) ?? 'MISSING' })).slice(0, 30));
await prisma.$disconnect();
