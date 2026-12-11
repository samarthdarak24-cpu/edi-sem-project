import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import http from 'http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prisma, PUBLIC_USER_SELECT } from './lib/prisma.js';
import { issueSessionToken } from './lib/session-token.js';
import { canSellerTransition, restockOrderItems, ensureShipmentForOrder } from './lib/order-lifecycle.js';
import { buildPdf, inr as pdfInr, docDate } from './lib/pdf.js';
import type { Role, DisputeResolution } from '@prisma/client';
export { prisma };
import { authMiddleware, optionalAuth } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { statusForError, ok } from './config/response.js';
import { listingWithImages, listingsWithImages } from './lib/images.js';
import * as aiService from './services/ai.service.js';
import { escrowService } from './services/escrow.service.js';
import { gradeQualityImage, persistDetections } from './services/quality-vision.js';
import { blockchainService } from './services/blockchain.service.js';
import { weatherService } from './services/weather.service.js';
import { initWebSocket, notifyUser, notifyNewOrder, notifyPaymentReceived, notifyQualityComplete, notifyOrderStatusUpdate, notifyOrderParties, notifyOrderStatus } from './lib/websocket.js';
import blockchainRouter from './routes/blockchain.js';
import qualityRouter, { publicScan } from './routes/quality.js';
import roboflowRouter from './routes/roboflow.js';
import codeAssistantRouter from './routes/code-assistant.js';
import voiceAssistantRouter from './routes/voice-assistant.js';
import farmerProduceRouter from './routes/farmerProduce.js';
import adminRouter from './routes/admin.js';
import {
  farmerAnalyticsRouter,
  fpoAnalyticsRouter,
  buyerAnalyticsRouter,
} from './routes/analytics.js';
import farmerModuleRouter from './routes/farmerModule.js';
import { fpoModuleRouter, fpoScopeIds } from './routes/fpoModule.js';
import miscRouter from './routes/misc.js';
import gapsRouter from './routes/gaps.js';
import requirementsRouter from './routes/requirements.js';
import logisticsRouter from './routes/logistics.js';
import governanceRouter from './routes/governance.js';
import contactRouter from './routes/contact.js';

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));

const server = http.createServer(app);
initWebSocket(server);

const PORT = process.env.PORT || 3001;

// ============ AUTH ============

app.post('/api/auth/login', async (req, res) => {
  try {
    // Real credential check: the account must already exist (register or
    // seed creates it) and the bcrypt password must match. Unknown emails
    // and wrong passwords get the same 401 (no account enumeration), and
    // login NEVER auto-creates accounts or rewrites roles — the stored
    // role is the single source of truth. (The previous demo behaviour —
    // any credentials accepted, unknown users auto-created with an
    // inferred role — let anyone sign in as ADMIN by posting role=ADMIN.)
    const { email, password } = req.body || {};
    const rawEmail = typeof email === 'string' ? email : '';
    const trimmed = rawEmail.trim().replace(/\s+/g, '');
    const normalizedEmail = trimmed.toLowerCase();
    if (!normalizedEmail || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // findUnique is index-backed; SQLite has no case-insensitive mode in
    // Prisma, so try the normalised form first and the raw form second.
    let user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user && trimmed !== normalizedEmail) {
      user = await prisma.user.findUnique({ where: { email: trimmed } });
    }
    if (!user) return res.status(401).json({ error: 'Invalid email or password' });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password' });
    if (user.status === 'SUSPENDED') {
      return res.status(403).json({ error: 'Account suspended. Please contact support.' });
    }

    res.json({
      token: issueSessionToken(user.id),
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      farmerId: (await prisma.farmerProfile.findUnique({ where: { userId: user.id } }))?.id,
      buyerId: (await prisma.buyer.findFirst({ where: { email: user.email } }))?.id,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Login failed' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      phone: z.string().optional(),
      password: z.string().min(6),
      role: z.enum(['FARMER', 'BUYER', 'FPO']).default('FARMER'),
      village: z.string().optional(),
      district: z.string().optional(),
      state: z.string().optional(),
      pincode: z.string().optional(),
      landArea: z.number().nonnegative().optional(),
    });
    const data = schema.parse(req.body);
    
    const exists = await prisma.user.findUnique({ where: { email: data.email } });
    if (exists) return res.status(409).json({ error: 'Email already registered' });
    
    const hashed = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: { ...data, password: hashed },
    });
    
    // Create role-specific profile. Optional location fields come from the
    // registration payload when supplied — previously every new farmer was
    // silently stamped with village "Dighoi", district "Nashik" and 12.4
    // acres regardless of who they were.
    if (data.role === 'FARMER') {
      await prisma.farmerProfile.create({
        data: {
          userId: user.id,
          farmerId: `F${Date.now().toString().slice(-4)}`,
          village: data.village ?? '',
          district: data.district ?? '',
          state: data.state ?? '',
          totalLandArea: data.landArea ?? 0,
        },
      });
    } else if (data.role === 'BUYER') {
      await prisma.buyer.create({
        data: {
          companyName: data.name,
          contactPerson: data.name,
          email: data.email,
          phone: data.phone || '',
          location: 'Pune',
          district: 'Pune',
          state: 'Maharashtra',
        },
      });
    }
    
    // Issue a real signed session token like login does. Returning the raw
    // user id here made the very first authenticated call 401, which cleared
    // the just-registered session and bounced the user back to login.
    res.status(201).json({ token: issueSessionToken(user.id), user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Registration failed' });
  }
});

app.get('/api/auth/me', authMiddleware, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({
    id: user.id, name: user.name, email: user.email, phone: user.phone,
    role: user.role, avatar: user.avatar, language: user.language,
    address: user.address, village: user.village, district: user.district,
    state: user.state, pincode: user.pincode, businessName: user.businessName,
    businessType: user.businessType, gstin: user.gstin,
    status: user.status, createdAt: user.createdAt,
  });
});

// ============ DASHBOARD ============

// Shapes shared by the non-farmer dashboard responses. The FPO and buyer
// dashboards read the same `data.stats` / `data.recentOrders` keys the farmer
// view uses, so overview screens work for every role without branching on the
// client.
const TERMINAL_ORDER_STATUSES = ['COMPLETED', 'CANCELLED'];
const ACTIVE_ORDER_STATUSES = [
  'PENDING_PAYMENT', 'PAYMENT_PROCESSING', 'ESCROW_FUNDED', 'PENDING', 'CONFIRMED',
  'QUALITY_VERIFIED', 'PREPARING', 'PROCESSING', 'PICKUP_SCHEDULED',
  'READY_FOR_DISPATCH', 'SHIPPED', 'IN_TRANSIT', 'DELIVERED',
  'BUYER_CONFIRMATION', 'PAYMENT_RELEASED',
];

function buildRecentOrders(orders: any[]) {
  return orders.slice(0, 5).map((o) => ({
    id: o.orderNumber || o.id,
    buyer: o.buyer?.companyName || 'Unknown Buyer',
    amount: o.totalAmount,
    status: o.status,
    paymentStatus: o.paymentStatus,
    createdAt: o.createdAt,
    items: o.items?.map((i: any) => ({ cropName: i.crop?.name || i.cropId, quantity: i.quantity })),
  }));
}

function buildStats(orders: any[], payments: any[]) {
  return {
    totalOrders: orders.length,
    pendingOrders: orders.filter((o) => o.status === 'PENDING').length,
    confirmedOrders: orders.filter((o) => ACTIVE_ORDER_STATUSES.includes(o.status)).length,
    activeListings: 0,
  };
}

