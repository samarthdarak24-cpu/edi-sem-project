// ============================================================================
// ADDITIVE seed extension.
//
// The original prisma/seed.ts is a full reset: it deleteMany()s every table and
// rebuilds the demo dataset from scratch. Re-running it to top up a few counts
// would wipe the working state (including the multi-supplier procurement and the
// orders created during browser testing).
//
// This script only ADDS rows, and is idempotent: every record is upserted on a
// natural key (email / farmerId / cropName), so running it twice is a no-op.
//
// It brings the demo dataset up to the counts the brief asks for:
//   20 farmers (was 8), 8 buyers (was 6), plus farms, plots and listings for the
//   new farmers so their dashboards and the marketplace are populated.
//
//   node prisma/seed-extend.mjs
// ============================================================================
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const IMG = {
  tomato: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=600&q=80',
  onion: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=600&q=80',
  grapes: 'https://images.unsplash.com/photo-1537640538966-79f369143f8f?auto=format&fit=crop&w=600&q=80',
  pomegranate: 'https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=600&q=80',
  wheat: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=600&q=80',
  chilli: 'https://images.unsplash.com/photo-1583258292688-d0213dc5a3a8?auto=format&fit=crop&w=600&q=80',
  potato: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=600&q=80',
  banana: 'https://images.unsplash.com/photo-1574226516831-e1dff420e562?auto=format&fit=crop&w=600&q=80',
};

/** 12 new farmers across the main Maharashtra growing belts. */
const NEW_FARMERS = [
  { farmerId: 'F107', name: 'Suresh Jadhav',    email: 'suresh.jadhav@farm.in',   village: 'Dindori',      district: 'Nashik',     area: 6.5,  soil: 'Black',      irrigation: 'Drip',      crop: 'Grapes',      variety: 'Thompson Seedless', qty: 320, price: 6800, grade: 'A' },
  { farmerId: 'F108', name: 'Meena Bhosale',    email: 'meena.bhosale@farm.in',   village: 'Junnar',       district: 'Pune',       area: 4.0,  soil: 'Red',        irrigation: 'Drip',      crop: 'Tomato',      variety: 'Hybrid Roma',       qty: 260, price: 2750, grade: 'A' },
  { farmerId: 'F109', name: 'Ganesh Pawar',     email: 'ganesh.pawar@farm.in',    village: 'Kadegaon',     district: 'Sangli',     area: 8.2,  soil: 'Black',      irrigation: 'Canal',     crop: 'Pomegranate', variety: 'Bhagwa',            qty: 180, price: 6400, grade: 'A+' },
  { farmerId: 'F110', name: 'Kavita Shinde',    email: 'kavita.shinde@farm.in',   village: 'Rahuri',       district: 'Ahmednagar', area: 5.5,  soil: 'Black',      irrigation: 'Drip',      crop: 'Onion',       variety: 'Nashik Red',        qty: 420, price: 2250, grade: 'A' },
  { farmerId: 'F111', name: 'Ramesh Gaikwad',   email: 'ramesh.gaikwad@farm.in',  village: 'Karad',        district: 'Satara',     area: 7.0,  soil: 'Loamy',      irrigation: 'Sprinkler', crop: 'Wheat',       variety: 'Lokwan',            qty: 380, price: 2450, grade: 'A' },
  { farmerId: 'F112', name: 'Sunita Mane',      email: 'sunita.mane@farm.in',     village: 'Barshi',       district: 'Solapur',    area: 3.5,  soil: 'Black',      irrigation: 'Borewell',  crop: 'Chilli',      variety: 'Guntur Sannam',     qty: 150, price: 9200, grade: 'A' },
  { farmerId: 'F113', name: 'Dattatray Patil',  email: 'dattatray.patil@farm.in', village: 'Chopda',       district: 'Jalgaon',    area: 9.0,  soil: 'Black',      irrigation: 'Canal',     crop: 'Banana',      variety: 'Grand Naine',       qty: 500, price: 1850, grade: 'A' },
  { farmerId: 'F114', name: 'Vaishali Deshmukh',email: 'vaishali.d@farm.in',      village: 'Haveli',       district: 'Pune',       area: 4.8,  soil: 'Red',        irrigation: 'Drip',      crop: 'Tomato',      variety: 'Abhinav',           qty: 240, price: 2680, grade: 'B+' },
  { farmerId: 'F115', name: 'Nitin Chavan',     email: 'nitin.chavan@farm.in',    village: 'Shirala',      district: 'Sangli',     area: 6.0,  soil: 'Black',      irrigation: 'Drip',      crop: 'Grapes',      variety: 'Sharad Seedless',   qty: 290, price: 7200, grade: 'A+' },
  { farmerId: 'F116', name: 'Ashwini Kale',     email: 'ashwini.kale@farm.in',    village: 'Sangamner',    district: 'Ahmednagar', area: 5.2,  soil: 'Loamy',      irrigation: 'Sprinkler', crop: 'Onion',       variety: 'Bhima Super',       qty: 360, price: 2180, grade: 'A' },
  { farmerId: 'F117', name: 'Prakash More',     email: 'prakash.more@farm.in',    village: 'Wai',          district: 'Satara',     area: 6.8,  soil: 'Red',        irrigation: 'Drip',      crop: 'Potato',      variety: 'Kufri Jyoti',       qty: 310, price: 1850, grade: 'A' },
  { farmerId: 'F118', name: 'Shobha Kadam',     email: 'shobha.kadam@farm.in',    village: 'Pandharpur',   district: 'Solapur',    area: 4.4,  soil: 'Black',      irrigation: 'Borewell',  crop: 'Pomegranate', variety: 'Arakta',            qty: 165, price: 6100, grade: 'A' },
];

