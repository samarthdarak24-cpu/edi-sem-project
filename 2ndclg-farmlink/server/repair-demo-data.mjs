// One-off repair for seeded demo data.
//   - recomputes shipment distance/ETA where the seed stored 0 km
//   - creates a persisted route + pickup/delivery stops for shipments with none
//   - adds a prior mandi observation per crop/market so change + demand are derived
//     from stored prices instead of rendering "--" / MEDIUM for every row
// Safe to re-run: it skips rows that already have the required data.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const R = 6371;
const roadKm = (a, b) => {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2
    + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.max(1, 2 * R * Math.asin(Math.sqrt(s)) * 1.28);
};

async function repairShipments() {
  const shipments = await prisma.shipment.findMany({ include: { vehicle: true } });
  let distanceFixed = 0;
  let routesCreated = 0;
  let stopsCreated = 0;

  for (const s of shipments) {
    const km = Math.round(roadKm(
      { lat: s.pickupLat, lng: s.pickupLng },
      { lat: s.dropLat, lng: s.dropLng },
    ) * 10) / 10;
    const speed = s.vehicle?.refrigerated ? 38 : s.vehicle?.type === 'PICKUP' ? 45 : 40;
    const eta = Math.round((km / speed) * 60) + 35;
    if (!s.distanceKm || s.distanceKm <= 0 || !s.etaMinutes) {
      await prisma.shipment.update({ where: { id: s.id }, data: { distanceKm: km, etaMinutes: eta } });
      distanceFixed++;
    }

    const existingStops = await prisma.routeStop.count({ where: { shipmentId: s.id } });
    if (!existingStops) {
      const route = await prisma.route.create({
        data: {
          routeCode: `RT-REPAIR-${s.shipmentCode}-${Date.now().toString(36).toUpperCase()}`,
          vehicleId: s.vehicleId,
          totalDistanceKm: km,
          totalDurationMin: eta,
          totalLoadKg: s.loadKg,
          fuelCostInr: Math.round((km / 5) * 92),
          naiveDistanceKm: km,
          savingsPct: 0,
          algorithm: 'CAPACITY_AWARE_NN_2OPT_V1',
          status: 'PLANNED',
        },
      });
      await prisma.routeStop.createMany({
        data: [
          {
            routeId: route.id, shipmentId: s.id, sequence: 1, stopType: 'PICKUP',
            name: s.pickupName, lat: s.pickupLat, lng: s.pickupLng,
            loadDeltaKg: s.loadKg, legDistanceKm: 1, etaMinutes: 35, status: 'DONE',
          },
          {
            routeId: route.id, shipmentId: s.id, sequence: 2, stopType: 'DELIVERY',
            name: s.dropName, lat: s.dropLat, lng: s.dropLng,
            loadDeltaKg: -s.loadKg, legDistanceKm: km, etaMinutes: eta, status: 'PENDING',
          },
        ],
      });
      routesCreated++;
      stopsCreated += 2;
    }
  }
  return { distanceFixed, routesCreated, stopsCreated };
}

async function repairOrderStatuses() {
  // Give the demo dataset at least one order in every state the farmer order
  // tracker can display. Only CONFIRMED orders are re-labelled, so no existing
  // terminal / delivered state is disturbed.
  const targets = [
    ['KNX-427223', 'CONFIRMED'],
    ['KNX-ALLOC-227180', 'PREPARING'],
    ['KNX-ALLOC-877870', 'READY_FOR_DISPATCH'],
    ['KNX-ALLOC-107030', 'SHIPPED'],
    ['KNX-ALLOC-894100', 'IN_TRANSIT'],
    ['KNX-OFR-734916', 'CANCELLED'],
  ];
  let changed = 0;
  for (const [orderNumber, status] of targets) {
    const order = await prisma.order.findFirst({ where: { orderNumber, status: 'CONFIRMED' } });
    if (!order) continue;
    await prisma.order.update({ where: { id: order.id }, data: { status } });
    await prisma.orderTimeline.create({
      data: { orderId: order.id, status, note: `Demo status seeded for ${status} flow.` },
    });
    changed++;
  }
  return changed;
}

async function repairMandiHistory() {
  const rows = await prisma.marketPrice.findMany({ orderBy: { id: 'asc' } });
  // Deterministic day-on-day movement so Trending Up / High Demand filters
  // have real stored rows to select, while keeping prices close to the seed.
  const deltas = [4, -3, 1, 6, -2, 0, 8, -5, 2, 3, -1, 7, -4, 5, 0];
  let created = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    // Only seed a prior observation for the newest row in each crop/market
    // group. Otherwise every newly created history row seeds another one on
    // the next run and the series grows without bound.
    const newer = await prisma.marketPrice.findFirst({
      where: { cropId: row.cropId, marketId: row.marketId, date: { gt: row.date } },
    });
    if (newer) continue;
    const prior = await prisma.marketPrice.findFirst({
      where: { cropId: row.cropId, marketId: row.marketId, date: { lt: row.date } },
    });
    if (prior) continue;
    const delta = deltas[i % deltas.length];
    const prevModal = Math.max(1, Math.round(row.modalPrice / (1 + delta / 100)));
    const ratioMin = row.modalPrice > 0 ? row.minPrice / row.modalPrice : 0.95;
    const ratioMax = row.modalPrice > 0 ? row.maxPrice / row.modalPrice : 1.05;
    const date = new Date(row.date.getTime() - 7 * 86_400_000);
    await prisma.marketPrice.create({
      data: {
        cropId: row.cropId,
        marketId: row.marketId,
        date,
        modalPrice: prevModal,
        minPrice: Math.round(prevModal * ratioMin),
        maxPrice: Math.round(prevModal * ratioMax),
        unit: row.unit,
      },
    });
    created++;
  }
  return created;
}

const shipments = await repairShipments();
const statuses = await repairOrderStatuses();
const history = await repairMandiHistory();
console.log(JSON.stringify({ shipments, orderStatusesChanged: statuses, mandiHistoryRowsAdded: history }, null, 2));
await prisma.$disconnect();
