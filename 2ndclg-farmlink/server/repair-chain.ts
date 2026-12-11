import { prisma } from './src/lib/prisma.js';
import crypto from 'crypto';

// One-time repair: re-chain all BlockchainRecords using the service's hash formula
// (previousHash-data-timestamp). Fixes blocks seeded with the older hash format.

function calculateHash(data: string, previousHash: string | null, timestamp: string): string {
  return crypto.createHash('sha256').update(`${previousHash || 'genesis'}-${data}-${timestamp}`).digest('hex');
}

async function main() {
  const records = await prisma.blockchainRecord.findMany({ orderBy: { blockNumber: 'asc' } });
  console.log(`Re-chaining ${records.length} blocks...`);

  let previousHash: string | null = null;
  for (const record of records) {
    const timestamp = record.timestamp.toISOString();
    const hash = calculateHash(record.data, previousHash, timestamp);
    await prisma.blockchainRecord.update({
      where: { id: record.id },
      data: { hash, previousHash },
    });
    previousHash = hash;
  }

  // Verify
  const verify = await prisma.blockchainRecord.findMany({ orderBy: { blockNumber: 'asc' } });
  let valid = true;
  for (let i = 1; i < verify.length; i++) {
    const cur = verify[i], prev = verify[i - 1];
    const expected = calculateHash(cur.data, cur.previousHash, cur.timestamp.toISOString());
    if (cur.previousHash !== prev.hash || cur.hash !== expected) {
      valid = false;
      console.log(`Chain STILL broken at block ${cur.blockNumber}`);
      break;
    }
  }
  console.log(valid ? '✅ Chain repaired and fully valid' : '❌ Repair incomplete');
  await prisma.$disconnect();
}

main();
