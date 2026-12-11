import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

console.log('=== USERS ===');
const us = await p.user.findMany({ select: { role: true, name: true, email: true }, orderBy: { role: 'asc' } });
us.forEach((u) => console.log(` ${u.role.padEnd(7)} ${u.email.padEnd(38)} ${u.name}`));

console.log('\n=== ORDERS ===');
const os = await p.order.findMany({
  select: { orderNumber: true, status: true, totalAmount: true, buyer: { select: { companyName: true } } },
  orderBy: { createdAt: 'asc' },
});
os.forEach((o) => console.log(` ${o.orderNumber.padEnd(22)} ${o.status.padEnd(18)} ₹${o.totalAmount.toLocaleString('en-IN').padEnd(12)} ${o.buyer ? o.buyer.companyName : '?'}`));

console.log('\n=== LISTINGS ===');
const ls = await p.produceListing.findMany({
  select: { cropName: true, quantity: true, unit: true, expectedPrice: true, status: true, location: true },
  orderBy: { cropName: 'asc' },
});
ls.forEach((l) => console.log(` ${l.cropName.padEnd(14)} ${String(l.quantity).padStart(8)} ${l.unit.padEnd(4)} ₹${String(l.expectedPrice).padStart(7)}/q ${l.status.padEnd(10)} ${l.location}`));

await p.$disconnect();
