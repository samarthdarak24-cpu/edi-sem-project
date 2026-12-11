import { prisma } from './src/lib/prisma.js';

// Demo-data seeder: fills a given farmer's dashboard with rich mock data + crop images.
// Usage: TARGET_EMAIL='...' npx tsx seed-demo.ts
const TARGET_EMAIL = process.env.TARGET_EMAIL || 'daraksamarth00@gmail.com';

const IMG = {
  wheat: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=600&q=80',
  tomato: 'https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80',
  onion: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=600&q=80',
  grapes: 'https://images.unsplash.com/photo-1537640538966-79f369143f8f?auto=format&fit=crop&w=600&q=80',
  potato: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=600&q=80',
};

async function getOrCreateCrop(name: string, variety: string, category: string) {
  let c = await prisma.crop.findUnique({ where: { name } });
  if (!c) c = await prisma.crop.create({ data: { name, variety, category } });
  return c;
}

async function getOrCreateBuyer(companyName: string) {
  const email = companyName.toLowerCase().replace(/[^a-z0-9]+/g, '') + '@buyer.com';
  let b = await prisma.buyer.findUnique({ where: { email } });
  if (!b) {
    b = await prisma.buyer.create({
      data: {
        companyName, contactPerson: companyName.split(' ')[0], email, phone: '+91 90000 00000',
        location: 'Mumbai', district: 'Mumbai', state: 'Maharashtra',
      },
    });
  }
  return b;
}

async function getOrCreateMarket(name: string, location: string, district: string, state: string) {
  let m = await prisma.market.findFirst({ where: { name } });
  if (!m) m = await prisma.market.create({ data: { name, location, district, state } });
  return m;
}

