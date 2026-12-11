/**
 * Governance queues used by the admin dashboard.
 *
 * These endpoints read real Prisma rows. In particular the "fraud queue" is
 * NOT an ML score: it lists orders with an open/under-review dispute and
 * derives a transparent, rule-based review score from stored signals. The UI
 * must not present it as a trained fraud model.
 */
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { asyncHandler, fail, ok, statusForError } from '../config/response.js';
import { escrowService } from '../services/escrow.service.js';

const router = Router();
// Do NOT use router.use() here: this router is mounted at /api, so a global
// guard would intercept every unrelated /api request. Apply the guard per route.
const adminOnly = [authMiddleware, requireRole('ADMIN')] as const;

const RESOLUTION_ALIASES: Record<string, 'FULL_REFUND' | 'PARTIAL_REFUND' | 'RELEASE_FULL' | 'SPLIT_SETTLEMENT'> = {
  REFUND: 'FULL_REFUND',
  FULL_REFUND: 'FULL_REFUND',
  PARTIAL: 'PARTIAL_REFUND',
  PARTIAL_REFUND: 'PARTIAL_REFUND',
  RELEASE: 'RELEASE_FULL',
  RELEASE_FULL: 'RELEASE_FULL',
  SPLIT: 'SPLIT_SETTLEMENT',
  SPLIT_SETTLEMENT: 'SPLIT_SETTLEMENT',
};

/** GET /api/admin/verification-queue — accounts whose verification is pending. */
router.get('/admin/verification-queue', ...adminOnly, asyncHandler(async (_req, res) => {
  const pendingBuyers = await prisma.buyer.findMany({
    where: { verificationStatus: 'PENDING' },
    select: { email: true },
  });
  const users = await prisma.user.findMany({
    where: {
      OR: [
        { status: 'PENDING' },
        { farmerProfile: { is: { verificationStatus: 'PENDING' } } },
        { email: { in: pendingBuyers.map((b) => b.email) } },
      ],
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      createdAt: true,
      farmerProfile: { select: { verificationStatus: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  res.json(ok(users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    verificationStatus: u.farmerProfile?.verificationStatus ?? (pendingBuyers.some((b) => b.email === u.email) ? 'PENDING' : null),
  }))));
}));

/** POST /api/admin/verify/:id — approve a real pending account. */
router.post('/admin/verify/:id', ...adminOnly, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    include: { farmerProfile: { select: { id: true } } },
  });
  if (!user) return res.status(404).json(fail('Account not found', 'NOT_FOUND'));

  const buyer = await prisma.buyer.findUnique({ where: { email: user.email }, select: { id: true } });
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { status: 'ACTIVE' } }),
    ...(user.farmerProfile
      ? [prisma.farmerProfile.update({ where: { id: user.farmerProfile.id }, data: { verificationStatus: 'VERIFIED' } })]
      : []),
    ...(buyer
      ? [prisma.buyer.update({ where: { id: buyer.id }, data: { verificationStatus: 'VERIFIED' } })]
      : []),
    prisma.notification.create({
      data: {
        userId: user.id,
        type: 'SYSTEM',
        title: 'Account Verified',
        message: 'An administrator verified your account. All features are now available.',
      },
    }),
  ]);

  res.json(ok({ id: user.id, status: 'ACTIVE', verified: true }, 'Account verified'));
}));

/**
 * GET /api/admin/fraud-queue — disputed orders awaiting admin review.
 * One entry per order (the newest open dispute wins).
 */
