// Analytics summaries for the farmer / FPO / buyer dashboards.
//
// These are real Prisma aggregates, not static numbers: the dashboards' chart
// configs are presentation-only, so the figures that matter (revenue, active
// orders, stock, spend) come from here.
//
// Mounted at /api/{farmer,fpo,buyer}/analytics/summary and /api/{role}/analytics.

import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler, ok } from '../config/response.js';
import { fpoScopeIds } from './fpoModule.js';

/**
 * Three routers rather than one, because each is mounted under a different role
 * prefix (/api/farmer, /api/fpo, /api/buyer) and they all expose the same
 * '/analytics/summary' path. A single router cannot serve all three without the
 * paths colliding.
 */

/**
 * Order lifecycle buckets, derived from the real OrderStatus enum:
 *   PENDING_PAYMENT PAYMENT_PROCESSING ESCROW_FUNDED PENDING CONFIRMED
 *   QUALITY_VERIFIED PREPARING PROCESSING PICKUP_SCHEDULED READY_FOR_DISPATCH
 *   SHIPPED IN_TRANSIT DELIVERED BUYER_CONFIRMATION PAYMENT_RELEASED
 *   COMPLETED DISPUTED UNDER_REVIEW RESOLVED CANCELLED
 * Anything not in either list (disputes, refunds, cancellations) counts as
 * neither in-flight nor realised.
 */
const IN_FLIGHT = [
  'PENDING_PAYMENT',
  'PAYMENT_PROCESSING',
  'ESCROW_FUNDED',
  'PENDING',
  'CONFIRMED',
  'QUALITY_VERIFIED',
  'PREPARING',
  'PROCESSING',
  'PICKUP_SCHEDULED',
  'READY_FOR_DISPATCH',
  'SHIPPED',
  'IN_TRANSIT',
  'BUYER_CONFIRMATION',
];
/** Orders that represent realised value. */
const REALISED = ['DELIVERED', 'PAYMENT_RELEASED', 'COMPLETED'];
/** Currently moving. */
const IN_TRANSIT_STATUSES = ['SHIPPED', 'IN_TRANSIT'];
/** Delivered, awaiting the buyer's confirmation. */
const AWAITING_CONFIRMATION = ['DELIVERED', 'BUYER_CONFIRMATION'];

// ---------------------------------------------------------------------------
// FARMER
// ---------------------------------------------------------------------------

export const farmerAnalyticsRouter = Router();

farmerAnalyticsRouter.get(
  '/analytics/summary',
  authMiddleware,
  requireRole('FARMER', 'ADMIN'),
  asyncHandler(async (req: AuthRequest, res) => {
    const profile = await prisma.farmerProfile.findUnique({
      where: { userId: req.userId! },
      select: { id: true, farmerId: true, village: true, district: true, state: true },
    });
    if (!profile) {
      return res.status(404).json(ok(null, 'No farmer profile for this account'));
    }

    const [listings, orders] = await Promise.all([
      prisma.produceListing.findMany({
        where: { farmerId: profile.id },
        select: { quantity: true, expectedPrice: true, status: true, cropId: true },
      }),
      prisma.order.findMany({
        where: { farmerId: profile.id },
        select: { status: true, totalAmount: true },
      }),
    ]);

    const revenue = orders
      .filter((o) => REALISED.includes(o.status))
      .reduce((s, o) => s + o.totalAmount, 0);
    const activeOrders = orders.filter((o) => IN_FLIGHT.includes(o.status)).length;
    const totalKG = listings.reduce((s, l) => s + l.quantity, 0);
    const avgPrice = listings.length
      ? Math.round(
          listings.reduce((s, l) => s + l.expectedPrice, 0) / listings.length
        )
      : 0;

    res.json(
      ok({
        farmerId: profile.farmerId,
        village: profile.village,
        district: profile.district,
        state: profile.state,
        produceListed: listings.filter((l) => l.status === 'ACTIVE').length,
        totalListings: listings.length,
        production: totalKG,
        revenue,
        activeOrders,
        totalOrders: orders.length,
        deliveredOrders: orders.filter((o) => REALISED.includes(o.status)).length,
        avgPrice,
      })
    );
  })
);

// ---------------------------------------------------------------------------
// FPO
// ---------------------------------------------------------------------------

/**
 * FPO membership is not modelled as its own table — the only link is
 * ProduceListing.fpoId. So "member farmers" is derived from the distinct
 * farmers who have listed produce under this FPO.
 */
function kgFactor(unit: string | null | undefined): number {
  const u = String(unit ?? 'kg').toLowerCase();
  if (u.includes('qtl') || u.includes('quintal')) return 100;
  if (u.includes('ton') || u.includes('tonne')) return 1000;
  return 1;
}

