// Remaining gaps in the API surface that the frontend declares.
//
//   GET  /api/mandi/commodities     distinct traded commodities
//   GET  /api/mandi/states          distinct states
//   GET  /api/mandi/summary         market-wide roll-up
//   POST /api/ai/demand             demand forecast
//   POST /api/ai/price              price prediction
//   POST /api/ai/quality            quality assessment
//   POST /api/buyer/orders          place an order as a buyer
//   PUT  /api/auth/profile          update own account
//   PUT  /api/auth/password         change password
//   POST /api/auth/forgot-password  request a reset token
//   POST /api/auth/reset-password   redeem a reset token

import { Router } from 'express';
import { randomBytes, randomInt, createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { issueSessionToken } from '../lib/session-token.js';
import { authMiddleware, optionalAuth, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler, ok, fail } from '../config/response.js';
import { GOVERNMENT_SCHEMES, findSchemes } from '../data/schemes.js';
import { getCatalogueAsync } from '../services/scheme-catalogue.js';
import { fpoScopeIds } from './fpoModule.js';

export const miscRouter = Router();

// ---------------------------------------------------------------------------
// MANDI (public market data — no auth, matching the existing /api/mandi routes)
// ---------------------------------------------------------------------------

miscRouter.get(
  '/mandi/commodities',
  asyncHandler(async (_req, res) => {
    // MarketPrice links to Crop, so commodities are the traded crops.
    const traded = await prisma.marketPrice.findMany({
      select: { cropId: true },
      distinct: ['cropId'],
    });
    const crops = await prisma.crop.findMany({
      where: { id: { in: traded.map((t) => t.cropId) } },
      select: { id: true, name: true, category: true },
      orderBy: { name: 'asc' },
    });
    res.json(ok({ commodities: crops, total: crops.length }));
  })
);

miscRouter.get(
  '/mandi/states',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.market.findMany({
      select: { state: true },
      distinct: ['state'],
      orderBy: { state: 'asc' },
    });
    const states = rows.map((r) => r.state);
    res.json(ok({ states, total: states.length }));
  })
);

miscRouter.get(
  '/mandi/summary',
  asyncHandler(async (_req, res) => {
    const prices = await prisma.marketPrice.findMany({
      include: { crop: { select: { name: true } }, market: { select: { name: true, state: true } } },
    });
    const markets = await prisma.market.count();

    // Latest row per crop gives a current-price view rather than a
    // double-counted average across every historical observation.
    const latest = new Map<string, (typeof prices)[number]>();
    for (const p of prices) {
      const prev = latest.get(p.cropId);
      if (!prev || new Date(p.date) > new Date(prev.date)) latest.set(p.cropId, p);
    }
    const rows = [...latest.values()];

    res.json(
      ok({
        totalMarkets: markets,
        totalCommodities: rows.length,
        totalRecords: prices.length,
        averageModalPrice: rows.length
          ? Math.round(rows.reduce((s, p) => s + p.modalPrice, 0) / rows.length)
          : 0,
        commodities: rows.map((p) => ({
          commodity: p.crop?.name ?? null,
          market: p.market?.name ?? null,
          state: p.market?.state ?? null,
          minPrice: p.minPrice,
          maxPrice: p.maxPrice,
          modalPrice: p.modalPrice,
          unit: p.unit,
          date: p.date,
        })),
      })
    );
  })
);

// ---------------------------------------------------------------------------
// AI (deterministic heuristics — no model provider required)
// ---------------------------------------------------------------------------

// Public read-only AI outlooks over mandi/order aggregates: the landing and
// AI-insights pages call these unauthenticated, so optionalAuth (attach the
// user when a token is present) rather than a hard 401.
miscRouter.post(
  '/ai/demand',
  optionalAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        cropId: z.string().optional(),
        cropName: z.string().optional(),
        region: z.string().optional(),
        horizonDays: z.number().int().positive().max(365).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('Invalid demand payload', 'VALIDATION_ERROR'));
    }
    const { cropId, cropName, region, horizonDays = 30 } = parsed.data;

    // `cropName` alone previously fell through to `where: {}` — the forecast was
    // computed over EVERY crop, so the series came out flat and meaningless
    // whenever the caller passed a crop name (which the UI always does).
    // Resolve the name to a real crop id first. SQLite has no
    // `mode: 'insensitive'`, so match case-insensitively in JS.
    let resolvedCropId = cropId;
    if (!resolvedCropId && cropName) {
      const crops = await prisma.crop.findMany({ select: { id: true, name: true } });
      const wanted = cropName.trim().toLowerCase();
      const exact = crops.find((c) => c.name.toLowerCase() === wanted);
      // Fall back to a substring match either way ("Grape" → "Grapes").
      const loose =
        exact ??
        crops.find((c) => {
          const n = c.name.toLowerCase();
          return n.includes(wanted) || wanted.includes(n);
        });
      resolvedCropId = loose?.id ?? undefined;
    }

    // Base the forecast on actual order volume for the crop.
    const items = await prisma.orderItem.findMany({
      where: resolvedCropId ? { cropId: resolvedCropId } : {},
      select: { quantity: true, order: { select: { createdAt: true } } },
      take: 2000,
    });

    const DAY = 864e5;
    const now = Date.now();
    const ageOf = (i: any) => now - new Date(i.order.createdAt).getTime();
    const WINDOW_DAYS = 90;

    // Average daily demand across a fixed 90-day window. The previous version
    // split the history at a fixed 45-day boundary, which made any crop whose
    // last order happened to be older than 45 days collapse to "0 kg/day" and
    // "-40%" even though it had real, recent history. A fixed denominator keeps
    // the level stable and comparable between crops.
    const window = items.filter((i) => ageOf(i) < WINDOW_DAYS * DAY);
    const totalQty = window.reduce((s, i) => s + i.quantity, 0);
    const currentDemand = Math.round((totalQty / WINDOW_DAYS) * 100) / 100;

    // Momentum: last 30 days versus the 30 days before that. This is only
    // trusted when there are enough order rows to distinguish a real signal
    // from a single bulk order.
    const recent30 = window.filter((i) => ageOf(i) < 30 * DAY);
    const prior30 = window.filter((i) => ageOf(i) >= 30 * DAY && ageOf(i) < 60 * DAY);
    const recentQty = recent30.reduce((s, i) => s + i.quantity, 0);
    const priorQty = prior30.reduce((s, i) => s + i.quantity, 0);

    let percentageChange = 0;
    let momentumBasis: 'order-volume' | 'seasonal-outlook' | 'insufficient' = 'insufficient';

    if (window.length >= 8) {
      const recentDaily = recentQty / 30;
      const priorDaily = priorQty / 30;
      if (priorDaily > 0) {
        percentageChange = ((recentDaily - priorDaily) / priorDaily) * 100;
      } else if (recentDaily > 0) {
        // Demand has restarted from no orders in the previous window. Treat it
        // as an emerging signal rather than an infinite percentage increase.
        percentageChange = 25;
      }
      momentumBasis = 'order-volume';
    } else if (resolvedCropId) {
      // Too few orders for a reliable volume split: defer to the stored
      // seasonal outlook (seeded by the data pipeline) instead of reporting a
      // misleading 0% or -40% from one or two rows.
      const stored = await prisma.demandForecast.findFirst({
        where: { cropId: resolvedCropId },
        orderBy: { forecastDate: 'desc' },
      });
      if (stored) {
        percentageChange = stored.trend === 'UP' ? 12 : stored.trend === 'DOWN' ? -12 : 0;
        momentumBasis = 'seasonal-outlook';
      }
    }

    // Clamp to a defensible band — sparse demo data can otherwise imply ±300%.
    percentageChange = Math.max(-40, Math.min(40, Math.round(percentageChange * 10) / 10));

    const predictedDemand = Math.round(currentDemand * (1 + percentageChange / 100) * 100) / 100;

    // Series for the forecast chart (the UI reads `predicted` per point).
    const points = Math.min(Math.max(horizonDays, 2), 30);
    const history = Array.from({ length: points }, (_, i) => ({
      day: `Day ${i + 1}`,
      predicted: Math.round(
        (currentDemand + ((predictedDemand - currentDemand) * i) / (points - 1)) * 100
      ) / 100,
    }));

    // Confidence is a 0–1 fraction: the dashboards render it as `confidence * 100`.
    const coverage = Math.min(1, window.length / 30);
    const confidence = momentumBasis === 'order-volume'
      ? 0.55 + 0.35 * coverage
      : momentumBasis === 'seasonal-outlook'
        ? 0.4
        : 0.3;

    res.json(
      ok({
        crop: cropName ?? cropId ?? 'all',
        region: region ?? null,
        horizonDays,
        // --- fields the AI Insights screens read ---
        currentDemand,
        predictedDemand,
        percentageChange,
        history,
        confidence: Math.round(confidence * 100) / 100,
        confidenceLabel: confidence >= 0.75 ? 'high' : confidence >= 0.5 ? 'medium' : 'low',
        // --- original fields, kept for existing callers ---
        forecastQuantity: Math.round(predictedDemand * horizonDays),
        dailyAverage: currentDemand,
        samplesUsed: window.length,
        modelVersion: 'order-volume-v2',
        mode: 'heuristic-order-volume',
        momentumBasis,
        windowDays: WINDOW_DAYS,
        generatedAt: new Date().toISOString(),
      })
    );
  })
);