async function main() {
  const user = await prisma.user.findUnique({ where: { email: TARGET_EMAIL } });
  if (!user) { console.error(`User not found: ${TARGET_EMAIL}`); return; }
  let farmer = await prisma.farmerProfile.findUnique({ where: { userId: user.id } });
  if (!farmer) {
    farmer = await prisma.farmerProfile.create({
      data: { userId: user.id, farmerId: 'F' + (100 + Math.floor(Math.random() * 900)), village: 'Dighoi', district: 'Nashik', state: 'Maharashtra', totalLandArea: 12.4 },
    });
  }
  console.log('Target farmer:', farmer.id, user.name);

  // Ensure farm + plots
  let farm = await prisma.farm.findFirst({ where: { farmerId: farmer.id } });
  if (!farm) {
    farm = await prisma.farm.create({
      data: { farmerId: farmer.id, name: 'Bapu Kisan Farm', location: 'Dighoi, Nashik', totalArea: 12.4, soilType: 'Black Cotton', irrigationType: 'Drip', latitude: 19.9975, longitude: 73.7898 },
    });
  }
  const existingPlots = await prisma.farmPlot.count({ where: { farmId: farm.id } });
  if (existingPlots === 0) {
    const [wp, tp, on, gr, po] = await Promise.all([
      getOrCreateCrop('Wheat', 'Sharbati', 'Cereal'),
      getOrCreateCrop('Tomato', 'Hybrid', 'Vegetable'),
      getOrCreateCrop('Onion', 'Nashik Red', 'Vegetable'),
      getOrCreateCrop('Grapes', 'Thompson Seedless', 'Fruit'),
      getOrCreateCrop('Potato', 'Kufri Jyoti', 'Vegetable'),
    ]);
    const plots = [
      { name: 'Plot 1 - Wheat', crop: wp, area: 3.2, h: 'EXCELLENT' },
      { name: 'Plot 2 - Tomato', crop: tp, area: 2.1, h: 'HEALTHY' },
      { name: 'Plot 3 - Onion', crop: on, area: 2.0, h: 'HEALTHY' },
      { name: 'Plot 4 - Grapes', crop: gr, area: 2.4, h: 'ATTENTION' },
      { name: 'Plot 5 - Potato', crop: po, area: 2.7, h: 'HEALTHY' },
    ];
    for (const p of plots) {
      await prisma.farmPlot.create({
        data: {
          farmId: farm.id, name: p.name, cropId: p.crop.id, area: p.area,
          plantingDate: new Date(), expectedHarvestDate: new Date(Date.now() + 45 * 86400000),
          expectedYield: 25, healthStatus: p.h as any,
        },
      });
    }
    console.log('Created 5 farm plots');
  }

  // Produce listings with images
  const cropsData = [
    { name: 'Tomato', variety: 'Hybrid', category: 'Vegetable', qty: 100, price: 2700, grade: 'A+', score: 94, img: IMG.tomato, desc: 'Premium quality greenhouse tomato, export grade.' },
    { name: 'Wheat', variety: 'Sharbati', category: 'Cereal', qty: 220, price: 2400, grade: 'A', score: 88, img: IMG.wheat, desc: 'Premium Sharbati wheat, moisture below 12%.' },
    { name: 'Onion', variety: 'Nashik Red', category: 'Vegetable', qty: 150, price: 1900, grade: 'A', score: 86, img: IMG.onion, desc: 'Tight-neck Nashik red onions, great storage life.' },
    { name: 'Grapes', variety: 'Thompson Seedless', category: 'Fruit', qty: 80, price: 5200, grade: 'A+', score: 91, img: IMG.grapes, desc: 'Juicy green seedless grapes, export quality.' },
    { name: 'Potato', variety: 'Kufri Jyoti', category: 'Vegetable', qty: 130, price: 1450, grade: 'B+', score: 82, img: IMG.potato, desc: 'Medium-size Kufri Jyoti table potatoes.' },
  ];
  for (const c of cropsData) {
    const crop = await getOrCreateCrop(c.name, c.variety, c.category);
    const listed = await prisma.produceListing.findFirst({ where: { farmerId: farmer.id, cropId: crop.id } });
    if (!listed) {
      await prisma.produceListing.create({
        data: {
          farmerId: farmer.id, cropId: crop.id, cropName: c.name, quantity: c.qty, availableQuantity: c.qty,
          unit: 'qtl', expectedPrice: c.price, minimumOrderQuantity: 5, qualityGrade: c.grade, qualityScore: c.score,
          status: 'ACTIVE', harvestDate: new Date().toISOString().slice(0, 10), location: 'Nashik, Maharashtra',
          description: c.desc, images: JSON.stringify([c.img]), createdAt: new Date().toISOString(),
        },
      });
    } else {
      await prisma.produceListing.update({ where: { id: listed.id }, data: { images: JSON.stringify([c.img]), qualityScore: c.score, qualityGrade: c.grade } });
    }
  }
  console.log('Listings ensured with images');

  // Market prices (for Live Mandi + Market Snapshot)
  const priceRows: { market: string; crop: string; min: number; modal: number; max: number }[] = [
    { market: 'Pune APMC', crop: 'Tomato', min: 2700, modal: 2850, max: 3000 },
    { market: 'Mumbai APMC', crop: 'Wheat', min: 2300, modal: 2400, max: 2500 },
    { market: 'Nashik APMC', crop: 'Tomato', min: 2650, modal: 2800, max: 2950 },
    { market: 'Pune APMC', crop: 'Wheat', min: 2280, modal: 2380, max: 2480 },
    { market: 'Nashik APMC', crop: 'Onion', min: 1800, modal: 1950, max: 2100 },
    { market: 'Mumbai APMC', crop: 'Grapes', min: 5000, modal: 5200, max: 5400 },
    { market: 'Pune APMC', crop: 'Potato', min: 1400, modal: 1480, max: 1550 },
    { market: 'Mumbai APMC', crop: 'Onion', min: 1850, modal: 1950, max: 2050 },
  ];
  for (const p of priceRows) {
    const m = await getOrCreateMarket(p.market, p.market.replace(' APMC', ''), p.market.replace(' APMC', ''), 'Maharashtra');
    const crop = await prisma.crop.findUnique({ where: { name: p.crop } });
    if (!crop) continue;
    const count = await prisma.marketPrice.count({ where: { marketId: m.id, cropId: crop.id } });
    if (count === 0) {
      await prisma.marketPrice.create({ data: { marketId: m.id, cropId: crop.id, minPrice: p.min, modalPrice: p.modal, maxPrice: p.max, date: new Date() } });
    }
  }
  console.log('Market prices ensured');

  // Orders + payments (for Recent Orders, stats, revenue)
  const orderCount = await prisma.order.count({ where: { farmerId: farmer.id } });
  if (orderCount === 0) {
    const cropMap: Record<string, string> = {};
    for (const c of cropsData) {
      const crop = await getOrCreateCrop(c.name, c.variety, c.category);
      cropMap[crop.name] = crop.id;
    }
    const buyers = [
      await getOrCreateBuyer('Reliance Fresh'),
      await getOrCreateBuyer('BigBasket Wholesale'),
      await getOrCreateBuyer('More Retail'),
      await getOrCreateBuyer('DMart Supply'),
      await getOrCreateBuyer('BigBasket Retail'),
    ];
    const orderDefs = [
      { crop: 'Tomato', qty: 60, price: 2700, buyer: 0, status: 'DELIVERED', pay: 'PAID', days: 40 },
      { crop: 'Wheat', qty: 120, price: 2400, buyer: 1, status: 'SHIPPED', pay: 'PAID', days: 25 },
      { crop: 'Onion', qty: 90, price: 1900, buyer: 2, status: 'CONFIRMED', pay: 'PROCESSING', days: 12 },
      { crop: 'Tomato', qty: 40, price: 2700, buyer: 3, status: 'PROCESSING', pay: 'PENDING', days: 6 },
      { crop: 'Grapes', qty: 50, price: 5200, buyer: 4, status: 'PENDING', pay: 'PENDING', days: 2 },
    ];
    for (let i = 0; i < orderDefs.length; i++) {
      const od = orderDefs[i];
      const total = od.qty * od.price;
      const createdAt = new Date(Date.now() - od.days * 86400000);
      const order = await prisma.order.create({
        data: {
          orderNumber: `KNX-10${482 + i}`,
          buyerId: buyers[od.buyer].id,
          farmerId: farmer.id,
          status: od.status as any,
          subtotal: total,
          transportCost: Math.round(total * 0.02),
          totalAmount: Math.round(total * 1.02),
          paymentStatus: od.pay as any,
          shippingAddress: 'APMC Market Yard, Pune',
          items: { create: { cropId: cropMap[od.crop], quantity: od.qty, pricePerUnit: od.price, total } },
          createdAt,
        },
      });
      await prisma.payment.create({
        data: {
          orderId: order.id, farmerId: farmer.id, amount: order.totalAmount, method: 'UPI',
          status: od.pay as any, transactionId: `TXN${100000 + i}`,
          paidAt: od.pay === 'PAID' ? createdAt : null,
        },
      });
      await prisma.orderTimeline.create({
        data: { orderId: order.id, status: od.status as any, note: `Order placed ${od.days} days ago` },
      });
    }
    console.log('Created 5 orders + payments');
  }

  // Quality scans + certificates
  const scanCount = await prisma.qualityScan.count({ where: { farmerId: farmer.id } });
  if (scanCount === 0) {
    const cropMap2: Record<string, string> = {};
    for (const c of cropsData) { const crop = await getOrCreateCrop(c.name, c.variety, c.category); cropMap2[crop.name] = crop.id; }
    const scanDefs = [
      { crop: 'Tomato', grade: 'A+', score: 94, conf: 0.98, img: IMG.tomato },
      { crop: 'Wheat', grade: 'A', score: 88, conf: 0.95, img: IMG.wheat },
      { crop: 'Onion', grade: 'A', score: 86, conf: 0.93, img: IMG.onion },
    ];
    for (let i = 0; i < scanDefs.length; i++) {
      const s = scanDefs[i];
      const scan = await prisma.qualityScan.create({
        data: { farmerId: farmer.id, cropId: cropMap2[s.crop], imageUrl: s.img, status: 'COMPLETED', overallScore: s.score, grade: s.grade, confidence: s.conf },
      });
      await prisma.qualityResult.create({
        data: { scanId: scan.id, appearance: s.score - 2, color: s.score - 1, size: s.score - 3, damage: 3, freshness: s.score + 2, issues: '[]', recommendation: `Excellent ${s.crop} quality, ready for premium market.` },
      });
      await prisma.qualityCertificate.create({
        data: { scanId: scan.id, certificateNumber: `QC-2026-${1080 + i}`, verificationHash: '0x' + (Math.random().toString(16).slice(2)), status: 'VALID', issuedAt: new Date(Date.now() - i * 10 * 86400000) },
      });
    }
    console.log('Created 3 quality scans');
  }

  // AI insights
  const insightCount = await prisma.aIInsight.count({ where: { farmerId: farmer.id } });
  if (insightCount === 0) {
    const insights = [
      { type: 'PRICE', title: 'Tomato price surge expected', description: 'Demand for export-grade tomatoes rising by 19% this week in Pune APMC. Consider holding stock for 2 days.', recommendation: 'Delay 30% of harvest by 2 days to capture higher price.', confidence: 0.87 },
      { type: 'DEMAND', title: 'High demand for Nashik onions', description: 'Institutional buyers (restaurants, wholesale) restocking onion inventory.', recommendation: 'List additional onion quantity to meet demand.', confidence: 0.84 },
      { type: 'HARVEST', title: 'Grapes harvest window opening', description: 'Excellent weather forecast for next 10 days. Ideal time to harvest Plot 4 grapes for export market.', recommendation: 'Schedule harvest within the next 3 days.', confidence: 0.9 },
      { type: 'QUALITY', title: 'Wheat moisture below threshold', description: 'Your Sharbati wheat batch maintains moisture below 12%, qualifying for premium mill contracts.', recommendation: 'Apply for mill contract.', confidence: 0.92 },
    ];
    for (const ins of insights) {
      await prisma.aIInsight.create({ data: { farmerId: farmer.id, type: ins.type as any, title: ins.title, description: ins.description, recommendation: ins.recommendation, confidence: ins.confidence } });
    }
    console.log('Created 4 AI insights');
  }

  // Notifications
  const notifCount = await prisma.notification.count({ where: { userId: user.id } });
  if (notifCount === 0) {
    const notifs = [
      { title: 'Payment secured', message: 'Rs 1,65,240 secured in escrow for Order KNX-10483.', type: 'PAYMENT', read: false },
      { title: 'New order received', message: 'Order KNX-10485 for 40 qtl Tomato placed by DMart Supply.', type: 'ORDER', read: false },
      { title: 'Quality verified', message: 'Your Tomato batch scored 94/100 (Grade A+). Certificate QC-2026-1080.', type: 'QUALITY', read: false },
      { title: 'Price alert: Tomato', message: 'Tomato price rose 3.2% at Pune APMC to Rs 2,850/qtl.', type: 'MARKET', read: true },
      { title: 'Harvest reminder', message: 'Plot 4 Grapes ready for harvest in 5 days.', type: 'SYSTEM', read: true },
      { title: 'Welcome to KisanNexus', message: 'Your farm is set up. Explore Marketplace to list produce.', type: 'SYSTEM', read: true },
    ];
    for (const n of notifs) {
      await prisma.notification.create({ data: { userId: user.id, title: n.title, message: n.message, type: n.type as any, read: n.read } });
    }
    console.log('Created 6 notifications');
  }

  await prisma.$disconnect();
  console.log('DONE - demo data seeded');
}
main();



