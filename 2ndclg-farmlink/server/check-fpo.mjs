import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const fpoUser = await p.user.findFirst({ where: { email: 'fpo@demo.com' } });
const listings = await p.produceListing.findMany({ where: { fpoId: fpoUser.id }, select: { id: true, cropName: true } });
const ids = listings.map((l) => l.id);
console.log('FPO listings:', ids.length);

const ordersViaItems = await p.order.count({ where: { items: { some: { listingId: { in: ids } } } } });
console.log('orders whose items reference those listings:', ordersViaItems);

const ordersViaFarmer = await p.order.findMany({
  where: { farmer: { listings: { some: { fpoId: fpoUser.id } } } },
  select: { id: true, orderNumber: true, status: true },
  take: 5,
});
console.log('orders via farmer->listings->fpo:', ordersViaFarmer.length);

// what does the dashboard use?
const allOrders = await p.order.count();
console.log('total orders in DB:', allOrders);

// sample a few orders and show their items' listingIds
const sample = await p.order.findMany({
  select: { id: true, orderNumber: true, status: true, farmerId: true, items: { select: { listingId: true } } },
  take: 6,
  orderBy: { createdAt: 'desc' },
});
console.log('\nrecent orders:');
for (const o of sample) {
  console.log('  %s %s farmer=%s items=%j', o.orderNumber, o.status, o.farmerId, o.items.map((i) => i.listingId));
}

// how many order items have a NULL listingId?
const nullItems = await p.orderItem.count({ where: { listingId: null } });
const totalItems = await p.orderItem.count();
console.log('\norder items: %d total | %d with NULL listingId', totalItems, nullItems);

await p.$disconnect();
