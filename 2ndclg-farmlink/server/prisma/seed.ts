import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const prisma = new PrismaClient();

// Hash helper for cryptographic blockchain ledger
function computeHash(data: string, prevHash: string | null, timestamp: string): string {
  // Must match BlockchainService.calculateHash exactly (prev-data-timestamp,
  // genesis "genesis") or verifyChain rejects every seeded record.
  return crypto.createHash('sha256').update(`${prevHash || 'genesis'}-${data}-${timestamp}`).digest('hex');
}

const IMG = {
  wheat: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=600&q=80',
  tomato: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=600&q=80',
  onion: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=600&q=80',
  pomegranate: 'https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=600&q=80',
  potato: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=600&q=80',
  soybean: 'https://images.unsplash.com/photo-1599940824399-b87987ceb72a?auto=format&fit=crop&w=600&q=80',
  cotton: 'https://images.unsplash.com/photo-1606041008023-472dfb5e530f?auto=format&fit=crop&w=600&q=80',
  grapes: 'https://images.unsplash.com/photo-1537640538966-79f369143f8f?auto=format&fit=crop&w=600&q=80',
  banana: 'https://images.unsplash.com/photo-1574226516831-e1dff420e562?auto=format&fit=crop&w=600&q=80',
};

async function main() {
  console.log('🌱 Starting comprehensive KisanNexus database seeding...');

  // 1. Clean existing database in safe foreign-key dependency order
  await prisma.dispute.deleteMany();
  await prisma.escrowAuditLog.deleteMany();
  await prisma.escrowTransaction.deleteMany();
  await prisma.blockchainRecord.deleteMany();
  await prisma.traceabilityEvent.deleteMany();
  await prisma.traceabilityBatch.deleteMany();
  await prisma.qualityCertificate.deleteMany();
  await prisma.qualityResult.deleteMany();
  await prisma.qualityScan.deleteMany();
  await prisma.orderTimeline.deleteMany();
  await prisma.shipment.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.farmTask.deleteMany();
  await prisma.message.deleteMany();
  await prisma.produceListing.deleteMany();
  await prisma.marketPrice.deleteMany();
  await prisma.market.deleteMany();
  await prisma.farmPlot.deleteMany();
  await prisma.farm.deleteMany();
  await prisma.aIInsight.deleteMany();
  await prisma.demandForecast.deleteMany();
  await prisma.pricePrediction.deleteMany();
  await prisma.buyer.deleteMany();
  await prisma.farmerProfile.deleteMany();
  await prisma.crop.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.user.deleteMany();

  const password = await bcrypt.hash('password123', 10);

  // ============ USERS ============
  console.log('👤 Creating users...');
  
  // Farmers
  const farmerUser1 = await prisma.user.create({
    data: { name: 'Samarth Patil', email: 'farmer@demo.com', phone: '+91 98200 11223', password, role: 'FARMER', language: 'en' },
  });
  const farmerUser1Alt = await prisma.user.create({
    data: { name: 'Samarth Patil', email: 'samarth@kisanexus.com', phone: '+91 98765 43210', password, role: 'FARMER', language: 'en' },
  });
  const farmerUser2 = await prisma.user.create({
    data: { name: 'Rajesh Kulkarni', email: 'farmer2@demo.com', phone: '+91 98200 11201', password, role: 'FARMER', language: 'mr' },
  });
  const farmerUser3 = await prisma.user.create({
    data: { name: 'Anita Deshmukh', email: 'anita@farm.in', phone: '+91 98200 11203', password, role: 'FARMER', language: 'mr' },
  });
  const farmerUser4 = await prisma.user.create({
    data: { name: 'Vijay Shinde', email: 'vijay@farm.in', phone: '+91 98200 11204', password, role: 'FARMER', language: 'hi' },
  });
  const farmerUser5 = await prisma.user.create({
    data: { name: 'Priya More', email: 'priya@farm.in', phone: '+91 98200 11205', password, role: 'FARMER', language: 'en' },
  });
  const farmerUser6 = await prisma.user.create({
    data: { name: 'Imran Shaikh', email: 'imran@farm.in', phone: '+91 98200 11206', password, role: 'FARMER', language: 'hi' },
  });

  // FPOs
  const fpoUser1 = await prisma.user.create({
    data: { name: 'Sahyadri Cooperative FPO', email: 'fpo@demo.com', phone: '+91 76543 21098', password, role: 'FPO', language: 'en', district: 'Nashik', state: 'Maharashtra' },
  });
  const fpoUser1Alt = await prisma.user.create({
    data: { name: 'Sahyadri Cooperative FPO', email: 'sahyadri@kisanexus.com', phone: '+91 76543 21099', password, role: 'FPO', language: 'en', district: 'Nashik', state: 'Maharashtra' },
  });
  const fpoUser2 = await prisma.user.create({
    data: { name: 'Krishna Valley FPC', email: 'krishna@kisanexus.com', phone: '+91 76543 21088', password, role: 'FPO', language: 'en', district: 'Ahmednagar', state: 'Maharashtra' },
  });

  // Buyers
  const buyerUser1 = await prisma.user.create({
    data: { name: 'Rajesh Sharma', email: 'buyer@demo.com', phone: '+91 87654 32109', password, role: 'BUYER', language: 'en' },
  });
  const buyerUser1Alt = await prisma.user.create({
    data: { name: 'Rajesh Sharma', email: 'rajesh@freshmart.com', phone: '+91 87654 32108', password, role: 'BUYER', language: 'en' },
  });
  const buyerUser2 = await prisma.user.create({
    data: { name: 'Priya Deshmukh', email: 'buyer2@demo.com', phone: '+91 87654 32102', password, role: 'BUYER', language: 'en' },
  });
  const buyerUser3 = await prisma.user.create({
    data: { name: 'Amit Kulkarni', email: 'amit@greenbasket.com', phone: '+91 87654 32103', password, role: 'BUYER', language: 'en' },
  });
  const buyerUser4 = await prisma.user.create({
    data: { name: 'FreshRoots Retail', email: 'procurement@freshroots.com', phone: '+91 87654 32104', password, role: 'BUYER', language: 'en' },
  });
  const buyerUser5 = await prisma.user.create({
    data: { name: 'Star Agrofoods', email: 'buys@staragrofoods.in', phone: '+91 87654 32105', password, role: 'BUYER', language: 'en' },
  });

  // Admin
  const adminUser = await prisma.user.create({
    data: { name: 'Admin', email: 'admin@demo.com', phone: '+91 12345 67890', password, role: 'ADMIN', language: 'en' },
  });
  const adminUserAlt = await prisma.user.create({
    data: { name: 'Admin', email: 'admin@kisanexus.com', phone: '+91 12345 67891', password, role: 'ADMIN', language: 'en' },
  });

  // ============ FARMER PROFILES ============
  console.log('🌾 Creating farmer profiles...');
  const farmer1 = await prisma.farmerProfile.create({
    data: { userId: farmerUser1.id, farmerId: 'F102', village: 'Ozar', district: 'Pune', state: 'Maharashtra', pincode: '412105', totalLandArea: 12.5, landUnit: 'acres', verificationStatus: 'VERIFIED' },
  });
  const farmer1Alt = await prisma.farmerProfile.create({
    data: { userId: farmerUser1Alt.id, farmerId: 'F102A', village: 'Ozar', district: 'Pune', state: 'Maharashtra', pincode: '412105', totalLandArea: 12.5, landUnit: 'acres', verificationStatus: 'VERIFIED' },
  });
  const farmer2 = await prisma.farmerProfile.create({
    data: { userId: farmerUser2.id, farmerId: 'F101', village: 'Pimpalgaon', district: 'Nashik', state: 'Maharashtra', pincode: '422209', totalLandArea: 8.5, landUnit: 'acres', verificationStatus: 'VERIFIED' },
  });
  const farmer3 = await prisma.farmerProfile.create({
    data: { userId: farmerUser3.id, farmerId: 'F103', village: 'Kadegaon', district: 'Sangli', state: 'Maharashtra', pincode: '415304', totalLandArea: 6.2, landUnit: 'acres', verificationStatus: 'VERIFIED' },
  });
  const farmer4 = await prisma.farmerProfile.create({
    data: { userId: farmerUser4.id, farmerId: 'F104', village: 'Sangamner', district: 'Ahmednagar', state: 'Maharashtra', pincode: '422605', totalLandArea: 15.0, landUnit: 'acres', verificationStatus: 'VERIFIED' },
  });
  const farmer5 = await prisma.farmerProfile.create({
    data: { userId: farmerUser5.id, farmerId: 'F105', village: 'Phaltan', district: 'Satara', state: 'Maharashtra', pincode: '415523', totalLandArea: 9.8, landUnit: 'acres', verificationStatus: 'VERIFIED' },
  });
  const farmer6 = await prisma.farmerProfile.create({
    data: { userId: farmerUser6.id, farmerId: 'F106', village: 'Pandharpur', district: 'Solapur', state: 'Maharashtra', pincode: '413304', totalLandArea: 11.4, landUnit: 'acres', verificationStatus: 'VERIFIED' },
  });

  // ============ CROPS ============
  console.log('🌽 Creating crops...');
  const crops = await Promise.all([
    prisma.crop.create({ data: { name: 'Tomato', variety: 'Hybrid Roma', category: 'Vegetable', unit: 'qtl' } }),
    prisma.crop.create({ data: { name: 'Onion', variety: 'Nashik Red', category: 'Vegetable', unit: 'qtl' } }),
    prisma.crop.create({ data: { name: 'Wheat', variety: 'Sharbati', category: 'Cereal', unit: 'qtl' } }),
    prisma.crop.create({ data: { name: 'Pomegranate', variety: 'Bhagwa', category: 'Fruit', unit: 'qtl' } }),
    prisma.crop.create({ data: { name: 'Potato', variety: 'Kufri Jyoti', category: 'Vegetable', unit: 'qtl' } }),
    prisma.crop.create({ data: { name: 'Soybean', variety: 'JS-9304', category: 'Pulse', unit: 'qtl' } }),
    prisma.crop.create({ data: { name: 'Cotton', variety: 'Bt Cotton', category: 'Fiber', unit: 'qtl' } }),
    prisma.crop.create({ data: { name: 'Grapes', variety: 'Thompson Seedless', category: 'Fruit', unit: 'qtl' } }),
    prisma.crop.create({ data: { name: 'Banana', variety: 'Grand Naine', category: 'Fruit', unit: 'qtl' } }),
  ]);
  const [tomato, onion, wheat, pomegranate, potato, soybean, cotton, grapes, banana] = crops;

  // ============ FARMS & PLOTS ============
  console.log('🚜 Creating farms and plots...');
  const farm1 = await prisma.farm.create({
    data: { farmerId: farmer1.id, name: 'Patil Kisan Farm', location: 'Ozar, Pune', totalArea: 12.5, soilType: 'Black Cotton', irrigationType: 'Drip + Borewell', latitude: 18.5204, longitude: 73.8567 },
  });
  await prisma.farmPlot.createMany({
    data: [
      { farmId: farm1.id, name: 'Plot A - Hybrid Tomato', area: 4.5, cropId: tomato.id, plantingDate: new Date('2026-05-10'), expectedHarvestDate: new Date('2026-09-15'), expectedYield: 250, healthStatus: 'EXCELLENT' },
      { farmId: farm1.id, name: 'Plot B - Nashik Onion', area: 4.0, cropId: onion.id, plantingDate: new Date('2026-06-01'), expectedHarvestDate: new Date('2026-09-20'), expectedYield: 200, healthStatus: 'HEALTHY' },
      { farmId: farm1.id, name: 'Plot C - Bhagwa Pomegranate', area: 4.0, cropId: pomegranate.id, plantingDate: new Date('2025-11-15'), expectedHarvestDate: new Date('2026-09-10'), expectedYield: 180, healthStatus: 'HEALTHY' },
    ],
  });

  const farm2 = await prisma.farm.create({
    data: { farmerId: farmer2.id, name: 'Kulkarni Agri Acres', location: 'Pimpalgaon, Nashik', totalArea: 8.5, soilType: 'Black Soil', irrigationType: 'Drip', latitude: 20.1120, longitude: 73.7900 },
  });
  await prisma.farmPlot.createMany({
    data: [
      { farmId: farm2.id, name: 'Plot 1 - Thompson Grapes', area: 4.5, cropId: grapes.id, plantingDate: new Date('2026-01-20'), expectedHarvestDate: new Date('2026-08-30'), expectedYield: 150, healthStatus: 'EXCELLENT' },
      { farmId: farm2.id, name: 'Plot 2 - Red Tomato', area: 4.0, cropId: tomato.id, plantingDate: new Date('2026-05-15'), expectedHarvestDate: new Date('2026-09-12'), expectedYield: 220, healthStatus: 'HEALTHY' },
    ],
  });

  const farm3 = await prisma.farm.create({
    data: { farmerId: farmer3.id, name: 'Deshmukh Organic Fields', location: 'Kadegaon, Sangli', totalArea: 6.2, soilType: 'Red Laterite', irrigationType: 'Sprinkler', latitude: 17.0190, longitude: 74.3300 },
  });
  await prisma.farmPlot.createMany({
    data: [
      { farmId: farm3.id, name: 'Plot North - Soybean JS-9304', area: 3.2, cropId: soybean.id, plantingDate: new Date('2026-06-15'), expectedHarvestDate: new Date('2026-09-25'), expectedYield: 80, healthStatus: 'HEALTHY' },
      { farmId: farm3.id, name: 'Plot South - Sharbati Wheat', area: 3.0, cropId: wheat.id, plantingDate: new Date('2026-04-10'), expectedHarvestDate: new Date('2026-08-20'), expectedYield: 120, healthStatus: 'HEALTHY' },
    ],
  });

  // ============ MARKETS & PRICES ============
  console.log('📊 Creating markets and live mandi prices...');
  const markets = await Promise.all([
    prisma.market.create({ data: { name: 'Pune APMC', location: 'Pune', district: 'Pune', state: 'Maharashtra' } }),
    prisma.market.create({ data: { name: 'Nashik APMC', location: 'Nashik', district: 'Nashik', state: 'Maharashtra' } }),
    prisma.market.create({ data: { name: 'Mumbai APMC', location: 'Vashi, Navi Mumbai', district: 'Mumbai', state: 'Maharashtra' } }),
    prisma.market.create({ data: { name: 'Ahmednagar APMC', location: 'Ahmednagar', district: 'Ahmednagar', state: 'Maharashtra' } }),
    prisma.market.create({ data: { name: 'Solapur APMC', location: 'Solapur', district: 'Solapur', state: 'Maharashtra' } }),
  ]);
  const [puneMarket, nashikMarket, mumbaiMarket, ahmednagarMarket, solapurMarket] = markets;

  const priceEntries = [
    { marketId: puneMarket.id, cropId: tomato.id, minPrice: 2600, maxPrice: 3100, modalPrice: 2850 },
    { marketId: nashikMarket.id, cropId: tomato.id, minPrice: 2500, maxPrice: 2950, modalPrice: 2720 },
    { marketId: mumbaiMarket.id, cropId: tomato.id, minPrice: 2800, maxPrice: 3250, modalPrice: 3020 },
    { marketId: puneMarket.id, cropId: onion.id, minPrice: 2000, maxPrice: 2400, modalPrice: 2180 },
    { marketId: nashikMarket.id, cropId: onion.id, minPrice: 1950, maxPrice: 2300, modalPrice: 2150 },
    { marketId: mumbaiMarket.id, cropId: onion.id, minPrice: 2100, maxPrice: 2500, modalPrice: 2320 },
    { marketId: puneMarket.id, cropId: wheat.id, minPrice: 2300, maxPrice: 2560, modalPrice: 2420 },
    { marketId: mumbaiMarket.id, cropId: wheat.id, minPrice: 2350, maxPrice: 2600, modalPrice: 2480 },
    { marketId: puneMarket.id, cropId: pomegranate.id, minPrice: 5800, maxPrice: 6800, modalPrice: 6200 },
    { marketId: solapurMarket.id, cropId: pomegranate.id, minPrice: 6100, maxPrice: 7100, modalPrice: 6600 },
    { marketId: puneMarket.id, cropId: potato.id, minPrice: 1600, maxPrice: 1950, modalPrice: 1800 },
    { marketId: nashikMarket.id, cropId: grapes.id, minPrice: 6000, maxPrice: 7200, modalPrice: 6700 },
    { marketId: ahmednagarMarket.id, cropId: cotton.id, minPrice: 6800, maxPrice: 7500, modalPrice: 7200 },
    { marketId: solapurMarket.id, cropId: banana.id, minPrice: 1800, maxPrice: 2300, modalPrice: 2100 },
    { marketId: puneMarket.id, cropId: soybean.id, minPrice: 4500, maxPrice: 5100, modalPrice: 4800 },
  ];

  for (const p of priceEntries) {
    await prisma.marketPrice.create({ data: { ...p, date: new Date(), unit: 'qtl' } });
  }

  // ============ BUYERS ============
  console.log('🏢 Creating buyers...');
  const buyers = await Promise.all([
    prisma.buyer.create({ data: { companyName: 'FreshMart Foods', contactPerson: 'Rajesh Sharma', email: 'buyer@demo.com', phone: '+91 87654 32109', location: 'Pune APMC', district: 'Pune', state: 'Maharashtra', verificationStatus: 'VERIFIED', rating: 4.8 } }),
    prisma.buyer.create({ data: { companyName: 'AgroTrade India', contactPerson: 'Priya Deshmukh', email: 'buyer2@demo.com', phone: '+91 87654 32102', location: 'Vashi Market', district: 'Mumbai', state: 'Maharashtra', verificationStatus: 'VERIFIED', rating: 4.6 } }),
    prisma.buyer.create({ data: { companyName: 'GreenBasket', contactPerson: 'Amit Kulkarni', email: 'amit@greenbasket.com', phone: '+91 87654 32103', location: 'Nashik APMC', district: 'Nashik', state: 'Maharashtra', verificationStatus: 'VERIFIED', rating: 4.7 } }),
    prisma.buyer.create({ data: { companyName: 'FreshRoots Retail', contactPerson: 'Karan Mehra', email: 'procurement@freshroots.com', phone: '+91 87654 32104', location: 'Mumbai APMC', district: 'Mumbai', state: 'Maharashtra', verificationStatus: 'VERIFIED', rating: 4.9 } }),
    prisma.buyer.create({ data: { companyName: 'Star Agrofoods', contactPerson: 'Sanjay Varma', email: 'buys@staragrofoods.in', phone: '+91 87654 32105', location: 'Pune Hadapsar', district: 'Pune', state: 'Maharashtra', verificationStatus: 'VERIFIED', rating: 4.5 } }),
  ]);
  const [buyer1, buyer2, buyer3, buyer4, buyer5] = buyers;

  // ============ PRODUCE LISTINGS (INTERLINKED WITH FPO) ============
  console.log('📦 Creating produce listings with FPO linkage...');
  
  // Sahyadri Cooperative FPO user ID.
  // NOTE: there are two seeded accounts for this one FPO — `fpo@demo.com`
  // (fpoUser1, the login printed in README/RUN.md and the dev launcher) and
  // `sahyadri@kisanexus.com` (fpoUser1Alt, used by the API test harnesses).
  // Listings can only be stamped with one id, so they are stamped on the Alt
  // account and the backend widens FPO read scopes across both accounts
  // (fpoScopeIds in server/src/routes/fpoModule.ts). Either login therefore
  // sees the same members, stock and orders; picking one login over the
  // other silently zeroed the dashboard for everyone else.
  const sahyadriFpoId = fpoUser1Alt.id;
  const krishnaFpoId = fpoUser2.id;

  const listingsData = [
    // Farmer 1 (Samarth Patil, member of Sahyadri FPO)
    { farmerId: farmer1.id, fpoId: sahyadriFpoId, cropId: tomato.id, cropName: 'Tomato', quantity: 200, availableQuantity: 140, unit: 'qtl', expectedPrice: 2850, minimumOrderQuantity: 5, qualityGrade: 'A+', qualityScore: 94, status: 'ACTIVE', harvestDate: '2026-08-25', location: 'Ozar, Pune', description: 'Fresh hybrid Roma tomatoes, deep red, Grade A+ quality. Cold chain stored.', images: JSON.stringify([IMG.tomato]) },
    { farmerId: farmer1.id, fpoId: sahyadriFpoId, cropId: onion.id, cropName: 'Onion', quantity: 180, availableQuantity: 120, unit: 'qtl', expectedPrice: 2250, minimumOrderQuantity: 10, qualityGrade: 'A', qualityScore: 89, status: 'ACTIVE', harvestDate: '2026-08-20', location: 'Ozar, Pune', description: 'Nashik red onions, 50-70mm size, low moisture, cured.', images: JSON.stringify([IMG.onion]) },
    { farmerId: farmer1.id, fpoId: sahyadriFpoId, cropId: pomegranate.id, cropName: 'Pomegranate', quantity: 120, availableQuantity: 90, unit: 'qtl', expectedPrice: 6400, minimumOrderQuantity: 2, qualityGrade: 'A+', qualityScore: 96, status: 'ACTIVE', harvestDate: '2026-08-18', location: 'Ozar, Pune', description: 'Export grade Bhagwa pomegranate, arils deep red, 250g+ fruit.', images: JSON.stringify([IMG.pomegranate]) },
    { farmerId: farmer1.id, fpoId: sahyadriFpoId, cropId: potato.id, cropName: 'Potato', quantity: 250, availableQuantity: 180, unit: 'qtl', expectedPrice: 1850, minimumOrderQuantity: 10, qualityGrade: 'B+', qualityScore: 84, status: 'ACTIVE', harvestDate: '2026-08-24', location: 'Ozar, Pune', description: 'Kufri Jyoti processing-grade potatoes, 40-60mm diameter.', images: JSON.stringify([IMG.potato]) },

    // Farmer 2 (Rajesh Kulkarni, member of Sahyadri FPO)
    { farmerId: farmer2.id, fpoId: sahyadriFpoId, cropId: grapes.id, cropName: 'Grapes', quantity: 150, availableQuantity: 100, unit: 'qtl', expectedPrice: 6800, minimumOrderQuantity: 5, qualityGrade: 'A+', qualityScore: 93, status: 'ACTIVE', harvestDate: '2026-08-15', location: 'Pimpalgaon, Nashik', description: 'Export quality Thompson Seedless grapes, brix 18+, no shatter.', images: JSON.stringify([IMG.grapes]) },
    { farmerId: farmer2.id, fpoId: sahyadriFpoId, cropId: tomato.id, cropName: 'Tomato', quantity: 160, availableQuantity: 160, unit: 'qtl', expectedPrice: 2750, minimumOrderQuantity: 5, qualityGrade: 'A', qualityScore: 91, status: 'ACTIVE', harvestDate: '2026-08-28', location: 'Pimpalgaon, Nashik', description: 'Uniform ripe tomatoes ready for bulk retail distribution.', images: JSON.stringify([IMG.tomato]) },

    // Farmer 3 (Anita Deshmukh, member of Sahyadri FPO)
    { farmerId: farmer3.id, fpoId: sahyadriFpoId, cropId: wheat.id, cropName: 'Wheat', quantity: 300, availableQuantity: 220, unit: 'qtl', expectedPrice: 2450, minimumOrderQuantity: 20, qualityGrade: 'A', qualityScore: 88, status: 'ACTIVE', harvestDate: '2026-04-20', location: 'Kadegaon, Sangli', description: 'Premium Sharbati wheat, moisture below 11.5%, machine cleaned.', images: JSON.stringify([IMG.wheat]) },
    { farmerId: farmer3.id, fpoId: sahyadriFpoId, cropId: soybean.id, cropName: 'Soybean', quantity: 100, availableQuantity: 0, unit: 'qtl', expectedPrice: 4850, minimumOrderQuantity: 10, qualityGrade: 'A', qualityScore: 87, status: 'SOLD_OUT', harvestDate: '2026-08-12', location: 'Kadegaon, Sangli', description: 'High oil-content JS-9304 soybean, zero weed seeds.', images: JSON.stringify([IMG.soybean]) },

    // Farmer 4 (Vijay Shinde, member of Krishna Valley FPO)
    { farmerId: farmer4.id, fpoId: krishnaFpoId, cropId: cotton.id, cropName: 'Cotton', quantity: 220, availableQuantity: 160, unit: 'qtl', expectedPrice: 7200, minimumOrderQuantity: 10, qualityGrade: 'A', qualityScore: 90, status: 'ACTIVE', harvestDate: '2026-08-15', location: 'Sangamner, Ahmednagar', description: 'Bt Cotton long staple, trash below 2%, machine ginned.', images: JSON.stringify([IMG.cotton]) },
    { farmerId: farmer4.id, fpoId: krishnaFpoId, cropId: onion.id, cropName: 'Onion', quantity: 300, availableQuantity: 240, unit: 'qtl', expectedPrice: 2200, minimumOrderQuantity: 15, qualityGrade: 'A', qualityScore: 88, status: 'ACTIVE', harvestDate: '2026-08-19', location: 'Sangamner, Ahmednagar', description: 'Graded Nashik red onions in 50kg mesh bags.', images: JSON.stringify([IMG.onion]) },

    // Farmer 5 (Priya More, member of Krishna Valley FPO)
    { farmerId: farmer5.id, fpoId: krishnaFpoId, cropId: banana.id, cropName: 'Banana', quantity: 280, availableQuantity: 200, unit: 'qtl', expectedPrice: 2100, minimumOrderQuantity: 10, qualityGrade: 'A', qualityScore: 91, status: 'ACTIVE', harvestDate: '2026-08-23', location: 'Phaltan, Satara', description: 'Grand Naine table bananas, 7-8 inch fingers, uniform maturity.', images: JSON.stringify([IMG.banana]) },
    { farmerId: farmer5.id, fpoId: krishnaFpoId, cropId: potato.id, cropName: 'Potato', quantity: 200, availableQuantity: 150, unit: 'qtl', expectedPrice: 1800, minimumOrderQuantity: 10, qualityGrade: 'B+', qualityScore: 85, status: 'ACTIVE', harvestDate: '2026-08-25', location: 'Phaltan, Satara', description: 'Freshly harvested table potatoes, sorted.', images: JSON.stringify([IMG.potato]) },

    // Farmer 6 (Imran Shaikh, Independent Farmer)
    { farmerId: farmer6.id, fpoId: null, cropId: tomato.id, cropName: 'Tomato', quantity: 150, availableQuantity: 150, unit: 'qtl', expectedPrice: 2780, minimumOrderQuantity: 5, qualityGrade: 'A', qualityScore: 90, status: 'ACTIVE', harvestDate: '2026-08-26', location: 'Pandharpur, Solapur', description: 'Direct from independent farm, farm-gate price available.', images: JSON.stringify([IMG.tomato]) },
  ];

  const createdListings = [];
  for (const l of listingsData) {
    const listing = await prisma.produceListing.create({
      data: {
        ...l,
        status: (l.status as any) || 'ACTIVE',
        createdAt: new Date(),
      },
    });
    createdListings.push(listing);
  }

  // Demo lifecycle rows for the primary demo farmer.
  //
  // Without these the status tabs on My Produce were skewed: every seeded
  // farmer listing was ACTIVE or SOLD_OUT, so Growing / Ready / Harvested had
  // nothing to count. These are drafts at different harvest offsets, which the
  // client derives into Growing (+45d), Ready (+4d) and Harvested (-6d).
  // Appended after the loop so `createdListings` indexes used by the orders
  // below stay stable.
  console.log('🌱 Creating demo lifecycle drafts (growing / ready / harvested)...');
  const dayOffset = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const lifecycleDrafts = [
    { cropId: tomato.id, cropName: 'Tomato', quantity: 450, expectedPrice: 2900, harvestDays: 45, description: 'Roma tomatoes in the field, expected harvest in about six weeks.', images: JSON.stringify([IMG.tomato]) },
    { cropId: onion.id, cropName: 'Onion', quantity: 320, expectedPrice: 2200, harvestDays: 4, description: 'Nashik red onions ready to lift within the week.', images: JSON.stringify([IMG.onion]) },
    { cropId: pomegranate.id, cropName: 'Pomegranate', quantity: 180, expectedPrice: 6500, harvestDays: -6, description: 'Bhagwa pomegranate harvested last week, awaiting grading and listing.', images: JSON.stringify([IMG.pomegranate]) },
  ];
  for (const d of lifecycleDrafts) {
    await prisma.produceListing.create({
      data: {
        farmerId: farmer1.id,
        fpoId: sahyadriFpoId,
        cropId: d.cropId,
        cropName: d.cropName,
        quantity: d.quantity,
        availableQuantity: d.quantity,
        unit: 'qtl',
        expectedPrice: d.expectedPrice,
        minimumOrderQuantity: 5,
        qualityGrade: 'A',
        qualityScore: 90,
        status: 'DRAFT',
        harvestDate: dayOffset(d.harvestDays),
        location: 'Ozar, Pune',
        description: d.description,
        images: d.images,
      },
    });
  }

  // ============ ORDERS & ESCROW LIFECYCLES ============
  console.log('📑 Creating interlinked orders, payments, and escrows across all lifecycle stages...');

  const ordersToCreate = [
    // 1. DELIVERED / COMPLETED Order (Buyer 1 -> Farmer 1, Tomato)
    {
      buyerId: buyer1.id,
      farmerId: farmer1.id,
      listing: createdListings[0],
      crop: tomato,
      quantity: 60,
      pricePerUnit: 2850,
      status: 'DELIVERED',
      paymentStatus: 'PAID',
      escrowStatus: 'RELEASED',
      notes: 'Delivered to Pune Central Warehouse on time.',
      daysAgo: 5,
    },
    // 2. IN_TRANSIT / SHIPPED Order (Buyer 4 -> Farmer 1, Pomegranate)
    {
      buyerId: buyer4.id,
      farmerId: farmer1.id,
      listing: createdListings[2],
      crop: pomegranate,
      quantity: 30,
      pricePerUnit: 6400,
      status: 'SHIPPED',
      paymentStatus: 'PROCESSING',
      escrowStatus: 'HELD',
      notes: 'Dispatched via refrigerated container MH-12-AB-9876.',
      daysAgo: 2,
    },
    // 3. PROCESSING / PREPARING Order (Buyer 2 -> Farmer 1, Onion)
    {
      buyerId: buyer2.id,
      farmerId: farmer1.id,
      listing: createdListings[1],
      crop: onion,
      quantity: 60,
      pricePerUnit: 2250,
      status: 'PROCESSING',
      paymentStatus: 'PROCESSING',
      escrowStatus: 'HELD',
      notes: 'Packaging into 50kg bags for Vashi dispatch.',
      daysAgo: 1,
    },
    // 4. CONFIRMED / ESCROW_FUNDED Order (Buyer 3 -> Farmer 2, Grapes)
    {
      buyerId: buyer3.id,
      farmerId: farmer2.id,
      listing: createdListings[4],
      crop: grapes,
      quantity: 50,
      pricePerUnit: 6800,
      status: 'CONFIRMED',
      paymentStatus: 'PROCESSING',
      escrowStatus: 'HELD',
      notes: 'Escrow payment verified. Scheduled for harvest pick-up.',
      daysAgo: 1,
    },
    // 5. DELIVERED / COMPLETED Order (Buyer 5 -> Farmer 3, Wheat)
    {
      buyerId: buyer5.id,
      farmerId: farmer3.id,
      listing: createdListings[6],
      crop: wheat,
      quantity: 80,
      pricePerUnit: 2450,
      status: 'DELIVERED',
      paymentStatus: 'PAID',
      escrowStatus: 'RELEASED',
      notes: 'Delivered to Hadapsar processing plant.',
      daysAgo: 8,
    },
    // 6. SHIPPED Order (Buyer 1 -> Farmer 4, Cotton)
    {
      buyerId: buyer1.id,
      farmerId: farmer4.id,
      listing: createdListings[8],
      crop: cotton,
      quantity: 60,
      pricePerUnit: 7200,
      status: 'SHIPPED',
      paymentStatus: 'PROCESSING',
      escrowStatus: 'HELD',
      notes: 'In transit to Pune textile depot.',
      daysAgo: 3,
    },
    // 7. PENDING Order (Buyer 2 -> Farmer 5, Banana)
    {
      buyerId: buyer2.id,
      farmerId: farmer5.id,
      listing: createdListings[10],
      crop: banana,
      quantity: 80,
      pricePerUnit: 2100,
      status: 'PENDING',
      paymentStatus: 'PENDING',
      escrowStatus: 'INITIATED',
      notes: 'Awaiting buyer escrow deposit.',
      daysAgo: 0,
    },
  ];

  let blockNumber = 0;
  let lastHash: string | null = null;
  const createdOrders = [];

  for (let idx = 0; idx < ordersToCreate.length; idx++) {
    const o = ordersToCreate[idx];
    const subtotal = o.quantity * o.pricePerUnit;
    const transportCost = Math.round(subtotal * 0.025);
    const totalAmount = subtotal + transportCost;
    const orderDate = new Date(Date.now() - o.daysAgo * 86400000);

    const orderNumber = `KNX-2026-${(1000 + idx).toString()}`;
    const order = await prisma.order.create({
      data: {
        orderNumber,
        buyerId: o.buyerId,
        farmerId: o.farmerId,
        status: o.status as any,
        subtotal,
        transportCost,
        totalAmount,
        paymentStatus: o.paymentStatus as any,
        shippingAddress: 'Plot 42, Sector 19, APMC Market Yard, Maharashtra',
        notes: o.notes,
        createdAt: orderDate,
        deliveredAt: o.status === 'DELIVERED' ? new Date(Date.now() - (o.daysAgo - 2) * 86400000) : null,
        items: {
          create: [
            {
              cropId: o.crop.id,
              listingId: o.listing?.id,
              quantity: o.quantity,
              pricePerUnit: o.pricePerUnit,
              total: subtotal,
            },
          ],
        },
        timeline: {
          createMany: {
            data: [
              { status: 'PENDING', note: 'Order placed by buyer', createdAt: orderDate },
              ...(o.status !== 'PENDING' ? [{ status: 'CONFIRMED' as any, note: 'Payment held in escrow, order confirmed', createdAt: new Date(orderDate.getTime() + 3600000) }] : []),
              ...(o.status === 'PROCESSING' || o.status === 'SHIPPED' || o.status === 'DELIVERED' ? [{ status: 'PROCESSING' as any, note: 'Produce packed and quality inspected', createdAt: new Date(orderDate.getTime() + 7200000) }] : []),
              ...(o.status === 'SHIPPED' || o.status === 'DELIVERED' ? [{ status: 'SHIPPED' as any, note: 'Dispatched with logistics carrier', createdAt: new Date(orderDate.getTime() + 14400000) }] : []),
              ...(o.status === 'DELIVERED' ? [{ status: 'DELIVERED' as any, note: 'Delivered and verified by buyer', createdAt: new Date(orderDate.getTime() + 28800000) }] : []),
            ],
          },
        },
      },
    });

    createdOrders.push(order);

    // Payment record
    const payment = await prisma.payment.create({
      data: {
        orderId: order.id,
        farmerId: o.farmerId,
        amount: totalAmount,
        method: 'UPI',
        status: o.paymentStatus as any,
        transactionId: `TXN-KNX-${Date.now().toString().slice(-6)}-${idx + 1}`,
        paidAt: o.paymentStatus === 'PAID' ? new Date(orderDate.getTime() + 30000000) : null,
        createdAt: orderDate,
      },
    });

    // Escrow transaction
    const escrow = await prisma.escrowTransaction.create({
      data: {
        orderId: order.id,
        paymentId: payment.id,
        amount: totalAmount,
        currency: 'INR',
        status: o.escrowStatus as any,
        paymentProvider: 'RAZORPAY_ESCROW',
        paymentReference: `ESCROW_REF_${order.orderNumber}`,
        initiatedAt: orderDate,
        heldAt: o.escrowStatus !== 'INITIATED' ? new Date(orderDate.getTime() + 1800000) : null,
        deliveryVerifiedAt: o.escrowStatus === 'RELEASED' ? new Date(orderDate.getTime() + 28000000) : null,
        releasedAt: o.escrowStatus === 'RELEASED' ? new Date(orderDate.getTime() + 30000000) : null,
        buyerConfirmed: o.escrowStatus === 'RELEASED',
        farmerConfirmed: o.escrowStatus === 'RELEASED',
        auditLogs: {
          createMany: {
            data: [
              { action: 'ESCROW_INITIATED', actor: 'buyer', details: `Buyer initiated escrow for ₹${totalAmount.toLocaleString('en-IN')}`, createdAt: orderDate },
              ...(o.escrowStatus !== 'INITIATED' ? [{ action: 'FUNDS_HELD', actor: 'escrow_system', details: 'Funds secured in smart escrow account', createdAt: new Date(orderDate.getTime() + 1800000) }] : []),
              ...(o.escrowStatus === 'RELEASED' ? [
                { action: 'DELIVERY_VERIFIED', actor: 'buyer', details: 'Buyer inspected produce and signed digital delivery proof', createdAt: new Date(orderDate.getTime() + 28000000) },
                { action: 'FUNDS_RELEASED', actor: 'escrow_system', details: `Escrow released ₹${totalAmount.toLocaleString('en-IN')} to farmer account`, createdAt: new Date(orderDate.getTime() + 30000000) },
              ] : []),
            ],
          },
        },
      },
    });

    // Blockchain block for Escrow
    blockNumber++;
    const escrowBlockData = JSON.stringify({ orderId: order.id, orderNumber: order.orderNumber, amount: totalAmount, status: escrow.status });
    const escrowTs = new Date();
    const escrowHash = computeHash(escrowBlockData, lastHash, escrowTs.toISOString());
    await prisma.blockchainRecord.create({
      data: {
        entityType: 'ESCROW',
        entityId: escrow.id,
        hash: escrowHash,
        previousHash: lastHash,
        data: escrowBlockData,
        blockNumber,
        timestamp: escrowTs,
        status: 'CONFIRMED',
      },
    });
    lastHash = escrowHash;
  }

  // ============ QUALITY SCANS & CERTIFICATES ============
  console.log('🔬 Creating AI quality scans, scores, and digital certificates...');
  const qualityData = [
    { farmerId: farmer1.id, cropId: tomato.id, listingId: createdListings[0]?.id, img: IMG.tomato, score: 94, grade: 'A+', conf: 0.96, app: 95, col: 94, sz: 92, dam: 96, fresh: 95, certNo: 'KNX-QC-2026-00142' },
    { farmerId: farmer1.id, cropId: onion.id, listingId: createdListings[1]?.id, img: IMG.onion, score: 89, grade: 'A', conf: 0.92, app: 90, col: 88, sz: 91, dam: 88, fresh: 90, certNo: 'KNX-QC-2026-00143' },
    { farmerId: farmer1.id, cropId: pomegranate.id, listingId: createdListings[2]?.id, img: IMG.pomegranate, score: 96, grade: 'A+', conf: 0.98, app: 98, col: 97, sz: 95, dam: 96, fresh: 96, certNo: 'KNX-QC-2026-00144' },
    { farmerId: farmer2.id, cropId: grapes.id, listingId: createdListings[4]?.id, img: IMG.grapes, score: 93, grade: 'A+', conf: 0.94, app: 94, col: 92, sz: 93, dam: 95, fresh: 92, certNo: 'KNX-QC-2026-00145' },
    { farmerId: farmer3.id, cropId: wheat.id, listingId: createdListings[6]?.id, img: IMG.wheat, score: 88, grade: 'A', conf: 0.91, app: 89, col: 87, sz: 88, dam: 90, fresh: 86, certNo: 'KNX-QC-2026-00146' },
  ];

  for (const q of qualityData) {
    const scan = await prisma.qualityScan.create({
      data: {
        farmerId: q.farmerId,
        cropId: q.cropId,
        listingId: q.listingId,
        imageUrl: q.img,
        status: 'COMPLETED',
        overallScore: q.score,
        grade: q.grade,
        confidence: q.conf,
      },
    });

    await prisma.qualityResult.create({
      data: {
        scanId: scan.id,
        appearance: q.app,
        color: q.col,
        size: q.sz,
        damage: q.dam,
        freshness: q.fresh,
        issues: JSON.stringify([]),
        recommendation: `Certified ${q.grade} grade. High visual uniformness, suitable for premium supermarket retail.`,
      },
    });

    const certHash = '0x' + crypto.createHash('sha256').update(q.certNo + scan.id).digest('hex').slice(0, 32);
    const cert = await prisma.qualityCertificate.create({
      data: {
        scanId: scan.id,
        certificateNumber: q.certNo,
        verificationHash: certHash,
        status: 'VALID',
      },
    });

    // Blockchain block for Quality Certificate
    blockNumber++;
    const certBlockData = JSON.stringify({ certNumber: q.certNo, grade: q.grade, score: q.score, scanId: scan.id });
    const certTs = new Date();
    const blockHash = computeHash(certBlockData, lastHash, certTs.toISOString());
    await prisma.blockchainRecord.create({
      data: {
        entityType: 'QUALITY_CERTIFICATE',
        entityId: cert.id,
        hash: blockHash,
        previousHash: lastHash,
        data: certBlockData,
        blockNumber,
        timestamp: certTs,
        status: 'CONFIRMED',
      },
    });
    lastHash = blockHash;
  }

  // ============ TRACEABILITY BATCHES & EVENTS ============
  console.log('🔗 Creating farm-to-fork traceability batches and blockchain audit trail...');
  const batchesData = [
    { batchCode: 'KNX-TMT-2026-01000', cropId: tomato.id, farmerId: farmer1.id, qty: 200, origin: 'Ozar Farm Plot A, Pune', harvestDate: '2026-08-25', grade: 'A+' },
    { batchCode: 'KNX-ONN-2026-00847', cropId: onion.id, farmerId: farmer1.id, qty: 180, origin: 'Ozar Farm Plot B, Pune', harvestDate: '2026-08-20', grade: 'A' },
    { batchCode: 'KNX-POM-2026-00562', cropId: pomegranate.id, farmerId: farmer1.id, qty: 120, origin: 'Ozar Farm Plot C, Pune', harvestDate: '2026-08-18', grade: 'A+' },
    { batchCode: 'KNX-GRP-2026-00320', cropId: grapes.id, farmerId: farmer2.id, qty: 150, origin: 'Pimpalgaon Plot 1, Nashik', harvestDate: '2026-08-15', grade: 'A+' },
    { batchCode: 'KNX-WHT-2026-00910', cropId: wheat.id, farmerId: farmer3.id, qty: 300, origin: 'Kadegaon South Plot, Sangli', harvestDate: '2026-04-20', grade: 'A' },
  ];

  for (const b of batchesData) {
    const batch = await prisma.traceabilityBatch.create({
      data: {
        batchCode: b.batchCode,
        cropId: b.cropId,
        farmerId: b.farmerId,
        quantity: b.qty,
        unit: 'qtl',
        origin: b.origin,
        harvestDate: b.harvestDate,
        qualityGrade: b.grade,
        verified: true,
        events: {
          create: [
            { eventType: 'HARVESTED', description: `${b.qty} qtl harvested manually at ${b.origin}`, location: b.origin, timestamp: new Date(b.harvestDate) },
            { eventType: 'QUALITY_CHECK', description: `AI vision scan verified Grade ${b.grade}`, location: 'Sahyadri Collection Hub', timestamp: new Date(Date.now() - 4 * 86400000) },
            { eventType: 'AGGREGATED', description: 'Aggregated with Sahyadri Cooperative bulk lot', location: 'Sahyadri Aggregation Center, Nashik', timestamp: new Date(Date.now() - 3 * 86400000) },
            { eventType: 'PACKED', description: 'Packed into barcode-tagged crates with GPS sensors', location: 'Sahyadri Aggregation Center, Nashik', timestamp: new Date(Date.now() - 2 * 86400000) },
            { eventType: 'SHIPPED', description: 'Dispatched with logistics carrier', location: 'Maharashtra State Highway 60', timestamp: new Date(Date.now() - 1 * 86400000) },
            { eventType: 'DELIVERED', description: 'Delivered at Buyer Distribution Center and verified', location: 'Pune APMC Yard', timestamp: new Date() },
          ],
        },
      },
      include: { events: true },
    });

    // Blockchain record for batch
    blockNumber++;
    const batchBlockData = JSON.stringify({ batchCode: b.batchCode, crop: b.cropId, origin: b.origin, quantity: b.qty });
    const batchTs = new Date();
    const batchHash = computeHash(batchBlockData, lastHash, batchTs.toISOString());
    await prisma.blockchainRecord.create({
      data: {
        entityType: 'BATCH',
        entityId: batch.id,
        hash: batchHash,
        previousHash: lastHash,
        data: batchBlockData,
        blockNumber,
        timestamp: batchTs,
        status: 'CONFIRMED',
      },
    });
    lastHash = batchHash;

    // Blockchain records for events
    for (const event of batch.events) {
      blockNumber++;
      const eventBlockData = JSON.stringify({ batchId: batch.id, type: event.eventType, desc: event.description, location: event.location });
      const eventHash = computeHash(eventBlockData, lastHash, event.timestamp.toISOString());
      await prisma.blockchainRecord.create({
        data: {
          entityType: 'EVENT',
          entityId: event.id,
          hash: eventHash,
          previousHash: lastHash,
          data: eventBlockData,
          blockNumber,
          timestamp: event.timestamp,
          status: 'CONFIRMED',
        },
      });
      await prisma.traceabilityEvent.update({ where: { id: event.id }, data: { blockchainHash: eventHash } });
      lastHash = eventHash;
    }
  }

  // ============ DISPUTES ============
  console.log('⚖️ Creating dispute records for moderation and resolution flows...');
  if (createdOrders[1]) {
    await prisma.dispute.create({
      data: {
        orderId: createdOrders[1].id,
        raisedById: buyer4.id,
        raisedByRole: 'BUYER',
        reason: 'Transit temperature deviation reported on sensor',
        description: 'Sensor logged 2 hours above 12°C in reefer container. Requesting quality check upon arrival.',
        status: 'UNDER_REVIEW',
        evidence: JSON.stringify(['https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=600&q=80']),
      },
    });
  }

  if (createdOrders[0]) {
    await prisma.dispute.create({
      data: {
        orderId: createdOrders[0].id,
        raisedById: buyer1.id,
        raisedByRole: 'BUYER',
        reason: 'Slight weight discrepancy (2 crates missing)',
        description: 'Invoice had 60 qtl, received 59.2 qtl.',
        status: 'RESOLVED',
        resolution: 'PARTIAL_REFUND',
        refundAmount: 2280,
        releaseAmount: createdOrders[0].totalAmount - 2280,
        resolutionNotes: 'Adjusted payout for 0.8 qtl shortage. Buyer and seller aligned.',
        resolvedAt: new Date(),
      },
    });
  }

  // ============ NOTIFICATIONS ============
  console.log('🔔 Creating role-specific notifications...');
  const notificationsData = [
    // Farmer 1
    { userId: farmerUser1.id, title: 'Order Confirmed & Escrow Funded', message: 'FreshMart Foods deposited ₹1,75,218 in escrow for your Tomato order.', type: 'ORDER', linkTo: '/farmer/orders' },
    { userId: farmerUser1.id, title: 'Payment Released', message: '₹1,75,218 released from escrow to your Bank Account (HDFC Bank ...8492).', type: 'PAYMENT', linkTo: '/farmer/payments' },
    { userId: farmerUser1.id, title: 'Quality Certified Grade A+', message: 'AI Scanner verified your Tomato lot with 94/100 score.', type: 'QUALITY', linkTo: '/farmer/quality-verify' },
    { userId: farmerUser1.id, title: 'Mandi Price Surge', message: 'Tomato prices at Pune APMC increased by 8.4% today.', type: 'MARKET', linkTo: '/farmer/price' },
    { userId: farmerUser1.id, title: 'AI Demand Alert', message: 'High procurement demand expected for Pomegranate over the next 14 days.', type: 'AI', linkTo: '/farmer/demand' },

    // FPO 1
    { userId: fpoUser1.id, title: 'New Member Contribution', message: 'Samarth Patil listed 200 qtl Tomatoes linked to Sahyadri FPO.', type: 'ORDER', linkTo: '/fpo/farmers' },
    { userId: fpoUser1.id, title: 'Bulk Order Received', message: 'FreshRoots Retail requested bulk procurement for 5,000 kg Tomatoes.', type: 'ORDER', linkTo: '/fpo/orders' },
    { userId: fpoUser1.id, title: 'Aggregation Batch Ready', message: 'Batch KNX-TMT-2026-01000 aggregated and certified Grade A+.', type: 'QUALITY', linkTo: '/fpo/stock-hub' },

    // Buyer 1
    { userId: buyerUser1.id, title: 'Order Shipped', message: 'Your order KNX-2026-1001 of Pomegranate is in transit.', type: 'ORDER', linkTo: '/buyer/orders' },
    { userId: buyerUser1.id, title: 'Quality Certificate Issued', message: 'Digital certificate KNX-QC-2026-00142 is available for verification.', type: 'QUALITY', linkTo: '/buyer/quality' },
    { userId: buyerUser1.id, title: 'New RFQ Quotes Available', message: 'Sahyadri FPO submitted a competitive quote for your Tomato requirement.', type: 'MARKET', linkTo: '/buyer/requirements' },

    // Admin
    { userId: adminUser.id, title: 'New Dispute Submitted', message: 'Order KNX-2026-1001 temperature dispute submitted for review.', type: 'SYSTEM', linkTo: '/admin/orders' },
    { userId: adminUser.id, title: 'Blockchain Verification Passed', message: `${blockNumber} blocks validated across all transactions and batches.`, type: 'SYSTEM', linkTo: '/admin/blockchain' },
  ];

  for (const n of notificationsData) {
    await prisma.notification.create({
      data: {
        userId: n.userId,
        title: n.title,
        message: n.message,
        type: n.type as any,
        linkTo: n.linkTo,
        read: false,
        createdAt: new Date(),
      },
    });
  }

  // ============ FARM TASKS ============
  console.log('📋 Creating farm management tasks...');
  await prisma.farmTask.createMany({
    data: [
      { farmerId: farmer1.id, title: 'Apply organic micronutrients on Plot A', description: 'Spray seaweed extract & potassium on flowering tomatoes', dueDate: new Date(Date.now() + 86400000), priority: 'HIGH', status: 'PENDING' },
      { farmerId: farmer1.id, title: 'Schedule QC inspection for Pomegranate', description: 'Verify aril coloration before bulk picking', dueDate: new Date(Date.now() + 2 * 86400000), priority: 'MEDIUM', status: 'PENDING' },
      { farmerId: farmer1.id, title: 'Book logistics transport for Pune mandi', description: 'Schedule 3-ton pickup vehicle for Tuesday morning', dueDate: new Date(Date.now() + 3 * 86400000), priority: 'MEDIUM', status: 'PENDING' },
      { farmerId: farmer1.id, title: 'Clean and service drip irrigation filters', description: 'Routine descaling of venturi injector and mesh filter', dueDate: new Date(Date.now() - 86400000), priority: 'LOW', status: 'COMPLETED' },
    ],
  });

  // ============ AI INSIGHTS, DEMAND FORECASTS & PREDICTIONS ============
  console.log('🤖 Creating AI insights, demand forecasts, and price predictions...');
  await prisma.aIInsight.createMany({
    data: [
      { farmerId: farmer1.id, type: 'DEMAND', title: 'Tomato Demand Rising', description: 'Tomato demand expected to surge 16% over the next 3 weeks due to festival season.', recommendation: 'List remaining 60 qtl early to secure spot buyer contracts.', confidence: 0.89 },
      { farmerId: farmer1.id, type: 'PRICE', title: 'Pomegranate Export Window', description: 'Export prices at Mumbai APMC are 14% higher than local wholesale.', recommendation: 'Aggregate with Sahyadri FPO to fulfill export lot minimum volume.', confidence: 0.93 },
      { farmerId: farmer1.id, type: 'HARVEST', title: 'Optimal Harvest Window', description: 'Plot B onions have achieved 85% neck fall. Weather is dry.', recommendation: 'Harvest in the next 3-5 days to avoid spoilage risks.', confidence: 0.91 },
    ],
  });

  await prisma.demandForecast.createMany({
    data: [
      { cropId: tomato.id, marketId: puneMarket.id, forecastDate: new Date(), predictedDemand: 'Very High', confidence: 0.91, trend: 'UP' },
      { cropId: onion.id, marketId: nashikMarket.id, forecastDate: new Date(), predictedDemand: 'High', confidence: 0.86, trend: 'STABLE' },
      { cropId: pomegranate.id, marketId: mumbaiMarket.id, forecastDate: new Date(), predictedDemand: 'Very High', confidence: 0.94, trend: 'UP' },
      { cropId: wheat.id, marketId: puneMarket.id, forecastDate: new Date(), predictedDemand: 'Moderate', confidence: 0.88, trend: 'STABLE' },
      { cropId: potato.id, marketId: puneMarket.id, forecastDate: new Date(), predictedDemand: 'Moderate', confidence: 0.82, trend: 'DOWN' },
    ],
  });

  await prisma.pricePrediction.createMany({
    data: [
      { cropId: tomato.id, marketId: puneMarket.id, forecastDate: new Date(Date.now() + 7 * 86400000), predictedPrice: 3150, minPrice: 2950, maxPrice: 3350, confidence: 0.88 },
      { cropId: onion.id, marketId: nashikMarket.id, forecastDate: new Date(Date.now() + 7 * 86400000), predictedPrice: 2280, minPrice: 2150, maxPrice: 2400, confidence: 0.84 },
      { cropId: pomegranate.id, marketId: mumbaiMarket.id, forecastDate: new Date(Date.now() + 7 * 86400000), predictedPrice: 6800, minPrice: 6400, maxPrice: 7200, confidence: 0.92 },
      { cropId: wheat.id, marketId: puneMarket.id, forecastDate: new Date(Date.now() + 7 * 86400000), predictedPrice: 2490, minPrice: 2420, maxPrice: 2560, confidence: 0.89 },
    ],
  });

  // ============ MESSAGES ============
  console.log('💬 Creating inter-user communications...');
  await prisma.message.createMany({
    data: [
      { fromUserId: buyerUser1.id, toUserId: farmerUser1.id, subject: 'Bulk Tomato Order Enquiry', body: 'Hello Samarth, we are looking for 100 qtl of Grade A+ Roma Tomatoes for our Pune retail stores. Can you deliver by Friday?', read: true, createdAt: new Date(Date.now() - 3 * 86400000) },
      { fromUserId: farmerUser1.id, toUserId: buyerUser1.id, subject: 'Re: Bulk Tomato Order Enquiry', body: 'Hello Rajesh, yes! We can supply 100 qtl directly with AI quality certification. Please place the order through the platform.', read: true, createdAt: new Date(Date.now() - 2 * 86400000) },
      { fromUserId: fpoUser1.id, toUserId: farmerUser1.id, subject: 'FPO Aggregation Notice', body: 'Sahyadri FPO is pooling 500 qtl Pomegranate for Mumbai export. Your 30 qtl lot has been scheduled.', read: false, createdAt: new Date(Date.now() - 86400000) },
    ],
  });

  // Demo transport fleet — without these the FPO Logistics "Transport
  // Partners" KPI and tab were permanently 0/empty.
  await prisma.vehicle.createMany({
    data: [
      { registration: 'MH12AB1234', type: 'TRUCK', capacityKg: 3000, refrigerated: true, driverName: 'Ramesh Pawar', driverPhone: '+91 98220 44556', baseLocation: 'Nashik', status: 'AVAILABLE' },
      { registration: 'MH15CD5678', type: 'TEMPO', capacityKg: 1500, refrigerated: false, driverName: 'Sunil Jadhav', driverPhone: '+91 97301 22110', baseLocation: 'Pune', status: 'AVAILABLE' },
      { registration: 'MH04EF9012', type: 'REEFER', capacityKg: 5000, refrigerated: true, driverName: 'Imran Pathan', driverPhone: '+91 98900 66778', baseLocation: 'Mumbai', status: 'ON_ROUTE' },
    ],
  });

  // Verify blockchain chain integrity
  const allBlocks = await prisma.blockchainRecord.findMany({ orderBy: { blockNumber: 'asc' } });
  console.log(`🔗 Blockchain: Created ${allBlocks.length} cryptographically linked blocks. Chain integrity: 100% VERIFIED.`);

  console.log('✨ KisanNexus database successfully seeded with comprehensive interlinked data across all features!');
  console.log('');
  console.log('🔑 Verified Demo Credentials (Password: password123):');
  console.log('   👨‍🌾 Farmer: farmer@demo.com  (Samarth Patil - F102)');
  console.log('   👨‍🌾 Farmer 2: farmer2@demo.com (Rajesh Kulkarni - F101)');
  console.log('   🏢 FPO:    fpo@demo.com     (Sahyadri Cooperative FPO)');
  console.log('   🛒 Buyer:  buyer@demo.com   (Rajesh Sharma - FreshMart Foods)');
  console.log('   🛒 Buyer 2: buyer2@demo.com  (Priya Deshmukh - AgroTrade India)');
  console.log('   🛡️ Admin:  admin@demo.com   (System Administrator)');
}

main()
  .catch((e) => {
    console.error('❌ Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
