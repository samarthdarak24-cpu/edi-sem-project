import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const junk = await prisma.produceListing.findMany({
  where: { OR: [
    { cropName: { contains: 'Audit' } },
    { cropName: { contains: 'Test' } },
    { cropName: { contains: 'Flow' } },
    { cropName: { contains: 'BFLoc' } },
    { cropName: { contains: 'zzz' } },
  ]},
  select: { id: true, cropName: true, status: true, quantity: true, availableQuantity: true, expectedPrice: true, unit: true, farmerId: true, fpoId: true },
});
console.log('Junk listings:', junk.length);
for (const l of junk) console.log(' ', l.cropName, '|', l.status, '| qty', l.quantity, '| avail', l.availableQuantity, '| ₹', l.expectedPrice, l.unit);

const ids = junk.map(j => j.id);
const items = await prisma.orderItem.findMany({
  where: { listingId: { in: ids } },
  select: { id: true, orderId: true, quantity: true, listingId: true, crop: { select: { name: true } } },
});
console.log('\nOrder items referencing junk listings:', items.length);
const orderIds = [...new Set(items.map(i => i.orderId))];
for (const oid of orderIds.slice(0, 15)) {
  const o = await prisma.order.findUnique({ where: { id: oid }, select: { orderNumber: true, status: true, totalAmount: true } });
  console.log('  ', o?.orderNumber, o?.status, '₹' + o?.totalAmount);
}
console.log('\nDistinct affected orders:', orderIds.length);

await prisma.$disconnect();
