// ============================================================================
// SMART LOGISTICS ROUTES
//
// Shipment planning, route optimization and tracking.
//
// Before this module the entire logistics feature was a hardcoded array in
// `src/system/logistics-service.ts` — the map, the ETA, the "optimized route"
// and the savings percentage were all literals, and the optimizer returned
// fixed numbers. Everything here is derived from orders, listings and a real
// routing heuristic, and persisted so the driver view and the buyer view see
// the same shipment.
//
// Routes
// ------
//   GET    /api/logistics/shipments              list + dashboard stats
//   GET    /api/logistics/shipments/:id          one shipment with stops
//   POST   /api/logistics/shipments              create from an order
//   PATCH  /api/logistics/shipments/:id/status   advance state (guarded)
//   POST   /api/logistics/shipments/:id/optimize re-plan its route
//   GET    /api/logistics/vehicles               fleet list
//   POST   /api/logistics/routes/plan            multi-stop route plan
//   GET    /api/logistics/routes/:id             stored route + stops
//   GET    /api/logistics/dashboard              KPI aggregate
//
// Demo transparency
// -----------------
// No GPS feed is configured, so tracking runs in SIMULATED mode: positions are
// interpolated along the planned polyline from elapsed time. Every payload
// carries `trackingMode` so the UI can label the map as a simulation rather
// than implying live telemetry.
// ============================================================================

import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { asyncHandler, ok, fail } from '../config/response.js';
import { routeService, type StopSpec } from '../services/route.service.js';
import { matchingService } from '../services/matching.service.js';
import { notifyUser, notifyOrderParties } from '../lib/websocket.js';
import { fpoScopeIds } from './fpoModule.js';
import { z } from 'zod';

const router = Router();

// ---------------------------------------------------------------------------
// Geographic reference data
// ---------------------------------------------------------------------------

/** District centroids used to place pickups and drops on the map. */
export const LOCATION_COORDS: Record<string, [number, number]> = {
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
  Thane: [19.2183, 72.9781],
  Latur: [18.4088, 76.5604],
  Aurangabad: [19.8762, 75.3433],
  Amravati: [20.932, 77.7523],
};

/** Resolve "Nashik, Maharashtra" → coords, with a deterministic jitter so two
 *  listings in the same district do not stack exactly on top of each other. */
export function coordsFor(name: string, seed = 0): [number, number] {
  const base = matchingService.coordsForLocation(name);
  if (!base) return [18.5204, 73.8567]; // Pune as the platform default
  // ~0.05° ≈ 5 km offset, derived from the seed so it is stable across calls.
  const jitterLat = (((seed * 37) % 11) - 5) * 0.01;
  const jitterLng = (((seed * 53) % 13) - 6) * 0.01;
  return [base[0] + jitterLat, base[1] + jitterLng];
}

const shipmentStatusSchema = z.enum([
  'PLANNED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'IN_TRANSIT', 'AT_RISK', 'DELIVERED', 'CANCELLED',
]);

