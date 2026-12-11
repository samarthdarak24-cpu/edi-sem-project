// Fill data gaps for every seeded FPO and Buyer account.
//
// The original seed gives the primary demo accounts a full dataset, but several
// secondary logins (krishna@…, vikram@…, deepa@…, rajesh@gmail.com, …) have no
// orders/requirements, so their dashboards render as empty. This script only
// ADDS rows and skips accounts that already have enough data.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const CITIES = {
  pune: [18.5204, 73.8567], nashik: [19.9975, 73.7898], mumbai: [19.076, 72.8777],
  solapur: [17.6599, 75.9064], ahmednagar: [19.0948, 74.748], sangamner: [19.567, 74.211],
  ozar: [20.1, 73.93], default: [18.5204, 73.8567],
};
const coords = (name = '') => {
  const k = Object.keys(CITIES).find((c) => name.toLowerCase().includes(c));
  return CITIES[k] ?? CITIES.default;
};
const roadKm = (a, b) => {
  const R = 6371, dLat = ((b[0] - a[0]) * Math.PI) / 180, dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.max(1, 2 * R * Math.asin(Math.sqrt(s)) * 1.28);
};
const stamp = () => Date.now().toString(36).toUpperCase();

async function seedBuyer(buyer) {
  const orderCount = await prisma.order.count({ where: { buyerId: buyer.id } });
  const reqCount = await prisma.requirement.count({ where: { buyerId: buyer.id } });
  const listings = await prisma.produceListing.findMany({
    where: { status: 'ACTIVE' }, include: { crop: true }, take: 4, orderBy: { createdAt: 'desc' },
  });
  if (!listings.length) return { orders: 0, requirements: 0 };

  let ordersAdded = 0;
  if (orderCount < 2) {
    for (let i = 0; i < 2; i++) {
      const l = listings[i % listings.length];
      const qty = 200 + i * 50;
      const unitPrice = Number(l.expectedPrice);
      const subtotal = qty * unitPrice;
      const total = subtotal + 500;
      const order = await prisma.order.create({
        data: {
          orderNumber: `KNX-SEED-${stamp()}-${i}`,
          buyerId: buyer.id,
          farmerId: l.farmerId,
          status: i === 0 ? 'DELIVERED' : 'IN_TRANSIT',
          subtotal, transportCost: 500, totalAmount: total,
          paymentStatus: 'PAID',
          shippingAddress: buyer.location,
          deliveredAt: i === 0 ? new Date() : null,
          items: { create: [{ listingId: l.id, cropId: l.cropId, quantity: qty, pricePerUnit: unitPrice, total: subtotal, unit: l.unit }] },
          timeline: { create: [
            { status: 'CONFIRMED', note: 'Seeded demo order' },
            { status: i === 0 ? 'DELIVERED' : 'IN_TRANSIT', note: 'Seeded fulfilment state' },
          ] },
        },
      });
      const payment = await prisma.payment.create({
        data: {
          orderId: order.id, farmerId: l.farmerId, amount: total, method: 'UPI',
          status: 'PAID', transactionId: `TXN-SEED-${stamp()}`, paidAt: new Date(),
        },
      });
      await prisma.escrowTransaction.create({
        data: {
          orderId: order.id, paymentId: payment.id, amount: total, status: 'RELEASED',
          paymentProvider: 'RAZORPAY_MOCK', paymentReference: `TXN-SEED-${stamp()}`,
          heldAt: new Date(Date.now() - 86400000), deliveryVerifiedAt: new Date(),
          releasedAt: new Date(), buyerConfirmed: true, farmerConfirmed: true,
        },
      });
      const p = coords(l.location); const d = coords(buyer.location);
      await prisma.shipment.create({
        data: {
          shipmentCode: `SHP-SEED-${stamp()}-${i}`, orderId: order.id, status: i === 0 ? 'DELIVERED' : 'IN_TRANSIT',
          cropName: l.cropName, loadKg: qty, pickupName: l.location, pickupLat: p[0], pickupLng: p[1],
          dropName: buyer.location, dropLat: d[0], dropLng: d[1],
          distanceKm: roadKm(p, d), etaMinutes: Math.round((roadKm(p, d) / 40) * 60) + 35,
          scheduledFor: new Date(), trackingMode: 'SIMULATED',
        },
      });
      ordersAdded++;
    }
  }

  let reqsAdded = 0;
  if (reqCount < 2) {
    for (let i = 0; i < 2; i++) {
      const l = listings[i % listings.length];
      const req = await prisma.requirement.create({
        data: {
          requirementCode: `RFQ-SEED-${stamp()}-${i}`, buyerId: buyer.id,
          cropName: l.cropName, quantity: 500 + i * 250, unit: 'kg', qualityRequired: l.qualityGrade ?? 'A',
          minPrice: Math.round(Number(l.expectedPrice) * 0.9), maxPrice: Math.round(Number(l.expectedPrice) * 1.1),
          deliveryLocation: buyer.location, deliveryDistrict: buyer.district, deliveryWindow: '09:00-18:00',
          deadline: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          packaging: '10kg crates', status: 'PROPOSALS_AVAILABLE', isOpen: true,
        },
      });
      const proposal = await prisma.procurementProposal.create({
        data: {
          proposalCode: `PRP-SEED-${stamp()}-${i}`, requirementId: req.id, kind: 'SINGLE_SUPPLIER',
          status: 'PROPOSED', totalQuantity: req.quantity, totalValue: req.quantity * Number(l.expectedPrice),
          supplierCount: 1, coveragePct: 100, notes: 'Seeded demo proposal',
          allocations: { create: [{
            supplierType: 'FARMER', supplierId: l.farmerId, supplierName: l.farmerId,
            listingId: l.id, cropName: l.cropName, quantity: req.quantity,
            pricePerUnit: Number(l.expectedPrice), lineTotal: req.quantity * Number(l.expectedPrice),
            qualityGrade: l.qualityGrade ?? 'A', pickupLocation: l.location, matchScore: 88,
          }] },
        },
      });
      void proposal;
      reqsAdded++;
    }
  }
  return { orders: ordersAdded, requirements: reqsAdded };
}