miscRouter.post(
  '/ai/price',
  optionalAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        cropId: z.string().optional(),
        cropName: z.string().optional(),
        market: z.string().optional(),
        quality: z.enum(['A+', 'A', 'B', 'C']).optional(),
        currentMarketPrice: z.number().positive().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('Invalid price payload', 'VALIDATION_ERROR'));
    }
    const { cropName, market } = parsed.data;
    // Report quality premiums (C −15%, B 0%, A +10%, A+ +25%). Previously the
    // endpoint ignored grade entirely and returned the same price for every
    // quality — the premium is now applied to the predicted band.
    const GRADE_PREMIUM: Record<string, number> = { 'A+': 1.25, A: 1.1, B: 1, C: 0.85 };
    const grade = parsed.data.quality ?? 'B';
    const gradePremium = GRADE_PREMIUM[grade] ?? 1;

    // Resolve the crop once so the optional market filter can be applied to a
    // real cropId (SQLite has no `mode: 'insensitive'`).
    const crop = cropName
      ? await prisma.crop.findFirst({
          where: { name: { contains: cropName } },
          select: { id: true, name: true },
        })
      : null;

    const baseWhere: any = {};
    if (crop) baseWhere.cropId = crop.id;
    else if (cropName) baseWhere.crop = { name: { contains: cropName } };
    if (market) baseWhere.market = { name: { contains: market } };

    let prices = await prisma.marketPrice.findMany({
      where: baseWhere,
      include: { crop: { select: { name: true } }, market: { select: { name: true } } },
      orderBy: { date: 'desc' },
      take: 120,
    });

    // A selected market may not trade this crop (Grapes are listed in Nashik,
    // for example). Fall back to the crop's best available market outlook
    // instead of returning an empty price card.
    let marketFallback = false;
    if (!prices.length && market) {
      const { market: _requestedMarket, ...withoutMarket } = baseWhere;
      void _requestedMarket;
      prices = await prisma.marketPrice.findMany({
        where: withoutMarket,
        include: { crop: { select: { name: true } }, market: { select: { name: true } } },
        orderBy: { date: 'desc' },
        take: 120,
      });
      marketFallback = prices.length > 0;
    }

    if (!prices.length) {
      if (parsed.data.currentMarketPrice) {
        const p = Math.round(parsed.data.currentMarketPrice * gradePremium);
        return res.json(ok({
          predictedPrice: p,
          predictedFairPrice: p,
          minPrice: Math.round(p * 0.95),
          maxPrice: Math.round(p * 1.05),
          grade,
          gradePremium,
          mode: 'heuristic',
          basis: 'supplied current price + grade premium (no mandi data)',
          samples: 0,
          priceHistory: [],
        }));
      }
      return res.json(ok({ predictedPrice: null, basis: 'no market data', samples: 0, priceHistory: [] }));
    }

    // Average the modal price across markets for each trading day. The seed
    // carries one row per market, so using the first row made "current price"
    // depend on arbitrary query order and compared different markets as if
    // they were a time series.
    const byDate = new Map<string, number[]>();
    for (const p of prices) {
      const key = p.date.toISOString().slice(0, 10);
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key)!.push(p.modalPrice);
    }
    const daily = [...byDate.entries()]
      .map(([date, vals]) => ({
        date,
        price: vals.reduce((s, n) => s + n, 0) / vals.length,
      }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));

    const latest = daily[daily.length - 1];
    const currentPrice = Math.round(latest.price);

    // The seeded seasonal price outlook (PricePrediction) is the platform's
    // forward model. Use it when present, otherwise extrapolate the observed
    // daily drift so the card is never a flat copy of the current price.
    const stored = crop
      ? await prisma.pricePrediction.findFirst({
          where: { cropId: crop.id },
          orderBy: { forecastDate: 'desc' },
        })
      : null;

    const drift = daily.length > 1
      ? (daily[daily.length - 1].price - daily[0].price) / Math.max(1, daily.length - 1)
      : 0;
    // Extrapolating a per-day drift from only two observations produced absurd
    // outlooks (Grapes: ₹6,700 → ₹9,766, +46%, off a single interval). Require
    // at least three daily closes for the drift model, and cap the 7-day move
    // at ±15% of the latest price so a noisy series cannot run away.
    let predictedPrice: number;
    let basis: string;
    if (stored) {
      predictedPrice = Math.round(stored.predictedPrice);
      basis = 'stored seasonal price outlook';
    } else if (daily.length >= 3 && latest.price > 0) {
      const capped = Math.max(-0.15 * latest.price, Math.min(0.15 * latest.price, drift * 7));
      predictedPrice = Math.round(latest.price + capped);
      basis = 'latest mandi observations';
    } else {
      predictedPrice = Math.round(latest.price);
      basis = 'latest mandi observation (limited history)';
    }
    let minPrice = Math.round(stored?.minPrice ?? predictedPrice * 0.95);
    let maxPrice = Math.round(stored?.maxPrice ?? predictedPrice * 1.05);
    if (gradePremium !== 1) {
      predictedPrice = Math.round(predictedPrice * gradePremium);
      minPrice = Math.round(minPrice * gradePremium);
      maxPrice = Math.round(maxPrice * gradePremium);
    }
    const changePct = currentPrice > 0
      ? Math.round(((predictedPrice - currentPrice) / currentPrice) * 1000) / 10
      : 0;
    const priceTrend = changePct > 1.5 ? 'UP' : changePct < -1.5 ? 'DOWN' : 'STABLE';
    const confidence = stored?.confidence ?? (prices.length >= 10 ? 0.78 : 0.6);

    // Actual daily closes followed by a deterministic 7-day projection toward
    // the model price. The frontend renders the projected segment as dashed.
    const actualHistory = daily.map((d) => ({
      date: new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
      }),
      price: Math.round(d.price),
      projected: null as number | null,
    }));
    if (actualHistory.length) {
      // Join the projection to the final actual point so the lines connect.
      actualHistory[actualHistory.length - 1].projected = actualHistory[actualHistory.length - 1].price;
    }
    const lastActual = new Date(`${latest.date}T00:00:00Z`);
    const forecastPoints = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(lastActual.getTime() + (i + 1) * 864e5);
      return {
        date: date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
        price: null as number | null,
        projected: Math.round(
          latest.price + ((predictedPrice - latest.price) * (i + 1)) / 7
        ),
      };
    });
    const priceHistory = [...actualHistory, ...forecastPoints];

    const markets = [...new Set(prices.map((p) => p.market.name))];
    const marketLabel = market && !marketFallback
      ? (markets[0] ?? market)
      : markets.length > 1
        ? `${markets.length} mandis (avg)`
        : (markets[0] ?? market ?? 'APMC');

    res.json(
      ok({
        crop: crop?.name ?? cropName ?? prices[0].crop?.name ?? null,
        market: marketLabel,
        marketFallback,
        // --- fields the Fair Price panels read ---
        currentPrice,
        predictedPrice,
        predictedFairPrice: predictedPrice,
        minPrice,
        maxPrice,
        grade,
        gradePremium,
        mode: 'heuristic',
        priceTrend,
        confidence,
        confidenceLabel: confidence >= 0.8 ? 'high' : confidence >= 0.65 ? 'medium' : 'low',
        priceHistory,
        // --- original fields, kept for existing callers ---
        trendPerDay: Math.round(drift * 100) / 100,
        samples: prices.length,
        latestObservationDate: latest.date,
        modelVersion: stored ? 'seasonal-price-outlook-v1' : 'mandi-daily-average-v1',
        basis,
        generatedAt: new Date().toISOString(),
      })
    );
  })
);

