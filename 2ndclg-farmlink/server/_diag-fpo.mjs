import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const ls = await p.produceListing.findMany({
  select: {
    id: true, cropName: true, farmerId: true, fpoId: true, status: true, location: true,
    farmer: { select: { id: true, userId: true, farmerId: true, user: { select: { id: true, name: true, role: true } } } },
  },
});
console.log('crop | farmerId | fpoId | farmer.userId | farmer.user.role | code | loc');
for (const l of ls) {
  console.log([
    l.cropName.padEnd(13),
    'f=' + (l.farmerId || '-').slice(-6),
    'fpo=' + (l.fpoId || '-').slice(-6),
    'fuser=' + (l.farmer && l.farmer.userId ? l.farmer.userId.slice(-6) : '-'),
    'role=' + (l.farmer && l.farmer.user ? l.farmer.user.role : '-'),
    'code=' + (l.farmer ? l.farmer.farmerId : '-'),
    l.location,
  ].join(' '));
}
console.log('\nlistings with fpoId set:', ls.filter((l) => l.fpoId).length, '/', ls.length);
await p.$disconnect();