async function seedFpo(fpoUser) {
  const memberIds = [...new Set((await prisma.produceListing.findMany({
    where: { fpoId: fpoUser.id }, select: { farmerId: true },
  })).map((r) => r.farmerId))];
  if (!memberIds.length) return { batches: 0 };
  const existing = await prisma.traceabilityBatch.count({ where: { farmerId: { in: memberIds } } });
  if (existing >= 2) return { batches: 0 };
  let added = 0;
  for (let i = 0; i < 2; i++) {
    const listing = await prisma.produceListing.findFirst({ where: { fpoId: fpoUser.id, farmerId: memberIds[i % memberIds.length] } });
    if (!listing) continue;
    const batch = await prisma.traceabilityBatch.create({
      data: {
        batchCode: `FPO-SEED-${stamp()}-${i}`, cropId: listing.cropId, farmerId: listing.farmerId,
        quantity: Number(listing.quantity), unit: listing.unit, origin: listing.location,
        harvestDate: new Date().toISOString().slice(0, 10), qualityGrade: listing.qualityGrade, verified: true,
        events: { create: [
          { eventType: 'HARVESTED', description: 'Harvested for FPO aggregation', location: listing.location },
          { eventType: 'AGGREGATED', description: `Pooled into ${fpoUser.name}`, location: listing.location },
        ] },
      },
    });
    void batch; added++;
  }
  return { batches: added };
}

/**
 * A handful of secondary FARMER logins existed only as User + FarmerProfile
 * rows: no listings, no quality scans, no traceability batches, so their
 * "My Produce", "Quality Verify" and "Traceability" screens were empty even
 * though the endpoints worked. Seed a small, deterministic real dataset for
 * each of them (same shape as the canonical seed). Idempotent: only fills
 * accounts that are actually missing rows.
 */
const PRICES = { Tomato: 2850, Onion: 2250, Wheat: 2450, Grapes: 6800, Potato: 1850 };

