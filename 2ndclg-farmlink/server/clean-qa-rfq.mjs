import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const req = await prisma.requirement.findUnique({ where: { requirementCode: 'RFQ-MX7B5XME' } });
if (!req) { console.log('not found'); } else {
  await prisma.requirementMatch.deleteMany({ where: { requirementId: req.id } });
  await prisma.procurementProposal.deleteMany({ where: { requirementId: req.id } });
  await prisma.requirement.delete({ where: { id: req.id } });
  console.log('deleted', req.requirementCode);
}
await prisma.$disconnect();
