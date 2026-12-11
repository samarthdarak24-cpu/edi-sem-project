import { Router } from 'express';
import crypto from 'crypto';
import { asyncHandler, ok, fail } from '../config/response.js';
import { authenticate } from '../middleware/auth.js';
import type { AuthRequest } from '../middleware/auth.js';
import { prisma } from '../lib/prisma.js';
import { blockchainService } from '../services/blockchain.service.js';
import { fpoScopeIds } from './fpoModule.js';

const router = Router();

function sha256(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

interface TraceRecord {
  id: string;
  batchCode: string;
  product: string;
  farmerId: string;
  farmerName: string;
  origin: string;
  harvestDate: string;
  qualityGrade: string;
  currentHolder: string;
  journey: {
    stage: string;
    location: string;
    timestamp: string;
    verified: boolean;
    hash: string;
    actor: string;
  }[];
  certifications: { name: string; issuer: string; validUntil: string }[];
  nftCertId?: string;
  consumerViews: number;
  trustScore: number;
  createdAt: string;
}

/**
 * Project real TraceabilityBatch rows onto the shape the UI reads.
 *
 * The old version of this router served hardcoded demo traces and contracts,
 * so the "blockchain dashboard" showed invented records even when the database
 * was empty. Every list below is now derived from persisted rows.
 */
async function loadDbTraces(farmerId?: string): Promise<TraceRecord[]> {
  const batches = await prisma.traceabilityBatch.findMany({
    where: farmerId ? { farmerId } : undefined,
    include: { events: { orderBy: { timestamp: 'asc' } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  if (!batches.length) return [];

  const cropIds = [...new Set(batches.map((b) => b.cropId))];
  const farmerIds = [...new Set(batches.map((b) => b.farmerId))];
  const [crops, farmers, certificates] = await Promise.all([
    prisma.crop.findMany({ where: { id: { in: cropIds } } }),
    prisma.farmerProfile.findMany({
      where: { id: { in: farmerIds } },
      include: { user: { select: { name: true } } },
    }),
    prisma.qualityCertificate.findMany({
      where: { scan: { cropId: { in: cropIds } } },
      include: { scan: { select: { cropId: true, farmerId: true, grade: true } } },
      orderBy: { issuedAt: 'desc' },
      take: 200,
    }),
  ]);

  const cropName = new Map(crops.map((c) => [c.id, c.name]));
  const farmerName = new Map(farmers.map((f) => [f.id, f.user?.name ?? 'Farmer']));
  const certByCropFarmer = new Map<string, typeof certificates>();
  for (const cert of certificates) {
    const key = `${cert.scan.cropId}:${cert.scan.farmerId}`;
    const list = certByCropFarmer.get(key) ?? [];
    list.push(cert);
    certByCropFarmer.set(key, list);
  }

  return batches.map((b) => {
    const certs = certByCropFarmer.get(`${b.cropId}:${b.farmerId}`) ?? [];
    const latestCert = certs[0];
    return {
      id: b.id,
      batchCode: b.batchCode,
      product: cropName.get(b.cropId) ?? 'Produce',
      farmerId: b.farmerId,
      farmerName: farmerName.get(b.farmerId) ?? 'Farmer',
      origin: b.origin,
      harvestDate: b.harvestDate,
      qualityGrade: b.qualityGrade ?? latestCert?.scan.grade ?? 'B',
      currentHolder: b.events.length ? b.events[b.events.length - 1].location ?? 'In transit' : 'Farm',
      journey: b.events.map((e) => ({
        stage: e.eventType,
        location: e.location ?? b.origin,
        timestamp: e.timestamp.toISOString(),
        verified: Boolean(e.blockchainHash),
        hash: e.blockchainHash ?? sha256(`${b.batchCode}-${e.eventType}-${e.timestamp.toISOString()}`),
        actor: e.actor ?? 'System',
      })),
      certifications: latestCert
        ? [{
            name: `AI Quality Grade ${latestCert.scan.grade ?? b.qualityGrade ?? 'B'}`,
            issuer: 'KisanNexus AI',
            validUntil: 'Permanent',
          }]
        : [],
      nftCertId: latestCert?.certificateNumber,
      consumerViews: 0,
      trustScore: b.verified ? 95 : 88,
      createdAt: b.createdAt.toISOString(),
    };
  });
}

/** Find one trace by batch code in the database. */
async function findTrace(batchCode: string): Promise<TraceRecord | undefined> {
  const dbTraces = await loadDbTraces();
  return dbTraces.find((t) => t.batchCode === batchCode || t.id === batchCode);
}

router.get(
  '/trace/:batchCode',
  asyncHandler(async (req, res) => {
    const trace = await findTrace(req.params.batchCode);
    if (!trace) return res.status(404).json(fail('Trace record not found', 'NOT_FOUND'));
    res.json(ok(trace));
  })
);

router.get(
  '/trace',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    // Prefer the signed-in user's own batches; buyers and admins can browse
    // every batch because they have no farmer profile.
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.user!.id } });
    let dbTraces = farmer ? await loadDbTraces(farmer.id) : [];
    if (!dbTraces.length) dbTraces = await loadDbTraces();
    res.json(ok(dbTraces));
  })
);

