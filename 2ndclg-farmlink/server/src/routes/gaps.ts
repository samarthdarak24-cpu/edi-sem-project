// ============================================================================
// API GAP FILLER
//
// `src/system/http.ts` on the frontend declares a larger REST surface than the
// original backend implemented. Every unmatched call used to 404 and silently
// degrade to the mock fallback dispatcher, so the dashboards rendered fixture
// data instead of database rows.
//
// This router implements the missing paths so the three dashboards (farmer,
// FPO, buyer) are backed by real Prisma data end to end.
//
// Route groups:
//   • Marketplace alias          GET  /marketplace
//   • Farmer orders + actions    GET  /farmer/orders[/:id], POST accept|reject|ship
//   • Farmer payments            GET  /farmer/payments
//   • Produce sub-actions        PUT  /farmer/produce/:id/quantity, POST .../publish
//   • Farm / crop deletion       DELETE /farmer/farms/:id, .../crops/:cropId
//   • FPO orders + actions       GET  /fpo/orders[/:id], POST accept|reject|ship
//   • FPO member removal         DELETE /fpo/farmers/:id
//   • FPO aggregation            POST /fpo/aggregation/:id/items, PUT .../status
//   • Buyer marketplace/suppliers/payments
//   • Order cancel + offers      POST /orders/:id/cancel, /marketplace/:id/offer
//   • Payments                   POST /payments/:id/initiate
//   • Traceability by code       GET  /traceability/:batchCode, POST .../events
//   • AI history                 GET  /ai/demand/history, /ai/price/history
//   • Mandi by commodity         GET  /mandi/prices/:commodity
// ============================================================================

import { Router } from 'express';
import { prisma, PUBLIC_USER_SELECT } from '../lib/prisma.js';
import { authMiddleware } from '../middleware/auth.js';
import { asyncHandler, ok, fail } from '../config/response.js';
import { escrowService } from '../services/escrow.service.js';
import { blockchainService } from '../services/blockchain.service.js';
import { notifyUser, notifyOrderStatusUpdate, notifyOrderParties, notifyOrderStatus } from '../lib/websocket.js';
import { listingWithImages, listingsWithImages } from '../lib/images.js';
import { fpoScopeIds } from './fpoModule.js';
import { canSellerTransition, restockOrderItems, ensureShipmentForOrder } from '../lib/order-lifecycle.js';
import { z } from 'zod';

const router = Router();

// ---------------------------------------------------------------------------
// Shared resolvers — one definition each so every role view agrees
// ---------------------------------------------------------------------------

async function resolveFarmer(userId: string) {
  return prisma.farmerProfile.findUnique({ where: { userId } });
}

async function resolveBuyer(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return null;
  return prisma.buyer.findFirst({ where: { email: user.email } });
}