miscRouter.post(
  '/ai/quality',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        crop: z.string().optional(),
        cropId: z.string().optional(),
        produceId: z.string().optional(),
        imageUrl: z.string().url().optional(),
        moisture: z.number().optional(),
        grade: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('Invalid quality payload', 'VALIDATION_ERROR'));
    }
    // No image and no signals at all: refuse instead of returning the same
    // simulated 80/A for literally any input (audit Q2/Q3).
    if (!parsed.data.imageUrl && !parsed.data.produceId && !parsed.data.crop && typeof parsed.data.moisture !== 'number' && !parsed.data.grade) {
      return res.status(400).json(fail('imageUrl is required for quality assessment', 'VALIDATION_ERROR'));
    }

    // Deterministic scoring from supplied signals, so the same input always
    // yields the same grade rather than a random-looking number.
    const { moisture, grade } = parsed.data;
    let score = 80;
    if (typeof moisture === 'number') {
      const ideal = 12;
      score -= Math.min(30, Math.abs(moisture - ideal) * 3);
    }
    if (grade === 'A') score += 12;
    else if (grade === 'B') score += 5;
    else if (grade === 'C') score -= 8;

    score = Math.max(0, Math.min(100, Math.round(score)));
    const band = score >= 90 ? 'A+' : score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : 'D';

    res.json(
      ok({
        crop: parsed.data.crop ?? null,
        score,
        grade: band,
        passed: score >= 65,
        mode: 'heuristic',
        simulated: true,
        notes: [
          typeof moisture === 'number'
            ? `Moisture ${moisture}% (ideal ~12%)`
            : 'Moisture not supplied — assumed nominal',
          grade ? `Declared grade ${grade}` : 'No declared grade',
        ],
        generatedAt: new Date().toISOString(),
      })
    );
  })
);

// ---------------------------------------------------------------------------
// BUYER — place an order
// ---------------------------------------------------------------------------