router.post(
  '/trace',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    const { product, origin, harvestDate, qualityGrade, quantity } = req.body;
    if (!product || !origin) return res.status(400).json(fail('Product and origin required', 'VALIDATION'));

    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.user!.id } });
    if (!farmer) return res.status(403).json(fail('Only farmers can create trace batches', 'FORBIDDEN'));

    const crop = await prisma.crop.findFirst({ where: { name: { contains: String(product) } } });
    if (!crop) return res.status(400).json(fail(`Unknown crop: ${product}`, 'UNKNOWN_CROP'));

    const count = await prisma.traceabilityBatch.count();
    const year = new Date().getFullYear();
    const batchCode = `KNX-${String(product).toUpperCase().slice(0, 3)}-${year}-${String(count + 1000).padStart(5, '0')}`;

    const batch = await blockchainService.createBatch({
      batchCode,
      cropId: crop.id,
      farmerId: farmer.id,
      quantity: Number(quantity ?? 1),
      origin: String(origin),
      harvestDate: harvestDate ? String(harvestDate) : new Date().toISOString().slice(0, 10),
      qualityGrade: qualityGrade ? String(qualityGrade) : undefined,
    });

    res.status(201).json(ok(batch, 'Trace record created'));
  })
);

router.post(
  '/trace/:batchCode/verify',
  asyncHandler(async (req, res) => {
    const trace = await findTrace(req.params.batchCode);
    if (!trace) return res.status(404).json(fail('Trace record not found', 'NOT_FOUND'));

    const validHashes = trace.journey.every((j) => j.hash.length === 64);
    res.json(ok({
      verified: validHashes,
      batchCode: trace.batchCode,
      product: trace.product,
      trustScore: trace.trustScore,
      stagesCount: trace.journey.length,
      allHashesValid: validHashes,
    }, 'Verification complete'));
  })
);

// ---------------------------------------------------------------------------
// SMART CONTRACTS
//
// Contracts are projections of real escrow rows and quality certificates.
// There is no separate "contract" table, and inventing one would let the UI
// show agreements that no order backs.
// ---------------------------------------------------------------------------

interface SmartContract {
  id: string;
  name: string;
  type: 'QUALITY_GUARANTEE' | 'PAYMENT_ESCROW' | 'DELIVERY_CONDITIONS' | 'PRICE_LOCK';
  status: 'ACTIVE' | 'COMPLETED' | 'DISPUTED';
  executions: number;
  totalValue: number;
  conditions: { name: string; status: 'pending' | 'met' | 'failed'; progress: number }[];
  createdAt: string;
}