/** 2 new buyers so the buyer roster matches the brief. */
const NEW_BUYERS = [
  { companyName: 'Nashik Agro Exports', contactPerson: 'Vikram Joshi',   email: 'vikram@nashikagro.in',  phone: '+91 98220 44112', location: 'Nashik',  district: 'Nashik', state: 'Maharashtra', rating: 4.6 },
  { companyName: 'Sahyadri Retail Chain', contactPerson: 'Deepa Nair',   email: 'deepa@sahyadriretail.in', phone: '+91 98230 77881', location: 'Mumbai',  district: 'Mumbai', state: 'Maharashtra', rating: 4.4 },
];

async function main() {
  const password = await bcrypt.hash('password123', 10);

  // Crop name -> id, so listings reference real crops.
  const crops = await prisma.crop.findMany({ select: { id: true, name: true } });
  const cropId = new Map(crops.map((c) => [c.name, c.id]));

  // Any crop the base seed did not create is added here.
  for (const name of ['Chilli']) {
    if (cropId.has(name)) continue;
    const c = await prisma.crop.upsert({
      where: { name },
      update: {},
      create: { name, variety: 'Guntur Sannam', category: 'Vegetable', unit: 'qtl' },
    });
    cropId.set(name, c.id);
  }

  console.log('=== ADDITIVE SEED ===');

  // ---- Farmers -----------------------------------------------------------
  let farmersAdded = 0;
  for (const f of NEW_FARMERS) {
    const existing = await prisma.farmerProfile.findUnique({ where: { farmerId: f.farmerId } });
    if (existing) { console.log(`  = ${f.farmerId} ${f.name} (exists)`); continue; }

    const user = await prisma.user.upsert({
      where: { email: f.email },
      update: {},
      create: {
        name: f.name, email: f.email, phone: '+91 9' + String(700000000 + Math.floor(Math.random() * 99999999)),
        password, role: 'FARMER', status: 'ACTIVE', language: 'mr',
      },
    });

    const profile = await prisma.farmerProfile.create({
      data: {
        userId: user.id, farmerId: f.farmerId, village: f.village, district: f.district,
        state: 'Maharashtra', totalLandArea: f.area, landUnit: 'acres',
        verificationStatus: 'VERIFIED',
      },
    });

    const farm = await prisma.farm.create({
      data: {
        farmerId: profile.id,
        name: `${f.village} Farm`,
        location: `${f.village}, ${f.district}`,
        totalArea: f.area,
        soilType: f.soil,
        irrigationType: f.irrigation,
        latitude: 18.5 + Math.random() * 2,
        longitude: 73.5 + Math.random() * 2,
      },
    });

    const cid = cropId.get(f.crop);

    await prisma.farmPlot.create({
      data: {
        farmId: farm.id,
        name: 'Plot A',
        area: Math.round(f.area * 0.6 * 10) / 10,
        cropId: cid ?? null,
        healthStatus: 'HEALTHY',
        plantingDate: new Date('2026-06-15'),
        expectedHarvestDate: new Date('2026-10-20'),
      },
    });
    if (cid) {
      const img = IMG[f.crop.toLowerCase()] ?? IMG.tomato;
      await prisma.produceListing.create({
        data: {
          farmerId: profile.id, cropId: cid, cropName: f.crop, quantity: f.qty,
          availableQuantity: f.qty, unit: 'qtl', expectedPrice: f.price,
          minimumOrderQuantity: 5, qualityGrade: f.grade,
          qualityScore: f.grade.startsWith('A') ? 90 + Math.random() * 8 : 78 + Math.random() * 8,
          status: 'ACTIVE', harvestDate: '2026-09-18',
          location: `${f.village}, ${f.district}`,
          description: `${f.crop} (${f.variety}) from ${f.village}, ${f.district}. ${f.grade} grade, ready for bulk pickup.`,
          images: JSON.stringify([img]),
        },
      });
    }
    farmersAdded++;
    console.log(`  + ${f.farmerId} ${f.name} — ${f.village}, ${f.district}`);
  }

  // ---- Buyers ------------------------------------------------------------
  let buyersAdded = 0;
  for (const b of NEW_BUYERS) {
    const existing = await prisma.buyer.findUnique({ where: { email: b.email } });
    if (existing) { console.log(`  = ${b.email} (exists)`); continue; }
    await prisma.buyer.create({ data: { ...b, verificationStatus: 'VERIFIED' } });
    // A buyer record is keyed by email; give it a login too so it can sign in.
    await prisma.user.upsert({
      where: { email: b.email },
      update: {},
      create: { name: b.contactPerson, email: b.email, phone: b.phone, password, role: 'BUYER', status: 'ACTIVE' },
    });
    buyersAdded++;
    console.log(`  + ${b.companyName} — ${b.email}`);
  }

  // ---- Summary -----------------------------------------------------------
  const [farmers, buyers, listings] = await Promise.all([
    prisma.farmerProfile.count(),
    prisma.buyer.count(),
    prisma.produceListing.count(),
  ]);
  console.log(`\nadded: ${farmersAdded} farmers, ${buyersAdded} buyers`);
  console.log(`totals: farmers=${farmers} buyers=${buyers} listings=${listings}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
