// ============================================================================
// Repair demo account roles damaged by the login role-downgrade bug.
//
// The old /api/auth/login treated a missing `role` as FARMER and then
// reconciled every @demo.com row to that value, so signing in as
// buyer@demo.com / fpo@demo.com / admin@demo.com silently rewrote those
// accounts to FARMER and locked them out of their own dashboards (403).
//
// This script restores the intended role for each demo account and makes sure
// the matching role profile row exists.
//
// Run:  npx tsx repair-demo-roles.mts
// ============================================================================

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Intended role per demo address (mirrors prisma/seed.ts).
const INTENDED: Record<string, 'FARMER' | 'BUYER' | 'FPO' | 'ADMIN'> = {
  'farmer@demo.com': 'FARMER',
  'farmer2@demo.com': 'FARMER',
  'buyer@demo.com': 'BUYER',
  'buyer2@demo.com': 'BUYER',
  'fpo@demo.com': 'FPO',
  'admin@demo.com': 'ADMIN',
};

async function main() {
  let repaired = 0;
  let profilesCreated = 0;

  for (const [email, role] of Object.entries(INTENDED)) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      console.log(`- ${email}: not found, skipping`);
      continue;
    }

    if (user.role !== role) {
      await prisma.user.update({ where: { id: user.id }, data: { role } });
      console.log(`~ ${email}: ${user.role} -> ${role}`);
      repaired++;
    } else {
      console.log(`= ${email}: already ${role}`);
    }

    // Guarantee the role profile row exists.
    if (role === 'FARMER') {
      const has = await prisma.farmerProfile.findUnique({ where: { userId: user.id } });
      if (!has) {
        await prisma.farmerProfile.create({
          data: {
            userId: user.id,
            farmerId: `F${Date.now().toString().slice(-4)}`,
            village: 'Dighoi',
            district: 'Nashik',
            state: 'Maharashtra',
            totalLandArea: 12.4,
          },
        });
        console.log(`  + created FarmerProfile for ${email}`);
        profilesCreated++;
      }
    }

    if (role === 'BUYER') {
      const has = await prisma.buyer.findFirst({ where: { email } });
      if (!has) {
        await prisma.buyer.create({
          data: {
            companyName: user.name,
            contactPerson: user.name,
            email,
            phone: user.phone ?? '',
            location: 'Pune',
            district: 'Pune',
            state: 'Maharashtra',
            verificationStatus: 'VERIFIED',
          },
        });
        console.log(`  + created Buyer row for ${email}`);
        profilesCreated++;
      }
    }
  }

  console.log(`\nDone. roles repaired: ${repaired}, profiles created: ${profilesCreated}`);

  const all = await prisma.user.findMany({ select: { email: true, role: true } });
  const counts: Record<string, number> = {};
  for (const u of all) counts[u.role] = (counts[u.role] ?? 0) + 1;
  console.log('role counts:', JSON.stringify(counts));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