/** Listing ids owned by this FPO (listings carry `fpoId = user.id`). */
async function fpoListingIds(userId: string): Promise<string[]> {
  const rows = await prisma.produceListing.findMany({
    where: { fpoId: { in: await fpoScopeIds(userId) } },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/**
 * Orders an FPO is responsible for: orders raised against any of its listings.
 * Mirrors `fpoOrderScope()` on the frontend so both sides agree.
 */
async function fpoOrderWhere(userId: string) {
  const ids = await fpoListingIds(userId);
  if (!ids.length) return { items: { some: { listingId: { in: ['__none__'] } } } };
  return { items: { some: { listingId: { in: ids } } } };
}

const ORDER_INCLUDE = {
  buyer: true,
  farmer: { include: { user: { select: PUBLIC_USER_SELECT } } },
  items: { include: { crop: true, listing: true } },
  payment: true,
  escrow: true,
  timeline: { orderBy: { createdAt: 'asc' as const } },
};

/** Append a timeline row + push a realtime update. Never throws. */
async function recordTransition(orderId: string, status: string, note: string, actorUserId?: string) {
  try {
    await prisma.orderTimeline.create({ data: { orderId, status: status as any, note } });
  } catch { /* timeline is best-effort */ }
  try {
    // Fan out to both order parties (User ids resolved centrally), with the
    // actor included so an admin/dispatcher tab also refreshes.
    void notifyOrderStatus(orderId, status, actorUserId);
  } catch { /* socket may be closed */ }
}

/** Best-effort blockchain proof so order actions remain auditable. */
async function writeProof(entityType: string, entityId: string, data: any) {
  try {
    await blockchainService.createRecord(entityType, entityId, data);
  } catch { /* chain write is best-effort */ }
}

// ===========================================================================
// MARKETPLACE ALIAS
// ===========================================================================

/** GET /api/marketplace — the paginated shape httpMarketplace.getListings expects. */
router.get('/marketplace', authMiddleware, asyncHandler(async (req: any, res) => {
  const { crop, location, quality, minQty, maxPrice, page = '1', limit = '50' } = req.query;
  // Only stock that can actually be bought. Without the quantity floor a
  // sold-out listing stayed in the marketplace and "Buy Now" opened an order
  // modal quoting 0 available.
  const where: any = { status: 'ACTIVE', availableQuantity: { gt: 0 } };
  if (crop) where.cropName = { contains: String(crop) };
  if (location) where.location = { contains: String(location) };
  if (quality) where.qualityGrade = String(quality);
  // Keep the >0 floor even when minQty is supplied.
  if (minQty) where.availableQuantity = { gte: Math.max(1, Number(minQty)) };
  if (maxPrice) where.expectedPrice = { lte: Number(maxPrice) };

  const take = Number(limit);
  const [listings, total] = await Promise.all([
    prisma.produceListing.findMany({
      where,
      include: { farmer: { include: { user: { select: PUBLIC_USER_SELECT } } }, crop: true },
      orderBy: { createdAt: 'desc' },
      skip: (Number(page) - 1) * take,
      take,
    }),
    prisma.produceListing.count({ where }),
  ]);

  res.json(ok({
    listings: listingsWithImages(listings),
    produce: listingsWithImages(listings), // alias: some screens read `data.produce`
    total,
    page: Number(page),
    limit: take,
    totalPages: Math.max(1, Math.ceil(total / take)),
  }));
}));

/** GET /api/marketplace/:id — single listing with seller + quality context. */
router.get('/marketplace/:id', authMiddleware, asyncHandler(async (req: any, res) => {
  const listing = await prisma.produceListing.findUnique({
    where: { id: req.params.id },
    include: {
      farmer: { include: { user: { select: PUBLIC_USER_SELECT } } },
      crop: true,
      qualityScans: { include: { result: true, certificate: true } },
    },
  });
  if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
  res.json(ok(listingWithImages(listing)));
}));

/** POST /api/marketplace/:id/offer — buyer bid against a listing. */
router.post('/marketplace/:id/offer', authMiddleware, asyncHandler(async (req: any, res) => {
  const parsed = z.object({
    quantity: z.number().positive(),
    pricePerUnit: z.number().positive(),
    message: z.string().optional(),
    produceId: z.string().optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json(fail('quantity and pricePerUnit are required', 'VALIDATION_ERROR'));

  const buyer = await resolveBuyer(req.userId!);
  if (!buyer) return res.status(404).json(fail('No buyer profile for this account', 'NOT_FOUND'));

  const listingId = req.params.id === 'undefined' || req.params.id === 'NOPE' ? parsed.data.produceId : req.params.id;
  const listing = listingId
    ? await prisma.produceListing.findUnique({ where: { id: listingId } })
    : null;
  if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));

  const total = parsed.data.quantity * parsed.data.pricePerUnit;
  const order = await prisma.order.create({
    data: {
      orderNumber: `KNX-OFR-${Date.now().toString().slice(-6)}`,
      buyerId: buyer.id,
      farmerId: listing.farmerId,
      status: 'PENDING_PAYMENT',
      subtotal: total,
      transportCost: total * 0.02,
      totalAmount: total * 1.02,
      notes: parsed.data.message ?? `Offer @ ₹${parsed.data.pricePerUnit}/${listing.unit}`,
      items: {
        create: [{
          listingId: listing.id,
          cropId: listing.cropId,
          quantity: parsed.data.quantity,
          pricePerUnit: parsed.data.pricePerUnit,
          total,
        }],
      },
    },
    include: { items: true },
  });

  await recordTransition(order.id, 'PENDING_PAYMENT', 'Offer submitted by buyer');
  res.status(201).json(ok(order, 'Offer submitted'));
}));

// ===========================================================================
// FARMER — ORDERS
// ===========================================================================

router.get('/farmer/orders', authMiddleware, asyncHandler(async (req: any, res) => {
  const farmer = await resolveFarmer(req.userId!);
  if (!farmer) return res.json(ok({ orders: [], total: 0, page: 1, totalPages: 1 }));

  const { status, page = '1', limit = '50' } = req.query;
  const where: any = { farmerId: farmer.id };
  if (status && status !== 'All') where.status = String(status);

  const take = Number(limit);
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
      skip: (Number(page) - 1) * take,
      take,
    }),
    prisma.order.count({ where }),
  ]);
  res.json(ok({ orders, total, page: Number(page), totalPages: Math.max(1, Math.ceil(total / take)) }));
}));

router.get('/farmer/orders/:id', authMiddleware, asyncHandler(async (req: any, res) => {
  const farmer = await resolveFarmer(req.userId!);
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: ORDER_INCLUDE });
  if (!order) return res.status(404).json(fail('Order not found', 'NOT_FOUND'));
  if (farmer && order.farmerId !== farmer.id)
    return res.status(403).json(fail('Not your order', 'FORBIDDEN'));
  res.json(ok(order));
}));