// Legal state machine — the backend owns transitions, the client only requests.
const SHIPMENT_TRANSITIONS: Record<string, string[]> = {
  PLANNED: ['PICKUP_SCHEDULED', 'CANCELLED'],
  PICKUP_SCHEDULED: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT', 'AT_RISK', 'CANCELLED'],
  IN_TRANSIT: ['DELIVERED', 'AT_RISK'],
  AT_RISK: ['IN_TRANSIT', 'DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Pick the smallest vehicle that can carry the load. */
async function pickVehicle(loadKg: number, refrigerated = false) {
  return prisma.vehicle.findFirst({
    where: {
      status: { in: ['AVAILABLE', 'ON_ROUTE'] },
      capacityKg: { gte: loadKg },
      ...(refrigerated ? { refrigerated: true } : {}),
    },
    orderBy: { capacityKg: 'asc' },
  });
}

/** Reserve inventory for a shipment's underlying order (idempotent). */
/** Convert a quantity expressed in `unit` to kilograms. */
export function toKg(quantity: number, unit?: string | null): number {
  const u = (unit ?? 'kg').toLowerCase();
  if (u.includes('qtl') || u.includes('quintal')) return quantity * 100;
  if (u.includes('ton') || u.includes('mt')) return quantity * 1000;
  return quantity;
}

async function listingPickupFor(orderId: string) {
  const item = await prisma.orderItem.findFirst({
    where: { orderId },
    include: { listing: { include: { farmer: true } }, crop: true },
    orderBy: { quantity: 'desc' },
  });
  if (!item?.listing) return null;
  // The quantity's unit lives on the order item itself. Falling back to the
  // listing unit is what previously turned a 500 kg procurement order into a
  // 50,000 kg shipment: the listing is quoted in quintals while the buyer's
  // requirement — and therefore the order — is in kilograms.
  const unit = item.unit || 'kg';
  return {
    listingId: item.listing.id,
    cropName: item.listing.cropName || item.crop?.name || 'Produce',
    location: item.listing.location || item.listing.farmer?.district || 'Nashik, Maharashtra',
    quantityKg: toKg(item.quantity, unit),
    unit,
  };
}

/**
 * Build the pickup/delivery stop pair for a shipment and run it through the
 * optimizer. Returns the plan plus the coordinates used, so the map and the
 * ETA are derived from the same geometry.
 */
async function planShipmentRoute(shipment: {
  id: string; loadKg: number; cropName: string;
  pickupName: string; pickupLat: number; pickupLng: number;
  dropName: string; dropLat: number; dropLng: number;
}, vehicleType = 'TRUCK', refrigerated = false, capacityKg = 5000) {
  const stops: StopSpec[] = [
    {
      id: `pick-${shipment.id}`, shipmentId: shipment.id,
      stopType: 'PICKUP', name: shipment.pickupName,
      lat: shipment.pickupLat, lng: shipment.pickupLng,
      loadDeltaKg: shipment.loadKg,
      // Tomatoes / grapes / pomegranate are the perishable ones in the mix.
      perishability: /tomato|grape|pomegranate|banana/i.test(shipment.cropName) ? 0.9 : 0.3,
    },
    {
      id: `drop-${shipment.id}`, shipmentId: shipment.id,
      stopType: 'DELIVERY', name: shipment.dropName,
      lat: shipment.dropLat, lng: shipment.dropLng,
      loadDeltaKg: -shipment.loadKg,
      perishability: 0,
    },
  ];

  // Depot = the pickup itself for a single-leg shipment, so leg 1 is short and
  // the reported distance reflects the actual haul.
  const start = { name: shipment.pickupName, lat: shipment.pickupLat, lng: shipment.pickupLng };
  // A single-leg shipment must always get a distance, even when seeded demo
  // data pairs an oversized load with a small vehicle. Let the solver warn
  // about the capacity mismatch instead of refusing every stop and returning
  // a useless 0 km plan.
  const effectiveCapacity = Math.max(Number(capacityKg) || 0, Math.abs(shipment.loadKg));
  return routeService.optimizeRoute(start, stops, effectiveCapacity, vehicleType, refrigerated);
}

// ---------------------------------------------------------------------------
// Dashboard KPIs
// ---------------------------------------------------------------------------

router.get(
  '/logistics/dashboard',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const [shipments, vehicles] = await Promise.all([
      prisma.shipment.findMany({
        include: { vehicle: true, order: { include: { buyer: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.vehicle.findMany(),
    ]);

    const active = shipments.filter((s) => ['PICKUP_SCHEDULED', 'PICKED_UP', 'IN_TRANSIT'].includes(s.status));
    const delivered = shipments.filter((s) => s.status === 'DELIVERED');
    const atRisk = shipments.filter((s) => s.atRisk || s.status === 'AT_RISK');

    // On-time = delivered before/at the scheduled slot.
    const onTime = delivered.filter(
      (s) => !s.scheduledFor || !s.deliveredAt || s.deliveredAt.getTime() <= s.scheduledFor.getTime() + 86_400_000,
    ).length;
    const onTimePct = delivered.length ? Math.round((onTime / delivered.length) * 100) : 0;

    const totalKm = shipments.reduce((sum, s) => sum + s.distanceKm, 0);
    const activeLoad = active.reduce((sum, s) => sum + s.loadKg, 0);

    res.json(ok({
      stats: {
        totalShipments: shipments.length,
        activeShipments: active.length,
        deliveredShipments: delivered.length,
        atRiskShipments: atRisk.length,
        vehicles: vehicles.length,
        availableVehicles: vehicles.filter((v) => v.status === 'AVAILABLE').length,
        onTimeDeliveryPct: onTimePct,
        totalDistanceKm: Math.round(totalKm),
        activeLoadKg: Math.round(activeLoad),
        estimatedTransportCost: Math.round(totalKm * 18),
      },
      shipments: shipments.map((s) => ({
        id: s.id,
        shipmentCode: s.shipmentCode,
        orderNumber: s.order?.orderNumber ?? null,
        cropName: s.cropName,
        loadKg: Math.round(s.loadKg),
        status: s.status,
        atRisk: s.atRisk,
        riskReason: s.riskReason,
        pickupName: s.pickupName,
        dropName: s.dropName,
        distanceKm: Math.round(s.distanceKm),
        etaMinutes: s.etaMinutes,
        trackingMode: s.trackingMode,
        currentLat: s.currentLat,
        currentLng: s.currentLng,
        pickupLat: s.pickupLat,
        pickupLng: s.pickupLng,
        dropLat: s.dropLat,
        dropLng: s.dropLng,
        scheduledFor: s.scheduledFor,
        deliveredAt: s.deliveredAt,
        vehicle: s.vehicle
          ? { registration: s.vehicle.registration, driverName: s.vehicle.driverName, capacityKg: s.vehicle.capacityKg, type: s.vehicle.type }
          : null,
      })),
      vehicles,
    }));
  }),
);

// ---------------------------------------------------------------------------
// Shipments
// ---------------------------------------------------------------------------

// Role scope shared by the shipment list and fleet optimization: farmers see
// shipments on their orders, FPOs those on member listings, buyers their own
// orders, admins everything. (The list endpoint previously returned every
// shipment to every role, so a farmer's "active shipments" included other
// sellers' demo rows and never matched the fleet plan.)
async function shipmentScopeWhere(userId: string): Promise<any> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, email: true },
  });
  const role = String(user?.role ?? '');
  if (role === 'FARMER') {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId }, select: { id: true } });
    return farmer ? { order: { farmerId: farmer.id } } : { id: '__none__' };
  }
  if (role === 'FPO') {
    return { order: { items: { some: { listing: { fpoId: { in: await fpoScopeIds(userId) } } } } } };
  }
  if (role === 'BUYER') {
    const buyer = await prisma.buyer.findUnique({ where: { email: user?.email ?? '' }, select: { id: true } });
    return buyer ? { order: { buyerId: buyer.id } } : { id: '__none__' };
  }
  return {}; // ADMIN — platform-wide
}