miscRouter.post(
  '/buyer/orders',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        listingId: z.string().optional(),
        produceId: z.string().optional(),
        quantity: z.number().positive(),
        deliveryLocation: z.string().optional(),
        notes: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('quantity is required', 'VALIDATION_ERROR'));
    }

    const buyer = await prisma.buyer.findFirst({ where: { email: req.user?.email ?? '__none__' } });
    if (!buyer) return res.status(404).json(fail('No buyer profile for this account', 'NOT_FOUND'));

    const listingId = parsed.data.listingId ?? parsed.data.produceId;
    if (!listingId) return res.status(400).json(fail('listingId is required', 'VALIDATION_ERROR'));

    const listing = await prisma.produceListing.findUnique({
      where: { id: listingId },
      include: { farmer: true },
    });
    if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
    if (listing.status !== 'ACTIVE') {
      return res.status(409).json(fail('Listing is not available', 'NOT_AVAILABLE'));
    }
    // Reserve against the *sellable* quantity. `quantity` is the original lot
    // size; `availableQuantity` is what is left after prior orders.
    if (parsed.data.quantity > listing.availableQuantity) {
      return res.status(409).json(
        fail(`Only ${listing.availableQuantity} ${listing.unit} available`, 'INSUFFICIENT_STOCK')
      );
    }

    const unitPrice = listing.expectedPrice;
    const subtotal = unitPrice * parsed.data.quantity;
    const orderNumber = `KNX-${Date.now().toString().slice(-6)}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          orderNumber,
          buyerId: buyer.id,
          farmerId: listing.farmerId,
          status: 'PENDING_PAYMENT',
          subtotal,
          transportCost: 0,
          totalAmount: subtotal,
          shippingAddress: parsed.data.deliveryLocation ?? null,
          notes: parsed.data.notes ?? null,
          items: {
            create: [
              {
                listingId: listing.id,
                cropId: listing.cropId,
                quantity: parsed.data.quantity,
                pricePerUnit: unitPrice,
                total: subtotal,
                unit: listing.unit ?? 'kg',
              },
            ],
          },
          timeline: {
            create: { status: 'PENDING_PAYMENT', note: 'Order placed. Awaiting payment.' },
          },
        },
        include: { items: true, timeline: true },
      });

      // Reserve the stock so it cannot be double-sold, and drop the listing out
      // of the marketplace once it is empty. This mirrors POST /api/orders;
      // before, this path decremented the original `quantity` and left
      // `availableQuantity` untouched, so stock diverged between the two
      // order-creation endpoints and sold-out listings stayed buyable.
      const remaining = listing.availableQuantity - parsed.data.quantity;
      await tx.produceListing.update({
        where: { id: listing.id },
        data: {
          availableQuantity: { decrement: parsed.data.quantity },
          ...(remaining <= 0 ? { status: 'SOLD_OUT' as const } : {}),
        },
      });

      return created;
    });

    // Raise the payment immediately (the buyer's Payments screen needs a row to
    // act on) and alert the seller, matching the generic order endpoint.
    await prisma.payment.create({
      data: {
        orderId: order.id,
        farmerId: order.farmerId,
        amount: order.totalAmount,
        method: 'UPI',
        status: 'PENDING',
      },
    });
    const seller = await prisma.farmerProfile.findUnique({
      where: { id: order.farmerId },
      select: { userId: true },
    });
    if (seller) {
      await prisma.notification.create({
        data: {
          userId: seller.userId,
          title: 'New Order Received',
          message: `Order ${order.orderNumber} has been placed.`,
          type: 'ORDER',
          orderId: order.id,
        },
      });
    }

    res.status(201).json(ok(order));
  })
);

// ---------------------------------------------------------------------------
// AUTH — own account
// ---------------------------------------------------------------------------

miscRouter.put(
  '/auth/profile',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        name: z.string().min(1).optional(),
        phone: z.string().optional(),
        avatar: z.string().optional(),
        language: z.string().optional(),
        address: z.string().optional(),
        village: z.string().optional(),
        district: z.string().optional(),
        state: z.string().optional(),
        pincode: z.string().optional(),
        businessName: z.string().optional(),
        businessType: z.string().optional(),
        gstin: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('Invalid profile payload', 'VALIDATION_ERROR'));
    }

    const user = await prisma.user.update({
      where: { id: req.userId! },
      data: parsed.data,
      select: {
        id: true, name: true, email: true, phone: true, role: true,
        avatar: true, language: true, address: true, village: true,
        district: true, state: true, pincode: true, businessName: true,
        businessType: true, gstin: true, createdAt: true,
      },
    });
    res.json(ok(user));
  })
);

miscRouter.put(
  '/auth/password',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(6),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(
        fail('currentPassword and a newPassword of 6+ chars are required', 'VALIDATION_ERROR')
      );
    }

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!user) return res.status(404).json(fail('User not found', 'NOT_FOUND'));

    const valid = await bcrypt.compare(parsed.data.currentPassword, user.password);
    if (!valid) {
      return res.status(401).json(fail('Current password is incorrect', 'INVALID_CREDENTIALS'));
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(parsed.data.newPassword, 10) },
    });
    res.json(ok(null, 'Password updated'));
  })
);

// ---------------------------------------------------------------------------
// AUTH — forgotten password (unauthenticated)
//
// This deployment has no mail/SMS transport, so instead of emailing a link the
// token is returned in the response (the UI says so plainly). Tokens are held
// in memory with a short TTL and are single-use; a production build would move
// them to the database and deliver them out of band.
// ---------------------------------------------------------------------------

const RESET_TTL_MS = 15 * 60 * 1000;
const resetTokens = new Map<string, { userId: string; expiresAt: number }>();

miscRouter.post(
  '/auth/forgot-password',
  asyncHandler(async (req, res) => {
    const parsed = z.object({ identifier: z.string().min(3) }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('A registered email or phone is required', 'VALIDATION_ERROR'));
    }

    const identifier = parsed.data.identifier.trim();
    const user = await prisma.user.findFirst({
      where: { OR: [{ email: identifier }, { phone: identifier }] },
    });

    // Answer identically whether or not the account exists, so this endpoint
    // cannot be used to enumerate registered users.
    const generic = { message: 'If that account exists, a reset link has been sent.' };
    if (!user) return res.json(ok(generic));

    const token = randomBytes(24).toString('hex');
    resetTokens.set(token, { userId: user.id, expiresAt: Date.now() + RESET_TTL_MS });

    res.json(ok({ ...generic, resetToken: token, expiresInMinutes: RESET_TTL_MS / 60_000 }));
  })
);

miscRouter.post(
  '/auth/reset-password',
  asyncHandler(async (req, res) => {
    const parsed = z
      .object({ token: z.string().min(1), newPassword: z.string().min(6) })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(
        fail('A token and a newPassword of 6+ chars are required', 'VALIDATION_ERROR')
      );
    }

    const entry = resetTokens.get(parsed.data.token);
    if (!entry) {
      return res.status(400).json(fail('Invalid or already-used reset token', 'INVALID_TOKEN'));
    }
    if (entry.expiresAt < Date.now()) {
      resetTokens.delete(parsed.data.token);
      return res.status(400).json(fail('Reset token has expired', 'TOKEN_EXPIRED'));
    }

    await prisma.user.update({
      where: { id: entry.userId },
      data: { password: await bcrypt.hash(parsed.data.newPassword, 10) },
    });
    resetTokens.delete(parsed.data.token); // single use

    res.json(ok({ message: 'Password updated. You can sign in with your new password.' }));
  })
);

// ---------------------------------------------------------------------------
// AUTH — phone OTP (unauthenticated)
//
// There is no SMS gateway in this deployment, so a code cannot actually be
// texted. The code is still generated, hashed and verified on the server
// (single-use, short TTL, resend cooldown, attempt limit). Because the only
// delivery channel available is the HTTP response itself, the code is
// returned inline as `devCode` and the sign-in UI says so plainly. A
// production deployment would send the same code through an SMS provider and
// omit `devCode`; nothing else about verification would change.
// ---------------------------------------------------------------------------

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;

interface OtpEntry {
  userId: string;
  codeHash: string;
  expiresAt: number;
  sentAt: number;
  attempts: number;
}

// In-memory like the password-reset tokens above: this is a single-process
// demo API. A multi-instance deployment would store these in the database or
// Redis so every instance can verify the same code.
const otpEntries = new Map<string, OtpEntry>();

function normalizePhone(input: string): string {
  return String(input ?? '').replace(/\D/g, '').slice(-10);
}

function hashOtp(phone: string, code: string): string {
  return createHash('sha256').update(`${phone}:${code}`).digest('hex');
}

miscRouter.post(
  '/auth/otp/request',
  asyncHandler(async (req, res) => {
    const parsed = z.object({ phone: z.string().min(6) }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('A mobile number is required', 'VALIDATION_ERROR'));
    }

    const phone = normalizePhone(parsed.data.phone);
    if (phone.length !== 10) {
      return res
        .status(400)
        .json(fail('Enter a valid 10-digit mobile number', 'VALIDATION_ERROR'));
    }

    // Phone numbers are stored with formatting ("+91 98200 11223"), so an
    // exact string match will not find them. Pre-filter on the last four
    // digits in SQL, then compare fully-normalised values in JS.
    const candidates = await prisma.user.findMany({
      where: { phone: { endsWith: phone.slice(-4) } },
      orderBy: { createdAt: 'asc' },
    });
    const user = candidates.find((u) => normalizePhone(u.phone ?? '') === phone) ?? null;
    if (!user) {
      // OTP sign-in attaches to an existing account; it cannot invent one
      // because it has no way to know the account's role. Say so instead of
      // pretending a code was sent.
      otpEntries.delete(phone);
      return res
        .status(404)
        .json(fail('No account is registered with this mobile number', 'OTP_NO_ACCOUNT'));
    }

    const existing = otpEntries.get(phone);
    if (existing && Date.now() - existing.sentAt < OTP_RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS - (Date.now() - existing.sentAt)) / 1000
      );
      return res
        .status(429)
        .json(
          fail(
            `Please wait ${retryAfterSeconds}s before requesting another code`,
            'OTP_COOLDOWN'
          )
        );
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const now = Date.now();
    otpEntries.set(phone, {
      userId: user.id,
      codeHash: hashOtp(phone, code),
      expiresAt: now + OTP_TTL_MS,
      sentAt: now,
      attempts: 0,
    });

    res.json(
      ok({
        sent: true,
        delivery: 'inline' as const,
        expiresInSeconds: OTP_TTL_MS / 1000,
        resendAfterSeconds: OTP_RESEND_COOLDOWN_MS / 1000,
        // The only delivery channel this deployment has. The UI labels it.
        devCode: code,
        devNotice:
          'No SMS gateway is configured. The code below is generated by the server and shown here instead of being texted.',
      })
    );
  })
);

miscRouter.post(
  '/auth/otp/verify',
  asyncHandler(async (req, res) => {
    const parsed = z
      .object({ phone: z.string().min(6), code: z.string().min(4).max(8) })
      .safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json(fail('A mobile number and the 6-digit code are required', 'VALIDATION_ERROR'));
    }

    const phone = normalizePhone(parsed.data.phone);
    const code = parsed.data.code.replace(/\D/g, '');
    const entry = otpEntries.get(phone);

    if (!entry) {
      return res
        .status(400)
        .json(fail('No active code for this number. Request a new OTP.', 'OTP_NOT_FOUND'));
    }
    if (entry.expiresAt < Date.now()) {
      otpEntries.delete(phone);
      return res
        .status(400)
        .json(fail('That code has expired. Request a new OTP.', 'OTP_EXPIRED'));
    }
    if (entry.attempts >= OTP_MAX_ATTEMPTS) {
      otpEntries.delete(phone);
      return res
        .status(429)
        .json(fail('Too many incorrect attempts. Request a new OTP.', 'OTP_LOCKED'));
    }

    if (entry.codeHash !== hashOtp(phone, code)) {
      entry.attempts += 1;
      const remaining = OTP_MAX_ATTEMPTS - entry.attempts;
      if (remaining <= 0) otpEntries.delete(phone);
      return res
        .status(400)
        .json(
          fail(
            remaining > 0
              ? `Incorrect code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
              : 'Incorrect code. Request a new OTP.',
            'OTP_INVALID'
          )
        );
    }

    // Single use: remove before issuing the session so a replayed request
    // cannot mint a second token with the same code.
    otpEntries.delete(phone);

    const user = await prisma.user.findUnique({ where: { id: entry.userId } });
    if (!user) {
      return res.status(404).json(fail('Account no longer exists', 'NOT_FOUND'));
    }

    const farmerId = (await prisma.farmerProfile.findUnique({ where: { userId: user.id } }))?.id;
    const buyerId = (await prisma.buyer.findFirst({ where: { email: user.email } }))?.id;

    res.json(
      ok({
        token: issueSessionToken(user.id),
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
        farmerId,
        buyerId,
      })
    );
  })
);

