import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const users = await prisma.user.findMany({ select: { id: true, name: true, email: true, role: true } });
const profiles = await prisma.farmerProfile.findMany({ select: { id: true, userId: true, village: true, district: true } });
const buyers = await prisma.buyer.findMany({ select: { id: true, email: true, companyName: true } });

const demoFarmerUser = users.find(u => u.email === 'farmer@demo.com');
const demoBuyerUser = users.find(u => u.email === 'buyer@demo.com');
const demoFarmer = profiles.find(p => p.userId === demoFarmerUser?.id);
const demoBuyer = buyers.find(b => b.email === demoBuyerUser?.email);

const counts = {};
for (const model of ['user', 'farmerProfile', 'buyer', 'produceListing', 'order', 'payment', 'escrowTransaction', 'qualityScan', 'qualityCertificate', 'requirement', 'blockchainRecord', 'marketPrice', 'traceabilityBatch']) {
  counts[model] = await prisma[model].count();
}

const produceForFarmer = demoFarmer ? await prisma.produceListing.count({ where: { farmerId: demoFarmer.id } }) : null;
const produceAll = await prisma.produceListing.findMany({ select: { farmerId: true, cropName: true, status: true } });

const ordersForFarmer = demoFarmer ? await prisma.order.count({ where: { farmerId: demoFarmer.id } }) : null;
const ordersForBuyer = demoBuyer ? await prisma.order.count({ where: { buyerId: demoBuyer.id } }) : null;
const allOrders = await prisma.order.count();

const paymentsForFarmer = demoFarmer ? await prisma.payment.count({ where: { order: { farmerId: demoFarmer.id } } }) : null;
const paymentsForBuyer = demoBuyer ? await prisma.payment.count({ where: { order: { buyerId: demoBuyer.id } } }) : null;

const escrowFarmer = demoFarmer ? await prisma.escrowTransaction.count({ where: { order: { farmerId: demoFarmer.id } } }) : null;
const escrowBuyer = demoBuyer ? await prisma.escrowTransaction.count({ where: { order: { buyerId: demoBuyer.id } } }) : null;

const certs = await prisma.qualityCertificate.findMany({ select: { certificateNumber: true, scanId: true } });
const requirements = await prisma.requirement.findMany({ select: { id: true, requirementCode: true, status: true, buyerId: true, cropName: true, createdAt: true, requirements: true } });

const byEmail = {};
for (const u of users) byEmail[u.email] = (byEmail[u.email] ?? 0) + 1;
const duplicateEmails = Object.entries(byEmail).filter(([, n]) => n > 1);

const demoFarmerOrdersByStatus = demoFarmer ? await prisma.order.groupBy({ by: ['status'], where: { farmerId: demoFarmer.id }, _count: true }) : [];
const demoBuyerOrdersByStatus = demoBuyer ? await prisma.order.groupBy({ by: ['status'], where: { buyerId: demoBuyer.id }, _count: true }) : [];

console.log(JSON.stringify({
  demoFarmerUser, demoFarmer, demoBuyerUser, demoBuyer,
  counts,
  produceForFarmer,
  produceByFarmer: produceAll.reduce((acc, p) => { acc[p.farmerId] = (acc[p.farmerId] ?? 0) + 1; return acc; }, {}),
  produceStatuses: produceAll.reduce((acc, p) => { acc[p.status] = (acc[p.status] ?? 0) + 1; return acc; }, {}),
  ordersForFarmer, ordersForBuyer, allOrders,
  demoFarmerOrdersByStatus, demoBuyerOrdersByStatus,
  paymentsForFarmer, paymentsForBuyer, escrowFarmer, escrowBuyer,
  certificates: certs.length,
  requirements: requirements.length,
  requirementsWithQANote: requirements.filter(r => /QA|automation/i.test(r.requirements ?? '')).map(r => ({ code: r.requirementCode, status: r.status, crop: r.cropName })),
  cancelledRequirements: requirements.filter(r => r.status === 'CANCELLED').map(r => ({ code: r.requirementCode, crop: r.cropName })),
  recentRequirements: requirements.slice(0, 5).map(r => ({ code: r.requirementCode, status: r.status, crop: r.cropName })),
  duplicateEmails,
  usersWithNoProfile: users.filter(u => u.role === 'FARMER' && !profiles.some(p => p.userId === u.id)).map(u => u.email),
}, null, 2));

await prisma.$disconnect();