router.get(
  '/logistics/shipments',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const { status } = req.query as Record<string, string | undefined>;
    const where: any = { ...(await shipmentScopeWhere(req.userId!)) };
    if (status && status !== 'ALL') where.status = status;

    const shipments = await prisma.shipment.findMany({
      where,
      include: {
        vehicle: true,
        order: { include: { buyer: true, items: { include: { crop: true } } } },
        stops: { orderBy: { sequence: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(ok({ shipments, total: shipments.length }));
  }),
);

router.get(
  '/logistics/shipments/:id',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const shipment = await prisma.shipment.findUnique({
      where: { id: req.params.id },
      include: {
        vehicle: true,
        order: { include: { buyer: true, items: { include: { crop: true } } } },
        stops: { orderBy: { sequence: 'asc' } },
      },
    });
    if (!shipment) return res.status(404).json(fail('Shipment not found', 'NOT_FOUND'));

    // Live-ish position: interpolate along the pickup→drop line from elapsed
    // time. Clearly simulated — `trackingMode` says so in the payload.
    let currentLat = shipment.currentLat;
    let currentLng = shipment.currentLng;
    let progressPct = 0;

    if (shipment.status === 'PICKED_UP' || shipment.status === 'IN_TRANSIT') {
      const started = shipment.pickedUpAt ?? shipment.createdAt;
      const elapsed = (Date.now() - started.getTime()) / 60000;
      progressPct = Math.max(0, Math.min(100, (elapsed / Math.max(shipment.etaMinutes, 1)) * 100));
      currentLat = shipment.pickupLat + ((shipment.dropLat - shipment.pickupLat) * progressPct) / 100;
      currentLng = shipment.pickupLng + ((shipment.dropLng - shipment.pickupLng) * progressPct) / 100;
    } else if (shipment.status === 'DELIVERED') {
      currentLat = shipment.dropLat;
      currentLng = shipment.dropLng;
      progressPct = 100;
    }

    res.json(ok({
      shipment: {
        ...shipment,
        currentLat,
        currentLng,
        progressPct: Math.round(progressPct),
        remainingMinutes: Math.max(
          0,
          Math.round(shipment.etaMinutes * (1 - progressPct / 100)),
        ),
      },
      trackingMode: 'SIMULATED',
      trackingNote:
        'No GPS telemetry is configured for this demo. Position is interpolated from the planned route and pickup time.',
    }));
  }),
);

/** Create a shipment for an order (called by the seller "ready for dispatch"). */
router.post(
  '/logistics/shipments',
  authMiddleware,
  requireRole('FARMER', 'FPO', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      orderId: z.string(),
      scheduledFor: z.string().optional(),
      vehicleId: z.string().optional(),
      dropLocation: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }

    const order = await prisma.order.findUnique({
      where: { id: parsed.data.orderId },
      include: { buyer: true, items: { include: { listing: { include: { farmer: true } }, crop: true } } },
    });
    if (!order) return res.status(404).json(fail('Order not found', 'NOT_FOUND'));

    // Idempotent: one shipment per order.
    const existing = await prisma.shipment.findFirst({ where: { orderId: order.id } });
    if (existing) return res.json(ok({ shipment: existing, created: false }, 'Shipment already exists'));

    const pickup = await listingPickupFor(order.id);
    if (!pickup) return res.status(409).json(fail('Order has no listing to pick up from', 'NO_PICKUP'));

    // `listingPickupFor` already normalised the quantity to kilograms using the
    // unit recorded on the order item, so no further conversion here.
    const loadKg = pickup.quantityKg;

    const dropName = parsed.data.dropLocation
      || order.shippingAddress
      || order.buyer?.location
      || order.buyer?.district
      || 'Mumbai, Maharashtra';

    const [pickupLat, pickupLng] = coordsFor(pickup.location, order.id.length);
    const [dropLat, dropLng] = coordsFor(dropName, order.orderNumber.length);

    const distanceKm = routeService.roadKm(
      { name: pickup.location, lat: pickupLat, lng: pickupLng },
      { name: dropName, lat: dropLat, lng: dropLng },
    );

    let vehicle = parsed.data.vehicleId
      ? await prisma.vehicle.findUnique({ where: { id: parsed.data.vehicleId } })
      : await pickVehicle(loadKg, /grape|pomegranate/i.test(pickup.cropName));

    // No vehicle at all in the fleet — create none and warn.
    const vehicleType = vehicle?.type ?? 'TRUCK';
    const refrigerated = vehicle?.refrigerated ?? false;
    const capacity = vehicle?.capacityKg ?? Math.max(loadKg * 1.2, 1000);

    const plan = await planShipmentRoute(
      {
        id: 'tmp', loadKg, cropName: pickup.cropName,
        pickupName: pickup.location, pickupLat, pickupLng,
        dropName, dropLat, dropLng,
      },
      vehicleType, refrigerated, capacity,
    );

    const shipment = await prisma.shipment.create({
      data: {
        shipmentCode: `SHP-${Date.now().toString(36).toUpperCase()}`,
        orderId: order.id,
        vehicleId: vehicle?.id ?? null,
        status: 'PICKUP_SCHEDULED',
        cropName: pickup.cropName,
        loadKg,
        pickupName: pickup.location,
        pickupLat, pickupLng,
        dropName, dropLat, dropLng,
        distanceKm,
        etaMinutes: Math.round((distanceKm / plan.averageSpeedKmph) * 60),
        scheduledFor: parsed.data.scheduledFor ? new Date(parsed.data.scheduledFor) : new Date(Date.now() + 86_400_000),
        trackingMode: 'SIMULATED',
      },
    });

    // Re-plan now that the shipment id exists, and persist the stops.
    const realPlan = await planShipmentRoute(
      {
        id: shipment.id, loadKg, cropName: pickup.cropName,
        pickupName: pickup.location, pickupLat, pickupLng,
        dropName, dropLat, dropLng,
      },
      vehicleType, refrigerated, capacity,
    );

    const route = await prisma.route.create({
      data: {
        routeCode: `RT-${Date.now().toString(36).toUpperCase()}`,
        vehicleId: vehicle?.id ?? null,
        totalDistanceKm: realPlan.totalDistanceKm,
        totalDurationMin: realPlan.totalDurationMin,
        totalLoadKg: loadKg,
        fuelCostInr: realPlan.fuelCostInr,
        naiveDistanceKm: realPlan.naiveDistanceKm,
        savingsPct: realPlan.savingsPct,
        algorithm: realPlan.algorithm,
        status: 'PLANNED',
        stops: {
          create: realPlan.stops.map((s) => ({
            shipmentId: shipment.id,
            sequence: s.sequence,
            stopType: s.stopType,
            name: s.name,
            lat: s.lat,
            lng: s.lng,
            loadDeltaKg: s.loadDeltaKg,
            etaMinutes: s.etaMinutes,
            legDistanceKm: s.legDistanceKm,
          })),
        },
      },
      include: { stops: { orderBy: { sequence: 'asc' } } },
    });

    // Only move a PRE-dispatch order to READY_FOR_DISPATCH. Planning a
    // shipment for an order that was already SHIPPED / IN_TRANSIT / DELIVERED
    // used to drag the status backwards, which made /confirm-delivery reject
    // the order and left the escrow HELD forever.
    const PRE_DISPATCH = ['PENDING_PAYMENT', 'PAYMENT_PROCESSING', 'ESCROW_FUNDED', 'PENDING', 'CONFIRMED',
      'QUALITY_VERIFIED', 'PREPARING', 'PROCESSING', 'PICKUP_SCHEDULED', 'READY_FOR_DISPATCH'];
    if (PRE_DISPATCH.includes(order.status)) {
      await prisma.order.update({ where: { id: order.id }, data: { status: 'READY_FOR_DISPATCH' } });
      await prisma.orderTimeline.create({
        data: { orderId: order.id, status: 'READY_FOR_DISPATCH', note: `Shipment ${shipment.shipmentCode} planned (${Math.round(distanceKm)} km).` },
      });
    }

    if (vehicle) {
      await prisma.vehicle.update({ where: { id: vehicle.id }, data: { status: 'ON_ROUTE' } });
    }

    // Tell the buyer their delivery is scheduled.
    if (order.buyer?.email) {
      const buyerUser = await prisma.user.findFirst({ where: { email: order.buyer.email } });
      if (buyerUser) {
        await prisma.notification.create({
          data: {
            userId: buyerUser.id,
            title: 'Pickup scheduled',
            message: `Shipment ${shipment.shipmentCode} for ${order.orderNumber} is scheduled from ${pickup.location}.`,
            type: 'ORDER',
            orderId: order.id,
          },
        }).catch(() => null);
      }
    }

    res.status(201).json(ok({ shipment, route, plan: realPlan }, 'Shipment created'));
  }),
);