// FPO dashboard: an FPO is a User with role FPO. It owns listings via
// ProduceListing.fpoId, sells to buyers through those listings, and aggregates
// stock from its member farmers (FarmerProfile rows carrying the same fpoId).
async function buildFpoDashboard(user: any, req: any, res: any) {
  const fpoId = user.id;

  const [listings, notifications] = await Promise.all([
    prisma.produceListing.findMany({ where: { fpoId }, include: { farmer: true } }),
    prisma.notification.findMany({ where: { userId: fpoId }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);

  // An FPO has no order column of its own: it sells through its own listings,
  // so its orders are the ones raised against those listings.
  const listingIds = listings.map((l) => l.id);
  const members = await prisma.farmerProfile.findMany({
    where: { id: { in: listings.map((l) => l.farmerId) } },
    distinct: ['id'],
  });

  const orders = listingIds.length
    ? await prisma.order.findMany({
        where: { items: { some: { listingId: { in: listingIds } } } },
        include: { buyer: true, items: { include: { crop: true } } },
        orderBy: { createdAt: 'desc' },
      })
    : [];

  const payments = orders.length
    ? await prisma.payment.findMany({ where: { orderId: { in: orders.map((o) => o.id) } } })
    : [];

  const totalRevenue = payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0);
  const pendingRevenue = payments
    .filter((p) => ['PENDING', 'PROCESSING'].includes(p.status))
    .reduce((s, p) => s + p.amount, 0);

  return res.json({
    success: true,
    data: {
      user: { name: user.name, email: user.email, role: user.role, avatar: user.avatar },
      location: { city: '', state: '', village: '' },
      stats: {
        ...buildStats(orders, payments),
        activeListings: listings.filter((l) => l.status === 'ACTIVE').length,
        totalProduction: Math.round(listings.reduce((s, l) => s + l.quantity, 0)),
        totalRevenue: Math.round(totalRevenue),
        pendingRevenue: Math.round(pendingRevenue),
        memberFarmers: members.length,
      },
      recentOrders: buildRecentOrders(orders),
      notifications: notifications.map((n) => ({
        id: n.id, title: n.title, message: n.message, type: n.type,
        read: n.read, createdAt: n.createdAt, linkTo: n.linkTo,
      })),
      unreadNotifications: notifications.filter((n) => !n.read).length,
      cropDistribution: listings.reduce((acc: any[], l) => {
        const row = acc.find((a) => a.name === l.cropName);
        if (row) row.value += l.quantity;
        else acc.push({ name: l.cropName, value: l.quantity });
        return acc;
      }, []),
      yieldHistory: [],
      cropHealth: [],
      aiInsights: [],
      marketSnapshot: [],
      latestQuality: null,
    },
  });
}

// Buyer dashboard: a buyer User resolves to a Buyer record by email (the Buyer
// model has no userId column), and its orders are those addressed to it.
async function buildBuyerDashboard(user: any, req: any, res: any) {
  const buyer = await prisma.buyer.findFirst({
    where: { OR: [{ email: user.email }, { email: user.id }] },
  });

  const orders = buyer
    ? await prisma.order.findMany({
        where: { buyerId: buyer.id },
        include: { buyer: true, items: { include: { crop: true } } },
        orderBy: { createdAt: 'desc' },
      })
    : [];

  const payments = orders.length
    ? await prisma.payment.findMany({ where: { orderId: { in: orders.map((o) => o.id) } } })
    : [];

  const notifications = await prisma.notification.findMany({
    where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 20,
  });

  const totalSpend = payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0);
  const pendingSpend = payments
    .filter((p) => ['PENDING', 'PROCESSING'].includes(p.status))
    .reduce((s, p) => s + p.amount, 0);

  return res.json({
    success: true,
    data: {
      user: { name: user.name, email: user.email, role: user.role, avatar: user.avatar },
      location: { city: buyer?.district || '', state: buyer?.state || '', village: '' },
      stats: {
        ...buildStats(orders, payments),
        totalProduction: 0,
        totalRevenue: Math.round(totalSpend),
        pendingRevenue: Math.round(pendingSpend),
        suppliers: 0,
      },
      recentOrders: buildRecentOrders(orders),
      notifications: notifications.map((n) => ({
        id: n.id, title: n.title, message: n.message, type: n.type,
        read: n.read, createdAt: n.createdAt, linkTo: n.linkTo,
      })),
      unreadNotifications: notifications.filter((n) => !n.read).length,
      cropDistribution: orders.reduce((acc: any[], o) => {
        (o.items || []).forEach((i: any) => {
          const name = i.crop?.name || i.cropId;
          const row = acc.find((a) => a.name === name);
          if (row) row.value += i.quantity;
          else acc.push({ name, value: i.quantity });
        });
        return acc;
      }, []),
      yieldHistory: [],
      cropHealth: [],
      aiInsights: [],
      marketSnapshot: [],
      latestQuality: null,
      buyer: buyer
        ? { id: buyer.id, companyName: buyer.companyName, rating: buyer.rating, district: buyer.district, state: buyer.state }
        : null,
    },
  });
}

/**
 * Platform-wide overview for GOVERNMENT_OFFICER / ADMIN accounts.
 *
 * Reuses the same response envelope as the farmer/FPO/buyer dashboards so the
 * console can render it with the shared shell, but reports platform KPIs rather
 * than any single participant's book of business.
 */
async function buildAdminDashboard(user: any, _req: any, res: any) {
  const [
    users, farmers, fpos, buyers, orders, payments, listings,
    requirements, shipments, disputes, scanGroups,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.farmerProfile.count(),
    prisma.user.count({ where: { role: 'FPO' } }),
    prisma.buyer.count(),
    prisma.order.findMany({
      include: { buyer: true, items: { include: { crop: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.payment.findMany(),
    prisma.produceListing.findMany({ include: { crop: true } }),
    prisma.requirement.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.shipment.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.dispute.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.qualityScan.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);

  const notifications = await prisma.notification.findMany({
    where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 20,
  });

  const paid = payments.filter((p) => p.status === 'PAID');
  const totalGMV = paid.reduce((s, p) => s + p.amount, 0);
  const escrowed = payments
    .filter((p) => ['ESCROW_HELD', 'RELEASE_PENDING'].includes(p.status))
    .reduce((s, p) => s + p.amount, 0);

  const statusCounts: Record<string, number> = {};
  for (const o of orders) statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;

  const COMPLETED_STATES = ['COMPLETED', 'PAYMENT_RELEASED'];
  const OPEN_STATES = ['CANCELLED', 'REFUNDED', 'DISPUTED'];
  const completedOrders = COMPLETED_STATES.reduce((s, k) => s + (statusCounts[k] || 0), 0);
  const closedOrders = OPEN_STATES.reduce((s, k) => s + (statusCounts[k] || 0), 0);

  const verifiedFarmers = await prisma.farmerProfile.count({ where: { verificationStatus: 'VERIFIED' } });

  // Supply concentration by crop — the officer's view of what is moving.
  const cropDistribution = listings.reduce((acc: any[], l) => {
    const name = l.crop?.name || l.cropName || 'Unknown';
    const row = acc.find((a) => a.name === name);
    const qty = Number(l.availableQuantity ?? 0);
    if (row) row.value += qty; else acc.push({ name, value: qty });
    return acc;
  }, []).sort((a, b) => b.value - a.value).slice(0, 8);

  const platformsTrend = orders.slice(0, 12).reverse().map((o) => ({
    month: new Date(o.createdAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
    value: Number(o.totalAmount ?? 0),
  }));

  res.json({
    success: true,
    data: {
      user: { name: user.name, email: user.email, role: user.role, avatar: user.avatar },
      location: { city: '', state: '', village: '' },
      stats: {
        totalUsers: users,
        totalFarmers: farmers,
        verifiedFarmers,
        totalFpos: fpos,
        totalBuyers: buyers,
        totalOrders: orders.length,
        completedOrders,
        pendingOrders: orders.length - completedOrders - closedOrders,
        closedOrders,
        totalGMV: Math.round(totalGMV),
        escrowHeld: Math.round(escrowed),
        pendingPayments: payments.filter((p) => p.status === 'PENDING').length,
        activeListings: listings.filter((l) => l.status === 'ACTIVE').length,
        openRequirements: requirements.filter((r) => ['OPEN', 'MATCHING', 'PROPOSALS_AVAILABLE'].includes(r.status)).length,
        activeShipments: shipments.filter((s) => !['DELIVERED', 'CANCELLED'].includes(s.status)).length,
        openDisputes: disputes.filter((d) => d.status === 'OPEN').length,
        // Legacy farmer-shaped keys kept so shared widgets do not render blank.
        totalProduction: listings.reduce((s, l) => s + Number(l.availableQuantity ?? 0), 0),
        totalRevenue: Math.round(totalGMV),
        pendingRevenue: Math.round(escrowed),
        suppliers: fpos,
      },
      recentOrders: orders.slice(0, 8).map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        crop: o.items?.[0]?.crop?.name || 'Produce',
        quantity: o.items?.[0]?.quantity ?? 0,
        amount: Number(o.totalAmount ?? 0),
        status: o.status,
        counterparty: o.buyer?.companyName || 'Buyer',
        createdAt: o.createdAt,
      })),
      notifications: notifications.map((n) => ({
        id: n.id, title: n.title, message: n.message, type: n.type,
        read: n.read, createdAt: n.createdAt, linkTo: n.linkTo,
      })),
      unreadNotifications: notifications.filter((n) => !n.read).length,
      cropDistribution,
      yieldHistory: platformsTrend,
      cropHealth: [],
      aiInsights: [],
      marketSnapshot: [],
      latestQuality: null,
      ordersByStatus: statusCounts,
      qualityByStatus: Object.fromEntries(scanGroups.map((g) => [g.status, g._count._all])),
      buyer: null,
    },
  });
}

app.get('/api/dashboard', authMiddleware, async (req, res) => {  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    // The dashboard is role-aware: FPO and buyer users have no farmer profile,
    // so they get their own overview rather than a 404.
    if (user.role === 'FPO') return await buildFpoDashboard(user, req, res);
    if (user.role === 'BUYER') return await buildBuyerDashboard(user, req, res);
    // Admins have no farmer profile either — without this branch they fell
    // through to the farmer lookup below and the console 404'd on
    // "Farmer profile not found", leaving /admin/dashboard unable to hydrate.
    if (user.role === 'ADMIN') return await buildAdminDashboard(user, req, res);

    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    if (!farmer) return res.status(404).json({ error: 'Farmer profile not found' });

    const [
      farms,
      plots,
      listings,
      orders,
      payments,
      qualityScans,
      notifications,
      aiInsights,
      marketPrices,
      crops,
    ] = await Promise.all([
      prisma.farm.findMany({ where: { farmerId: farmer.id } }),
      prisma.farmPlot.findMany({ where: { farm: { farmerId: farmer.id } } }),
      prisma.produceListing.findMany({ where: { farmerId: farmer.id } }),
      prisma.order.findMany({ where: { farmerId: farmer.id }, include: { buyer: true, items: { include: { crop: true } } } }),
      prisma.payment.findMany({ where: { farmerId: farmer.id } }),
      prisma.qualityScan.findMany({ where: { farmerId: farmer.id }, include: { result: true, certificate: true }, orderBy: { createdAt: 'desc' } }),
      prisma.notification.findMany({ where: { userId: req.userId! }, orderBy: { createdAt: 'desc' }, take: 20 }),
      prisma.aIInsight.findMany({ where: { farmerId: farmer.id }, orderBy: { createdAt: 'desc' }, take: 5 }),
      prisma.marketPrice.findMany({ take: 8, orderBy: { date: 'desc' }, include: { crop: true, market: true } }),
      prisma.crop.findMany(),
    ]);

    const totalLandArea = farms.reduce((s, f) => s + f.totalArea, 0) || farmer.totalLandArea;
    const totalProduction = listings.reduce((s, l) => s + l.quantity, 0);
    const totalRevenue = payments.filter(p => p.status === 'PAID').reduce((s, p) => s + p.amount, 0);
    const pendingRevenue = payments.filter(p => ['PENDING', 'PROCESSING'].includes(p.status)).reduce((s, p) => s + p.amount, 0);

    const cropDistribution = await prisma.produceListing.groupBy({
      by: ['cropName'],
      where: { farmerId: farmer.id },
      _sum: { quantity: true },
    });

    const recentOrders = orders.slice(0, 5);
    const activeListings = listings.filter(l => l.status === 'ACTIVE');
    const pendingOrders = orders.filter(o => o.status === 'PENDING');
    const confirmedOrders = orders.filter(o => ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'READY_FOR_DISPATCH'].includes(o.status));

    const latestQuality = qualityScans.find(q => q.status === 'COMPLETED') || null;

    const cropHealthMap = new Map<string, { health: number; status: string; count: number }>();
    plots.forEach(p => {
      const existing = cropHealthMap.get(p.cropId || 'unknown') || { health: 80, status: 'Healthy', count: 0 };
      cropHealthMap.set(p.cropId || 'unknown', existing);
    });
    listings.forEach(l => {
      const existing = cropHealthMap.get(l.cropId) || { health: 80, status: 'Healthy', count: 0 };
      const score = l.qualityScore || 80;
      const status = score >= 90 ? 'Healthy' : score >= 75 ? 'Attention' : 'Critical';
      cropHealthMap.set(l.cropId, { health: score, status, count: existing.count + 1 });
    });

    const cropHealth = crops.slice(0, 6).map(c => {
      const data = cropHealthMap.get(c.id) || { health: 80, status: 'Healthy', count: 0 };
      return { crop: c.name, health: data.health, status: data.status };
    }).filter(c => c.health > 0);

    const yieldHistory: { month: string; value: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthOrders = orders.filter(o => {
        const od = new Date(o.createdAt);
        return od.getMonth() === d.getMonth() && od.getFullYear() === d.getFullYear();
      });
      yieldHistory.push({
        month: d.toLocaleString('default', { month: 'short' }),
        value: Math.round(monthOrders.reduce((s, o) => s + (o.items?.reduce((is, it) => is + it.quantity, 0) || 0), 0) + totalProduction / 6),
      });
    }

    const unreadNotifications = notifications.filter(n => !n.read).length;

    res.json({
      success: true,
      data: {
        user: { name: user.name, email: user.email, role: user.role, avatar: user.avatar },
        location: { city: farmer.district, state: farmer.state, village: farmer.village },
        weather: await weatherService.getWeatherForCity(farmer.district, farmer.state),
        farms: farms.map(f => ({ id: f.id, name: f.name, location: f.location, totalArea: f.totalArea, soilType: f.soilType, irrigationType: f.irrigationType })),
        fields: plots.map(p => ({ id: p.id, name: p.name, cropId: p.cropId, area: p.area, plantingDate: p.plantingDate, expectedHarvestDate: p.expectedHarvestDate, healthStatus: p.healthStatus })),
        stats: {
          totalLandArea: Math.round(totalLandArea * 100) / 100,
          totalProduction: Math.round(totalProduction),
          totalRevenue: Math.round(totalRevenue),
          pendingRevenue: Math.round(pendingRevenue),
          activeListings: activeListings.length,
          pendingOrders: pendingOrders.length,
          confirmedOrders: confirmedOrders.length,
          totalOrders: orders.length,
        },
        cropDistribution: cropDistribution.map(c => ({ name: c.cropName, value: c._sum.quantity || 0 })),
        yieldHistory,
        marketSnapshot: marketPrices.slice(0, 6).map(p => ({
          crop: p.crop?.name || p.cropId,
          price: p.modalPrice,
          minPrice: p.minPrice,
          maxPrice: p.maxPrice,
          change: 0,
          unit: p.unit,
          market: p.market?.name,
          date: p.date,
        })),
        recentOrders: recentOrders.map(o => ({
          id: o.orderNumber || o.id,
          buyer: o.buyer?.companyName || 'Unknown Buyer',
          amount: o.totalAmount,
          status: o.status,
          paymentStatus: o.paymentStatus,
          createdAt: o.createdAt,
          items: o.items?.map(i => ({ cropName: i.crop?.name || i.cropId, quantity: i.quantity })),
        })),
        cropHealth,
        aiInsights: aiInsights.map(i => ({ id: i.id, type: i.type, title: i.title, message: i.description, recommendation: i.recommendation, confidence: i.confidence })),
        notifications: notifications.map(n => ({ id: n.id, title: n.title, message: n.message, type: n.type, read: n.read, createdAt: n.createdAt, linkTo: n.linkTo })),
        unreadNotifications,
        latestQuality: latestQuality ? {
          id: latestQuality.id,
          grade: latestQuality.grade,
          score: latestQuality.overallScore,
          confidence: latestQuality.confidence,
          cropId: latestQuality.cropId,
          imageUrl: latestQuality.imageUrl,
          result: latestQuality.result,
          certificate: latestQuality.certificate,
        } : null,
      },
    });
  } catch (err: any) {
    console.error('Dashboard error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============ WEATHER ============

app.get('/api/weather', async (req, res) => {
  try {
    const { lat, lon, city, state, refresh } = req.query as Record<string, string | undefined>;
    const force = refresh === '1' || refresh === 'true';
    const weather =
      lat && lon
        ? await weatherService.getWeather(Number(lat), Number(lon), force)
        : await weatherService.getWeatherForCity(city, state, force);
    res.json({ success: true, data: weather });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Unable to load weather data', code: 'WEATHER_FETCH_FAILED' });
  }
});

// ============ GLOBAL SEARCH ============

app.get('/api/search', authMiddleware, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ success: true, data: [] });

    const like = { contains: q };

    const [listings, orders, crops, markets, buyers] = await Promise.all([
      prisma.produceListing.findMany({
        where: { cropName: like },
        include: { crop: true, farmer: { include: { user: { select: PUBLIC_USER_SELECT } } } },
        take: 4,
      }),
      prisma.order.findMany({
        where: { orderNumber: like },
        include: { buyer: true },
        take: 3,
      }),
      prisma.crop.findMany({ where: { name: like }, take: 3 }),
      prisma.market.findMany({ where: { name: like }, take: 3 }),
      prisma.buyer.findMany({ where: { companyName: like }, take: 3 }),
    ]);

    const results = [
      ...listings.map(l => ({
        type: 'Produce',
        id: l.id,
        title: `${l.cropName} — ${l.quantity} qtl`,
        subtitle: `₹${l.expectedPrice}/qtl · ${l.location}`,
        navigateTo: 'Marketplace',
      })),
      ...orders.map(o => ({
        type: 'Order',
        id: o.id,
        title: o.orderNumber,
        subtitle: `${o.buyer?.companyName || 'Buyer'} · ₹${o.totalAmount.toLocaleString('en-IN')}`,
        navigateTo: 'Orders',
      })),
      ...crops.map(c => ({
        type: 'Crop',
        id: c.id,
        title: c.name,
        subtitle: 'Crop',
        navigateTo: 'Produce',
      })),
      ...markets.map(m => ({
        type: 'Market',
        id: m.id,
        title: m.name,
        subtitle: [m.district, m.state].filter(Boolean).join(', ') || 'Market',
        navigateTo: 'Live Mandi',
      })),
      ...buyers.map(b => ({
        type: 'Buyer',
        id: b.id,
        title: b.companyName,
        subtitle: b.location || [b.district, b.state].filter(Boolean).join(', ') || 'Buyer',
        navigateTo: 'Marketplace',
      })),
    ];

    res.json({ success: true, data: results });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Search failed', code: 'SEARCH_FAILED' });
  }
});

// ============ MARKETPLACE ============

app.get('/api/marketplace/listings', async (req, res) => {
  try {
    const { crop, location, quality, page = '1', limit = '12' } = req.query;
    const where: any = { status: 'ACTIVE' };
    // NOTE: SQLite does not support Prisma `mode: 'insensitive'`, so we do a
    // plain (case-sensitive) substring match here. Kept simple for the local DB.
    if (crop) where.cropName = { contains: String(crop) };
    if (location) where.location = { contains: String(location) };
    if (quality) where.qualityGrade = String(quality);
    
    const listings = await prisma.produceListing.findMany({
      where,
      skip: (Number(page) - 1) * Number(limit),
      take: Number(limit),
      // Select the seller's public fields explicitly. A bare `include: { user: { select: PUBLIC_USER_SELECT } }`
      // serialised every column of the User row — including the bcrypt password
      // hash — into a response that is readable without authentication.
      include: { farmer: { include: { user: { select: PUBLIC_USER_SELECT } } }, crop: true },
      orderBy: { createdAt: 'desc' },
    });
    
    const total = await prisma.produceListing.count({ where });
    res.json({ listings: listingsWithImages(listings), total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/marketplace/listings/:id', async (req, res) => {
  const listing = await prisma.produceListing.findUnique({
    where: { id: req.params.id },
    include: { farmer: { include: { user: { select: PUBLIC_USER_SELECT } } }, crop: true, qualityScans: { include: { result: true, certificate: true } } },
  });
  if (!listing) return res.status(404).json({ error: 'Listing not found' });
  res.json(listingWithImages(listing));
});

app.post('/api/marketplace/listings', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    if (!farmer) return res.status(403).json({ error: 'Only farmers can create listings' });
    
    const schema = z.object({
      cropId: z.string(),
      cropName: z.string(),
      quantity: z.number().positive(),
      expectedPrice: z.number().positive().max(1_000_000, 'Expected price looks too high — enter the price per quintal, not the total value.'),
      minimumOrderQuantity: z.number().positive().default(1),
      qualityGrade: z.string().default('A'),
      harvestDate: z.string().optional(),
      location: z.string(),
      description: z.string().optional(),
      images: z.array(z.string()).default([]),
    });
    const data = schema.parse(req.body);
    
    const listing = await prisma.produceListing.create({
      data: {
        ...data,
        farmerId: farmer.id,
        availableQuantity: data.quantity,
        unit: 'qtl',
        status: 'ACTIVE',
        images: JSON.stringify(data.images),
        createdAt: new Date().toISOString(),
      },
    });
    
    res.status(201).json(listing);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/marketplace/listings/:id', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    const listing = await prisma.produceListing.findUnique({ where: { id: req.params.id } });
    if (!listing) return res.status(404).json({ error: 'Listing not found' });
    if (listing.farmerId !== farmer?.id) return res.status(403).json({ error: 'Not authorized' });
    
    const updated = await prisma.produceListing.update({
      where: { id: req.params.id },
      data: req.body,
    });
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/marketplace/listings/:id', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    const listing = await prisma.produceListing.findUnique({ where: { id: req.params.id } });
    if (!listing) return res.status(404).json({ error: 'Listing not found' });
    if (listing.farmerId !== farmer?.id) return res.status(403).json({ error: 'Not authorized' });
    
    await prisma.produceListing.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ============ ORDERS ============

app.get('/api/orders', authMiddleware, async (req, res) => {
  try {
    const { status, page = '1', limit = '10' } = req.query;
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    // req.userId is the User id — resolve the user's email to find their Buyer record
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    const buyer = await prisma.buyer.findFirst({
      where: { OR: [{ email: user?.email }, { email: req.userId! }] },
    });

    const where: any = {};
    if (farmer) {
      where.farmerId = farmer.id;
    } else if (buyer) {
      where.buyerId = buyer.id;
    } else {
      // FPO account: scope to orders raised against THIS FPO's listings (same
      // rule as fpoOrderWhere in gaps.ts / fpoOrderScope on the client). The
      // previous member-farmer scope leaked member farmers' direct-sale
      // orders into the FPO dashboard — orders the FPO never sold.
      const listings = await prisma.produceListing.findMany({
        where: { fpoId: { in: await fpoScopeIds(req.userId!) } },
        select: { id: true },
      });
      const ids = listings.map((l) => l.id);
      where.items = { some: { listingId: { in: ids.length ? ids : ['__none__'] } } };
    }
    if (status) where.status = String(status);
    
    const orders = await prisma.order.findMany({
      where,
      skip: (Number(page) - 1) * Number(limit),
      take: Number(limit),
      // The seller profile travels with each order so the client can label the
      // supplier by name. Without it every buyer screen (orders, payments,
      // suppliers, quality) printed the raw FarmerProfile cuid.
      include: {
        buyer: true,
        farmer: { include: { user: { select: PUBLIC_USER_SELECT } } },
        items: { include: { crop: true, listing: { select: { fpoId: true } } } },
        payment: true,
        escrow: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    
    const total = await prisma.order.count({ where });
    res.json({ orders, total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

async function buyerOwnsOrder(userId: string, order: { buyerId: string }): Promise<boolean> {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!me?.email) return false;
  const buyer = await prisma.buyer.findFirst({ where: { email: me.email }, select: { id: true } });
  return !!buyer && order.buyerId === buyer.id;
}

app.get('/api/orders/:id', authMiddleware, async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { id: req.params.id },
    include: { buyer: true, items: { include: { crop: true, listing: true } }, payment: true, timeline: true },
  });
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!(await canAccessOrder(req.userId!, order))) {
    return res.status(403).json({ error: 'Not your order' });
  }
  res.json(order);
});

app.post('/api/orders', authMiddleware, async (req, res) => {
  try {
    // Accepts BOTH payload shapes:
    //   • full form   { buyerId, farmerId, items[], shippingAddress }
    //   • simple form { produceId, quantity, deliveryLocation, deliveryAddress }
    //     which the web client (httpOrders.placeOrder) sends. The simple form
    //     is expanded by looking the listing up for farmer / crop / price.
    const schema = z.object({
      buyerId: z.string().optional(),
      farmerId: z.string().optional(),
      items: z.array(z.object({
        cropId: z.string(),
        listingId: z.string().optional(),
        quantity: z.number().positive(),
        pricePerUnit: z.number().positive(),
      })).optional(),
      shippingAddress: z.string().optional(),
      deliveryDate: z.string().optional(),
      notes: z.string().optional(),
      // --- simple form fields ---
      produceId: z.string().optional(),
      listingId: z.string().optional(),
      quantity: z.number().positive().optional(),
      pricePerUnit: z.number().positive().optional(),
      deliveryLocation: z.string().optional(),
      deliveryAddress: z.string().optional(),
    });
    const parsed = schema.parse(req.body);

    let items = parsed.items ?? [];
    let farmerId = parsed.farmerId ?? '';
    let buyerId = parsed.buyerId ?? '';
    const shippingAddress =
      parsed.shippingAddress ?? parsed.deliveryAddress ?? parsed.deliveryLocation ?? '';

    // Expand the simple single-listing shape into items[].
    if (!items.length) {
      const listingId = parsed.produceId ?? parsed.listingId;
      if (!listingId) {
        return res.status(400).json({ error: 'Provide either items[] or produceId' });
      }
      if (!parsed.quantity) {
        return res.status(400).json({ error: 'quantity is required' });
      }
      const listing = await prisma.produceListing.findUnique({ where: { id: listingId } });
      if (!listing) return res.status(404).json({ error: 'Listing not found' });
      if (listing.status !== 'ACTIVE') {
        return res.status(409).json({ error: 'This listing is not available for ordering' });
      }
      // Refuse to oversell. Nothing checked this before, so an order for more
      // than the remaining stock drove availableQuantity negative.
      if (listing.availableQuantity < parsed.quantity) {
        return res.status(409).json({
          error: `Only ${listing.availableQuantity} ${listing.unit} available for ${listing.cropName}`,
        });
      }

      items = [{
        cropId: listing.cropId,
        listingId: listing.id,
        quantity: parsed.quantity,
        pricePerUnit: parsed.pricePerUnit ?? listing.expectedPrice,
      }];
      farmerId = farmerId || listing.farmerId;
    }

    // The listing is the authority on who is selling — never trust a
    // client-supplied farmerId (it also arrives wrong from some clients).
    const listingIds = items.map((i) => i.listingId).filter(Boolean) as string[];
    if (listingIds.length) {
      const listed = await prisma.produceListing.findMany({
        where: { id: { in: listingIds } },
        select: { id: true, status: true, cropName: true },
      });
      const unavailable = listed.find((l) => l.status !== 'ACTIVE');
      if (unavailable) {
        return res.status(409).json({ error: `${unavailable.cropName} listing is not available for ordering` });
      }
    }
    let sellerListing: Awaited<ReturnType<typeof prisma.produceListing.findFirst>> = null;
    if (listingIds.length) {
      sellerListing = await prisma.produceListing.findFirst({ where: { id: { in: listingIds } } });
      if (sellerListing) farmerId = sellerListing.farmerId;
    }

    if (!farmerId) return res.status(400).json({ error: 'farmerId could not be resolved' });

    // Resolve the Buyer row for the signed-in user, ALWAYS.
    //
    // Order.buyerId is a foreign key to Buyer.id — not User.id. The web client
    // sends `getActorIds('BUYER').buyerId`, which is the *user* id, so trusting
    // the incoming value made every order fail with
    // "Foreign key constraint violated on the foreign key". Deriving it from
    // the authenticated session fixes placement for every client and stops one
    // buyer from creating orders in another buyer's name.
    const me = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!me) return res.status(401).json({ error: 'Not authenticated' });

    const existingBuyer = await prisma.buyer.findFirst({ where: { email: me.email } });
    buyerId = existingBuyer?.id
      ?? (await prisma.buyer.create({
        data: {
          companyName: me.name ?? 'Buyer',
          contactPerson: me.name ?? 'Buyer',
          email: me.email ?? '',
          phone: me.phone ?? '',
          location: 'Pune',
          district: 'Pune',
          state: 'Maharashtra',
        },
      })).id;

    const data = {
      items,
      farmerId,
      buyerId,
      shippingAddress,
      deliveryDate: parsed.deliveryDate,
      notes: parsed.notes,
    };

    const subtotal = data.items.reduce((s, i) => s + i.quantity * i.pricePerUnit, 0);
    const transportCost = subtotal * 0.02;
    const totalAmount = subtotal + transportCost;
    
    // Reserve stock, create the order and raise its PENDING payment in ONE
    // transaction. The guarded decrement (updateMany ... availableQuantity
    // >= qty) is atomic: two buyers racing for the last kilos cannot both
    // succeed, and a failed reservation leaves no orphan order/payment.
    let order: Awaited<ReturnType<typeof prisma.order.create>>;
    try {
      order = await prisma.$transaction(async (tx) => {
        for (const item of data.items) {
          if (!item.listingId) continue;
          const guarded = await tx.produceListing.updateMany({
            where: { id: item.listingId, availableQuantity: { gte: item.quantity } },
            data: { availableQuantity: { decrement: item.quantity } },
          });
          if (guarded.count === 0) {
            const l = await tx.produceListing.findUnique({
              where: { id: item.listingId },
              select: { cropName: true, availableQuantity: true, unit: true },
            });
            const err: any = new Error(
              `Only ${l?.availableQuantity ?? 0} ${l?.unit ?? ''} available for ${l?.cropName ?? 'this listing'}`,
            );
            err.code = 'INSUFFICIENT_STOCK';
            throw err;
          }
          const remaining = await tx.produceListing.findUnique({
            where: { id: item.listingId },
            select: { availableQuantity: true },
          });
          if (remaining && remaining.availableQuantity <= 0) {
            await tx.produceListing.update({
              where: { id: item.listingId },
              data: { status: 'SOLD_OUT' as const },
            });
          }
        }

        const createdOrder = await tx.order.create({
          data: {
            orderNumber: `KNX-${Date.now().toString().slice(-6)}`,
            buyerId: data.buyerId,
            farmerId: data.farmerId,
            status: 'PENDING_PAYMENT',
            subtotal,
            transportCost,
            totalAmount,
            shippingAddress: data.shippingAddress,
            deliveryDate: data.deliveryDate,
            notes: data.notes,
            items: {
              create: data.items.map(i => ({
                cropId: i.cropId,
                listingId: i.listingId,
                quantity: i.quantity,
                pricePerUnit: i.pricePerUnit,
                total: i.quantity * i.pricePerUnit,
              })),
            },
            timeline: {
              create: { status: 'PENDING_PAYMENT', note: 'Order placed. Awaiting payment.' },
            },
          },
          include: { items: true, timeline: true },
        });

        // Raise the payment as soon as the order exists. Previously no Payment
        // row was created until the buyer hit "pay", so the buyer's Payments
        // screen had nothing to act on and an order could sit in
        // PENDING_PAYMENT forever with no way to settle it from the UI.
        await tx.payment.create({
          data: {
            orderId: createdOrder.id,
            farmerId: createdOrder.farmerId,
            amount: totalAmount,
            method: 'UPI',
            status: 'PENDING',
          },
        });

        return createdOrder;
      });
    } catch (err: any) {
      if (err?.code === 'INSUFFICIENT_STOCK') {
        return res.status(409).json({ error: err.message });
      }
      throw err;
    }

    // Immutable blockchain proof: PRODUCE ORDERED. Post-commit side effects
    // must never fail the request — the order is already persisted, so a
    // proof/notification error is logged, not returned as a false failure.
    try {
      await blockchainService.createRecord('ORDER_EVENT', order.id, {
        orderNumber: order.orderNumber,
        event: 'ORDER_CREATED',
        timestamp: Date.now(),
        totalAmount,
      });
    } catch (err) {
      console.error('[orders] blockchain proof failed', (err as Error).message);
    }
    
    // The "New Order Received" alert belongs to the SELLER (farmer), not the
    // buyer who just placed the order. Resolve the FarmerProfile -> User id.
    const seller = await prisma.farmerProfile.findUnique({
      where: { id: order.farmerId }, select: { userId: true },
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
      }).catch(() => undefined);
    }
    // FPO-tagged listings: the FPO is a participant in this sale too, so its
    // dashboard gets the same alert (its orders scope is listing-based).
    if (sellerListing?.fpoId) {
      await prisma.notification.create({
        data: {
          userId: sellerListing.fpoId,
          title: 'New Order on Your FPO Listing',
          message: `Order ${order.orderNumber} was placed on a listing tagged to your FPO.`,
          type: 'ORDER',
          orderId: order.id,
        },
      }).catch(() => undefined);
    }
    // Push to both dashboards so the farmer sees the order without a reload.
    void notifyOrderParties(order.id, { type: 'NEW_ORDER', orderNumber: order.orderNumber, status: 'PENDING_PAYMENT' }, [req.userId!]);

    res.status(201).json(order);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/orders/:id/status', authMiddleware, async (req, res) => {
  try {
    const schema = z.object({ status: z.enum(['PENDING_PAYMENT', 'PAYMENT_PROCESSING', 'ESCROW_FUNDED', 'PENDING', 'CONFIRMED', 'QUALITY_VERIFIED', 'PREPARING', 'PROCESSING', 'PICKUP_SCHEDULED', 'READY_FOR_DISPATCH', 'SHIPPED', 'IN_TRANSIT', 'DELIVERED', 'BUYER_CONFIRMATION', 'PAYMENT_RELEASED', 'COMPLETED', 'DISPUTED', 'UNDER_REVIEW', 'RESOLVED', 'CANCELLED']) });
    const { status } = schema.parse(req.body);
    
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { listing: { select: { fpoId: true } } } } },
    });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    // Seller-side only: buyers move their own orders via pay/confirm/cancel,
    // never by setting fulfilment statuses directly.
    const me = await prisma.user.findUnique({ where: { id: req.userId! }, select: { role: true } });
    if (me?.role === 'BUYER' || !(await canAccessOrder(req.userId!, order))) {
      return res.status(403).json({ error: 'Not your order' });
    }
    // Lifecycle enforcement: sellers may only move orders forward along the
    // fulfilment path. Previously any enum value was accepted, so a
    // DELIVERED order could be regressed to SHIPPED (audit O11). Admins keep
    // a correction bypass.
    if (me?.role !== 'ADMIN' && !canSellerTransition(order.status, status)) {
      return res.status(409).json({ error: `Cannot move order from ${order.status} to ${status}` });
    }
    // Shipping an unpaid order strands the escrow (confirm-delivery needs a
    // funded escrow). Block SHIPPED until the buyer's payment is secured,
    // whichever endpoint the UI used to get here.
    if (status === 'SHIPPED' && order.paymentStatus !== 'PAID' && order.status !== 'ESCROW_FUNDED') {
      return res.status(409).json({ error: 'Buyer payment is not secured in escrow yet — this order cannot ship until the buyer pays.' });
    }

    const updated = await prisma.order.update({
      where: { id: req.params.id },
      data: { status, ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}) },
      include: { items: true, timeline: true, payment: true },
    });

    // Side effects the status-only update used to skip: cancelling returns
    // reserved stock (the buyer-cancel endpoint already did this; seller
    // cancels via this PATCH leaked it), and shipping/delivering books or
    // advances the Shipment record the logistics page reads.
    if (status === 'CANCELLED' && order.status !== 'CANCELLED') {
      await restockOrderItems(order.id);
    }
    if (status === 'SHIPPED') await ensureShipmentForOrder(order.id, 'SHIPPED');
    if (status === 'DELIVERED') await ensureShipmentForOrder(order.id, 'DELIVERED');
    
    // Add timeline entry
    await prisma.orderTimeline.create({
      data: { orderId: order.id, status, note: `Status updated to ${status}` },
    });

    // Immutable blockchain proof of the lifecycle event
    const blockchainEvents: Record<string, string> = {
      CONFIRMED: 'ORDER_CONFIRMED',
      QUALITY_VERIFIED: 'QUALITY_VERIFIED',
      PICKUP_SCHEDULED: 'SHIPMENT_CREATED',
      SHIPPED: 'SHIPMENT_CREATED',
      IN_TRANSIT: 'IN_TRANSIT',
      DELIVERED: 'DELIVERED',
    };
    if (blockchainEvents[status]) {
      await blockchainService.createRecord('ORDER_EVENT', order.id, {
        orderNumber: order.orderNumber,
        event: blockchainEvents[status],
        timestamp: Date.now(),
        status,
      });
    }
    
    // Notify the other party about the status change
    if (status === 'DELIVERED') {
      await prisma.notification.create({
        data: {
          userId: req.userId!,
          title: 'Order Delivered',
          message: `Order ${order.orderNumber} delivered. Please confirm receipt to release the escrow payment.`,
          type: 'ORDER',
          orderId: order.id,
        },
      });
    }
    
    // Real-time update: both the buyer and the farmer (plus the actor).
    void notifyOrderStatus(order.id, status, req.userId!);

    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ============ PAYMENT (mock payment gateway → escrow) ============

// Buyer pays for the order: mock gateway charge → escrow funded
app.post('/api/orders/:id/pay', authMiddleware, async (req, res) => {
  try {
    const { method } = z.object({ method: z.enum(['UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE']).default('UPI') }).parse(req.body);
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!(await buyerOwnsOrder(req.userId!, order))) {
      return res.status(403).json({ error: 'This order belongs to another buyer' });
    }
    // Idempotent re-pay: already PAID returns the existing payment/escrow
    // instead of erroring, so a double-clicked Pay button cannot 400.
    if (order.paymentStatus === 'PAID') {
      const existingPayment = await prisma.payment.findUnique({ where: { orderId: order.id } });
      const escrow = await escrowService.getEscrowByOrder(order.id);
      return res.json({ payment: existingPayment, escrow, gatewayReference: existingPayment?.transactionId ?? '', alreadyPaid: true });
    }
    // Payable from ANY pre-shipment unpaid state: sellers may accept AND
    // prepare (PROCESSING → READY_FOR_DISPATCH) before the buyer pays, and
    // that sequence must not deadlock the order (previously accept-first,
    // then prepare-first, each left the order unpayable with no escrow).
    // Only shipped/terminal/disputed states are genuinely unpayable.
    const UNPAYABLE = ['SHIPPED', 'IN_TRANSIT', 'DELIVERED', 'BUYER_CONFIRMATION', 'PAYMENT_RELEASED', 'COMPLETED', 'CANCELLED', 'DISPUTED', 'UNDER_REVIEW', 'RESOLVED'];
    if (UNPAYABLE.includes(order.status)) {
      return res.status(400).json({ error: `Order is not awaiting payment (current: ${order.status})` });
    }

    // Mock payment gateway transaction
    const gatewayRef = `TXN_${Date.now()}`;
    const payment = await prisma.payment.upsert({
      where: { orderId: order.id },
      create: {
        orderId: order.id,
        farmerId: order.farmerId,
        amount: order.totalAmount,
        method,
        // Funds are locked in escrow synchronously below, so the payment is
        // settled at this point. Leaving it PROCESSING made the payments and
        // escrow screens disagree about whether the buyer had paid.
        status: 'PAID',
        paidAt: new Date(),
        transactionId: gatewayRef,
      },
      update: { status: 'PAID', paidAt: new Date(), transactionId: gatewayRef, method },
    });

    // Initiate escrow and lock the funds. If escrow is already funded (seeded
    // mid-state, or a retried pay after a partial failure), holdFunds throws
    // "Cannot hold funds from status: HELD" — previously that aborted the
    // handler AFTER the payment upsert had committed PAID, leaving the order
    // paymentStatus stuck at PROCESSING and unshippable. Treat an already
    // HELD+ escrow as funded and fall through to the order update.
    let escrow: any;
    try {
      await escrowService.initiateEscrow(order.id, req.userId!);
      escrow = await escrowService.holdFunds(order.id, req.userId!, {
        provider: 'RAZORPAY_MOCK',
        reference: gatewayRef,
      });
    } catch (e: any) {
      const existing = await escrowService.getEscrowByOrder(order.id);
      if (!existing || !['HELD', 'DELIVERY_VERIFIED', 'RELEASED'].includes(existing.status)) throw e;
      escrow = existing;
    }

    // Payment-secured transition: unpaid states advance to CONFIRMED, but a
    // seller who already prepared the order (PROCESSING/READY_FOR_DISPATCH…)
    // keeps that fulfilment state — only paymentStatus changes.
    const nextStatus = ['PENDING_PAYMENT', 'PAYMENT_PROCESSING', 'PENDING'].includes(order.status)
      ? 'CONFIRMED'
      : order.status;
    await prisma.order.update({ where: { id: order.id }, data: { status: nextStatus as any, paymentStatus: 'PAID' } });
    await prisma.orderTimeline.create({
      data: { orderId: order.id, status: 'CONFIRMED', note: `Payment secured in escrow (${gatewayRef}). Order confirmed.` },
    });

    void notifyOrderParties(order.id, { type: 'PAYMENT_RECEIVED', amount: payment.amount, status: 'CONFIRMED' }, [req.userId!]);

    res.json({ payment, escrow, gatewayReference: gatewayRef });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Buyer confirms delivery → escrow verification + payment release
app.post('/api/orders/:id/confirm-delivery', authMiddleware, async (req, res) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!(await buyerOwnsOrder(req.userId!, order))) {
      return res.status(403).json({ error: 'This order belongs to another buyer' });
    }
    // SHIPPED is accepted alongside DELIVERED / IN_TRANSIT: nothing in this
    // system advances an order past SHIPPED, so a strict DELIVERED gate left
    // settlement unreachable. See the matching note in routes/misc.ts.
    if (!['SHIPPED', 'DELIVERED', 'IN_TRANSIT', 'BUYER_CONFIRMATION'].includes(order.status)) {
      return res.status(400).json({ error: `Order must be shipped before confirming receipt (current: ${order.status})` });
    }

    const escrow = await escrowService.getEscrowByOrder(order.id);
    if (!escrow) return res.status(400).json({ error: 'Escrow not found for this order' });

    // Record delivery time if not set
    if (!order.deliveredAt) {
      await prisma.order.update({ where: { id: order.id }, data: { deliveredAt: new Date() } });
    }
    await ensureShipmentForOrder(order.id, 'DELIVERED');

    let result;
    if (escrow.status === 'HELD') {
      await escrowService.verifyDelivery(order.id, req.userId!);
      result = await escrowService.releaseFunds(order.id, req.userId!);
    } else {
      result = escrow;
    }

    void notifyOrderParties(order.id, { type: 'PAYMENT_RELEASED', status: result?.status ?? 'RELEASED' }, [req.userId!]);

    res.json({ escrow: result, message: 'Delivery confirmed. Payment released to farmer.' });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ============ ESCROW ============

// Escrows belonging to the signed-in user (any role). Used by /buyer/escrow.
// NOTE: must be declared BEFORE '/api/escrow/:orderId' so 'list' is not parsed as an id.
app.get('/api/escrow/list', authMiddleware, async (req: any, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // A buyer is a Buyer row joined by email (see resolveBuyer in misc.ts) —
    // Order.buyerId references Buyer.id, NOT User.id. Farmer sellers are
    // reached through FarmerProfile (Order.farmerId IS FarmerProfile.id).
    const [user, farmer] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId } }),
      prisma.farmerProfile.findUnique({ where: { userId } }),
    ]);
    const buyer = await prisma.buyer.findFirst({
      where: { OR: [{ email: user?.email ?? '__none__' }, { email: userId }] },
    });

    // FPO accounts have neither a Buyer row nor a FarmerProfile, so without
    // this branch their escrow list was permanently empty and every payment
    // rendered escrow "None" even for funded orders.
    const fpoScope = user?.role === 'FPO' ? await fpoScopeIds(userId) : null;

    const escrows = await prisma.escrowTransaction.findMany({
      where: {
        OR: [
          ...(buyer ? [{ order: { buyerId: buyer.id } }] : []),
          ...(farmer ? [{ order: { farmerId: farmer.id } }] : []),
          ...(fpoScope ? [{ order: { items: { some: { listing: { fpoId: { in: fpoScope } } } } } }] : []),
        ],
      },
      include: { order: { select: { orderNumber: true, buyerId: true, farmerId: true, status: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });    res.json({ success: true, data: escrows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/escrow/:orderId', authMiddleware, async (req, res) => {
  try {
    const escrow = await escrowService.getEscrowByOrder(req.params.orderId);
    // Two different "no escrow" cases, and they deserve different answers:
    //
    //   * the order does not exist at all — that is a missing resource, so 404;
    //   * the order exists but has not been paid yet, so no escrow row — that
    //     is a normal state the order-detail screen asks about on every load,
    //     and a null payload under the standard envelope is the honest answer.
    //
    // Answering 200 for both hid typos and made the endpoint look like it never
    // 404s; answering 404 for both logged an error on every normal page load.
    if (!escrow) {
      const order = await prisma.order.findUnique({
        where: { id: req.params.orderId },
        select: { id: true },
      });
      if (!order) return res.status(404).json({ error: 'Order not found' });
      return res.json({ success: true, data: null });
    }
    res.json(escrow);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/escrow/:orderId/hold', authMiddleware, async (req, res) => {
  try {
    // Optional payment-gateway info from the body (mock gateway in dev)
    const gateway = z.object({
      provider: z.string().optional(),
      reference: z.string().optional(),
    }).parse(req.body || {});
    const escrow = await escrowService.holdFunds(req.params.orderId, req.userId!, gateway);
    res.json(escrow);
  } catch (err: any) {
    res.status(statusForError(err)).json({ error: err.message });
  }
});

app.post('/api/escrow/:orderId/verify-delivery', authMiddleware, async (req, res) => {
  try {
    const escrow = await escrowService.verifyDelivery(req.params.orderId, req.userId!);
    res.json(escrow);
  } catch (err: any) {
    res.status(statusForError(err)).json({ error: err.message });
  }
});

app.post('/api/escrow/:orderId/release', authMiddleware, async (req, res) => {
  try {
    const escrow = await escrowService.releaseFunds(req.params.orderId, req.userId!);
    // Real-time notification: farmer receives funds, buyer sees settlement.
    void notifyOrderParties(req.params.orderId, { type: 'PAYMENT_RECEIVED', amount: escrow.amount, status: escrow.status }, [req.userId!]);
    res.json(escrow);
  } catch (err: any) {
    res.status(statusForError(err)).json({ error: err.message });
  }
});

app.post('/api/escrow/:orderId/refund', authMiddleware, async (req, res) => {
  try {
    const { reason } = z.object({ reason: z.string() }).parse(req.body);
    const escrow = await escrowService.refundFunds(req.params.orderId, req.userId!, reason);
    res.json(escrow);
  } catch (err: any) {
    res.status(statusForError(err)).json({ error: err.message });
  }
});

app.post('/api/escrow/:orderId/dispute', authMiddleware, async (req, res) => {
  try {
    const schema = z.object({
      reason: z.string(),
      description: z.string().optional(),
      evidence: z.array(z.string()).optional(),
    });
    const data = schema.parse(req.body);
    const me = await prisma.user.findUnique({ where: { id: req.userId! }, select: { role: true } });
    const raisedByRole = me?.role === 'FPO' ? 'FPO' : me?.role === 'FARMER' ? 'FARMER' : 'BUYER';
    const dispute = await escrowService.raiseDispute(
      req.params.orderId,
      req.userId!,
      data.reason,
      data.description,
      data.evidence,
      raisedByRole,
    );
    res.json(dispute);
  } catch (err: any) {
    res.status(statusForError(err)).json({ error: err.message });
  }
});

// ============ DISPUTES ============

app.get('/api/disputes', authMiddleware, async (req, res) => {
  try {
    const { status } = req.query;
    const disputes = await prisma.dispute.findMany({
      where: status ? { status: String(status) as any } : {},
      include: { order: { include: { items: { include: { crop: true } }, buyer: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(disputes);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/disputes/order/:orderId', authMiddleware, async (req, res) => {
  try {
    const disputes = await prisma.dispute.findMany({
      where: { orderId: req.params.orderId },
      orderBy: { createdAt: 'desc' },
    });
    res.json(disputes);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Admin/FPO resolves a dispute: FULL_REFUND | PARTIAL_REFUND | RELEASE_FULL | SPLIT_SETTLEMENT
app.post('/api/disputes/:id/resolve', authMiddleware, async (req, res) => {
  try {
    // Accept the canonical values plus the short aliases the web client uses
    // (REFUND / RELEASE / PARTIAL / SPLIT), so a resolve call never fails on
    // vocabulary alone.
    const RESOLUTION_ALIASES: Record<string, DisputeResolution> = {
      REFUND: 'FULL_REFUND',
      FULL_REFUND: 'FULL_REFUND',
      PARTIAL: 'PARTIAL_REFUND',
      PARTIAL_REFUND: 'PARTIAL_REFUND',
      RELEASE: 'RELEASE_FULL',
      RELEASE_FULL: 'RELEASE_FULL',
      SPLIT: 'SPLIT_SETTLEMENT',
      SPLIT_SETTLEMENT: 'SPLIT_SETTLEMENT',
    };

    const schema = z.object({
      resolution: z.string(),
      refundAmount: z.number().nonnegative().optional(),
      releaseAmount: z.number().nonnegative().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.parse(req.body);

    const resolution = RESOLUTION_ALIASES[String(parsed.resolution).toUpperCase()];
    if (!resolution) {
      return res.status(400).json({
        error: `Unknown resolution "${parsed.resolution}". Expected one of: ${Object.keys(RESOLUTION_ALIASES).join(', ')}`,
      });
    }

    const data = { ...parsed, resolution };
    const dispute = await escrowService.resolveDispute(req.params.id, data.resolution, {
      refundAmount: data.refundAmount,
      releaseAmount: data.releaseAmount,
      resolvedById: req.userId!,
      notes: data.notes,
    });
    res.json(dispute);
  } catch (err: any) {
    res.status(statusForError(err)).json({ error: err.message });
  }
});

// Run escrow auto-release sweep manually (also runs on an interval)
app.post('/api/escrow/auto-release/run', authMiddleware, async (req, res) => {
  try {
    const released = await escrowService.processAutoReleases();
    res.json({ released, count: released.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============ BLOCKCHAIN TRACEABILITY ============

app.get('/api/blockchain/verify', async (req, res) => {
  try {
    const result = await blockchainService.verifyChain();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/blockchain/records', async (req, res) => {
  try {
    const records = await blockchainService.getAllRecords();
    res.json(records);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Blockchain proof events for a specific order (traceability timeline)
app.get('/api/blockchain/orders/:orderId/events', async (req, res) => {
  try {
    const records = await blockchainService.getRecordsForEntity('ORDER_EVENT', req.params.orderId);
    res.json(records);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/traceability/batches', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    const schema = z.object({
      batchCode: z.string(),
      cropId: z.string(),
      quantity: z.number().positive(),
      origin: z.string(),
      harvestDate: z.string(),
      qualityGrade: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const batch = await blockchainService.createBatch({ ...data, farmerId: farmer!.id });
    res.status(201).json(batch);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/traceability/batches/:batchId/events', authMiddleware, async (req, res) => {
  try {
    const schema = z.object({
      eventType: z.string(),
      description: z.string(),
      location: z.string().optional(),
      actor: z.string().optional(),
      metadata: z.any().optional(),
    });
    const data = schema.parse(req.body);
    const event = await blockchainService.addEvent(req.params.batchId, data.eventType, data.description, data.location, data.actor, data.metadata);
    res.status(201).json(event);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/traceability/batches/:batchCode', async (req, res) => {
  try {
    const batch = await blockchainService.getBatch(req.params.batchCode);
    if (!batch) return res.status(404).json({ error: 'Batch not found' });
    res.json(batch);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/traceability/my-batches', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    // Buyers and FPOs have no farmer profile — return an empty batch list
    // rather than dereferencing null and returning a 500.
    if (!farmer) return res.json(ok([]));
    const batches = await blockchainService.getFarmerBatches(farmer.id);
    res.json(ok(batches));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Bare /api/traceability — the client's getMyBatches() calls this rather than
// /my-batches. Kept as an alias so both spellings work.
//
// The visible batch set is role-scoped:
//   FARMER  -> batches harvested by that farmer
//   FPO     -> batches from member farmers plus batches on its own listings
//   BUYER   -> batches reachable from the orders it placed
// A buyer has no farmerProfile, so the original farmer-only implementation
// returned [] for every buyer and the buyer traceability screen was always
// empty even though the orders existed.
//
// Responds with the standard { success, data } envelope. It used to return a
// bare array, which the client's request() wrapper could not unwrap: the page
// read `resp.success` (undefined -> falsy), silently skipped its error branch
// because the message was undefined too, and fell through to the empty state.
// Farmers with real batches therefore saw "No traceability batches yet".
app.get('/api/traceability', authMiddleware, async (req, res) => {
  try {
    // TraceabilityBatch.cropId is a bare string (no Prisma relation), so crop
    // names are resolved here — the traceability UI keys imagery and labels
    // off cropName and previously fell back to a generic "Produce".
    const withCropNames = async (rows: any[]) => {
      const ids = [...new Set(rows.map((r) => r.cropId).filter(Boolean))] as string[];
      if (!ids.length) return rows;
      const crops = await prisma.crop.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
      const byId = new Map(crops.map((c) => [c.id, c.name]));
      return rows.map((r) => ({ ...r, cropName: byId.get(r.cropId) ?? null }));
    };
    const userId = req.userId!;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    const role = String(user?.role ?? '');

    let farmerIds: string[] = [];

    if (role === 'FARMER') {
      const farmer = await prisma.farmerProfile.findUnique({ where: { userId } });
      if (!farmer) return res.json(ok([]));
      farmerIds = [farmer.id];
    } else if (role === 'BUYER') {
      // Buyer has no userId column — it is keyed by its own unique email, so
      // resolve the buyer record through the user's email.
      const u = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
      const buyer = u?.email
        ? await prisma.buyer.findUnique({ where: { email: u.email } })
        : null;
      if (!buyer) return res.json(ok([]));
      // Any farmer who supplied something this buyer ordered.
      const orders = await prisma.order.findMany({
        where: { buyerId: buyer.id },
        select: { farmerId: true },
      });
      farmerIds = [...new Set(orders.map((o) => o.farmerId).filter(Boolean))];
      if (!farmerIds.length) return res.json(ok([]));
    } else if (role === 'ADMIN') {
      const batches = await prisma.traceabilityBatch.findMany({
        include: { events: { orderBy: { timestamp: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      });
      return res.json(ok(await withCropNames(batches)));
    } else {
      // FPO and anything else: fall back to every batch, since an FPO
      // aggregates across member farms and has no single farmerId.
      const batches = await prisma.traceabilityBatch.findMany({
        include: { events: { orderBy: { timestamp: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      });
      return res.json(ok(await withCropNames(batches)));
    }

    const batches = await prisma.traceabilityBatch.findMany({
      where: { farmerId: { in: farmerIds } },
      include: { events: { orderBy: { timestamp: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(ok(await withCropNames(batches)));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============ PAYMENTS ============

app.get('/api/payments', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    // Buyer rows are keyed by email, not by the user id.
    const buyer = user?.email
      ? await prisma.buyer.findFirst({ where: { OR: [{ email: user.email }, { email: req.userId! }] } })
      : null;

    // The endpoint used to scope to the farmer only, so a buyer's payments
    // screen was always empty even after paying for an order.
    let where: any;
    if (farmer) {
      where = { farmerId: farmer.id };
    } else if (buyer) {
      where = { order: { buyerId: buyer.id } };
    } else {
      // FPO account: scope to payments for orders sold by the FPO's member
      // farmers. `/orders` already has this branch, but `/payments` did not, so
      // the FPO ledger was permanently empty even with 60+ live orders. The
      // membership rule is identical to the orders route: farmers who have
      // listings assigned to this FPO. A sentinel keeps "no members" meaning
      // "no payments" rather than "no filter".
      const members = await prisma.produceListing.findMany({
        where: { fpoId: { in: await fpoScopeIds(req.userId!) } },
        select: { farmerId: true },
        distinct: ['farmerId'],
      });
      const memberFarmerIds = members.map((m) => m.farmerId).filter(Boolean);
      where = {
        farmerId: memberFarmerIds.length ? { in: memberFarmerIds } : '__no_fpo_members__',
      };
    }

    const payments = await prisma.payment.findMany({
      where,
      include: {
        order: {
          include: {
            buyer: true,
            farmer: { include: { user: { select: PUBLIC_USER_SELECT } } },
            items: { include: { crop: true } },
            escrow: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const totalEarnings = payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0);
    const pending = payments
      .filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING')
      .reduce((s, p) => s + p.amount, 0);

    res.json({
      success: true,
      data: { payments, totalEarnings, pending, total: payments.length },
      // Kept at the top level too: older callers read `payments` directly.
      payments,
      totalEarnings,
      pending,
      total: payments.length,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/payments/:id/status', authMiddleware, async (req, res) => {
  try {
    const schema = z.object({ status: z.enum(['PROCESSING', 'PAID', 'FAILED']) });
    const { status } = schema.parse(req.body);
    
    const payment = await prisma.payment.update({
      where: { id: req.params.id },
      data: { status, paidAt: status === 'PAID' ? new Date() : null },
      include: { order: true },
    });
    
    if (status === 'PAID') {
      await prisma.notification.create({
        data: {
          userId: req.userId!,
          title: 'Payment Received',
          message: `₹${payment.amount.toLocaleString()} has been credited to your account.`,
          type: 'PAYMENT',
          paymentId: payment.id,
        },
      });
    }
    
    res.json(payment);
  } catch (err: any) {
    res.status(statusForError(err)).json({ error: err.message });
  }
});

// ============ QUALITY ============

app.post('/api/quality/analyze', authMiddleware, async (req, res) => {
  try {
    const schema = z.object({
      imageUrl: z.string().optional(),
      imageBase64: z.string().optional(),
      cropId: z.string().optional(),
      cropName: z.string(),
      listingId: z.string().optional(),
      variety: z.string().optional(),
      batch: z.string().optional(),
    });
    const data = schema.parse(req.body);
    if (!data.imageUrl && !data.imageBase64) {
      return res.status(400).json({ error: 'An image is required for quality analysis' });
    }

    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    if (!farmer) return res.status(403).json({ error: 'Farmer profile not found' });

    // Real OpenCV verification (Roboflow YOLO provider for onions). No random
    // scores: the previous implementation generated all quality numbers with
    // Math.random(), which made the certificates meaningless.
    const vision: any = await gradeQualityImage({
      imageBase64: data.imageBase64,
      imageUrl: data.imageUrl,
      crop: data.cropName,
    });

    const score = Math.round(Number(vision.score ?? vision.visionScore ?? 0));
    const grade = String(vision.grade || 'D');
    const issues: string[] = Array.isArray(vision.issues) ? vision.issues.map(String) : [];
    const recommendations: string[] = Array.isArray(vision.recommendations) ? vision.recommendations.map(String) : [];

    let crop = await prisma.crop.findFirst({ where: { name: data.cropName } });
    if (!crop) {
      crop = await prisma.crop.create({
        data: { name: data.cropName, variety: data.variety || data.cropName, category: 'General', unit: 'qtl' },
      });
    }

    const scan = await prisma.qualityScan.create({
      data: {
        farmerId: farmer.id,
        cropId: crop.id,
        listingId: data.listingId || null,
        imageUrl: data.imageBase64
          ? 'data:image/jpeg;base64,' + String(data.imageBase64).replace(/^data:[^,]+,/, '')
          : data.imageUrl!,
        status: 'COMPLETED',
        overallScore: score,
        grade,
        confidence: Number(vision.confidence || 0.85),
        variety: data.variety || null,
        batchId: data.batch || null,
        detectionMode: String(vision.mode || 'UNKNOWN'),
        modelVersion: vision.modelVersion ? String(vision.modelVersion) : null,
        processingMs: Math.round(Number(vision.processingTime || 0) * 1000),
        annotatedImage: vision.annotatedImage ? String(vision.annotatedImage) : null,
        visionScore: Number(vision.visionScore ?? score),
      },
    });

    await prisma.qualityResult.create({
      data: {
        scanId: scan.id,
        appearance: Number(vision.color ?? score),
        color: Number(vision.color ?? score),
        size: Number(vision.size ?? score),
        damage: Number(vision.damage ?? 0),
        freshness: Number(vision.freshness ?? score),
        issues: JSON.stringify(issues),
        recommendation: recommendations[0] || 'No specific recommendation',
      },
    });
    await persistDetections(scan.id, vision.detections || []);

    let certificate: any = null;
    if (score >= 80) {
      certificate = await prisma.qualityCertificate.create({
        data: {
          scanId: scan.id,
          certificateNumber: `KNX-QC-${Date.now().toString().slice(-6)}`,
          verificationHash: `0x${Buffer.from(scan.id).toString('hex').slice(0, 32)}`,
        },
      });
    }

    await prisma.notification.create({
      data: {
        userId: req.userId!,
        title: 'Quality Analysis Complete',
        message: `Your ${data.cropName} received Grade ${grade} (${score}/100).`,
        type: 'QUALITY',
      },
    });

    res.json({
      scan,
      result: {
        score, grade, appearance: Number(vision.color ?? score), color: Number(vision.color ?? score),
        size: Number(vision.size ?? score), damage: Number(vision.damage ?? 0),
        freshness: Number(vision.freshness ?? score), issues, recommendation: recommendations[0] || '',
      },
      certificate,
      detections: vision.detections || [],
      annotatedImage: vision.annotatedImage || null,
      detectionMethod: vision.mode,
      ...(vision.providerError ? { providerError: vision.providerError } : {}),
    });
  } catch (err: any) {
    console.error('[quality/analyze]', err?.message || err);
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/quality/scans', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    const scans = await prisma.qualityScan.findMany({
      where: { farmerId: farmer?.id },
      include: { result: true, certificate: true },
      orderBy: { createdAt: 'desc' },
    });
    // QualityScan stores cropId without a Prisma relation, so resolve display
    // names here. Legacy rows may point at old ids (`crop-tomato`) that no
    // longer exist; present those as "Tomato" instead of a raw cuid.
    const cropIds = [...new Set(scans.map((s) => s.cropId).filter(Boolean))];
    const crops = await prisma.crop.findMany({
      where: { id: { in: cropIds } },
      select: { id: true, name: true },
    });
    const cropName = new Map(crops.map((c) => [c.id, c.name]));
    const labeled = scans.map((s) => {
      const known = cropName.get(s.cropId);
      const legacy = s.cropId?.startsWith('crop-')
        ? s.cropId.slice(5).replace(/^./, (c) => c.toUpperCase())
        : null;
      return { ...publicScan(s), cropName: known ?? legacy ?? 'Unknown crop' };
    });
    res.json({ success: true, data: labeled, timestamp: new Date().toISOString() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/quality/certificates/:certNumber', async (req, res) => {
  const cert = await prisma.qualityCertificate.findUnique({
    where: { certificateNumber: req.params.certNumber },
    include: { scan: { include: { result: true, farmer: { include: { user: { select: PUBLIC_USER_SELECT } } } } } },
  });
  if (!cert) return res.status(404).json({ error: 'Certificate not found' });
  res.json(cert);
});

// ============ MARKET / MANDI ============

app.get('/api/mandi/markets', async (req, res) => {
  const markets = await prisma.market.findMany({ include: { prices: { take: 5, orderBy: { date: 'desc' } } } });
  res.json(markets);
});

app.get('/api/mandi/prices', async (req, res) => {
  try {
    // The Live Mandi screen and the farmer dashboard both read this endpoint.
    // It used to return a bare Prisma array (the UI expected
    // `{ success, data: { prices, stats } }`) and ignored the `commodity` /
    // `state` filters the client sends, so the table was always empty.
    const { crop, commodity, market, state, date } = req.query;
    const cropName = String(commodity || crop || '').trim();
    const marketName = String(market || '').trim();
    const stateName = String(state || '').trim();

    const where: any = {};
    // NOTE: SQLite does not support Prisma `mode: 'insensitive'`.
    if (cropName) where.crop = { name: { contains: cropName } };
    if (marketName) {
      where.OR = [
        { marketId: marketName },
        { market: { name: { contains: marketName } } },
      ];
    }
    if (stateName) where.market = { ...(where.market ?? {}), state: stateName };
    if (date) {
      const start = new Date(String(date));
      if (!Number.isNaN(start.getTime())) {
        const end = new Date(start);
        end.setDate(end.getDate() + 1);
        where.date = { gte: start, lt: end };
      }
    }

    const rows = await prisma.marketPrice.findMany({
      where,
      include: { crop: true, market: true },
      orderBy: { date: 'desc' },
      take: 300,
    });

    // Previous observation per crop+market, used for the day-on-day change.
    // The seed stores one row per market/crop, so this is usually 0 - which is
    // honest: we do not invent a movement that the data does not contain.
    const previous = new Map<string, number>();
    const ordered = [...rows].sort((a, b) => a.date.getTime() - b.date.getTime());
    for (const row of ordered) {
      const key = `${row.cropId}:${row.marketId}`;
      previous.set(`${key}:prev`, previous.get(key) ?? row.modalPrice);
      previous.set(key, row.modalPrice);
    }

    const prices = rows.map((p) => {
      const key = `${p.cropId}:${p.marketId}`;
      const prev = previous.get(`${key}:prev`) ?? p.modalPrice;
      const change = prev ? Math.round(((p.modalPrice - prev) / prev) * 1000) / 10 : 0;
      const demand = change > 1.5 ? 'high' : change < -1.5 ? 'low' : 'medium';
      return {
        id: p.id,
        state: p.market.state,
        market: p.market.name,
        marketId: p.marketId,
        commodity: p.crop.name,
        cropId: p.cropId,
        variety: p.crop.variety ?? p.crop.category ?? 'Standard',
        minPrice: p.minPrice,
        maxPrice: p.maxPrice,
        modalPrice: p.modalPrice,
        unit: p.unit,
        arrivalDate: p.date.toISOString(),
        district: p.market.district,
        change,
        demand,
        forecast:
          change > 1.5 ? 'Prices firming - consider selling'
            : change < -1.5 ? 'Prices easing - hold if storage allows'
              : 'Stable market',
      };
    });

    const stats = {
      total: prices.length,
      trendingUp: prices.filter((p) => p.change > 0).length,
      trendingDown: prices.filter((p) => p.change < 0).length,
      highDemand: prices.filter((p) => p.demand === 'high').length,
      avgPrice: prices.length
        ? Math.round(prices.reduce((s, p) => s + p.modalPrice, 0) / prices.length)
        : 0,
      updatedAt: new Date().toISOString(),
    };

    res.json({ success: true, data: { prices, stats } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/mandi/prices/history', async (req, res) => {
  try {
    const { cropId, marketId, days = '30' } = req.query;
    const since = new Date();
    since.setDate(since.getDate() - Number(days));
    
    const prices = await prisma.marketPrice.findMany({
      where: {
        cropId: String(cropId),
        marketId: String(marketId),
        date: { gte: since },
      },
      orderBy: { date: 'asc' },
    });
    res.json(prices);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============ DOCUMENTS (PDF downloads) ============
//
// Real files, generated on demand from the database. The buyer dashboards used
// to show a toast and download nothing because no document route existed.

function pdfResponse(res: any, buffer: Buffer, filename: string) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', String(buffer.length));
  res.send(buffer);
}

// Order visibility: buyer owns it, seller farmer owns it, an FPO owns it when
// any item's listing is tagged to that FPO, ADMIN sees all. Shared by the
// single-order read, generic status PATCH and invoice endpoints (hoisted, so
// call sites above this definition still resolve).
async function canAccessOrder(
  userId: string,
  order: { buyerId: string; farmerId: string; items?: unknown },
) {
  const [user, farmer, buyer] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.farmerProfile.findUnique({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { email: true, role: true } }),
  ]);
  if (user?.role === 'ADMIN') return true;
  if (farmer && farmer.id === order.farmerId) return true;
  if (buyer?.email) {
    const buyerRow = await prisma.buyer.findFirst({ where: { email: buyer.email } });
    if (buyerRow && buyerRow.id === order.buyerId) return true;
  }
  if (user?.role === 'FPO') {
    const items = (order.items ?? []) as Array<{ listing?: { fpoId?: string | null } | null }>;
    const scopeIds = await fpoScopeIds(userId);
    return items.some((i) => i.listing?.fpoId && scopeIds.includes(i.listing.fpoId));
  }
  return false;
}

app.get('/api/orders/:id/invoice.pdf', authMiddleware, async (req: any, res) => {
  try {
    const order = await prisma.order.findFirst({
      where: { OR: [{ id: req.params.id }, { orderNumber: req.params.id }] },
      include: {
        buyer: true,
        farmer: { include: { user: { select: PUBLIC_USER_SELECT } } },
        items: { include: { crop: true, listing: { select: { fpoId: true } } } },
        payment: true,
        escrow: true,
      },
    });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!(await canAccessOrder(req.userId!, order))) {
      return res.status(403).json({ error: 'You do not have access to this order' });
    }

    const blocks: any[] = [
      { text: 'KISANNEXUS', bold: true, size: 20 },
      { text: 'Farm-to-business agri supply chain platform', size: 9 },
      { rule: true, gapBefore: 6 },
      { text: 'TAX INVOICE', bold: true, size: 15, gapBefore: 10 },
      { text: `Invoice No: INV-${order.orderNumber}`, bold: true, gapBefore: 6 },
      { text: `Order No: ${order.orderNumber}` },
      { text: `Invoice Date: ${docDate(order.createdAt)}` },
      { text: `Order Status: ${String(order.status).replace(/_/g, ' ')}` },
      { rule: true, gapBefore: 8 },
      { text: 'BILLED TO', bold: true, size: 10, gapBefore: 8 },
      { text: order.buyer?.companyName ?? 'Buyer' },
      { text: order.buyer?.contactPerson ? `Contact: ${order.buyer.contactPerson}` : '' },
      { text: order.buyer?.email ? `Email: ${order.buyer.email}` : '' },
      { text: order.shippingAddress ? `Ship to: ${order.shippingAddress}` : '' },
      { text: 'SOLD BY', bold: true, size: 10, gapBefore: 10 },
      { text: order.farmer?.user?.name ?? 'Farmer' },
      { text: order.farmer?.village ? `${order.farmer.village}, ${order.farmer.district ?? ''}` : '' },
      { text: order.farmer?.state ? `State: ${order.farmer.state}` : '' },
      { rule: true, gapBefore: 8 },
      { text: 'LINE ITEMS', bold: true, size: 10, gapBefore: 8 },
    ];

    order.items.forEach((item, index) => {
      blocks.push({
        text:
          `${index + 1}. ${item.crop?.name ?? 'Produce'}  |  ${item.quantity} ${item.unit}  ` +
          `@ ${pdfInr(item.pricePerUnit)}/${item.unit}  =  ${pdfInr(item.total)}`,
        indent: 6,
      });
    });

    blocks.push(
      { rule: true, gapBefore: 8 },
      { text: `Subtotal: ${pdfInr(order.subtotal)}`, align: 'right' },
      { text: `Transport: ${pdfInr(order.transportCost)}`, align: 'right' },
      { text: `TOTAL: ${pdfInr(order.totalAmount)}`, bold: true, size: 13, align: 'right' },
      { text: `Payment status: ${order.payment?.status ?? order.paymentStatus ?? 'PENDING'}`, gapBefore: 8 },
      { text: `Payment method: ${order.payment?.method ?? '-'}` },
      { text: `Escrow status: ${order.escrow?.status ?? 'NONE'}` },
      ...(order.payment?.transactionId
        ? [{ text: `Transaction reference: ${order.payment.transactionId}` }]
        : []),
      { rule: true, gapBefore: 12 },
      { text: 'This is a computer-generated invoice issued by KisanNexus.', size: 8.5 },
      { text: 'For support, contact support@kisannexus.in', size: 8.5 },
    );

    pdfResponse(res, buildPdf(blocks), `invoice-${order.orderNumber}.pdf`);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/payments/:id/receipt.pdf', authMiddleware, async (req: any, res) => {
  try {
    // Accept either the payment id or its order id. Some screens only carry
    // the order id, and a strict findUnique made a valid receipt look broken.
    const receiptInclude = {
      order: { include: { buyer: true, farmer: { include: { user: { select: PUBLIC_USER_SELECT } } }, items: { include: { crop: true, listing: { select: { fpoId: true } } } }, escrow: true } },
    } as const;
    const payment =
      (await prisma.payment.findUnique({ where: { id: req.params.id }, include: receiptInclude })) ??
      (await prisma.payment.findFirst({ where: { orderId: req.params.id }, include: receiptInclude }));
    if (!payment) return res.status(404).json({ error: 'Payment not found' });
    if (!(await canAccessOrder(req.userId!, payment.order))) {
      return res.status(403).json({ error: 'You do not have access to this payment' });
    }

    const order = payment.order;
    const blocks: any[] = [
      { text: 'KISANNEXUS', bold: true, size: 20 },
      { text: 'PAYMENT RECEIPT', bold: true, size: 15, gapBefore: 4 },
      { rule: true, gapBefore: 6 },
      { text: `Receipt No: RCPT-${payment.id.slice(-8).toUpperCase()}`, bold: true, gapBefore: 8 },
      { text: `Receipt Date: ${docDate(payment.paidAt ?? payment.createdAt)}` },
      { text: `Order No: ${order.orderNumber}` },
      { text: `Buyer: ${order.buyer?.companyName ?? 'Buyer'}` },
      { text: `Seller: ${order.farmer?.user?.name ?? 'Farmer'}` },
      { rule: true, gapBefore: 8 },
      { text: 'PAYMENT DETAILS', bold: true, size: 10, gapBefore: 8 },
      { text: `Amount: ${pdfInr(payment.amount)}`, bold: true, size: 14 },
      { text: `Method: ${payment.method}` },
      { text: `Status: ${payment.status}` },
      { text: `Transaction reference: ${payment.transactionId ?? '-'}` },
      { text: `Escrow status: ${order.escrow?.status ?? 'NONE'}` },
      ...(order.escrow?.releasedAt ? [{ text: `Escrow released: ${docDate(order.escrow.releasedAt)}` }] : []),
      { rule: true, gapBefore: 10 },
      { text: 'ITEMS', bold: true, size: 10, gapBefore: 6 },
    ];
    order.items.forEach((item) => {
      blocks.push({
        text: `${item.crop?.name ?? 'Produce'} - ${item.quantity} ${item.unit} @ ${pdfInr(item.pricePerUnit)} = ${pdfInr(item.total)}`,
        indent: 6,
      });
    });
    blocks.push(
      { rule: true, gapBefore: 10 },
      { text: `Order total: ${pdfInr(order.totalAmount)}`, bold: true, align: 'right' },
      { text: 'This receipt confirms the payment recorded against the order above.', size: 8.5, gapBefore: 8 },
      { text: 'KisanNexus - support@kisannexus.in', size: 8.5 },
    );

    pdfResponse(res, buildPdf(blocks), `receipt-${order.orderNumber}.pdf`);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

async function buildQualityCertificatePdf(cert: any): Promise<Buffer> {
  const scan = cert.scan;
  // QualityScan links to Crop by id, not a Prisma relation.
  const crop = scan.cropId
    ? await prisma.crop.findUnique({ where: { id: scan.cropId } })
    : null;
  const issues = (() => {
    try { return JSON.parse(scan.result?.issues ?? '[]'); } catch { return []; }
  })();

  const green: [number, number, number] = [0.05, 0.29, 0.18];
  const gold: [number, number, number] = [0.72, 0.55, 0.18];
  const pale: [number, number, number] = [0.11, 0.36, 0.23];
  const grade = String(scan.grade ?? '-').toUpperCase();
  const gradeColor: [number, number, number] = grade.includes('REJECT')
    ? [0.68, 0.13, 0.11]
    : grade === 'URS'
      ? [0.72, 0.45, 0.04]
      : [0.05, 0.42, 0.24];

  const blocks: any[] = [
    // Page furniture: double frame, dark header band and gold rule.
    { shape: { type: 'rect', x: 0, y: 742, w: 595.28, h: 99.89, fill: green } },
    { shape: { type: 'rect', x: 44, y: 736, w: 507.28, h: 3, fill: gold } },
    { shape: { type: 'rect', x: 36, y: 36, w: 523.28, h: 769.89, stroke: green, width: 1.6 } },
    { shape: { type: 'rect', x: 44, y: 44, w: 507.28, h: 753.89, stroke: gold, width: 0.8 } },
    { shape: { type: 'rect', x: 44, y: 52, w: 507.28, h: 42, fill: [0.93, 0.96, 0.92] } },

    // Header.
    { text: 'KISANNEXUS', bold: true, size: 22, atY: 806, align: 'center', color: [1, 1, 1] },
    { text: 'FARM QUALITY ASSURANCE', size: 8.5, atY: 784, align: 'center', color: [0.83, 0.91, 0.84] },
    { text: 'CERTIFICATE OF ONION QUALITY', bold: true, size: 14, atY: 760, align: 'center', color: [0.95, 0.82, 0.42] },

    // Certificate identity.
    { text: `Certificate No: ${cert.certificateNumber}`, bold: true, size: 10, atY: 710 },
    { text: `Issued: ${docDate(cert.issuedAt)}`, size: 9.5, atY: 710, align: 'right' },
    { text: `Status: ${cert.status}`, size: 9.5, atY: 692 },
    { text: 'QUALITY VERIFICATION RECORD', bold: true, size: 12, atY: 656, align: 'center', color: green },

    // Produce details.
    { text: '01  PRODUCE DETAILS', bold: true, size: 10, atY: 624, color: pale },
    { shape: { type: 'line', x1: 48, y1: 617, x2: 547, y2: 617, color: gold, width: 0.8 } },
    { text: `Crop: ${crop?.name ?? 'Onion'}`, size: 10, atY: 600 },
    { text: `Variety: ${scan.variety ?? crop?.variety ?? '-'}`, size: 10, atY: 600, align: 'right' },
    { text: `Batch: ${scan.batchId ?? '-'}`, size: 10, atY: 582 },
    { text: `Farmer: ${scan.farmer?.user?.name ?? '-'}`, size: 10, atY: 582, align: 'right' },
    { text: `Origin: ${[scan.farmer?.village, scan.farmer?.district, scan.farmer?.state].filter(Boolean).join(', ') || '-'}`, size: 10, atY: 564 },

    // Assessment.
    { text: '02  VISION ASSESSMENT', bold: true, size: 10, atY: 532, color: pale },
    { shape: { type: 'line', x1: 48, y1: 525, x2: 547, y2: 525, color: gold, width: 0.8 } },
    { text: `Overall score: ${scan.overallScore != null ? `${Math.round(scan.overallScore)}/100` : '-'}`, bold: true, size: 12, atY: 504 },
    { text: `Grade: ${grade}`, bold: true, size: 12, atY: 504, align: 'right', color: gradeColor },
    { text: `Confidence: ${scan.confidence != null ? `${Math.round(scan.confidence)}%` : '-'}`, size: 9.5, atY: 486 },
    { text: `Appearance: ${scan.result?.appearance != null ? `${Math.round(scan.result.appearance)}/100` : '-'}`, size: 9.5, atY: 486, align: 'right' },
    { text: `Colour: ${scan.result?.color != null ? `${Math.round(scan.result.color)}/100` : '-'}`, size: 9.5, atY: 468 },
    { text: `Size: ${scan.result?.size != null ? `${Math.round(scan.result.size)}/100` : '-'}`, size: 9.5, atY: 468, align: 'right' },
    { text: `Freshness: ${scan.result?.freshness != null ? `${Math.round(scan.result.freshness)}/100` : '-'}`, size: 9.5, atY: 450 },
    { text: `Sound produce: ${scan.result?.damage != null ? `${Math.round(100 - scan.result.damage)}%` : '-'}`, size: 9.5, atY: 450, align: 'right' },
    { text: `Recommendation: ${scan.result?.recommendation ?? '-'}`, size: 9.5, atY: 430 },
    ...(issues.length ? [{ text: `Observed issues: ${issues.join(', ')}`, size: 9, atY: 414 }] : []),

    // Blockchain proof.
    { text: '03  BLOCKCHAIN PROOF', bold: true, size: 10, atY: 386, color: pale },
    { shape: { type: 'line', x1: 48, y1: 379, x2: 547, y2: 379, color: gold, width: 0.8 } },
    { text: `Verification hash: ${cert.verificationHash ?? '-'}`, size: 8, atY: 360 },
    { text: `Verify at /api/quality/certificates/${cert.certificateNumber}`, size: 8.5, atY: 342 },

    // Official seal and signature — seal sits clear of the verification line.
    { shape: { type: 'circle', cx: 112, cy: 280, r: 44, stroke: green, width: 1.8 } },
    { shape: { type: 'circle', cx: 112, cy: 280, r: 37, stroke: gold, width: 0.9 } },
    { text: 'KNX', bold: true, size: 12, atY: 290, indent: 53, color: green },
    { text: 'VERIFIED', bold: true, size: 8, atY: 275, indent: 41, color: green },
    { text: '2026', size: 7, atY: 261, indent: 47, color: pale },
    { shape: { type: 'line', x1: 330, y1: 294, x2: 547, y2: 294, color: green, width: 1 } },
    { text: 'Authorised Signatory', bold: true, size: 9.5, atY: 277, align: 'right', color: green },
    { text: 'KisanNexus Quality Assurance', size: 8.5, atY: 262, align: 'right' },

    // Grade reference fills the lower panel with decision-useful information.
    { text: 'GRADE REFERENCE - ONION_STANDARD_2026_V1', bold: true, size: 9, atY: 210, color: pale },
    { shape: { type: 'line', x1: 48, y1: 203, x2: 547, y2: 203, color: gold, width: 0.8 } },
    { shape: { type: 'rect', x: 48, y: 166, w: 155, h: 26, fill: [0.90, 0.96, 0.92], stroke: green, width: 0.5 } },
    { shape: { type: 'rect', x: 220, y: 166, w: 155, h: 26, fill: [0.99, 0.95, 0.85], stroke: gold, width: 0.5 } },
    { shape: { type: 'rect', x: 392, y: 166, w: 155, h: 26, fill: [0.98, 0.90, 0.89], stroke: [0.68, 0.13, 0.11], width: 0.5 } },
    { text: 'GRADE A  >=85', bold: true, size: 9, atY: 174, indent: 78, color: green },
    { text: 'URS  >=65', bold: true, size: 9, atY: 174, indent: 229, color: [0.72, 0.45, 0.04] },
    { text: 'REJECTED', bold: true, size: 9, atY: 174, indent: 404, color: [0.68, 0.13, 0.11] },
    { text: 'Defects <=10% / rotten <2%', size: 8, atY: 158, indent: 63 },
    { text: 'Defects <=22% / rotten <5%', size: 8, atY: 158, indent: 214 },
    { text: 'Any failed threshold', size: 8, atY: 158, indent: 415 },
    { text: 'Final grade follows the strictest failed check across vision, gas and ambient readings.', size: 8, atY: 140, align: 'center' },

    { text: 'Issued from an AI/computer-vision assessment of the submitted onion sample.', size: 8, atY: 94, align: 'center' },
    { text: 'Not a substitute for statutory inspection.', size: 8, atY: 80, align: 'center' },
  ];

  return buildPdf(blocks);
}

const certificateInclude = {
  scan: {
    include: {
      result: true,
      farmer: { include: { user: { select: PUBLIC_USER_SELECT } } },
    },
  },
} as const;

app.get('/api/quality/certificates/:certNumber/pdf', async (req, res) => {
  try {
    const cert = await prisma.qualityCertificate.findUnique({
      where: { certificateNumber: req.params.certNumber },
      include: certificateInclude,
    });
    if (!cert) return res.status(404).json({ error: 'Certificate not found' });

    pdfResponse(
      res,
      await buildQualityCertificatePdf(cert),
      `quality-certificate-${cert.certificateNumber}.pdf`,
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// The farmer Quality Verify screen downloads by scan id (the certificate
// number may not be known client-side until the list refreshes).
app.get('/api/quality/:scanId/certificate.pdf', async (req, res) => {
  try {
    const cert = await prisma.qualityCertificate.findUnique({
      where: { scanId: req.params.scanId },
      include: certificateInclude,
    });
    if (!cert) return res.status(404).json({ error: 'Certificate not found for this scan' });

    pdfResponse(
      res,
      await buildQualityCertificatePdf(cert),
      `quality-certificate-${cert.certificateNumber}.pdf`,
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/traceability/:batchCode/certificate.pdf', async (req, res) => {
  try {
    // Accept both the human-facing batch code and the internal batch id so a
    // stale/local id in the client still resolves to the real certificate.
    const batchInclude = { events: { orderBy: { timestamp: 'asc' } } } as const;
    const batch =
      (await prisma.traceabilityBatch.findUnique({ where: { batchCode: req.params.batchCode }, include: batchInclude })) ??
      (await prisma.traceabilityBatch.findUnique({ where: { id: req.params.batchCode }, include: batchInclude }));
    if (!batch) return res.status(404).json({ error: 'Batch not found' });
    const crop = await prisma.crop.findUnique({ where: { id: batch.cropId } });

    const blocks: any[] = [
      { text: 'KISANNEXUS', bold: true, size: 20 },
      { text: 'TRACEABILITY CERTIFICATE', bold: true, size: 16, gapBefore: 4 },
      { text: `Batch Code: ${batch.batchCode}`, bold: true, gapBefore: 10 },
      { text: `Generated: ${docDate(new Date())}` },
      { text: `Verification status: ${batch.verified ? 'VERIFIED' : 'RECORDED'}` },
      { rule: true, gapBefore: 8 },
      { text: 'BATCH DETAILS', bold: true, size: 10, gapBefore: 8 },
      { text: `Crop: ${crop?.name ?? 'Produce'}` },
      { text: `Quantity: ${batch.quantity} ${batch.unit}` },
      { text: `Origin: ${batch.origin}` },
      { text: `Harvest date: ${docDate(batch.harvestDate)}` },
      { text: `Quality grade: ${batch.qualityGrade ?? '-'}` },
      { rule: true, gapBefore: 8 },
      { text: 'SUPPLY CHAIN JOURNEY', bold: true, size: 10, gapBefore: 8 },
    ];

    if (!batch.events.length) {
      blocks.push({ text: 'No traceability events recorded for this batch yet.', indent: 6 });
    } else {
      batch.events.forEach((event, index) => {
        blocks.push(
          {
            text: `${index + 1}. ${String(event.eventType).replace(/_/g, ' ')} - ${docDate(event.timestamp)}`,
            bold: true,
            gapBefore: index === 0 ? 4 : 8,
          },
          { text: `${event.description}`, indent: 10 },
          { text: `Location: ${event.location ?? '-'}  |  Actor: ${event.actor ?? 'System'}`, indent: 10 },
          ...(event.blockchainHash
            ? [{ text: `Hash: ${event.blockchainHash}`, indent: 10, size: 8.5 }]
            : []),
        );
      });
    }

    blocks.push(
      { rule: true, gapBefore: 10 },
      { text: 'This certificate is generated from the KisanNexus traceability ledger.', size: 8.5 },
      { text: 'Verify this batch at /api/traceability/' + batch.batchCode, size: 8.5 },
    );

    pdfResponse(res, buildPdf(blocks), `traceability-${batch.batchCode}.pdf`);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============ AI ============

app.get('/api/ai/demand-forecast', authMiddleware, async (req, res) => {
  try {
    const { crop } = req.query;
    if (!crop) return res.status(400).json({ error: 'Crop required' });

    const cropName = String(crop);

    // Build real history from recent order volume so the forecast is grounded
    // in platform data rather than invented. Degrades to [] if unavailable.
    let historicalData: any[] = [];
    try {
      const items = await prisma.orderItem.findMany({
        where: { crop: { name: { contains: cropName } } },
        select: { quantity: true, order: { select: { createdAt: true } } },
        take: 200,
      });
      historicalData = items.map((i) => ({
        date: i.order.createdAt,
        demand: i.quantity,
      }));
    } catch {
      historicalData = [];
    }

    const forecast = await aiService.generateDemandForecast({
      cropName,
      region: String(req.query.region || ''),
      historicalData,
    });
    res.json(forecast);
  } catch (err: any) {
    // Last-resort guard: AI endpoints must not break the dashboard.
    res.status(200).json({
      currentDemand: 65,
      predictedDemand: 70,
      trend: 'STABLE',
      confidence: 0.5,
      analysis: `Demand forecast unavailable for ${req.query.crop}. Showing a neutral baseline.`,
    });
  }
});

app.get('/api/ai/price-prediction', authMiddleware, async (req, res) => {
  try {
    const { crop, currentPrice, quality } = req.query;
    if (!crop) return res.status(400).json({ error: 'Crop required' });

    const cropName = String(crop);

    // currentPrice is optional — when the client omits it we look up the most
    // recent real mandi modal price so the band is always anchored to reality.
    let basePrice = Number(currentPrice);
    if (!Number.isFinite(basePrice) || basePrice <= 0) {
      try {
        const latest = await prisma.marketPrice.findFirst({
          where: { crop: { name: { contains: cropName } } },
          orderBy: { date: 'desc' },
        });
        basePrice = latest?.modalPrice ?? 0;
      } catch {
        basePrice = 0;
      }
    }

    const prediction = await aiService.generatePricePrediction({
      cropName,
      region: String(req.query.region || ''),
      quality: String(quality || 'A'),
      currentMarketPrice: basePrice > 0 ? basePrice : undefined,
    });
    res.json(prediction);
  } catch (err: any) {
    res.status(200).json({
      currentPrice: 0,
      predictedPrice: 0,
      minPrice: 0,
      maxPrice: 0,
      trend: 'STABLE',
      confidence: 0.4,
      analysis: `Price prediction unavailable for ${req.query.crop}. Check Live Mandi for current rates.`,
    });
  }
});

app.get('/api/ai/insights', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    const insights = await prisma.aIInsight.findMany({
      where: { farmerId: farmer?.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    res.json(insights);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============ NOTIFICATIONS ============

app.get('/api/notifications', authMiddleware, async (req, res) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.userId! },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const unread = notifications.filter(n => !n.read).length;
    res.json({ notifications, unread });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/notifications/:id/read', authMiddleware, async (req, res) => {
  try {
    const notification = await prisma.notification.update({
      where: { id: req.params.id },
      data: { read: true },
    });
    res.json(notification);
  } catch (err: any) {
    res.status(statusForError(err)).json({ error: err.message });
  }
});

app.patch('/api/notifications/read-all', authMiddleware, async (req, res) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.userId! },
      data: { read: true },
    });
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ============ CROPS ============

app.get('/api/crops', async (req, res) => {
  const crops = await prisma.crop.findMany();
  res.json(crops);
});

// ============ PRODUCE ============

app.get('/api/produce', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    const produce = await prisma.produceListing.findMany({
      where: { farmerId: farmer?.id },
      include: { crop: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(produce);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/produce', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    if (!farmer) return res.status(403).json({ error: 'Only farmers can add produce' });
    
    const schema = z.object({
      cropId: z.string(),
      cropName: z.string(),
      quantity: z.number().positive(),
      expectedPrice: z.number().positive(),
      harvestDate: z.string(),
      location: z.string(),
      qualityGrade: z.string().default('A'),
    });
    const data = schema.parse(req.body);
    
    const listing = await prisma.produceListing.create({
      data: {
        ...data,
        farmerId: farmer.id,
        availableQuantity: data.quantity,
        unit: 'qtl',
        status: 'ACTIVE',
        images: '[]',
        createdAt: new Date().toISOString(),
      },
    });
    
    res.status(201).json(listing);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ============ ROLE PROFILES ============
// Registered before the `/api/farmer` router mount below so these win over any
// wildcard segments defined by the mounted routers.

app.get('/api/farmer/profile', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({
      where: { userId: req.userId! },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true, role: true, avatar: true } },
        farms: true,
      },
    });
    if (!farmer) return res.status(404).json({ success: false, message: 'Farmer profile not found', code: 'NOT_FOUND' });
    res.json({ success: true, data: farmer });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/farmer/profile', authMiddleware, async (req, res) => {
  try {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
    if (!farmer) return res.status(404).json({ success: false, message: 'Farmer profile not found', code: 'NOT_FOUND' });

    const allowed = ['village', 'district', 'state', 'pincode', 'landUnit'] as const;
    const data: any = {};
    for (const key of allowed) {
      if (req.body?.[key] !== undefined) data[key] = String(req.body[key]);
    }
    if (req.body?.totalLandArea !== undefined) data.totalLandArea = Number(req.body.totalLandArea);

    const updated = await prisma.farmerProfile.update({ where: { id: farmer.id }, data, include: { farms: true } });
    res.json({ success: true, data: updated, message: 'Profile updated' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/buyer/profile', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!user) return res.status(404).json({ success: false, message: 'User not found', code: 'NOT_FOUND' });
    // Buyer records are keyed by email (see the Buyer model), not by userId.
    const buyer = await prisma.buyer.findUnique({ where: { email: user.email } });
    res.json({
      success: true,
      data: {
        id: buyer?.id ?? user.id,
        userId: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        companyName: user.businessName ?? buyer?.companyName ?? user.name,
        contactPerson: buyer?.contactPerson ?? user.name,
        businessType: user.businessType ?? '',
        gstin: user.gstin ?? '',
        location: user.address ?? buyer?.location ?? '',
        address: user.address ?? buyer?.location ?? '',
        district: user.district ?? buyer?.district ?? '',
        state: user.state ?? buyer?.state ?? '',
        pincode: user.pincode ?? '',
        avatar: user.avatar ?? '',
        rating: buyer?.rating ?? 0,
        verificationStatus: buyer?.verificationStatus ?? 'PENDING',
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/buyer/profile', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!user) return res.status(404).json({ success: false, message: 'User not found', code: 'NOT_FOUND' });

    const { name, phone } = req.body || {};
    const accountPatch: Record<string, string> = {};
    if (name !== undefined) accountPatch.name = String(name);
    if (phone !== undefined) accountPatch.phone = String(phone);
    // Mirror the business/contact fields onto the account so the unified
    // Profile page reads one consistent record for every role.
    for (const [src, dst] of [
      ['companyName', 'businessName'], ['businessName', 'businessName'],
      ['businessType', 'businessType'], ['gstin', 'gstin'],
      ['location', 'address'], ['address', 'address'],
      ['district', 'district'], ['state', 'state'], ['pincode', 'pincode'],
    ] as const) {
      if (req.body?.[src] !== undefined) accountPatch[dst] = String(req.body[src]);
    }
    if (Object.keys(accountPatch).length) {
      await prisma.user.update({ where: { id: user.id }, data: accountPatch });
    }

    const allowed = ['companyName', 'contactPerson', 'location', 'district', 'state'] as const;
    const patch: any = {};
    for (const key of allowed) {
      if (req.body?.[key] !== undefined) patch[key] = String(req.body[key]);
    }

    const existing = await prisma.buyer.findUnique({ where: { email: user.email } });
    let buyer = existing;
    if (Object.keys(patch).length) {
      if (existing) {
        buyer = await prisma.buyer.update({ where: { email: user.email }, data: patch });
      } else {
        buyer = await prisma.buyer.create({
          data: {
            companyName: patch.companyName ?? user.name,
            contactPerson: patch.contactPerson ?? user.name,
            email: user.email,
            phone: user.phone ?? '',
            location: patch.location ?? '',
            district: patch.district ?? '',
            state: patch.state ?? '',
          },
        });
      }
    }

    res.json({ success: true, data: buyer, message: 'Profile updated' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/fpo/profile', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!user) return res.status(404).json({ success: false, message: 'User not found', code: 'NOT_FOUND' });

    // There is no dedicated FPO table yet; derive the profile from the user plus
    // the produce/orders the FPO has aggregated. Reads widen across the seeded
    // duplicate accounts of the same FPO (see fpoScopeIds in fpoModule.ts) so
    // both demo logins report the organisation's real totals.
    const scopeIds = await fpoScopeIds(user.id);
    const [listingCount, orderCount, inventory, seat] = await Promise.all([
      prisma.produceListing.count({ where: { fpoId: { in: scopeIds } } }),
      prisma.order.count({ where: { items: { some: { listing: { fpoId: { in: scopeIds } } } } } }),
      prisma.produceListing.aggregate({
        where: { fpoId: { in: scopeIds }, status: 'ACTIVE' },
        _sum: { availableQuantity: true },
      }),
      // The FPO has no address of its own, so the operating district is taken
      // from the stock it aggregates (first listing with a location). Without
      // this the dashboard header and its weather card had no place to point at.
      prisma.produceListing.findFirst({
        where: { fpoId: { in: scopeIds }, location: { not: '' } },
        select: { location: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    // Fall back to a member farmer's district when the FPO's own listings carry
    // no location at all.
    let district = (seat?.location ?? '').split(',')[0]?.trim() ?? '';
    let state = '';
    const member = await prisma.produceListing.findFirst({
      where: { fpoId: { in: scopeIds } },
      select: { farmer: { select: { district: true, state: true } } },
    });
    if (!district) district = member?.farmer?.district ?? '';
    state = member?.farmer?.state ?? '';

    res.json({
      success: true,
      data: {
        id: user.id,
        userId: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        fpoName: user.businessName ?? user.name,
        contactPerson: user.name,
        businessType: user.businessType ?? '',
        // Prefer the FPO's own district over the seat-derived one: the first
        // listing's town ("Ozar") geocodes to the wrong Ozar abroad (3°C),
        // while the organisation's district (Nashik) resolves correctly.
        address: user.address ?? user.district ?? district,
        location: user.address ?? user.district ?? district,
        district: user.district ?? district,
        state: user.state ?? state,
        pincode: user.pincode ?? '',
        avatar: user.avatar ?? '',
        listings: listingCount,
        orders: orderCount,
        inventoryQuantity: inventory._sum.availableQuantity ?? 0,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/fpo/profile', authMiddleware, async (req, res) => {
  try {
    const accountPatch: Record<string, string> = {};
    for (const key of [
      'name', 'phone', 'address', 'village', 'district', 'state', 'pincode',
      'businessName', 'businessType', 'gstin',
    ] as const) {
      if (req.body?.[key] !== undefined) accountPatch[key] = String(req.body[key]);
    }
    // `businessName` is also the FPO's display name on the unified profile.
    if (req.body?.fpoName !== undefined && accountPatch.businessName === undefined) {
      accountPatch.businessName = String(req.body.fpoName);
    }
    if (req.body?.contactPerson !== undefined && accountPatch.name === undefined) {
      accountPatch.name = String(req.body.contactPerson);
    }
    const updated = await prisma.user.update({
      where: { id: req.userId! },
      data: accountPatch,
    });
    res.json({ success: true, data: updated, message: 'Profile updated' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============ BLOCKCHAIN ROUTES ============

app.use('/api/blockchain', blockchainRouter);

// ============ VOICE ASSISTANT (Saathi) ============

app.use('/api/assistant', voiceAssistantRouter);

// ============ QUALITY ROUTES ============

app.use('/api/quality', qualityRouter);
app.use('/api/roboflow', roboflowRouter);
app.use('/api/code', codeAssistantRouter);
app.use('/api/farmer', farmerProduceRouter);

// ============ ADMIN ROUTES ============
// Router enforces authenticate + requireRole('ADMIN') internally.

app.use('/api/admin', adminRouter);

// ============ ANALYTICS ROUTES ============
// One router per role, each exposing /analytics/summary under its own prefix.

app.use('/api/farmer', farmerAnalyticsRouter);
app.use('/api/fpo', fpoAnalyticsRouter);
app.use('/api/buyer', buyerAnalyticsRouter);

// ============ MODULE ROUTES ============
// Gaps not covered by the routes above or the inline handlers further up:
// farmer profile/farms, the FPO module, mandi reference data, AI heuristics,
// buyer order placement and self-service account edits.

app.use('/api/farmer', farmerModuleRouter);
app.use('/api/fpo', fpoModuleRouter);

// ============ GAP FILLER ROUTES ============
// Paths the frontend declares in src/system/http.ts that the handlers above do
// not cover (farmer/FPO order actions, buyer marketplace + suppliers, produce
// sub-actions, AI history, mandi-by-commodity, traceability by batch code).
// Mounted BEFORE miscRouter so its explicit paths win over misc's catch-alls.

// ============ BUYER REQUIREMENTS / AI MATCHING / BULK PROCUREMENT ============
// Mounted BEFORE gapsRouter and miscRouter: their catch-all wildcards would
// otherwise shadow /api/buyer/requirements/:id and /api/requirements/open.

app.use('/api', requirementsRouter);

// ============ GOVERNANCE QUEUES ============
// Admin verification / fraud / grievance queues. Mounted before gapsRouter and
// miscRouter so the explicit paths are not shadowed by their wildcards.
app.use('/api', governanceRouter);
app.use('/api', contactRouter);

// ============ SMART LOGISTICS / ROUTE OPTIMIZATION ============

app.use('/api', logisticsRouter);

app.use('/api', gapsRouter);

// miscRouter owns several top-level prefixes, so it is mounted at the root.
// It uses per-route authMiddleware rather than router.use() so it cannot demand
// auth for unrelated /api paths that fall through to it.
app.use('/api', miscRouter);

// ============ HEALTH ============

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Central JSON error shape for asyncHandler routes (validation → 400 with the
// field message, conflicts → 409, missing records → 404) instead of Express's
// default HTML 500 page, which the frontend cannot parse.
app.use(errorHandler);

// ============ STATIC FRONTEND ============
//
// Serve the built SPA from the same process as the API.
//
// The frontend calls the API on the relative path /api, so a single origin
// works for both. That keeps local dev simple and, more importantly, is
// required by hosts that expose only ONE public port (the deploy sandbox
// included) — there is nowhere to put a separate web server.
//
// The built bundle is copied to server/public. If it is absent we simply skip
// this, so an API-only run (npm run dev in server/) is unaffected.
const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, '..', 'public');

if (fs.existsSync(path.join(publicDir, 'index.html'))) {
  app.use(express.static(publicDir));

  // SPA fallback: any non-API GET returns index.html so client-side routes
  // like /buyer/orders deep-link correctly. Deliberately excludes /api and /ws
  // so an unknown API path still 404s as JSON instead of returning HTML.
  app.get(/^\/(?!api\/|ws\/?).*/, (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
  console.log(`🖥️  Serving web app from ${publicDir}`);
}

// ============ START ============

// Escrow auto-release sweep: releases escrowed payments where the order was
// delivered more than AUTO_RELEASE_HOURS ago without buyer confirmation or dispute.
const AUTO_RELEASE_INTERVAL_MS = 15 * 60 * 1000; // every 15 minutes
setInterval(() => {
  escrowService.processAutoReleases()
    .then((released) => {
      if (released.length) console.log(`⏱️ Auto-released escrow for ${released.length} order(s): ${released.join(', ')}`);
    })
    .catch((err) => console.error('Auto-release sweep failed:', err.message));
}, AUTO_RELEASE_INTERVAL_MS);

server.listen(PORT, () => {
  console.log(`🚀 KisanNexus API running on http://localhost:${PORT}`);
  console.log(`📊 API Docs: http://localhost:${PORT}/api/health`);
  console.log(`🔌 WebSocket: ws://localhost:${PORT}/ws`);
  console.log(`⏱️ Escrow auto-release: every 15 min (orders delivered > ${process.env.AUTO_RELEASE_HOURS || 48}h ago)`);
});
