import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const results = await p.qualityResult.findMany({ take: 5 });
console.log('=== QualityResult rows ===');
for (const r of results) {
  console.log(JSON.stringify({
    appearance: r.appearance, color: r.color, size: r.size, damage: r.damage, freshness: r.freshness,
  }));
}

const scans = await p.qualityScan.findMany({
  take: 3,
  include: { result: true, certificate: true },
  orderBy: { createdAt: 'desc' },
});
console.log('\n=== QualityScan + result ===');
for (const s of scans) {
  console.log(`${s.scanCode ?? s.id} status=${s.status} score=${s.overallScore} grade=${s.grade} conf=${s.confidence}`);
  console.log('   result:', JSON.stringify(s.result ? {
    appearance: s.result.appearance, color: s.result.color, size: s.result.size,
    damage: s.result.damage, freshness: s.result.freshness,
  } : null));
}
await p.$disconnect();
