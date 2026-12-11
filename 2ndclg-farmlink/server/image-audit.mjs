import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const rows = await prisma.produceListing.findMany({ select: { cropName: true, images: true } });
const summary = {};
for (const r of rows) {
  let imgs = [];
  try { imgs = JSON.parse(r.images || '[]'); } catch {}
  const key = imgs.length ? 'hasImages' : 'empty';
  summary[key] = (summary[key] ?? 0) + 1;
  if (imgs.length) console.log(r.cropName, '=>', imgs[0]);
}
console.log(summary);
await prisma.$disconnect();