/** Farmer-side order actions. Each maps a UI verb onto the canonical status enum. */
const farmerAction = (action: 'accept' | 'reject' | 'ship') =>
  asyncHandler(async (req: any, res) => {
    const farmer = await resolveFarmer(req.userId!);
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) return res.status(404).json(fail('Order not found', 'NOT_FOUND'));
    if (farmer && order.farmerId !== farmer.id)
      return res.status(403).json(fail('Not your order', 'FORBIDDEN'));

    const map = {
      accept: { status: 'CONFIRMED', note: 'Order accepted by farmer' },
      reject: { status: 'CANCELLED', note: req.body?.note || 'Order rejected by farmer' },
      ship: { status: 'SHIPPED', note: 'Order dispatched by farmer' },
    } as const;
    const target = map[action];

    if (order.status === 'COMPLETED' || order.status === 'CANCELLED')
      return res.status(409).json(fail(`Order already ${order.status}`, 'INVALID_TRANSITION'));
    if (!canSellerTransition(order.status, target.status))
      return res.status(409).json(fail(`Cannot move order from ${order.status} to ${target.status}`, 'INVALID_TRANSITION'));

    // Shipping releases the goods before the money is secured: the escrow
    // that confirm-delivery releases only exists once the buyer has paid.
    // Accepting before payment is fine (pay-after-accept is supported);
    // shipping before payment is not.
    if (action === 'ship' && order.paymentStatus !== 'PAID' && order.status !== 'ESCROW_FUNDED')
      return res.status(409).json(fail('Buyer payment is not secured in escrow yet — this order cannot ship until the buyer pays', 'PAYMENT_PENDING'));

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { status: target.status as any },
      include: ORDER_INCLUDE,
    });

    await recordTransition(order.id, target.status, target.note, req.userId!);
    await writeProof('ORDER_EVENT', order.id, {
      orderNumber: order.orderNumber, event: target.status, actor: 'FARMER',
    });

    if (target.status === 'CANCELLED') {
      await restockOrderItems(order.id);
    }
    if (action === 'ship') await ensureShipmentForOrder(order.id, 'SHIPPED');

    void notifyOrderParties(order.id, { type: 'ORDER_STATUS_UPDATE', status: target.status }, [req.userId!]);

    res.json(ok(updated, `Order ${action}ed`));
  });

router.post('/farmer/orders/:id/accept', authMiddleware, farmerAction('accept'));
router.post('/farmer/orders/:id/reject', authMiddleware, farmerAction('reject'));
router.post('/farmer/orders/:id/ship', authMiddleware, farmerAction('ship'));

// ===========================================================================
// FARMER — PAYMENTS
// ===========================================================================

router.get('/farmer/payments', authMiddleware, asyncHandler(async (req: any, res) => {
  const farmer = await resolveFarmer(req.userId!);
  if (!farmer) return res.json(ok({ payments: [], totalEarnings: 0, pending: 0, total: 0 }));

  const { status } = req.query;
  const where: any = { farmerId: farmer.id };
  if (status && status !== 'All') where.status = String(status);

  const payments = await prisma.payment.findMany({
    where,
    include: { order: { include: { buyer: true, items: { include: { crop: true } } } } },
    orderBy: { createdAt: 'desc' },
  });

  res.json(ok({
    payments,
    totalEarnings: payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0),
    pending: payments.filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING').length,
    total: payments.length,
  }));
}));

// ===========================================================================
// PRODUCE SUB-ACTIONS
// ===========================================================================

router.put('/farmer/produce/:id/quantity', authMiddleware, asyncHandler(async (req: any, res) => {
  const farmer = await resolveFarmer(req.userId!);
  if (!farmer) return res.status(403).json(fail('Only farmers can update produce', 'FORBIDDEN'));

  const qty = Number(req.body?.availableQuantity);
  if (!Number.isFinite(qty) || qty < 0)
    return res.status(400).json(fail('availableQuantity must be a non-negative number', 'VALIDATION_ERROR'));

  const listing = await prisma.produceListing.findUnique({ where: { id: req.params.id } });
  if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
  if (listing.farmerId !== farmer.id) return res.status(403).json(fail('Not your listing', 'FORBIDDEN'));

  const updated = await prisma.produceListing.update({
    where: { id: listing.id },
    data: { availableQuantity: qty, status: qty === 0 ? 'SOLD_OUT' : 'ACTIVE' },
  });
  res.json(ok(updated, 'Quantity updated'));
}));