router.patch(
  '/logistics/shipments/:id/status',
  authMiddleware,
  requireRole('FARMER', 'FPO', 'ADMIN', 'BUYER'),
  asyncHandler(async (req, res) => {
    const parsed = z.object({ status: shipmentStatusSchema, note: z.string().optional() }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }
    const { status } = parsed.data;

    const shipment = await prisma.shipment.findUnique({ where: { id: req.params.id } });
    if (!shipment) return res.status(404).json(fail('Shipment not found', 'NOT_FOUND'));

    const allowed = SHIPMENT_TRANSITIONS[shipment.status] ?? [];
    if (!allowed.includes(status)) {
      return res.status(409).json(
        fail(`Cannot move shipment from ${shipment.status} to ${status}. Allowed: ${allowed.join(', ') || 'none'}`, 'INVALID_TRANSITION'),
      );
    }

    const now = new Date();
    const updated = await prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        status: status as any,
        ...(status === 'PICKED_UP' ? { pickedUpAt: now } : {}),
        ...(status === 'DELIVERED' ? { deliveredAt: now, currentLat: shipment.dropLat, currentLng: shipment.dropLng } : {}),
        ...(status === 'AT_RISK' ? { atRisk: true, riskReason: parsed.data.note ?? 'Flagged by dispatcher' } : {}),
      },
    });

    // Keep the order lifecycle in step with the shipment.
    const orderStatusByShipment: Record<string, string> = {
      PICKUP_SCHEDULED: 'PICKUP_SCHEDULED',
      PICKED_UP: 'SHIPPED',
      IN_TRANSIT: 'IN_TRANSIT',
      DELIVERED: 'DELIVERED',
    };
    if (orderStatusByShipment[status]) {
      await prisma.order.update({
        where: { id: shipment.orderId },
        data: {
          status: orderStatusByShipment[status] as any,
          ...(status === 'DELIVERED' ? { deliveredAt: now } : {}),
        },
      });
      await prisma.orderTimeline.create({
        data: {
          orderId: shipment.orderId,
          status: orderStatusByShipment[status] as any,
          note: parsed.data.note ?? `Shipment ${shipment.shipmentCode} → ${status}`,
        },
      });
    }

    // Keep both dashboards in sync on every shipment transition, not just the
    // final DELIVERED one (the client re-syncs the store on any push).
    void notifyOrderParties(shipment.orderId, {
      type: 'SHIPMENT_STATUS_UPDATE', shipmentId: shipment.id,
      shipmentCode: shipment.shipmentCode, status,
      orderStatus: orderStatusByShipment[status] ?? undefined,
    }, [req.userId!]);

    if (status === 'DELIVERED') {
      const order = await prisma.order.findUnique({ where: { id: shipment.orderId }, include: { buyer: true } });
      if (order?.buyer?.email) {
        const buyerUser = await prisma.user.findFirst({ where: { email: order.buyer.email } });
        if (buyerUser) {
          await prisma.notification.create({
            data: {
              userId: buyerUser.id,
              title: 'Delivery completed',
              message: `${shipment.cropName} delivered to ${shipment.dropName}. Confirm receipt to release the escrow payment.`,
              type: 'ORDER',
              orderId: order.id,
            },
          }).catch(() => null);
          notifyUser(buyerUser.id, { type: 'shipment.status.updated', shipmentId: shipment.id, status });
        }
      }
    }

    res.json(ok(updated, `Shipment ${status.toLowerCase().replace('_', ' ')}`));
  }),
);

