import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const users = await prisma.user.findMany({ where: { role: { in: ['FPO','ADMIN','BUYER','FARMER'] } }, select: { id: true, name: true, email: true, role: true }, take: 80 });
console.log(users.filter(u => u.role === 'FPO' || u.role === 'ADMIN'));
console.log('demo emails', users.filter(u => /demo/i.test(u.email||'')).map(u => ({email:u.email, role:u.role})));
await prisma.$disconnect();