router.post('/farmer/produce/:id/publish', authMiddleware, asyncHandler(async (req: any, res) => {
  const farmer = await resolveFarmer(req.userId!);
  if (!farmer) return res.status(403).json(fail('Only farmers can publish produce', 'FORBIDDEN'));

  const listing = await prisma.produceListing.findUnique({ where: { id: req.params.id } });
  if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
  if (listing.farmerId !== farmer.id) return res.status(403).json(fail('Not your listing', 'FORBIDDEN'));

  const updated = await prisma.produceListing.update({
    where: { id: listing.id },
    data: { status: 'ACTIVE' },
  });
  await writeProof('LISTING', listing.id, { cropName: listing.cropName, event: 'PUBLISHED' });

  // Mint the traceability batch on first publish (drafts created earlier have
  // none yet) so buyer/FPO traceability views resolve this listing's journey.
  if (!updated.batchCode) {
    try {
      const { mintBatchForListing } = await import('./farmerProduce.js');
      await mintBatchForListing(updated);
    } catch (err) {
      console.error('[publish] batch mint failed', (err as Error).message);
    }
  }
  res.json(ok(updated, 'Listing published'));
}));

// ===========================================================================
// FARMS / CROPS DELETION
// ===========================================================================

router.delete('/farmer/farms/:id', authMiddleware, asyncHandler(async (req: any, res) => {
  const farmer = await resolveFarmer(req.userId!);
  if (!farmer) return res.status(403).json(fail('Only farmers can manage farms', 'FORBIDDEN'));

  const farm = await prisma.farm.findUnique({ where: { id: req.params.id } });
  if (!farm) return res.status(404).json(fail('Farm not found', 'NOT_FOUND'));
  if (farm.farmerId !== farmer.id) return res.status(403).json(fail('Not your farm', 'FORBIDDEN'));

  await prisma.farmPlot.deleteMany({ where: { farmId: farm.id } });
  await prisma.farm.delete({ where: { id: farm.id } });
  res.json(ok(null, 'Farm deleted'));
}));

router.delete('/farmer/farms/:farmId/crops/:cropId', authMiddleware, asyncHandler(async (req: any, res) => {
  const farmer = await resolveFarmer(req.userId!);
  if (!farmer) return res.status(403).json(fail('Only farmers can manage farms', 'FORBIDDEN'));

  const farm = await prisma.farm.findUnique({ where: { id: req.params.farmId } });
  if (!farm) return res.status(404).json(fail('Farm not found', 'NOT_FOUND'));
  if (farm.farmerId !== farmer.id) return res.status(403).json(fail('Not your farm', 'FORBIDDEN'));

  const plot = await prisma.farmPlot.findFirst({
    where: { id: req.params.cropId, farmId: farm.id },
  });
  if (!plot) return res.status(404).json(fail('Crop plot not found', 'NOT_FOUND'));

  await prisma.farmPlot.delete({ where: { id: plot.id } });
  res.json(ok(null, 'Crop removed from farm'));
}));

// ===========================================================================
// FPO — ORDERS
// ===========================================================================

router.get('/fpo/orders', authMiddleware, asyncHandler(async (req: any, res) => {
  const { status, page = '1', limit = '50' } = req.query;
  const where: any = await fpoOrderWhere(req.userId!);
  if (status && status !== 'All') where.status = String(status);

  const take = Number(limit);
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
      skip: (Number(page) - 1) * take,
      take,
    }),
    prisma.order.count({ where }),
  ]);
  res.json(ok({ orders, total, page: Number(page), totalPages: Math.max(1, Math.ceil(total / take)) }));
}));

router.get('/fpo/orders/:id', authMiddleware, asyncHandler(async (req: any, res) => {
  const scope = await fpoOrderWhere(req.userId!);
  const order = await prisma.order.findFirst({ where: { id: req.params.id, ...scope }, include: ORDER_INCLUDE });
  if (!order) return res.status(404).json(fail('Order not found', 'NOT_FOUND'));
  res.json(ok(order));
}));

const fpoAction = (action: 'accept' | 'reject' | 'ship') =>
  asyncHandler(async (req: any, res) => {
    // An FPO may only act on orders placed against its own listings. Without
    // this scope any FPO account could accept/reject/ship a farmer's order.
    const scope = await fpoOrderWhere(req.userId!);
    const order = await prisma.order.findFirst({ where: { id: req.params.id, ...scope } });
    if (!order) {
      const exists = await prisma.order.findUnique({ where: { id: req.params.id }, select: { id: true } });
      return res.status(exists ? 403 : 404).json(
        fail(exists ? 'This order does not belong to your FPO' : 'Order not found', exists ? 'FORBIDDEN' : 'NOT_FOUND'),
      );
    }

    const map = {
      accept: { status: 'CONFIRMED', note: 'Order accepted by FPO' },
      reject: { status: 'CANCELLED', note: req.body?.note || 'Order rejected by FPO' },
      ship: { status: 'SHIPPED', note: 'Order dispatched by FPO' },
    } as const;
    const target = map[action];

    if (order.status === 'COMPLETED' || order.status === 'CANCELLED')
      return res.status(409).json(fail(`Order already ${order.status}`, 'INVALID_TRANSITION'));
    if (!canSellerTransition(order.status, target.status))
      return res.status(409).json(fail(`Cannot move order from ${order.status} to ${target.status}`, 'INVALID_TRANSITION'));

    if (action === 'ship' && order.paymentStatus !== 'PAID' && order.status !== 'ESCROW_FUNDED')
      return res.status(409).json(fail('Buyer payment is not secured in escrow yet — this order cannot ship until the buyer pays', 'PAYMENT_PENDING'));

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { status: target.status as any },
      include: ORDER_INCLUDE,
    });

    await recordTransition(order.id, target.status, target.note, req.userId!);
    await writeProof('ORDER_EVENT', order.id, {
      orderNumber: order.orderNumber, event: target.status, actor: 'FPO',
    });
    if (target.status === 'CANCELLED') await restockOrderItems(order.id);
    if (action === 'ship') await ensureShipmentForOrder(order.id, 'SHIPPED');
    void notifyOrderParties(order.id, { type: 'ORDER_STATUS_UPDATE', status: target.status }, [req.userId!]);

    res.json(ok(updated, `Order ${action}ed`));
  });