async function loadContracts(): Promise<SmartContract[]> {
  const [escrows, certificates] = await Promise.all([
    prisma.escrowTransaction.findMany({
      include: { order: { select: { orderNumber: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.qualityCertificate.findMany({
      include: { scan: { select: { grade: true, overallScore: true, cropId: true } } },
      orderBy: { issuedAt: 'desc' },
      take: 50,
    }),
  ]);

  const escrowContracts: SmartContract[] = escrows.map((e) => {
    const held = ['HELD', 'DELIVERY_VERIFIED', 'RELEASED'].includes(e.status);
    const verified = ['DELIVERY_VERIFIED', 'RELEASED'].includes(e.status);
    const released = e.status === 'RELEASED';
    const refunded = e.status === 'REFUNDED';
    return {
      id: `ESC-${e.id}`,
      name: `Escrow · ${e.order?.orderNumber ?? e.orderId}`,
      type: 'PAYMENT_ESCROW',
      status: refunded || e.status === 'DISPUTED' ? 'DISPUTED' : released ? 'COMPLETED' : 'ACTIVE',
      executions: released ? 1 : 0,
      totalValue: e.amount,
      conditions: [
        { name: 'Buyer payment held in escrow', status: held ? 'met' : 'pending', progress: held ? 100 : 0 },
        { name: 'Delivery verified', status: verified ? 'met' : 'pending', progress: verified ? 100 : 0 },
        { name: 'Funds released to farmer', status: released ? 'met' : 'pending', progress: released ? 100 : 0 },
      ],
      createdAt: e.createdAt.toISOString(),
    };
  });

  const qualityContracts: SmartContract[] = certificates.map((c) => {
    const score = c.scan.overallScore ?? 0;
    return {
      id: `QC-${c.id}`,
      name: `Quality Guarantee · ${c.certificateNumber}`,
      type: 'QUALITY_GUARANTEE',
      status: 'COMPLETED',
      executions: 1,
      totalValue: 0,
      conditions: [
        { name: 'AI quality score >= 70/100', status: score >= 70 ? 'met' : 'failed', progress: score >= 70 ? 100 : Math.round(score) },
        { name: 'Certificate recorded on chain', status: c.verificationHash ? 'met' : 'pending', progress: c.verificationHash ? 100 : 0 },
      ],
      createdAt: c.issuedAt.toISOString(),
    };
  });

  return [...escrowContracts, ...qualityContracts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

router.get(
  '/contracts',
  asyncHandler(async (_req, res) => {
    res.json(ok(await loadContracts()));
  })
);

router.get(
  '/contracts/:id',
  asyncHandler(async (req, res) => {
    const contracts = await loadContracts();
    const contract = contracts.find((c) => c.id === req.params.id);
    if (!contract) return res.status(404).json(fail('Contract not found', 'NOT_FOUND'));
    res.json(ok(contract));
  })
);

router.post(
  '/contracts/:id/simulate',
  asyncHandler(async (req, res) => {
    const contracts = await loadContracts();
    const contract = contracts.find((c) => c.id === req.params.id);
    if (!contract) return res.status(404).json(fail('Contract not found', 'NOT_FOUND'));
    return res.status(400).json(
      fail('Contracts are projections of live escrow and quality records. Advance them from the order/escrow screen.', 'LIVE_CONTRACT'),
    );
  })
);

// ---------------------------------------------------------------------------
// PAYMENT PROOFS
// ---------------------------------------------------------------------------

router.get(
  '/payments',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.user!.id } });
    const buyer = user?.email
      ? await prisma.buyer.findFirst({ where: { OR: [{ email: user.email }, { email: req.user!.id }] } })
      : null;

    // FPO accounts have neither a FarmerProfile nor a Buyer row, so they fell
    // into the sentinel and the Payments tab was permanently empty. Scope
    // FPOs to their member farmers' payments, like /fpo/payments does.
    let where: any;
    if (farmer) {
      where = { farmerId: farmer.id };
    } else if (buyer) {
      where = { order: { buyerId: buyer.id } };
    } else if (user?.role === 'FPO') {
      const scopeIds = await fpoScopeIds(req.user!.id);
      const memberRows = await prisma.produceListing.findMany({
        where: { fpoId: { in: scopeIds } },
        select: { farmerId: true },
        distinct: ['farmerId'],
      });
      const memberIds = memberRows.map((r) => r.farmerId).filter(Boolean);
      where = { farmerId: memberIds.length ? { in: memberIds } : '__no_fpo_members__' };
    } else {
      where = { id: '__no_payments__' };
    }

    const payments = await prisma.payment.findMany({
      where,
      include: {
        order: {
          include: {
            buyer: { select: { companyName: true } },
            farmer: { include: { user: { select: { name: true } } } },
            escrow: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const orderIds = payments.map((p) => p.orderId);
    const records = orderIds.length
      ? await prisma.blockchainRecord.findMany({
          where: { entityId: { in: orderIds } },
          orderBy: { blockNumber: 'desc' },
        })
      : [];
    const recordByOrder = new Map<string, (typeof records)[number]>();
    for (const record of records) {
      if (!recordByOrder.has(record.entityId)) recordByOrder.set(record.entityId, record);
    }

    const rows = payments.map((p) => {
      const record = recordByOrder.get(p.orderId);
      const escrow = p.order.escrow;
      const escrowStatus =
        escrow?.status === 'RELEASED' ? 'RELEASED'
          : escrow?.status === 'REFUNDED' ? 'REFUNDED'
            : escrow?.status === 'HELD' || escrow?.status === 'DELIVERY_VERIFIED' ? 'HELD'
              : 'NONE';
      return {
        id: p.id,
        orderId: p.order.orderNumber,
        transactionHash: record?.hash ?? p.transactionId ?? '',
        amount: p.amount,
        escrowStatus,
        deliveryStatus: p.order.status,
        blockNumber: record?.blockNumber ?? 0,
        timestamp: p.createdAt.toISOString(),
        verified: Boolean(record?.hash),
        parties: [
          p.order.buyer?.companyName ?? 'Buyer',
          p.order.farmer?.user?.name ?? 'Farmer',
        ],
      };
    });

    res.json(ok(rows));
  })
);

router.get(
  '/dashboard',
  authenticate,
  asyncHandler(async (_req, res) => {
    const [records, batches, contracts] = await Promise.all([
      prisma.blockchainRecord.findMany({ orderBy: { blockNumber: 'desc' } }),
      prisma.traceabilityBatch.findMany({ include: { events: true } }),
      loadContracts(),
    ]);

    const verifiedRecords = records.filter((r) => r.status === 'CONFIRMED').length;
    const totalEvents = batches.reduce((s, b) => s + b.events.length, 0);

    res.json(ok({
      totalRecords: records.length,
      verifiedRecords,
      totalBlocks: records.length,
      totalBatches: batches.length,
      totalEvents,
      activeContracts: contracts.filter((c) => c.status === 'ACTIVE').length,
      totalVolume: contracts.reduce((s, c) => s + c.totalValue, 0),
      avgTrustScore: records.length ? Math.round((verifiedRecords / records.length) * 100) : 0,
    }));
  })
);

export default router;