router.get('/admin/fraud-queue', ...adminOnly, asyncHandler(async (_req, res) => {
  const disputes = await prisma.dispute.findMany({
    where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } },
    include: {
      order: {
        include: {
          items: { select: { crop: { select: { name: true } } } },
          payment: { select: { status: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const byOrder = new Map<string, any>();
  for (const d of disputes) {
    if (byOrder.has(d.orderId)) continue;
    // Transparent heuristic derived from persisted state, not a trained model.
    let score = 0.5; // an active dispute is the primary signal
    if (d.status === 'UNDER_REVIEW') score += 0.1;
    if (d.order.payment?.status === 'FAILED') score += 0.2;
    if (!d.order.payment) score += 0.15;
    if (disputes.filter((x) => x.orderId === d.orderId).length > 1) score += 0.1;
    byOrder.set(d.orderId, {
      id: d.orderId,
      disputeId: d.id,
      orderNumber: d.order.orderNumber,
      status: d.order.status,
      totalAmount: d.order.totalAmount,
      fraud_score: Math.min(0.99, Number(score.toFixed(2))),
      reason: d.reason,
      crops: d.order.items.map((i) => i.crop.name),
      createdAt: d.createdAt,
    });
  }

  res.json(ok([...byOrder.values()]));
}));

/** POST /api/admin/orders/:id/review — approve (release) or reject (refund) a disputed order. */
router.post('/admin/orders/:id/review', ...adminOnly, asyncHandler(async (req, res) => {
  const decision = String(req.body?.decision ?? '').toUpperCase();
  if (decision !== 'APPROVE' && decision !== 'REJECT') {
    return res.status(400).json(fail('decision must be APPROVE or REJECT', 'VALIDATION_ERROR'));
  }
  const dispute = await prisma.dispute.findFirst({
    where: { orderId: req.params.id, status: { in: ['OPEN', 'UNDER_REVIEW'] } },
    orderBy: { createdAt: 'desc' },
  });
  if (!dispute) return res.status(404).json(fail('No open dispute for this order', 'NOT_FOUND'));

  try {
    const updated = await escrowService.resolveDispute(
      dispute.id,
      decision === 'APPROVE' ? 'RELEASE_FULL' : 'FULL_REFUND',
      {
        resolvedById: req.userId!,
        notes: String(req.body?.reason ?? '').trim() || `Admin ${decision.toLowerCase()} review`,
      },
    );
    res.json(ok({ ...updated, decision }, `Dispute ${decision.toLowerCase()}d`));
  } catch (err: any) {
    res.status(statusForError(err)).json(fail(err.message, 'DISPUTE_RESOLUTION_FAILED'));
  }
}));

/** GET /api/grievances — disputes exposed in the admin grievance table. */
router.get('/grievances', ...adminOnly, asyncHandler(async (_req, res) => {
  const disputes = await prisma.dispute.findMany({
    include: { order: { select: { orderNumber: true, totalAmount: true, status: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(ok(disputes.map((d) => ({
    id: d.id,
    order_id: d.orderId,
    order_number: d.order.orderNumber,
    order_status: d.order.status,
    amount: d.order.totalAmount,
    reason: d.reason,
    description: d.description,
    status: d.status,
    resolution: d.resolution,
    created_at: d.createdAt,
    updated_at: d.updatedAt,
  }))));
}));

/** POST /api/grievances/:id/resolve — settle a dispute through the escrow service. */
router.post('/grievances/:id/resolve', ...adminOnly, asyncHandler(async (req, res) => {
  const requested = String(req.body?.resolution ?? 'FULL_REFUND').toUpperCase();
  const resolution = RESOLUTION_ALIASES[requested];
  if (!resolution) {
    return res.status(400).json(fail(`Unknown resolution "${requested}"`, 'VALIDATION_ERROR'));
  }
  try {
    const updated = await escrowService.resolveDispute(req.params.id, resolution, {
      refundAmount: req.body?.refundAmount,
      releaseAmount: req.body?.releaseAmount,
      resolvedById: req.userId!,
      notes: String(req.body?.notes ?? '').trim() || 'Resolved from admin grievance queue',
    });
    res.json(ok(updated, 'Grievance resolved'));
  } catch (err: any) {
    res.status(statusForError(err)).json(fail(err.message, 'GRIEVANCE_RESOLUTION_FAILED'));
  }
}));

export default router;