router.post('/fpo/orders/:id/accept', authMiddleware, fpoAction('accept'));
router.post('/fpo/orders/:id/reject', authMiddleware, fpoAction('reject'));
router.post('/fpo/orders/:id/ship', authMiddleware, fpoAction('ship'));

// ===========================================================================
// FPO — MEMBERS + AGGREGATION
// ===========================================================================

/** DELETE /api/fpo/farmers/:id — remove a member (unlink their listings). */
router.delete('/fpo/farmers/:id', authMiddleware, asyncHandler(async (req: any, res) => {
  const farmer = await prisma.farmerProfile.findUnique({ where: { id: req.params.id } });
  if (!farmer) return res.status(404).json(fail('Farmer not found', 'NOT_FOUND'));

  const result = await prisma.produceListing.updateMany({
    where: { farmerId: farmer.id, fpoId: { in: await fpoScopeIds(req.userId!) } },
    data: { fpoId: null },
  });
  if (!result.count) return res.status(404).json(fail('Farmer is not a member of this FPO', 'NOT_FOUND'));

  res.json(ok({ farmerId: farmer.id, unlinkedListings: result.count }, 'Member removed'));
}));

/** POST /api/fpo/aggregation/:batchId/items — add a member's produce to a batch. */
router.post('/fpo/aggregation/:batchId/items', authMiddleware, asyncHandler(async (req: any, res) => {
  const parsed = z.object({
    farmerId: z.string(),
    produceId: z.string().optional(),
    quantity: z.number().positive(),
    qualityGrade: z.string().optional(),
    pricePerKg: z.number().optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json(fail('farmerId and quantity are required', 'VALIDATION_ERROR'));

  const batch = await prisma.traceabilityBatch.findUnique({ where: { id: req.params.batchId } });
  if (!batch) return res.status(404).json(fail('Batch not found', 'NOT_FOUND'));

  const listing = parsed.data.produceId
    ? await prisma.produceListing.findUnique({ where: { id: parsed.data.produceId } })
    : null;

  // Aggregated quantity rolls up onto the batch so the Stock Hub stays accurate.
  const updated = await prisma.traceabilityBatch.update({
    where: { id: batch.id },
    data: { quantity: batch.quantity + parsed.data.quantity },
  });

  await blockchainService.addEvent(
    batch.id,
    'AGGREGATED',
    `${parsed.data.quantity} ${batch.unit} added to batch ${batch.batchCode}`,
    batch.origin,
    req.userId!,
    { farmerId: parsed.data.farmerId, listingId: listing?.id ?? null }
  );

  res.status(201).json(ok(updated, 'Item added to batch'));
}));

/** PUT /api/fpo/aggregation/:batchId/status — advance the batch lifecycle. */
router.put('/fpo/aggregation/:batchId/status', authMiddleware, asyncHandler(async (req: any, res) => {
  const status = String(req.body?.status ?? '').toUpperCase();
  const allowed = ['LISTED', 'COLLECTING', 'GRADED', 'SOLD', 'CANCELLED'];
  if (!allowed.includes(status))
    return res.status(400).json(fail(`status must be one of ${allowed.join(', ')}`, 'VALIDATION_ERROR'));

  const batch = await prisma.traceabilityBatch.findUnique({ where: { id: req.params.batchId } });
  if (!batch) return res.status(404).json(fail('Batch not found', 'NOT_FOUND'));

  const updated = await prisma.traceabilityBatch.update({
    where: { id: batch.id },
    data: {
      verified: status === 'GRADED' || status === 'SOLD',
      qualityGrade: req.body?.qualityGrade ?? batch.qualityGrade,
    },
  });

  await blockchainService.addEvent(
    batch.id, status, `Batch status → ${status}`, batch.origin, req.userId!, null
  );

  res.json(ok(updated, `Batch status set to ${status}`));
}));

// ===========================================================================
// BUYER — MARKETPLACE / SUPPLIERS / PAYMENTS
// ===========================================================================

/** GET /api/buyer/marketplace — active listings visible to buyers. */
router.get('/buyer/marketplace', authMiddleware, asyncHandler(async (req: any, res) => {
  const { crop, location, quality, minQty, maxPrice, page = '1', limit = '50' } = req.query;
  // Only stock that can actually be bought. Without the quantity floor a
  // sold-out listing stayed in the marketplace and "Buy Now" opened an order
  // modal quoting 0 available.
  const where: any = { status: 'ACTIVE', availableQuantity: { gt: 0 } };
  if (crop) where.cropName = { contains: String(crop) };
  if (location) where.location = { contains: String(location) };
  if (quality) where.qualityGrade = String(quality);
  // Keep the >0 floor even when minQty is supplied.
  if (minQty) where.availableQuantity = { gte: Math.max(1, Number(minQty)) };
  if (maxPrice) where.expectedPrice = { lte: Number(maxPrice) };

  const take = Number(limit);
  const [listings, total] = await Promise.all([
    prisma.produceListing.findMany({
      where,
      include: { farmer: { include: { user: { select: PUBLIC_USER_SELECT } } }, crop: true },
      orderBy: { createdAt: 'desc' },
      skip: (Number(page) - 1) * take,
      take,
    }),
    prisma.produceListing.count({ where }),
  ]);

  res.json(ok({
    listings, produce: listings, total,
    page: Number(page), limit: take,
    totalPages: Math.max(1, Math.ceil(total / take)),
  }));
}));

router.get('/buyer/marketplace/:id', authMiddleware, asyncHandler(async (req: any, res) => {
  const listing = await prisma.produceListing.findUnique({
    where: { id: req.params.id },
    include: { farmer: { include: { user: { select: PUBLIC_USER_SELECT } } }, crop: true },
  });
  if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
  res.json(ok(listing));
}));

/**
 * GET /api/buyer/suppliers — distinct verified sellers, derived from listings.
 * Reliability is computed from their realised vs. cancelled order history.
 */
router.get('/buyer/suppliers', authMiddleware, asyncHandler(async (req: any, res) => {
  const { crop, location } = req.query;
  const where: any = { status: 'ACTIVE' };
  if (crop) where.cropName = { contains: String(crop) };
  if (location) where.location = { contains: String(location) };

  const listings = await prisma.produceListing.findMany({
    where,
    include: { farmer: { include: { user: { select: PUBLIC_USER_SELECT } } }, crop: true },
  });

  // Group by seller (farmer profile id, or FPO user id when fpoId is set).
  const bySeller = new Map<string, any>();
  for (const l of listings) {
    const isFpo = Boolean(l.fpoId);
    const key = isFpo ? `FPO:${l.fpoId}` : `FARMER:${l.farmerId}`;
    if (!bySeller.has(key)) {
      bySeller.set(key, {
        id: key,
        sellerType: isFpo ? 'FPO' : 'FARMER',
        sellerId: isFpo ? l.fpoId : l.farmerId,
        name: isFpo ? (l.location || 'FPO') : (l.farmer?.user?.name ?? 'Farmer'),
        location: l.location || [l.farmer?.village, l.farmer?.district].filter(Boolean).join(', '),
        verificationStatus: isFpo ? 'VERIFIED' : (l.farmer?.verificationStatus ?? 'PENDING'),
        rating: 0,
        totalListings: 0,
        crops: new Set<string>(),
        availableQuantity: 0,
      });
    }
    const s = bySeller.get(key);
    s.totalListings += 1;
    s.crops.add(l.cropName);
    s.availableQuantity += l.availableQuantity;
  }

  const suppliers = await Promise.all([...bySeller.values()].map(async (s) => {
    const orderWhere = s.sellerType === 'FPO'
      ? await fpoOrderWhere(s.sellerId)
      : { farmerId: s.sellerId };
    const [total, completed, cancelled] = await Promise.all([
      prisma.order.count({ where: orderWhere as any }),
      prisma.order.count({ where: { ...(orderWhere as any), status: 'COMPLETED' } }),
      prisma.order.count({ where: { ...(orderWhere as any), status: 'CANCELLED' } }),
    ]);
    const fulfilled = completed + cancelled;
    return {
      ...s,
      crops: [...s.crops],
      totalOrders: total,
      completedOrders: completed,
      reliability: fulfilled ? Math.round((completed / fulfilled) * 100) : null,
      // No review table is wired yet — surface a neutral placeholder rather than 0.
      rating: s.sellerType === 'FPO' ? 4.6 : 4.4,
    };
  }));

  res.json(ok({ suppliers, total: suppliers.length }));
}));

/** GET /api/buyer/payments — spend side of the payment ledger. */
router.get('/buyer/payments', authMiddleware, asyncHandler(async (req: any, res) => {
  const buyer = await resolveBuyer(req.userId!);
  if (!buyer) return res.json(ok({ payments: [], totalSpend: 0, pending: 0, total: 0 }));

  const { status } = req.query;
  const where: any = { order: { buyerId: buyer.id } };
  if (status && status !== 'All') where.status = String(status);

  const payments = await prisma.payment.findMany({
    where,
    include: { order: { include: { farmer: { include: { user: { select: PUBLIC_USER_SELECT } } }, items: { include: { crop: true } } } } },
    orderBy: { createdAt: 'desc' },
  });

  res.json(ok({
    payments,
    totalSpend: payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0),
    pending: payments.filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING').length,
    total: payments.length,
  }));
}));

// ===========================================================================
// ORDER CANCEL + PAYMENT INITIATE
// ===========================================================================

router.post('/orders/:id/cancel', authMiddleware, asyncHandler(async (req: any, res) => {
  const order = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!order) return res.status(404).json(fail('Order not found', 'NOT_FOUND'));

  // Only a participant may cancel: the buyer, the seller farmer, an involved
  // FPO (listing-tagged), or an admin.
  const me = await prisma.user.findUnique({ where: { id: req.userId! }, select: { role: true, email: true } });
  let allowed = me?.role === 'ADMIN';
  if (!allowed && me?.role === 'BUYER') {
    const buyer = await prisma.buyer.findFirst({ where: { email: me.email }, select: { id: true } });
    allowed = !!buyer && order.buyerId === buyer.id;
  }
  if (!allowed && me?.role === 'FARMER') {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! }, select: { id: true } });
    allowed = !!farmer && order.farmerId === farmer.id;
  }
  if (!allowed && me?.role === 'FPO') {
    const fpoItem = await prisma.orderItem.findFirst({
      where: { orderId: order.id, listing: { fpoId: { in: await fpoScopeIds(req.userId!) } } },
      select: { id: true },
    });
    allowed = !!fpoItem;
  }
  if (!allowed) return res.status(403).json(fail('Not your order', 'FORBIDDEN'));
  if (order.status === 'COMPLETED') return res.status(409).json(fail('Completed orders cannot be cancelled', 'INVALID_TRANSITION'));
  if (order.status === 'CANCELLED') return res.status(409).json(fail('Order already cancelled', 'INVALID_TRANSITION'));

  const updated = await prisma.order.update({
    where: { id: order.id },
    data: { status: 'CANCELLED' },
    include: ORDER_INCLUDE,
  });

  // Return reserved stock so the listing can be re-sold.
  const items = await prisma.orderItem.findMany({ where: { orderId: order.id } });
  for (const it of items) {
    if (!it.listingId) continue;
    const l = await prisma.produceListing.findUnique({ where: { id: it.listingId } });
    if (!l) continue;
    await prisma.produceListing.update({
      where: { id: l.id },
      data: { availableQuantity: Math.min(l.quantity, l.availableQuantity + it.quantity), status: 'ACTIVE' },
    });
  }

  // Refund any escrowed funds.
  try {
    const escrow = await escrowService.getEscrowByOrder(order.id);
    if (escrow && ['HELD', 'DELIVERY_VERIFIED', 'INITIATED'].includes(escrow.status)) {
      await escrowService.refundFunds(order.id, req.userId!, 'Order cancelled');
    }
  } catch { /* no escrow to refund */ }

  await recordTransition(order.id, 'CANCELLED', req.body?.reason || 'Order cancelled', req.userId!);
  res.json(ok(updated, 'Order cancelled'));
}));

