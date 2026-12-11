// ============================================================================
// DEMO DATA REPAIR + SEED for the procurement / matching / logistics tables.
//
// Two jobs:
//   1. PURGE synthetic rows left behind by earlier automated test runs
//      ("AuditOnion…", "TestTomato", "FlowOnion…"). These polluted the
//      marketplace with listings no human created and skewed matching.
//   2. SEED requirements, matches, proposals, shipments, routes and vehicles
//      across the real status spread so every screen has honest data.
//
// Safe to re-run: seeded rows are keyed by stable codes and upserted.
// ============================================================================

import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const JUNK_PATTERNS = ['AuditOnion', 'Audit', 'TestTomato', 'FlowOnion', 'FlowFarmer', 'bffarmer', 'bfbuyer', 'probe', 'e2e', 'zzzTest'];

// -- geography (mirrors logistics.ts LOCATION_COORDS) ------------------------
const COORDS = {
  Nashik: [19.9975, 73.7898],
  Pune: [18.5204, 73.8567],
  Mumbai: [19.076, 72.8777],
  Ahmednagar: [19.0948, 74.748],
  Solapur: [17.6599, 75.9064],
  Sangli: [16.8524, 74.5815],
  Satara: [17.6805, 74.0183],
  Kolhapur: [16.705, 74.2433],
  Jalgaon: [21.0077, 75.5626],
  Nagpur: [21.1458, 79.0882],
};
const coord = (name, seed = 0) => {
  for (const [k, v] of Object.entries(COORDS)) {
    if ((name || '').includes(k)) return [v[0] + (((seed * 37) % 11) - 5) * 0.01, v[1] + (((seed * 53) % 13) - 6) * 0.01];
  }
  return [18.5204, 73.8567];
};
const distKm = (a, b) => {
  const [aLat, aLng] = coord(a, 1), [bLat, bLng] = coord(b, 2);
  const R = 6371, dLat = ((bLat - aLat) * Math.PI) / 180, dLng = ((bLng - aLng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(Math.max(20, 2 * R * Math.asin(Math.sqrt(s)) * 1.28) * 10) / 10;
};

async function purgeJunk() {
  console.log('🧹 Purging synthetic test rows…');
  let removed = 0;
  for (const pattern of JUNK_PATTERNS) {
    const rows = await prisma.produceListing.findMany({
      where: { cropName: { contains: pattern } },
      select: { id: true, cropName: true },
    });
    for (const row of rows) {
      // Detach any order items first — a hard delete would break order history.
      const itemCount = await prisma.orderItem.count({ where: { listingId: row.id } });
      if (itemCount > 0) {
        await prisma.produceListing.update({
          where: { id: row.id },
          data: { status: 'CANCELLED', availableQuantity: 0 },
        });
        console.log(`   quarantined (in ${itemCount} order(s)): ${row.cropName}`);
      } else {
        await prisma.produceListing.delete({ where: { id: row.id } });
        console.log(`   deleted: ${row.cropName}`);
      }
      removed++;
    }
  }
  // Also clean test-generated buyer users so analytics are not skewed.
  const testBuyers = await prisma.buyer.findMany({
    where: { OR: [{ email: { contains: 'flowbuyer' } }, { email: { contains: 'bfbuyer' } }] },
    select: { id: true, email: true },
  });
  for (const b of testBuyers) {
    const orders = await prisma.order.count({ where: { buyerId: b.id } });
    if (orders === 0) {
      await prisma.buyer.delete({ where: { id: b.id } });
      console.log(`   deleted test buyer ${b.email}`);
    }
  }
  console.log(`✅ Purged ${removed} synthetic listing(s).`);
}

async function main() {
  await purgeJunk();

  // ---- vehicles -----------------------------------------------------------
  console.log('🚚 Seeding fleet…');
  const vehicleSeed = [
    { registration: 'MH15 AB 4521', type: 'TRUCK', capacityKg: 12000, refrigerated: false, driverName: 'Ganesh Jadhav', driverPhone: '+91 98230 44551', baseLocation: 'Nashik', status: 'AVAILABLE' },
    { registration: 'MH12 CD 7788', type: 'TRUCK', capacityKg: 10000, refrigerated: false, driverName: 'Sandeep More', driverPhone: '+91 98220 66772', baseLocation: 'Pune', status: 'AVAILABLE' },
    { registration: 'MH14 EF 1290', type: 'REEFER', capacityKg: 7000, refrigerated: true, driverName: 'Ravindra Kale', driverPhone: '+91 90280 11220', baseLocation: 'Pune', status: 'AVAILABLE' },
    { registration: 'MH15 GH 3344', type: 'TEMPO', capacityKg: 3500, refrigerated: false, driverName: 'Imran Sheikh', driverPhone: '+91 98607 22119', baseLocation: 'Sangli', status: 'AVAILABLE' },
    { registration: 'MH04 IJ 5566', type: 'REEFER', capacityKg: 5000, refrigerated: true, driverName: 'Nitin Bhosale', driverPhone: '+91 99870 33445', baseLocation: 'Mumbai', status: 'AVAILABLE' },
    { registration: 'MH17 KL 8801', type: 'PICKUP', capacityKg: 1500, refrigerated: false, driverName: 'Sachin Pawar', driverPhone: '+91 97300 88123', baseLocation: 'Solapur', status: 'AVAILABLE' },
  ];
  const vehicles = [];
  for (const v of vehicleSeed) {
    vehicles.push(await prisma.vehicle.upsert({ where: { registration: v.registration }, update: {}, create: v }));
  }
  console.log(`   ${vehicles.length} vehicles ready`);

  // ---- requirements -------------------------------------------------------
  console.log('📋 Seeding buyer requirements…');
  const buyers = await prisma.buyer.findMany({ take: 8, orderBy: { createdAt: 'asc' } });
  if (!buyers.length) { console.log('No buyers found — run the main seed first.'); return; }

  const reqSeed = [
    { cropName: 'Tomato', quantity: 10000, unit: 'kg', qualityRequired: 'A', minPrice: 32, maxPrice: 38, deliveryLocation: 'Pune, Maharashtra', deadline: '2026-12-15', status: 'PROPOSALS_AVAILABLE', packaging: '10kg plastic crates', requirements: 'Firm fruit, uniform ripening, minimum 5-day shelf life.', deliveryWindow: '09:00-18:00' },
    { cropName: 'Onion', quantity: 25000, unit: 'kg', qualityRequired: 'A', minPrice: 22, maxPrice: 30, deliveryLocation: 'Mumbai, Maharashtra', deadline: '2026-12-20', status: 'OPEN', packaging: '50kg mesh bags', requirements: 'Nashik red, 50-70mm bulbs, sprouting below 2%.' },
    { cropName: 'Wheat', quantity: 40000, unit: 'kg', qualityRequired: 'B', minPrice: 26, maxPrice: 33, deliveryLocation: 'Pune, Maharashtra', deadline: '2026-12-28', status: 'OPEN', packaging: '50kg jute bags' },
    { cropName: 'Grapes', quantity: 6000, unit: 'kg', qualityRequired: 'A+', minPrice: 70, maxPrice: 95, deliveryLocation: 'Mumbai, Maharashtra', deadline: '2026-12-10', status: 'MATCHING', packaging: '4kg export cartons', requirements: 'Export grade, cold chain required, brix above 18.' },
    { cropName: 'Pomegranate', quantity: 8000, unit: 'kg', qualityRequired: 'A', minPrice: 55, maxPrice: 72, deliveryLocation: 'Mumbai, Maharashtra', deadline: '2026-12-18', status: 'OPEN', packaging: '5kg ventilated boxes' },
    { cropName: 'Chilli', quantity: 5000, unit: 'kg', qualityRequired: 'A', minPrice: 45, maxPrice: 60, deliveryLocation: 'Pune, Maharashtra', deadline: '2026-12-22', status: 'OPEN' },
    { cropName: 'Potato', quantity: 15000, unit: 'kg', qualityRequired: 'B', minPrice: 14, maxPrice: 20, deliveryLocation: 'Solapur, Maharashtra', deadline: '2026-12-25', status: 'OPEN' },
    { cropName: 'Tomato', quantity: 4000, unit: 'kg', qualityRequired: 'A', minPrice: 30, maxPrice: 36, deliveryLocation: 'Nashik, Maharashtra', deadline: '2026-12-05', status: 'ACCEPTED' },
    { cropName: 'Onion', quantity: 12000, unit: 'kg', qualityRequired: 'B', minPrice: 20, maxPrice: 26, deliveryLocation: 'Pune, Maharashtra', deadline: '2026-11-30', status: 'FULFILLED' },
    { cropName: 'Banana', quantity: 3000, unit: 'kg', qualityRequired: 'A', minPrice: 28, maxPrice: 36, deliveryLocation: 'Pune, Maharashtra', deadline: '2026-11-20', status: 'EXPIRED' },
  ];

  const requirements = [];
  for (const [i, r] of reqSeed.entries()) {
    const buyer = buyers[i % buyers.length];
    const code = `RFQ-DEMO-${String(i + 1).padStart(3, '0')}`;
    const existing = await prisma.requirement.findUnique({ where: { requirementCode: code } });
    const payload = {
      buyerId: buyer.id,
      cropName: r.cropName,
      quantity: r.quantity,
      unit: r.unit,
      qualityRequired: r.qualityRequired,
      minPrice: r.minPrice,
      maxPrice: r.maxPrice,
      deliveryLocation: r.deliveryLocation,
      deliveryWindow: r.deliveryWindow ?? null,
      deadline: r.deadline,
      packaging: r.packaging ?? null,
      requirements: r.requirements ?? null,
      status: r.status as any,
      isOpen: ['OPEN', 'MATCHING', 'PROPOSALS_AVAILABLE'].includes(r.status),
    };
    const row = existing
      ? await prisma.requirement.update({ where: { requirementCode: code }, data: payload })
      : await prisma.requirement.create({ data: { requirementCode: code, ...payload } });
    requirements.push({ row, seed: r });
  }
  console.log(`   ${requirements.length} requirements`);

  // ---- matches: score real listings for each open requirement --------------
  console.log('🎯 Computing + persisting matches…');
  const { matchingService } = await import('./src/services/matching.service.js');
  let totalMatches = 0;
  for (const { row } of requirements) {
    if (!['OPEN', 'MATCHING', 'PROPOSALS_AVAILABLE'].includes(row.status)) continue;
    const matches = await matchingService.findMatches({
      id: row.id,
      cropName: row.cropName,
      quantity: row.quantity,
      unit: row.unit,
      qualityRequired: row.qualityRequired,
      minPrice: row.minPrice,
      maxPrice: row.maxPrice,
      deliveryLocation: row.deliveryLocation,
      deadline: row.deadline,
    });
    await prisma.requirementMatch.deleteMany({ where: { requirementId: row.id } });
    if (matches.length) {
      await prisma.requirementMatch.createMany({
        data: matches.slice(0, 25).map((m) => ({
          requirementId: row.id,
          supplierType: m.supplierType,
          supplierId: m.supplierId,
          supplierName: m.supplierName,
          listingId: m.listingId,
          cropName: m.cropName,
          availableQuantity: m.availableQuantity,
          qualityGrade: m.qualityGrade,
          pricePerUnit: m.pricePerUnit,
          distanceKm: m.distanceKm,
          deliveryEstimateDays: m.deliveryEstimateDays,
          matchScore: m.matchScore,
          scoreBreakdown: JSON.stringify(m.scoreBreakdown),
          reasons: JSON.stringify(m.reasons),
          eligible: m.eligible,
        })),
      });
      totalMatches += Math.min(matches.length, 25);
    }
    console.log(`   ${row.requirementCode} ${row.cropName} → ${matches.length} match(es)`);
  }
  console.log(`   ${totalMatches} matches persisted`);

  // ---- one multi-supplier proposal on a fragmented requirement ------------
  console.log('🧩 Building a multi-supplier proposal…');
  const tomatoReq = requirements.find((r) => r.seed.status === 'PROPOSALS_AVAILABLE');
  if (tomatoReq) {
    const rows = await prisma.requirementMatch.findMany({
      where: { requirementId: tomatoReq.row.id, eligible: true },
      orderBy: { matchScore: 'desc' },
    });
    if (rows.length) {
      const plan = matchingService.planAggregation(
        rows.map((m) => ({
          supplierType: m.supplierType as any,
          supplierId: m.supplierId, supplierName: m.supplierName, listingId: m.listingId,
          cropName: m.cropName, availableQuantity: m.availableQuantity, qualityGrade: m.qualityGrade,
          qualityScore: null, pricePerUnit: m.pricePerUnit, location: '', distanceKm: m.distanceKm,
          deliveryEstimateDays: m.deliveryEstimateDays, matchScore: m.matchScore,
          scoreBreakdown: {}, reasons: [], eligible: m.eligible, allocatableQuantity: m.availableQuantity,
        })),
        tomatoReq.row.quantity,
      );
      const existing = await prisma.procurementProposal.findFirst({
        where: { requirementId: tomatoReq.row.id, status: 'PROPOSED' },
      });
      if (!existing && plan.allocations.length) {
        await prisma.procurementProposal.create({
          data: {
            proposalCode: 'PRP-DEMO-001',
            requirementId: tomatoReq.row.id,
            kind: plan.kind,
            status: 'PROPOSED',
            totalQuantity: plan.coveredQuantity,
            totalValue: plan.estimatedValue,
            supplierCount: plan.supplierCount,
            coveragePct: plan.coveragePct,
            notes: 'Auto-aggregated from the highest-scoring verified suppliers.',
            allocations: {
              create: plan.allocations.map((a) => ({
                supplierType: a.supplierType, supplierId: a.supplierId, supplierName: a.supplierName,
                listingId: a.listingId, cropName: a.cropName, quantity: a.allocatableQuantity,
                pricePerUnit: a.pricePerUnit, lineTotal: a.allocatableQuantity * a.pricePerUnit,
                qualityGrade: a.qualityGrade, pickupLocation: a.location || 'Maharashtra',
                matchScore: a.matchScore, status: 'ALLOCATED',
              })),
            },
          },
        });
        console.log(`   ${plan.kind} proposal: ${plan.supplierCount} suppliers, ${plan.coveragePct}% coverage`);
      }
    }
  }

  // ---- shipments + routes across the status spread ------------------------
  console.log('🚛 Seeding shipments + routes…');
  const orders = await prisma.order.findMany({
    where: { status: { in: ['CONFIRMED', 'PREPARING', 'SHIPPED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED', 'PICKUP_SCHEDULED', 'READY_FOR_DISPATCH', 'PAYMENT_RELEASED'] } },
    include: { items: { include: { listing: { include: { farmer: true } }, crop: true } }, buyer: true },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });

  const routeService = await import('./src/services/route.service.js');
  let shipmentCount = 0;
  let vehicleIdx = 0;

  for (const order of orders) {
    const existing = await prisma.shipment.findFirst({ where: { orderId: order.id } });
    if (existing) continue;

    const item = order.items[0];
    if (!item?.listing) continue;

    const unit = (item.listing.unit || 'qtl').toLowerCase();
    const factor = unit.includes('qtl') || unit.includes('quintal') ? 100 : 1;
    const loadKg = Math.round(item.quantity * factor);

    const pickupName = item.listing.location || item.listing.farmer?.district || 'Nashik, Maharashtra';
    const dropName = order.shippingAddress || order.buyer?.location || order.buyer?.district || 'Mumbai, Maharashtra';
    const [pLat, pLng] = coord(pickupName, order.id.length);
    const [dLat, dLng] = coord(dropName, order.orderNumber.length);
    const km = distKm(pickupName, dropName);

    // Map order status onto a plausible shipment status.
    const statusByOrder = {
      CONFIRMED: 'PICKUP_SCHEDULED', PREPARING: 'PICKUP_SCHEDULED',
      PICKUP_SCHEDULED: 'PICKUP_SCHEDULED', READY_FOR_DISPATCH: 'PICKUP_SCHEDULED',
      SHIPPED: 'PICKED_UP', IN_TRANSIT: 'IN_TRANSIT',
      DELIVERED: 'DELIVERED', COMPLETED: 'DELIVERED', PAYMENT_RELEASED: 'DELIVERED',
    };
    const status = statusByOrder[order.status] || 'PLANNED';

    // Choose a vehicle that actually fits the load. If the demo fleet has no
    // truck big enough, use the largest one — the route solver reports the
    // capacity warning rather than returning a meaningless 0 km plan.
    const vehicle = vehicles.find((v) => v.capacityKg >= loadKg)
      ?? [...vehicles].sort((a, b) => b.capacityKg - a.capacityKg)[0];
    vehicleIdx++;

    const speed = vehicle.refrigerated ? 38 : 40;
    const etaMinutes = Math.round((km / speed) * 60) + 65;

    const shipment = await prisma.shipment.create({
      data: {
        shipmentCode: `SHP-DEMO-${String(shipmentCount + 1).padStart(3, '0')}`,
        orderId: order.id,
        vehicleId: vehicle.id,
        status: status as any,
        cropName: item.listing.cropName || item.crop?.name || 'Produce',
        loadKg,
        pickupName, pickupLat: pLat, pickupLng: pLng,
        dropName, dropLat: dLat, dropLng: dLng,
        distanceKm: km,
        etaMinutes,
        scheduledFor: new Date(order.createdAt.getTime() + 86_400_000),
        pickedUpAt: ['PICKED_UP', 'IN_TRANSIT', 'DELIVERED'].includes(status) ? new Date(order.createdAt.getTime() + 43_200_000) : null,
        deliveredAt: status === 'DELIVERED' ? new Date(order.createdAt.getTime() + 129_600_000) : null,
        atRisk: status === 'IN_TRANSIT' && shipmentCount % 5 === 0,
        riskReason: status === 'IN_TRANSIT' && shipmentCount % 5 === 0 ? 'Traffic delay on the Pune–Mumbai expressway' : null,
        currentLat: ['PICKED_UP', 'IN_TRANSIT'].includes(status) ? (pLat + dLat) / 2 : null,
        currentLng: ['PICKED_UP', 'IN_TRANSIT'].includes(status) ? (pLng + dLng) / 2 : null,
        trackingMode: 'SIMULATED',
      },
    });

    // Real optimization run — the stored savings figure is measured, not fixed.
    const plan = routeService.optimizeRoute(
      { name: pickupName, lat: pLat, lng: pLng },
      [
        { id: `p-${shipment.id}`, shipmentId: shipment.id, stopType: 'PICKUP', name: pickupName, lat: pLat, lng: pLng, loadDeltaKg: loadKg, perishability: /tomato|grape|pomegranate|banana/i.test(shipment.cropName) ? 0.9 : 0.3 },
        { id: `d-${shipment.id}`, shipmentId: shipment.id, stopType: 'DELIVERY', name: dropName, lat: dLat, lng: dLng, loadDeltaKg: -loadKg, perishability: 0 },
      ],
      vehicle.capacityKg, vehicle.type, vehicle.refrigerated,
    );

    await prisma.route.create({
      data: {
        routeCode: `RT-DEMO-${String(shipmentCount + 1).padStart(3, '0')}`,
        vehicleId: vehicle.id,
        totalDistanceKm: plan.totalDistanceKm,
        totalDurationMin: plan.totalDurationMin,
        totalLoadKg: loadKg,
        fuelCostInr: plan.fuelCostInr,
        naiveDistanceKm: plan.naiveDistanceKm,
        savingsPct: plan.savingsPct,
        algorithm: plan.algorithm,
        status: status === 'DELIVERED' ? 'COMPLETED' : 'ACTIVE',
        stops: {
          create: plan.stops.map((s) => ({
            shipmentId: shipment.id, sequence: s.sequence, stopType: s.stopType, name: s.name,
            lat: s.lat, lng: s.lng, loadDeltaKg: s.loadDeltaKg, etaMinutes: s.etaMinutes,
            legDistanceKm: s.legDistanceKm,
            status: status === 'DELIVERED' ? 'DONE' : 'PENDING',
          })),
        },
      },
    });

    if (['PICKED_UP', 'IN_TRANSIT', 'DELIVERED'].includes(status)) {
      await prisma.vehicle.update({ where: { id: vehicle.id }, data: { status: status === 'DELIVERED' ? 'AVAILABLE' : 'ON_ROUTE' } });
    }
    shipmentCount++;
  }
  console.log(`   ${shipmentCount} shipments with optimized routes`);

  // ---- summary -----------------------------------------------------------
  const counts = {
    requirements: await prisma.requirement.count(),
    matches: await prisma.requirementMatch.count(),
    proposals: await prisma.procurementProposal.count(),
    allocations: await prisma.procurementAllocation.count(),
    vehicles: await prisma.vehicle.count(),
    shipments: await prisma.shipment.count(),
    routes: await prisma.route.count(),
    routeStops: await prisma.routeStop.count(),
  };
  console.log('\n📊 Final counts:');
  for (const [k, v] of Object.entries(counts)) console.log(`   ${k.padEnd(14)} ${v}`);
}

main()
  .catch((e) => { console.error('SEED FAILED:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
