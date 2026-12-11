import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const users = await p.user.findMany({
  select: {
    id: true, name: true, email: true, role: true, _count: { select: { notifications: true } },
  },
  orderBy: { createdAt: 'asc' },
});

const JUNK = /^(bf|test|probe|audit|flow|tmp|zzz)/i;
const junk = users.filter((u) => JUNK.test(u.email) || JUNK.test(u.name));
const legit = users.filter((u) => !junk.includes(u));

console.log('TOTAL users:', users.length, '| junk-looking:', junk.length, '| other:', legit.length);
console.log('\n--- LEGIT / SEEDED ---');
legit.forEach((u) => console.log(` ${u.role.padEnd(7)} ${u.email.padEnd(40)} ${u.name}`));

console.log('\n--- JUNK-LOOKING (first 30 of ' + junk.length + ') ---');
junk.slice(0, 30).forEach((u) => console.log(` ${u.role.padEnd(7)} ${u.email.padEnd(42)} ${u.name}`));

await p.$disconnect();