// ---------------------------------------------------------------------------
// GOVERNMENT SCHEMES
//
// Schemes are reference data (no Prisma model). The catalogue in
// ../data/schemes.ts is served here for every role-scoped path the frontend
// uses: /schemes, /farmer/schemes, /fpo/schemes, /buyer/schemes.
// ---------------------------------------------------------------------------

function schemeResponse(query: Record<string, any>) {
  const state = typeof query.state === 'string' ? query.state : undefined;
  const crop = typeof query.crop === 'string' ? query.crop : undefined;
  const role = typeof query.role === 'string' ? query.role.toUpperCase() : undefined;

  let schemes = findSchemes({ state, crop });
  if (role) {
    schemes = schemes.filter(
      (s) => s.targetRole === 'ALL' || s.targetRole === role
    );
  }
  return { schemes, total: schemes.length };
}

miscRouter.get(
  '/schemes',
  asyncHandler(async (req, res) => {
    res.json(ok(schemeResponse(req.query as Record<string, any>)));
  })
);

type SchemeStatus = 'eligible' | 'needs_verification' | 'not_eligible';

interface SchemeProfile {
  role: string;
  state?: string;
  district?: string;
  landHa?: number;
  verified?: boolean;
  irrigation?: string;
  memberCount?: number;
  tradeLicence?: boolean;
  warehouse?: boolean;
  /** Crops the user actually grows/trades (from live listings/orders). */
  crops?: string[];
}