async function resolveFpoScope(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true },
  });

  const listings = await prisma.produceListing.findMany({
    where: { fpoId: { in: await fpoScopeIds(userId) } },
    select: { farmerId: true, quantity: true, status: true, cropId: true, unit: true },
  });

  const memberIds = [...new Set(listings.map((l) => l.farmerId))];
  return { user, listings, memberIds };
}

export const fpoAnalyticsRouter = Router();

fpoAnalyticsRouter.get(
  '/analytics/summary',
  authMiddleware,
  requireRole('FPO', 'ADMIN'),
  asyncHandler(async (req: AuthRequest, res) => {
    const { user, listings, memberIds } = await resolveFpoScope(req.userId!);

    // Orders belonging to the FPO directly or to any of its member farmers.
    const orders = await prisma.order.findMany({
      where: { farmerId: { in: memberIds.length ? memberIds : ['__none__'] } },
      select: { status: true, totalAmount: true, farmerId: true },
    });

    const crops = await prisma.crop.findMany({
      where: { id: { in: [...new Set(listings.map((l) => l.cropId))] } },
      select: { id: true, name: true },
    });
    const cropName = new Map(crops.map((c) => [c.id, c.name]));

    const byCrop = new Map<string, { cropName: string; available: number; sold: number }>();
    for (const l of listings) {
      const name = cropName.get(l.cropId) ?? 'Unknown';
      const row = byCrop.get(name) ?? { cropName: name, available: 0, sold: 0 };
      if (l.status === 'ACTIVE') row.available += l.quantity * kgFactor(l.unit);
      else row.sold += l.quantity * kgFactor(l.unit);
      byCrop.set(name, row);
    }

    res.json(
      ok({
        fpoName: user?.name ?? null,
        totalFarmers: memberIds.length,
        totalInventory: listings
          .filter((l) => l.status === 'ACTIVE')
          .reduce((s, l) => s + l.quantity * kgFactor(l.unit), 0),
        activeOrders: orders.filter((o) => IN_FLIGHT.includes(o.status)).length,
        deliveredOrders: orders.filter((o) => REALISED.includes(o.status)).length,
        totalOrders: orders.length,
        totalRevenue: orders
          .filter((o) => REALISED.includes(o.status))
          .reduce((s, o) => s + o.totalAmount, 0),
        inventoryByCrop: [...byCrop.values()].sort((a, b) => b.available - a.available),
        aggregationBatches: await prisma.order.count({
          where: { farmerId: { in: memberIds.length ? memberIds : ['__none__'] } },
        }),
      })
    );
  })
);

// ---------------------------------------------------------------------------
// BUYER
// ---------------------------------------------------------------------------

export const buyerAnalyticsRouter = Router();

buyerAnalyticsRouter.get(
  '/analytics/summary',
  authMiddleware,
  requireRole('BUYER', 'ADMIN'),
  asyncHandler(async (req: AuthRequest, res) => {
    const buyer = await prisma.buyer.findFirst({
      where: { email: req.user?.email ?? '__none__' },
      select: { id: true, companyName: true, location: true, state: true, rating: true },
    });

    // Fall back to userId-as-buyerId so a buyer whose email drifted still works.
    const buyerId = buyer?.id ?? req.userId!;

    const [orders, payments] = await Promise.all([
      prisma.order.findMany({
        where: { buyerId },
        select: { status: true, totalAmount: true, createdAt: true },
      }),
      prisma.payment.findMany({
        where: { order: { buyerId } },
        select: { status: true, amount: true },
      }),
    ]);

    const spend = orders
      .filter((o) => REALISED.includes(o.status))
      .reduce((s, o) => s + o.totalAmount, 0);

    const settled = payments
      .filter((p) => p.status === 'PAID')
      .reduce((s, p) => s + p.amount, 0);
    const pending = payments
      .filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING')
      .reduce((s, p) => s + p.amount, 0);

    res.json(
      ok({
        buyerName: buyer?.companyName ?? null,
        location: buyer?.location ?? null,
        state: buyer?.state ?? null,
        rating: buyer?.rating ?? 0,
        totalOrders: orders.length,
        activeOrders: orders.filter((o) => IN_FLIGHT.includes(o.status)).length,
        deliveredOrders: orders.filter((o) => REALISED.includes(o.status)).length,
        totalSpend: spend,
        settled,
        pending,
        inTransit: orders.filter((o) => IN_TRANSIT_STATUSES.includes(o.status)).length,
        awaitingConfirmation: orders.filter((o) => AWAITING_CONFIRMATION.includes(o.status)).length,
      })
    );
  })
);