router.post(
  '/logistics/shipments/:id/optimize',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const shipment = await prisma.shipment.findUnique({
      where: { id: req.params.id },
      include: { vehicle: true },
    });
    if (!shipment) return res.status(404).json(fail('Shipment not found', 'NOT_FOUND'));

    const plan = await planShipmentRoute(
      {
        id: shipment.id,
        loadKg: shipment.loadKg,
        cropName: shipment.cropName,
        pickupName: shipment.pickupName, pickupLat: shipment.pickupLat, pickupLng: shipment.pickupLng,
        dropName: shipment.dropName, dropLat: shipment.dropLat, dropLng: shipment.dropLng,
      },
      shipment.vehicle?.type ?? 'TRUCK',
      shipment.vehicle?.refrigerated ?? false,
      shipment.vehicle?.capacityKg ?? Math.max(shipment.loadKg * 1.2, 1000),
    );

    // Replace stored stops with the improved sequence.
    await prisma.routeStop.deleteMany({ where: { shipmentId: shipment.id } });
    await prisma.routeStop.createMany({
      data: plan.stops.map((s) => ({
        shipmentId: shipment.id,
        sequence: s.sequence,
        stopType: s.stopType,
        name: s.name,
        lat: s.lat,
        lng: s.lng,
        loadDeltaKg: s.loadDeltaKg,
        etaMinutes: s.etaMinutes,
        legDistanceKm: s.legDistanceKm,
      })),
    });

    await prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        distanceKm: plan.totalDistanceKm,
        etaMinutes: plan.totalDurationMin,
      },
    });

    res.json(ok({ shipmentId: shipment.id, plan }, 'Route optimized'));
  }),
);