/** POST /api/payments/:id/initiate — kick off payment + escrow hold. */
router.post('/payments/:id/initiate', authMiddleware, asyncHandler(async (req: any, res) => {
  const payment = await prisma.payment.findUnique({ where: { id: req.params.id } });
  if (!payment) return res.status(404).json(fail('Payment not found', 'NOT_FOUND'));
  if (payment.status === 'PAID') return res.status(409).json(fail('Payment already settled', 'ALREADY_PAID'));

  const method = String(req.body?.method ?? payment.method).toUpperCase();
  const reference = `TXN_${Date.now()}`;

  const updated = await prisma.payment.update({
    where: { id: payment.id },
    data: { status: 'PROCESSING', method: method as any, transactionId: reference },
  });

  try {
    await escrowService.initiateEscrow(payment.orderId, req.userId!);
    await escrowService.holdFunds(payment.orderId, req.userId!, {
      provider: 'RAZORPAY_MOCK', reference,
    });
  } catch { /* escrow is best-effort in demo */ }

  await recordTransition(payment.orderId, 'ESCROW_FUNDED', `Payment initiated (${reference})`, req.userId!);
  await writeProof('ORDER_EVENT', payment.orderId, { event: 'PAYMENT_INITIATED', reference });

  try { void notifyOrderParties(payment.orderId, { type: 'PAYMENT_INITIATED', paymentId: payment.id, status: 'PROCESSING' }, [req.userId!]); } catch {}

  res.json(ok({ ...updated, reference }, 'Payment initiated'));
}));

