import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const certs = await prisma.qualityCertificate.findMany({ select: { id: true, certificateNumber: true, scanId: true, status: true } });
console.log('total certs', certs.length);
console.log('legacy cert numbers:', certs.filter(c => /^CERT-/.test(c.certificateNumber)).map(c => c.certificateNumber));
console.log('target exists:', certs.some(c => c.certificateNumber === 'CERT-MUOPE270-675B'));
const target = certs.find(c => c.certificateNumber === 'CERT-MUOPE270-675B');
if (target) console.log(target);
await prisma.$disconnect();