// POST /api/logistics/optimize-fleet
//
// Fleet-level optimization: every ACTIVE shipment the caller owns is planned
// together — stops grouped onto fleet vehicles by capacity (first-fit
// decreasing), then sequenced + 2-opt improved per vehicle. This is where
// savings actually exist: a single shipment is one pickup→delivery leg with
// exactly one legal order, so per-shipment optimization can only ever report
// "already optimal". Baseline ("current practice") = each shipment driven
// separately depot → pickup → drop, in creation order. With {persist:true}
// each shipment's stops/distance/ETA are written back from its vehicle tour.
router.post(
  '/logistics/optimize-fleet',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const scopeWhere = await shipmentScopeWhere(req.userId!);

    const shipments = await prisma.shipment.findMany({
      where: {
        status: { in: ['PLANNED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'IN_TRANSIT', 'AT_RISK'] },
        ...scopeWhere,
      },
      include: { vehicle: true },
      orderBy: { createdAt: 'asc' },
    });

    const depot = { name: 'Nashik Depot', lat: 19.9975, lng: 73.7898 };
    const warnings: string[] = [];
    if (!shipments.length) {
      return res.json(ok({
        groups: [],
        totals: { naiveKm: 0, optimizedKm: 0, savingsKm: 0, savingsPct: 0, shipmentCount: 0, vehicleCount: 0 },
        warnings: ['No active shipments to optimize.'],
      }));
    }

    const stops: StopSpec[] = shipments.flatMap((s) => [
      {
        id: `pick-${s.id}`, shipmentId: s.id, stopType: 'PICKUP' as const,
        name: s.pickupName, lat: s.pickupLat, lng: s.pickupLng,
        loadDeltaKg: s.loadKg,
        perishability: /tomato|grape|pomegranate|banana/i.test(s.cropName) ? 0.9 : 0.3,
      },
      {
        id: `drop-${s.id}`, shipmentId: s.id, stopType: 'DELIVERY' as const,
        name: s.dropName, lat: s.dropLat, lng: s.dropLng,
        loadDeltaKg: -s.loadKg, perishability: 0,
      },
    ]);

    // Current practice baseline: separate depot→pickup→drop trip per shipment.
    const naiveKm = shipments.reduce(
      (sum, s) =>
        sum +
        routeService.roadKm(depot, { name: s.pickupName, lat: s.pickupLat, lng: s.pickupLng }) +
        routeService.roadKm(
          { name: s.pickupName, lat: s.pickupLat, lng: s.pickupLng },
          { name: s.dropName, lat: s.dropLat, lng: s.dropLng },
        ),
      0,
    );

    const vehicleRows = await prisma.vehicle.findMany({ orderBy: { capacityKg: 'desc' } });
    const vehicles = vehicleRows.length
      ? vehicleRows.map((v) => ({ id: v.id, capacityKg: v.capacityKg, type: v.type, refrigerated: v.refrigerated, registration: v.registration }))
      : [{ id: 'adhoc', capacityKg: 10000, type: 'TRUCK', refrigerated: false, registration: 'Ad-hoc vehicle' }];

    const grouped = routeService.planFleet(stops, vehicles);
    const groups = grouped
      .filter((g) => g.stops.length)
      .map((g) => {
        const vehicle = vehicles.find((v) => v.id === g.vehicleId) ?? vehicles[0];
        // A single oversized load (seeded demo shipments carry such loads)
        // must still be sequenced on the largest vehicle rather than dropped
        // by the capacity gate — warn and route it anyway, mirroring the
        // per-shipment endpoint's effectiveCapacity handling.
        const maxPickup = Math.max(
          0,
          ...g.stops.filter((s) => s.stopType === 'PICKUP').map((s) => Math.abs(s.loadDeltaKg)),
        );
        if (maxPickup > vehicle.capacityKg) {
          warnings.push(
            `Load ${Math.round(maxPickup)} kg exceeds ${vehicle.registration} capacity ${Math.round(vehicle.capacityKg)} kg — split this shipment across vehicles in production.`,
          );
        }
        const plan = routeService.optimizeRoute(
          depot,
          g.stops,
          Math.max(vehicle.capacityKg, maxPickup),
          vehicle.type,
          vehicle.refrigerated,
        );
        warnings.push(...plan.warnings);
        return {
          vehicleId: vehicle.id,
          registration: vehicle.registration,
          type: vehicle.type,
          capacityKg: vehicle.capacityKg,
          loadKg: g.loadKg,
          plan,
        };
      });

    // Never claim savings from a partial plan: if any stop could not be
    // sequenced, report the baseline as the optimized total (0% saved) and
    // say so, instead of presenting an incomplete tour as a 100% saving.
    const expectedStops = shipments.length * 2;
    const sequencedStops = groups.reduce((s, g) => s + g.plan.stops.length, 0);
    const incomplete = sequencedStops < expectedStops;
    if (incomplete) {
      warnings.push(
        `Only ${sequencedStops} of ${expectedStops} stops could be sequenced — savings are not claimed for this plan.`,
      );
    }
    const optimizedKm = incomplete
      ? naiveKm
      : groups.reduce((s, g) => s + g.plan.totalDistanceKm, 0);
    const persist = (req.body as any)?.persist === true;

    if (persist) {
      for (const g of groups) {
        const byShipment = new Map<string, typeof g.plan.stops>();
        for (const stop of g.plan.stops) {
          if (!byShipment.has(stop.shipmentId)) byShipment.set(stop.shipmentId, []);
          byShipment.get(stop.shipmentId)!.push(stop);
        }
        for (const [shipmentId, sStops] of byShipment) {
          const pickup = sStops.find((x) => x.stopType === 'PICKUP');
          const delivery = sStops.find((x) => x.stopType === 'DELIVERY');
          await prisma.routeStop.deleteMany({ where: { shipmentId } });
          await prisma.routeStop.createMany({
            data: sStops.map((s) => ({
              shipmentId,
              sequence: s.sequence,
              stopType: s.stopType,
              name: s.name,
              lat: s.lat,
              lng: s.lng,
              loadDeltaKg: s.loadDeltaKg,
              etaMinutes: s.etaMinutes,
              legDistanceKm: s.legDistanceKm,
            })),
          });
          await prisma.shipment.update({
            where: { id: shipmentId },
            data: {
              distanceKm: Math.round(((pickup?.legDistanceKm ?? 0) + (delivery?.legDistanceKm ?? 0)) * 10) / 10,
              etaMinutes: delivery?.etaMinutes ?? pickup?.etaMinutes ?? 0,
            },
          });
        }
      }
    }

    res.json(
      ok(
        {
          groups,
          totals: {
            naiveKm: Math.round(naiveKm * 10) / 10,
            optimizedKm: Math.round(optimizedKm * 10) / 10,
            savingsKm: Math.round(Math.max(0, naiveKm - optimizedKm) * 10) / 10,
            savingsPct: naiveKm > 0 ? Math.round(((naiveKm - optimizedKm) / naiveKm) * 1000) / 10 : 0,
            shipmentCount: shipments.length,
            vehicleCount: groups.length,
          },
          warnings: [...new Set(warnings)],
        },
        persist ? 'Fleet plan saved to shipments' : 'Fleet route optimized',
      ),
    );
  }),
);