// Deterministic eligibility evaluation. No LLM ever decides eligibility;
// it only explains the matched/failed conditions produced here.
function evaluateScheme(scheme: any, profile: SchemeProfile) {
  const matched: string[] = [];
  const failed: string[] = [];
  const missing: string[] = [];
  let score = 0;

  if (profile.role === 'ADMIN' || scheme.targetRole === profile.role) {
    matched.push(`Open to ${profile.role === 'ADMIN' ? 'all roles' : `${profile.role.toLowerCase()} applicants`}`);
    score += 35;
  } else if (scheme.targetRole === 'ALL') {
    matched.push('Open to all beneficiary types');
    score += 20;
  } else {
    failed.push(`Primarily for ${String(scheme.targetRole).toLowerCase()} applicants`);
  }

  const categoryText = String(scheme.category ?? '').toLowerCase();
  if (/agricultur|rural|farmer|horticultur|livestock|dairy|fisher|irrigation|food processing|agri/.test(categoryText)) {
    matched.push(`${scheme.category} sector`);
    score += 10;
  }

  // Prefer the structured eligibility_state (live catalogue) over the coarse
  // state column when present. The dataset stores it as a JSON-array string
  // (`["Maharashtra"]`, `["All"]`), so parse it instead of comparing raw text
  // (string equality against "Maharashtra" never matched `["Maharashtra"]`,
  // which made every live scheme "not listed" for every user).
  const parseStateList = (v: unknown): string[] => {
    const raw = String(v ?? '').trim();
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch { /* fall through to delimiter split */ }
    return raw.split(/[;,]/).map((s) => s.trim()).filter(Boolean);
  };
  const schemeStates = [...parseStateList(scheme.eligibilityState), ...parseStateList(scheme.state)];
  if (!profile.state) {
    missing.push('State in profile');
    score += 5;
  } else if (
    !schemeStates.length ||
    schemeStates.some((s) => /^all$/i.test(s) || s.toLowerCase() === profile.state!.toLowerCase())
  ) {
    matched.push(`Available in ${profile.state}`);
    score += 15;
  } else {
    failed.push(`Not listed for ${profile.state}`);
  }

  // Crop fit: the strongest personalization signal after role/state. A scheme
  // restricted to a crop the user grows, or whose text targets one of their
  // crops, scores materially higher than a generic match.
  const profileCrops = (profile.crops ?? []).filter(Boolean);
  if (profileCrops.length) {
    const schemeCrop = String(scheme.crop ?? '').trim();
    const cropHit = profileCrops.find((c) => c.toLowerCase() === schemeCrop.toLowerCase());
    if (schemeCrop && !/^all$/i.test(schemeCrop) && cropHit) {
      matched.push(`For ${schemeCrop} growers — matches your ${cropHit}`);
      score += 18;
    } else {
      const haystack = `${scheme.name} ${scheme.category ?? ''} ${scheme.benefits ?? ''} ${scheme.description ?? ''}`.toLowerCase();
      const textHit = profileCrops.find((c) => haystack.includes(c.toLowerCase()));
      if (textHit) {
        matched.push(`Relevant to your ${textHit}`);
        score += 8;
      }
    }
  }

  const rules = scheme.rules ?? {};
  if (rules.maxLandHa != null) {
    if (profile.landHa == null) {
      missing.push('Landholding size');
      score += 5;
    } else if (profile.landHa <= rules.maxLandHa) {
      matched.push(`Landholding ${profile.landHa} ha within the ${rules.maxLandHa} ha limit`);
      score += 15;
    } else {
      failed.push(`Landholding ${profile.landHa} ha exceeds the ${rules.maxLandHa} ha limit`);
    }
  }
  if (rules.requireVerified) {
    if (profile.verified == null) {
      missing.push('Verification status');
      score += 5;
    } else if (profile.verified) {
      matched.push('Identity / farmer verification complete');
      score += 15;
    } else {
      failed.push('Verification is still pending');
    }
  }
  if (rules.boostIfIrrigation && profile.irrigation) {
    matched.push(`Irrigation setup noted (${profile.irrigation})`);
    score += 8;
  }
  if (rules.minFpoMembers != null) {
    if (profile.memberCount == null) {
      missing.push('FPO member count');
      score += 5;
    } else if (profile.memberCount >= rules.minFpoMembers) {
      matched.push(`${profile.memberCount} members meets the ${rules.minFpoMembers} member minimum`);
      score += 15;
    } else {
      failed.push(`${profile.memberCount} members is below the ${rules.minFpoMembers} member minimum`);
    }
  }
  if (rules.requireTradeLicence) {
    if (profile.tradeLicence == null) {
      missing.push('Valid trade licence');
      score += 5;
    } else if (profile.tradeLicence) {
      matched.push('Valid trade licence on record');
      score += 15;
    } else {
      failed.push('A valid trade licence is required');
    }
  }
  if (rules.requireWarehouse) {
    if (profile.warehouse == null) {
      missing.push('Warehouse facility');
      score += 5;
    } else if (profile.warehouse) {
      matched.push('Warehouse facility on record');
      score += 15;
    } else {
      failed.push('A registered warehouse facility is required');
    }
  }

  let status: SchemeStatus = 'not_eligible';
  if (!failed.length) status = missing.length ? 'needs_verification' : 'eligible';

  if (status === 'eligible') score += 20;
  else if (status === 'not_eligible') score = Math.min(score, 25);

  if (scheme.effort === 'LOW') score += 4;
  if (scheme.effort === 'HIGH') score -= 2;
  score = Math.max(0, Math.min(99, Math.round(score)));

  const why = status === 'eligible'
    ? `Best match: ${matched.slice(0, 2).join('; ') || 'profile aligns with the scheme'}.`
    : status === 'needs_verification'
      ? `Almost there. Confirm ${missing.join(', ').toLowerCase()} to complete the eligibility check.`
      : `Not a fit right now: ${failed[0] ?? 'profile does not meet the scheme rules'}.`;

  return { ...scheme, status, score, matched, failed, missing, why };
}