async function seedFarmer(farmer) {
  const [listingCount, scanCount, batchCount, farmCount] = await Promise.all([
    prisma.produceListing.count({ where: { farmerId: farmer.id } }),
    prisma.qualityScan.count({ where: { farmerId: farmer.id } }),
    prisma.traceabilityBatch.count({ where: { farmerId: farmer.id } }),
    prisma.farm.count({ where: { farmerId: farmer.id } }),
  ]);
  if (listingCount >= 2 && scanCount >= 1 && batchCount >= 1 && farmCount >= 1) {
    return { listings: 0, scans: 0, batches: 0, farms: 0 };
  }
  const crops = await prisma.crop.findMany({
    where: { name: { in: Object.keys(PRICES) } }, take: 5,
  });
  if (!crops.length) return { listings: 0, scans: 0, batches: 0 };
  const location = [farmer.village, farmer.district, farmer.state].filter(Boolean).join(', ') || 'Nashik, Maharashtra';
  const added = { listings: 0, scans: 0, batches: 0, farms: 0 };

  if (farmCount < 1) {
    await prisma.farm.create({
      data: {
        farmerId: farmer.id, name: `${farmer.village || 'Primary'} Farm`,
        location, totalArea: 5.5, soilType: 'Loamy', irrigationType: 'Drip',
        plots: { create: [
          { name: 'Plot A', area: 3, cropId: crops[0].id, expectedYield: 45, healthStatus: 'HEALTHY' },
          { name: 'Plot B', area: 2.5, cropId: crops[1]?.id ?? crops[0].id, expectedYield: 30, healthStatus: 'EXCELLENT' },
        ] },
      },
    });
    added.farms++;
  }

  for (let i = 0; i < 2 && listingCount + added.listings < 2; i++) {
    const crop = crops[i % crops.length];
    const quantity = 150 + i * 50;
    const listing = await prisma.produceListing.create({
      data: {
        farmerId: farmer.id, cropId: crop.id, cropName: crop.name,
        quantity, availableQuantity: quantity, unit: 'qtl',
        expectedPrice: PRICES[crop.name], minimumOrderQuantity: 10,
        qualityGrade: i === 0 ? 'A' : 'B+', status: 'ACTIVE',
        location, harvestDate: new Date().toISOString().slice(0, 10),
        description: `${crop.name} from ${location}`, images: '[]',
      },
    });
    added.listings++;

    if (scanCount + added.scans < 1) {
      const score = 82 + i * 4;
      const scan = await prisma.qualityScan.create({
        data: {
          farmerId: farmer.id, listingId: listing.id, cropId: crop.id,
          imageUrl: '', status: 'COMPLETED', overallScore: score,
          grade: 'A', confidence: 0.88, detectionMode: 'SEEDED_BASELINE',
          modelVersion: 'seed-baseline-v1',
        },
      });
      await prisma.qualityResult.create({
        data: {
          scanId: scan.id, appearance: score, color: score - 3, size: score + 2,
          damage: 100 - score, freshness: score + 1, issues: '[]',
          recommendation: 'Store in a cool, dry place and grade before dispatch.',
        },
      });
      await prisma.qualityCertificate.create({
        data: {
          scanId: scan.id,
          certificateNumber: `KNX-QC-SEED-${stamp()}-${added.scans}`,
          verificationHash: `SEED-HASH-${stamp()}-${farmer.id.slice(-6)}-${added.scans}`,
          status: 'VALID',
        },
      });
      added.scans++;
    }

    if (batchCount + added.batches < 1) {
      await prisma.traceabilityBatch.create({
        data: {
          batchCode: `FARM-SEED-${stamp()}-${farmer.id.slice(-4)}`,
          cropId: crop.id, farmerId: farmer.id, quantity, unit: 'qtl',
          origin: location, harvestDate: new Date().toISOString().slice(0, 10),
          qualityGrade: 'A', verified: true,
          events: { create: [
            { eventType: 'HARVESTED', description: `${crop.name} harvested`, location },
            { eventType: 'QUALITY_CHECK', description: 'Graded and packed', location },
          ] },
        },
      });
      added.batches++;
    }
  }
  return added;
}

const buyers = await prisma.buyer.findMany();
let buyerOrders = 0, buyerReqs = 0;
for (const b of buyers) {
  const r = await seedBuyer(b);
  buyerOrders += r.orders; buyerReqs += r.requirements;
}
const fpoUsers = await prisma.user.findMany({ where: { role: 'FPO' } });
let fpoBatches = 0;
for (const u of fpoUsers) fpoBatches += (await seedFpo(u)).batches;

const farmers = await prisma.farmerProfile.findMany();
let farmerListings = 0, farmerScans = 0, farmerTraceBatches = 0, farmerFarms = 0;
for (const f of farmers) {
  const r = await seedFarmer(f);
  farmerListings += r.listings; farmerScans += r.scans;
  farmerTraceBatches += r.batches; farmerFarms += r.farms;
}

console.log(JSON.stringify({
  buyerOrdersAdded: buyerOrders, buyerRequirementsAdded: buyerReqs,
  fpoBatchesAdded: fpoBatches,
  farmerListingsAdded: farmerListings, farmerQualityScansAdded: farmerScans,
  farmerTraceBatchesAdded: farmerTraceBatches, farmerFarmsAdded: farmerFarms,
}, null, 2));
await prisma.$disconnect();
