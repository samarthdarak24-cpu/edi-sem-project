import { PrismaClient } from './server/node_modules/@prisma/client/default.js';

const p = new PrismaClient();

const buyer = await p.buyer.findUnique({ where: { email: 'buyer@demo.com' } });
console.log('buyer:', buyer?.id, buyer?.email, buyer?.companyName);

if (buyer) {
  const orders = await p.order.findMany({
    where: { buyerId: buyer.id },
    select: { id: true, orderNumber: true, status: true, totalAmount: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  console.log('orders for demo buyer:', orders.length);
  console.log(JSON.stringify(orders, null, 2));
}

const byBuyer = await p.order.groupBy({ by: ['buyerId'], _count: { _all: true } });
console.log('orders grouped by buyerId:', JSON.stringify(byBuyer));

await p.$disconnect();