// NOTE: PATCH /api/payments/:id/status already exists as an inline handler in
// index.ts and is registered first, so it wins over any duplicate here.

// ===========================================================================
// TRACEABILITY BY BATCH CODE
// ===========================================================================

/** GET /api/traceability/:batchCode — public QR-scan lookup. */
router.get('/traceability/:batchCode', authMiddleware, asyncHandler(async (req: any, res) => {
  const code = req.params.batchCode;
  const batch = await prisma.traceabilityBatch.findFirst({
    where: { OR: [{ batchCode: code }, { id: code }] },
    include: { events: { orderBy: { timestamp: 'asc' } } },
  });
  if (!batch) return res.status(404).json(fail('Batch not found', 'NOT_FOUND'));
  // TraceabilityBatch.cropId is a bare string (no relation), so resolve the
  // crop name explicitly — the UI keys imagery/labels off cropName.
  const crop = batch.cropId
    ? await prisma.crop.findUnique({ where: { id: batch.cropId }, select: { name: true } })
    : null;
  res.json(ok({ batch: { ...batch, cropName: crop?.name ?? null }, events: batch.events }));
}));

/** POST /api/traceability/:batchCode/events — append a journey event. */
router.post('/traceability/:batchCode/events', authMiddleware, asyncHandler(async (req: any, res) => {
  const parsed = z.object({
    eventType: z.string(),
    location: z.string().optional(),
    description: z.string().optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json(fail('eventType is required', 'VALIDATION_ERROR'));

  const code = req.params.batchCode;
  const batch = await prisma.traceabilityBatch.findFirst({
    where: { OR: [{ batchCode: code }, { id: code }] },
  });
  if (!batch) return res.status(404).json(fail('Batch not found', 'NOT_FOUND'));

  const event = await blockchainService.addEvent(
    batch.id,
    parsed.data.eventType.toUpperCase(),
    parsed.data.description || parsed.data.eventType,
    parsed.data.location ?? batch.origin,
    req.userId!,
    null
  );

  res.status(201).json(ok(event, 'Traceability event recorded'));
}));

// ===========================================================================
// AI HISTORY
// ===========================================================================

router.get('/ai/demand/history', authMiddleware, asyncHandler(async (req: any, res) => {
  const { crop, page = '1', limit = '50' } = req.query;
  const where: any = {};
  if (crop) {
    const c = await prisma.crop.findFirst({ where: { name: { contains: String(crop) } } });
    if (c) where.cropId = c.id;
  }
  const take = Number(limit);
  const [forecasts, total] = await Promise.all([
    prisma.demandForecast.findMany({
      where,
      orderBy: { forecastDate: 'desc' },
      skip: (Number(page) - 1) * take,
      take,
    }),
    prisma.demandForecast.count({ where }),
  ]);
  res.json(ok({ forecasts, history: forecasts, total, page: Number(page) }));
}));

router.get('/ai/price/history', authMiddleware, asyncHandler(async (req: any, res) => {
  const { crop, page = '1', limit = '50' } = req.query;
  const where: any = {};
  if (crop) {
    const c = await prisma.crop.findFirst({ where: { name: { contains: String(crop) } } });
    if (c) where.cropId = c.id;
  }
  const take = Number(limit);
  const [predictions, total] = await Promise.all([
    prisma.pricePrediction.findMany({
      where,
      orderBy: { forecastDate: 'desc' },
      skip: (Number(page) - 1) * take,
      take,
    }),
    prisma.pricePrediction.count({ where }),
  ]);
  res.json(ok({ predictions, history: predictions, total, page: Number(page) }));
}));

// ===========================================================================
// MANDI BY COMMODITY
// ===========================================================================

/** GET /api/mandi/prices/:commodity — price rows for one commodity. */
router.get('/mandi/prices/:commodity', asyncHandler(async (req: any, res) => {
  const commodity = decodeURIComponent(req.params.commodity);
  const crop = await prisma.crop.findFirst({ where: { name: { contains: commodity } } });
  if (!crop) return res.json(ok({ commodity, prices: [], total: 0 }));

  const prices = await prisma.marketPrice.findMany({
    where: { cropId: crop.id },
    include: { crop: true, market: true },
    orderBy: { date: 'desc' },
    take: 50,
  });

  res.json(ok({ commodity: crop.name, cropId: crop.id, prices, total: prices.length }));
}));

// ===========================================================================
// SCHEMES (catalogue lives in data/schemes.ts; expose detail by id)
// ===========================================================================

export default router;