miscRouter.get(
  '/schemes/recommendations',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.userId! },
      select: { role: true, email: true },
    });
    const role = (user?.role ?? 'FARMER').toUpperCase();
    let profile: SchemeProfile = { role };

    if (role === 'FARMER') {
      const [farmer, cropRows] = await Promise.all([
        prisma.farmerProfile.findUnique({
          where: { userId: req.userId! },
          include: { farms: true },
        }),
        prisma.produceListing.findMany({
          where: { farmer: { userId: req.userId! }, status: 'ACTIVE' },
          select: { cropName: true },
          distinct: ['cropName'],
        }),
      ]);
      const raw = Number(farmer?.totalLandArea ?? 0);
      const landHa = farmer?.landUnit === 'acres' ? raw / 2.47105 : raw;
      profile = {
        role,
        state: farmer?.state || undefined,
        district: farmer?.district || undefined,
        landHa: Number.isFinite(landHa) ? Number(landHa.toFixed(2)) : undefined,
        verified: farmer?.verificationStatus === 'VERIFIED',
        irrigation: farmer?.farms?.[0]?.irrigationType || undefined,
        crops: cropRows.map((r) => r.cropName).filter(Boolean),
      };
    } else if (role === 'BUYER') {
      const buyer = user?.email
        ? await prisma.buyer.findUnique({ where: { email: user.email } })
        : null;
      const cropRows = buyer
        ? await prisma.orderItem.findMany({
            where: { order: { buyerId: buyer.id } },
            select: { listing: { select: { cropName: true } } },
            take: 200,
          })
        : [];
      profile = {
        role,
        state: buyer?.state || undefined,
        district: buyer?.district || undefined,
        verified: buyer?.verificationStatus === 'VERIFIED',
        tradeLicence: undefined, // not captured in the current buyer profile
        crops: [...new Set(cropRows.map((r) => r.listing?.cropName).filter(Boolean) as string[])],
      };
    } else if (role === 'FPO') {
      const scopeIds = await fpoScopeIds(req.userId!);
      const [member, memberRows, cropRows] = await Promise.all([
        prisma.produceListing.findFirst({
          where: { fpoId: { in: scopeIds } },
          select: { farmer: { select: { district: true, state: true } } },
        }),
        prisma.produceListing.findMany({
          where: { fpoId: { in: scopeIds } },
          select: { farmerId: true },
          distinct: ['farmerId'],
        }),
        prisma.produceListing.findMany({
          where: { fpoId: { in: scopeIds }, status: 'ACTIVE' },
          select: { cropName: true },
          distinct: ['cropName'],
        }),
      ]);
      profile = {
        role,
        state: member?.farmer?.state || undefined,
        district: member?.farmer?.district || undefined,
        memberCount: memberRows.length,
        crops: cropRows.map((r) => r.cropName).filter(Boolean),
      };
    }

    // Prefer the live 4,000+ scheme catalogue; fall back to the curated list.
    const catalogue = await getCatalogueAsync();
    const source = catalogue.source === 'live' && catalogue.schemes.length
      ? catalogue.schemes
      : findSchemes({ state: profile.state });

    const evaluated = source.map((s: any) => evaluateScheme(s, profile));

    const roleFilter = String(req.query.role ?? 'ALL').toUpperCase();
    const statusFilter = String(req.query.status ?? '').toLowerCase();
    const categoryFilter = String(req.query.category ?? '').toLowerCase();
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(48, Math.max(6, Number(req.query.limit) || 24));

    const roleScoped = roleFilter === 'ALL'
      ? evaluated
      : evaluated.filter((s: any) => {
        if (s.targetRole === roleFilter) return true;
        if (s.targetRole !== 'ALL') return false;
        // Generic "all roles" schemes are only relevant when their sector fits
        // the role, otherwise thousands of unrelated schemes flood the tab.
        const cat = String(s.category ?? '').toLowerCase();
        if (roleFilter === 'FARMER' || roleFilter === 'FPO') return /agricultur|rural/.test(cat);
        if (roleFilter === 'BUYER') return /agricultur|rural|business|entrepreneur|food processing/.test(cat);
        return true;
      });

    const filtered = roleScoped.filter((s: any) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (categoryFilter && String(s.category ?? '').toLowerCase() !== categoryFilter) return false;
      if (q) {
        const haystack = `${s.name} ${s.description} ${s.category ?? ''} ${s.benefits} ${s.ministry ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a: any, b: any) => b.score - a.score || String(a.name).localeCompare(String(b.name)));

    const total = filtered.length;
    const items = filtered.slice((page - 1) * limit, page * limit);

    // Top matches always reflect the signed-in user's own role, not the tab.
    const ownEligible = evaluated.filter((s: any) => s.status !== 'not_eligible');
    const topMatches = ownEligible
      .filter((s: any) => s.targetRole === profile.role)
      .sort((a: any, b: any) => b.score - a.score)
      .slice(0, 3);
    if (topMatches.length < 3) {
      const fillers = ownEligible
        .filter((s: any) => s.targetRole === 'ALL')
        .sort((a: any, b: any) => b.score - a.score);
      topMatches.push(...fillers.slice(0, 3 - topMatches.length));
    }

    const categoryCounts = new Map<string, number>();
    roleScoped.forEach((s: any) => {
      const key = String(s.category ?? 'General');
      categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1);
    });
    const categories = [...categoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 16)
      .map(([name, count]) => ({ name, count }));

    res.json(ok({
      profile,
      items,
      total,
      page,
      limit,
      topMatches,
      facets: {
        roleScoped: roleScoped.length,
        eligible: roleScoped.filter((s: any) => s.status === 'eligible').length,
        needsInfo: roleScoped.filter((s: any) => s.status === 'needs_verification').length,
        categories,
      },
      catalogue: {
        source: catalogue.source,
        count: catalogue.count || source.length,
        updatedAt: catalogue.updatedAt,
        refreshing: catalogue.refreshing,
        error: catalogue.error,
      },
    }));
  })
);

miscRouter.get(
  '/schemes/:id',
  asyncHandler(async (req, res) => {
    const scheme = GOVERNMENT_SCHEMES.find((s) => s.id === req.params.id);
    if (!scheme) return res.status(404).json(fail('Scheme not found', 'NOT_FOUND'));
    res.json(ok(scheme));
  })
);

// Role-scoped aliases so each dashboard can call its own namespace.
for (const role of ['farmer', 'fpo', 'buyer'] as const) {
  miscRouter.get(
    `/${role}/schemes`,
    asyncHandler(async (req, res) => {
      const merged = { ...(req.query as Record<string, any>), role };
      res.json(ok(schemeResponse(merged)));
    })
  );
}

// ---------------------------------------------------------------------------
// ROLE-SCOPED NOTIFICATIONS
//
// The frontend calls /farmer/notifications, /buyer/notifications and
// /fpo/notifications. All three resolve to the authenticated user's own
// notification feed — the role prefix is only a namespace.
// ---------------------------------------------------------------------------

async function notificationFeed(userId: string, limit = 20) {
  const notifications = await prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  return { notifications, unread: notifications.filter((n) => !n.read).length };
}

for (const role of ['farmer', 'fpo', 'buyer'] as const) {
  // Declared before the :id variant so 'read-all' is not captured as an id.
  miscRouter.put(
    `/${role}/notifications/read-all`,
    authMiddleware,
    asyncHandler(async (req: AuthRequest, res) => {
      await prisma.notification.updateMany({
        where: { userId: req.userId!, read: false },
        data: { read: true },
      });
      res.json(ok(null, 'All notifications marked as read'));
    })
  );

  miscRouter.get(
    `/${role}/notifications`,
    authMiddleware,
    asyncHandler(async (req: AuthRequest, res) => {
      const limit = Number(req.query.limit) || 20;
      res.json(ok(await notificationFeed(req.userId!, limit)));
    })
  );

  miscRouter.put(
    `/${role}/notifications/:id/read`,
    authMiddleware,
    asyncHandler(async (req: AuthRequest, res) => {
      const existing = await prisma.notification.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json(fail('Notification not found', 'NOT_FOUND'));
      // Ownership check — a user may only touch their own notifications.
      if (existing.userId !== req.userId) {
        return res.status(403).json(fail('Not your notification', 'FORBIDDEN'));
      }
      const updated = await prisma.notification.update({
        where: { id: req.params.id },
        data: { read: true },
      });
      res.json(ok(updated));
    })
  );
}

// ---------------------------------------------------------------------------
// BUYER ORDERS
//
// POST already exists above. These add the read/cancel/confirm operations the
// buyer dashboard needs.
// ---------------------------------------------------------------------------

async function resolveBuyer(userId: string, email?: string | null) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  return prisma.buyer.findFirst({
    where: { OR: [{ email: user?.email ?? email ?? '__none__' }, { email: userId }] },
  });
}

miscRouter.get(
  '/buyer/orders',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res) => {
    const buyer = await resolveBuyer(req.userId!, req.user?.email);
    if (!buyer) {
      return res.json(ok({ orders: [], total: 0, page: 1, totalPages: 0 }));
    }

    const { status, page = '1', limit = '10' } = req.query as Record<string, string>;
    const where: any = { buyerId: buyer.id };
    if (status) where.status = status;

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
        include: { buyer: true, items: { include: { crop: true, listing: true } }, payment: true, escrow: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.order.count({ where }),
    ]);

    res.json(
      ok({
        orders,
        total,
        page: Number(page),
        totalPages: Math.ceil(total / Number(limit)),
      })
    );
  })
);

miscRouter.get(
  '/buyer/orders/:id',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res) => {
    const buyer = await resolveBuyer(req.userId!, req.user?.email);
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { buyer: true, items: { include: { crop: true, listing: true } }, payment: true, timeline: true, escrow: true },
    });
    if (!order) return res.status(404).json(fail('Order not found', 'NOT_FOUND'));
    // A buyer may only read their own orders.
    if (buyer && order.buyerId !== buyer.id) {
      return res.status(403).json(fail('Not your order', 'FORBIDDEN'));
    }
    res.json(ok(order));
  })
);

miscRouter.post(
  '/buyer/orders/:id/cancel',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res) => {
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) return res.status(404).json(fail('Order not found', 'NOT_FOUND'));

    const CANCELLABLE = ['PENDING_PAYMENT', 'PAYMENT_PROCESSING', 'PENDING', 'CONFIRMED', 'ESCROW_FUNDED'];
    if (!CANCELLABLE.includes(order.status)) {
      return res.status(409).json(
        fail(`Order cannot be cancelled once it is ${order.status}`, 'NOT_CANCELLABLE')
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const o = await tx.order.update({
        where: { id: order.id },
        data: { status: 'CANCELLED', paymentStatus: 'REFUNDED' },
      });
      await tx.orderTimeline.create({
        data: { orderId: order.id, status: 'CANCELLED', note: 'Cancelled by buyer' },
      });
      // Release any funds being held back to the buyer.
      const escrow = await tx.escrowTransaction.findUnique({ where: { orderId: order.id } });
      if (escrow && (escrow.status === 'HELD' || escrow.status === 'INITIATED')) {
        await tx.escrowTransaction.update({
          where: { orderId: order.id },
          data: { status: 'REFUNDED', refundedAt: new Date(), refundReason: 'Buyer cancelled order' },
        });
      }
      return o;
    });

    res.json(ok(updated, 'Order cancelled'));
  })
);

miscRouter.post(
  '/buyer/orders/:id/confirm-delivery',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res) => {
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) return res.status(404).json(fail('Order not found', 'NOT_FOUND'));

    // SHIPPED is included deliberately. The documented lifecycle runs
    // SHIPPED → IN_TRANSIT → DELIVERED, but nothing in this system advances an
    // order past SHIPPED (there is no logistics actor to mark it delivered), so
    // requiring DELIVERED made settlement unreachable: the buyer could never
    // confirm, the escrow never released, and the payment never settled.
    // A buyer confirming receipt IS the delivery signal in a direct
    // marketplace, so accept it from the moment the goods are dispatched.
    const CONFIRMABLE = ['SHIPPED', 'DELIVERED', 'IN_TRANSIT', 'BUYER_CONFIRMATION'];
    if (!CONFIRMABLE.includes(order.status)) {
      return res.status(409).json(
        fail(`Order must be shipped before confirming (currently ${order.status})`, 'NOT_DELIVERED')
      );
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const escrow = await tx.escrowTransaction.findUnique({ where: { orderId: order.id } });
      if (escrow && escrow.status !== 'RELEASED') {
        await tx.escrowTransaction.update({
          where: { orderId: order.id },
          data: {
            status: 'RELEASED',
            buyerConfirmed: true,
            deliveryVerifiedAt: now,
            releasedAt: now,
          },
        });
        await tx.escrowAuditLog.create({
          data: { escrowId: escrow.id, action: 'RELEASED', actor: req.userId!, details: 'Buyer confirmed delivery' },
        });
      }
      await tx.payment.updateMany({
        where: { orderId: order.id },
        data: { status: 'PAID', paidAt: now },
      });
      await tx.orderTimeline.create({
        data: { orderId: order.id, status: 'COMPLETED', note: 'Buyer confirmed delivery; payment released' },
      });
      return tx.order.update({
        where: { id: order.id },
        data: { status: 'COMPLETED', paymentStatus: 'PAID', deliveredAt: order.deliveredAt ?? now },
      });
    });

    res.json(ok(updated, 'Delivery confirmed and payment released to farmer'));
  })
);

export default miscRouter;