// ---------------------------------------------------------------------------
// Vehicles
// ---------------------------------------------------------------------------

router.get(
  '/logistics/vehicles',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const vehicles = await prisma.vehicle.findMany({
      include: { _count: { select: { shipments: true } } },
      orderBy: { capacityKg: 'asc' },
    });
    res.json(ok({ vehicles, total: vehicles.length }));
  }),
);

// ---------------------------------------------------------------------------
// Standalone route planning (Phase 11: multi-stop VRP)
// ---------------------------------------------------------------------------

router.post(
  '/logistics/routes/plan',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      vehicleId: z.string().optional(),
      capacityKg: z.number().positive().optional(),
      start: z.object({ name: z.string(), lat: z.number(), lng: z.number() }).optional(),
      stops: z.array(z.object({
        shipmentId: z.string().default('adhoc'),
        stopType: z.enum(['PICKUP', 'DELIVERY']),
        name: z.string(),
        lat: z.number(),
        lng: z.number(),
        loadDeltaKg: z.number(),
        perishability: z.number().min(0).max(1).default(0.2),
        timeWindow: z.string().optional(),
      })).min(1),
      persist: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }
    const d = parsed.data;

    const vehicle = d.vehicleId
      ? await prisma.vehicle.findUnique({ where: { id: d.vehicleId } })
      : null;
    const capacity = d.capacityKg ?? vehicle?.capacityKg ?? 5000;
    const start = d.start ?? { name: vehicle?.baseLocation ?? 'Nashik', lat: 19.9975, lng: 73.7898 };

    const plan = routeService.optimizeRoute(
      start,
      d.stops.map((s, i) => ({ ...s, id: `s${i}` })),
      capacity,
      vehicle?.type ?? 'TRUCK',
      vehicle?.refrigerated ?? false,
    );

    let route: any = null;
    if (d.persist) {
      route = await prisma.route.create({
        data: {
          routeCode: `RT-${Date.now().toString(36).toUpperCase()}`,
          vehicleId: vehicle?.id ?? null,
          totalDistanceKm: plan.totalDistanceKm,
          totalDurationMin: plan.totalDurationMin,
          totalLoadKg: plan.totalLoadKg,
          fuelCostInr: plan.fuelCostInr,
          naiveDistanceKm: plan.naiveDistanceKm,
          savingsPct: plan.savingsPct,
          algorithm: plan.algorithm,
          stops: {
            create: plan.stops.map((s) => ({
              sequence: s.sequence, stopType: s.stopType, name: s.name,
              lat: s.lat, lng: s.lng, loadDeltaKg: s.loadDeltaKg,
              etaMinutes: s.etaMinutes, legDistanceKm: s.legDistanceKm,
            })),
          },
        },
        include: { stops: { orderBy: { sequence: 'asc' } } },
      });
    }

    res.json(ok({ plan, route }, `Route planned across ${plan.stops.length} stop(s)`));
  }),
);

router.get(
  '/logistics/routes/:id',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const route = await prisma.route.findUnique({
      where: { id: req.params.id },
      include: { stops: { orderBy: { sequence: 'asc' } }, vehicle: true },
    });
    if (!route) return res.status(404).json(fail('Route not found', 'NOT_FOUND'));
    res.json(ok({ route }));
  }),
);

export default router;
