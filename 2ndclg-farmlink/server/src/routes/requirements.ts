// ============================================================================
// BUYER PROCUREMENT REQUIREMENTS + AI SUPPLIER MATCHING + BULK PROCUREMENT
//
// This module implements the demand side of the platform. Before it existed,
// buyer "requirements" lived only in the frontend's IndexedDB store — they were
// never persisted, never matched against real supply, and could not produce an
// order. Everything here is database-backed.
//
// Routes
// ------
//   POST   /api/buyer/requirements              create a requirement
//   GET    /api/buyer/requirements              list my requirements
//   GET    /api/buyer/requirements/:id          one requirement + proposals
//   PATCH  /api/buyer/requirements/:id          edit / change status
//   DELETE /api/buyer/requirements/:id          cancel (soft)
//   GET    /api/buyer/requirements/:id/matches  ranked supplier matches
//   POST   /api/buyer/requirements/:id/match    (re)compute + persist matches
//
//   GET    /api/matching/requirement/:id        matching by requirement id
//   GET    /api/matching/preview                ad-hoc match, no persistence
//
//   POST   /api/buyer/requirements/:id/proposals        build a proposal
//   GET    /api/buyer/requirements/:id/proposals        list proposals
//   POST   /api/buyer/proposals/:id/accept              accept → reserve + order
//   POST   /api/buyer/proposals/:id/reject              reject
//   GET    /api/buyer/procurement                       procurement hub view
//
// Business rules enforced server-side
// -----------------------------------
//   • A buyer can only act on its own requirements.
//   • FARMER / FPO roles cannot create buyer requirements.
//   • A requirement cannot be matched once EXPIRED.
//   • Inventory is reserved inside a transaction with an optimistic guard, so
//     two concurrent accepts cannot oversell the same listing.
//   • Accepting a proposal creates ONE parent procurement order plus a child
//     order per supplier allocation — the buyer sees a single requirement
//     fulfilled by many sources, not N unrelated orders.
// ============================================================================

import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { asyncHandler, ok, fail } from '../config/response.js';
import { matchingService } from '../services/matching.service.js';
import { blockchainService } from '../services/blockchain.service.js';
import { notifyUser } from '../lib/websocket.js';
import { fpoScopeIds } from './fpoModule.js';
import { z } from 'zod';

const router = Router();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Resolve the Buyer row for the authenticated user (Buyer is keyed by email). */
async function resolveBuyer(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return null;
  return prisma.buyer.findFirst({
    where: { OR: [{ email: user.email }, { email: userId }] },
  });
}

const requirementCode = () => `RFQ-${Date.now().toString(36).toUpperCase()}`;
const proposalCode = () => `PRP-${Date.now().toString(36).toUpperCase()}`;

/** Load a requirement and assert the caller's buyer row owns it. */
async function loadOwnedRequirement(req: any, res: any) {
  const buyer = await resolveBuyer(req.userId!);
  if (!buyer) {
    res.status(403).json(fail('No buyer profile for this account', 'NO_BUYER_PROFILE'));
    return null;
  }
  const requirement = await prisma.requirement.findUnique({ where: { id: req.params.id } });
  if (!requirement) {
    res.status(404).json(fail('Requirement not found', 'NOT_FOUND'));
    return null;
  }
  if (requirement.buyerId !== buyer.id) {
    res.status(403).json(fail('This requirement belongs to another buyer', 'FORBIDDEN'));
    return null;
  }
  return { buyer, requirement };
}

// ---------------------------------------------------------------------------
// Create / list / read requirements
// ---------------------------------------------------------------------------

const requirementSchema = z.object({
  cropName: z.string().min(2),
  variety: z.string().optional(),
  quantity: z.number().positive(),
  unit: z.string().default('kg'),
  qualityRequired: z.string().default('A'),
  minPrice: z.number().nonnegative().optional().nullable(),
  maxPrice: z.number().positive().optional().nullable(),
  deliveryLocation: z.string().min(2),
  deliveryDistrict: z.string().optional(),
  deliveryWindow: z.string().optional(),
  deadline: z.string().optional().nullable(),
  packaging: z.string().optional(),
  minShelfLifeDays: z.number().int().nonnegative().optional().nullable(),
  requirements: z.string().optional(),
  status: z
    .enum(['DRAFT', 'OPEN', 'MATCHING', 'PROPOSALS_AVAILABLE', 'ACCEPTED',
      'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED', 'EXPIRED'])
    .default('OPEN'),
});

router.post(
  '/buyer/requirements',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const parsed = requirementSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }
    const buyer = await resolveBuyer(req.userId!);
    if (!buyer) return res.status(403).json(fail('No buyer profile for this account', 'NO_BUYER_PROFILE'));

    const d = parsed.data;
    if (d.minPrice != null && d.maxPrice != null && d.minPrice > d.maxPrice) {
      return res.status(400).json(fail('minPrice cannot exceed maxPrice', 'INVALID_PRICE_BAND'));
    }

    const requirement = await prisma.requirement.create({
      data: {
        requirementCode: requirementCode(),
        buyerId: buyer.id,
        cropName: d.cropName,
        variety: d.variety ?? null,
        quantity: d.quantity,
        unit: d.unit,
        qualityRequired: d.qualityRequired,
        minPrice: d.minPrice ?? null,
        maxPrice: d.maxPrice ?? null,
        deliveryLocation: d.deliveryLocation,
        deliveryDistrict: d.deliveryDistrict ?? null,
        deliveryWindow: d.deliveryWindow ?? null,
        deadline: d.deadline ?? null,
        packaging: d.packaging ?? null,
        minShelfLifeDays: d.minShelfLifeDays ?? null,
        requirements: d.requirements ?? null,
        status: d.status,
      },
    });

    // Notify the buyers' supplier network that fresh demand is live: floor the
    // alert to FPO accounts whose stock could serve it.
    try {
      const fpos = await prisma.user.findMany({ where: { role: 'FPO' }, select: { id: true } });
      await Promise.all(
        fpos.map((f) =>
          prisma.notification.create({
            data: {
              userId: f.id,
              title: 'New buyer requirement',
              message: `${buyer.companyName} needs ${d.quantity} ${d.unit} ${d.cropName} Grade ${d.qualityRequired} at ${d.deliveryLocation}.`,
              type: 'MARKET',
              linkTo: `/fpo/requirements`,
            },
          }).catch(() => null),
        ),
      );
    } catch { /* notifications are best-effort */ }

    res.status(201).json(ok(requirement, 'Requirement published'));
  }),
);

router.get(
  '/buyer/requirements',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const buyer = await resolveBuyer(req.userId!);
    if (!buyer) return res.json(ok({ requirements: [], total: 0 }));

    const { status, crop } = req.query as Record<string, string | undefined>;
    const where: any = { buyerId: buyer.id };
    if (status && status !== 'ALL') where.status = status;
    if (crop) where.cropName = { contains: String(crop) };

    const [requirements, total] = await Promise.all([
      prisma.requirement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          proposals: { select: { id: true, status: true, supplierCount: true, coveragePct: true, totalQuantity: true } },
          _count: { select: { matches: true, proposals: true } },
        },
      }),
      prisma.requirement.count({ where }),
    ]);

    res.json(ok({ requirements, total }));
  }),
);

router.get(
  '/buyer/requirements/:id',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const owned = await loadOwnedRequirement(req, res);
    if (!owned) return;

    const requirement = await prisma.requirement.findUnique({
      where: { id: req.params.id },
      include: {
        buyer: { select: { id: true, companyName: true, location: true, district: true, state: true } },
        proposals: {
          include: { allocations: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    // Decode the JSON payloads so the client never has to parse strings.
    const matches = await prisma.requirementMatch.findMany({
      where: { requirementId: req.params.id },
      orderBy: { matchScore: 'desc' },
    });

    res.json(ok({
      requirement,
      matches: matches.map((m) => ({
        ...m,
        scoreBreakdown: safeJson(m.scoreBreakdown, {}),
        reasons: safeJson(m.reasons, []),
      })),
    }));
  }),
);

router.patch(
  '/buyer/requirements/:id',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const owned = await loadOwnedRequirement(req, res);
    if (!owned) return;
    const { requirement } = owned;

    if (['FULFILLED', 'CANCELLED'].includes(requirement.status)) {
      return res.status(409).json(fail(`Cannot edit a ${requirement.status} requirement`, 'INVALID_STATE'));
    }

    const patchSchema = requirementSchema.partial().omit({ status: true }).extend({
      status: z.enum(['DRAFT', 'OPEN', 'MATCHING', 'PROPOSALS_AVAILABLE', 'CANCELLED']).optional(),
    });
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }

    const updated = await prisma.requirement.update({
      where: { id: requirement.id },
      data: parsed.data as any,
    });
    res.json(ok(updated, 'Requirement updated'));
  }),
);

router.delete(
  '/buyer/requirements/:id',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const owned = await loadOwnedRequirement(req, res);
    if (!owned) return;

    // Soft cancel — allocations may already reference this requirement, so a
    // hard delete would orphan procurement history.
    const updated = await prisma.requirement.update({
      where: { id: owned.requirement.id },
      data: { status: 'CANCELLED', isOpen: false },
    });
    res.json(ok(updated, 'Requirement cancelled'));
  }),
);

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

/**
 * Recompute matches and persist them. Persisting gives the buyer a stable
 * matching screen (scores do not shift between page loads) and lets the
 * proposals endpoint allocate against exactly what the buyer was shown.
 */
async function computeAndPersistMatches(requirement: any) {
  const matches = await matchingService.findMatches({
    id: requirement.id,
    cropName: requirement.cropName,
    quantity: requirement.quantity,
    unit: requirement.unit,
    qualityRequired: requirement.qualityRequired,
    minPrice: requirement.minPrice,
    maxPrice: requirement.maxPrice,
    deliveryLocation: requirement.deliveryLocation,
    deadline: requirement.deadline,
  });

  await prisma.requirementMatch.deleteMany({ where: { requirementId: requirement.id } });

  if (matches.length) {
    await prisma.requirementMatch.createMany({
      data: matches.slice(0, 40).map((m) => ({
        requirementId: requirement.id,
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
  }

  // Advance the requirement's own status so the list badges are meaningful.
  if (matches.length && ['OPEN', 'MATCHING'].includes(requirement.status)) {
    await prisma.requirement.update({
      where: { id: requirement.id },
      data: { status: 'PROPOSALS_AVAILABLE' },
    });
  }

  return matches;
}

router.post(
  '/buyer/requirements/:id/match',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const owned = await loadOwnedRequirement(req, res);
    if (!owned) return;
    const { requirement } = owned;

    if (['EXPIRED', 'CANCELLED', 'FULFILLED'].includes(requirement.status)) {
      return res.status(409).json(fail(`Cannot match a ${requirement.status} requirement`, 'INVALID_STATE'));
    }

    const matches = await computeAndPersistMatches(requirement);
    const plan = matchingService.planAggregation(matches, requirement.quantity);

    res.json(ok({
      requirementId: requirement.id,
      matches,
      plan,
    }, `${matches.length} supplier(s) matched`));
  }),
);

router.get(
  '/buyer/requirements/:id/matches',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const owned = await loadOwnedRequirement(req, res);
    if (!owned) return;
    const { requirement } = owned;

    let rows = await prisma.requirementMatch.findMany({
      where: { requirementId: requirement.id },
      orderBy: { matchScore: 'desc' },
    });

    // First visit: compute on demand rather than showing an empty screen.
    if (!rows.length) {
      await computeAndPersistMatches(requirement);
      rows = await prisma.requirementMatch.findMany({
        where: { requirementId: requirement.id },
        orderBy: { matchScore: 'desc' },
      });
    }

    const decoded = rows.map((m) => ({
      ...m,
      scoreBreakdown: safeJson(m.scoreBreakdown, {}),
      reasons: safeJson(m.reasons, []),
    }));

    const plan = matchingService.planAggregation(
      decoded.map((m) => ({
        supplierType: m.supplierType as 'FARMER' | 'FPO',
        supplierId: m.supplierId,
        supplierName: m.supplierName,
        listingId: m.listingId,
        cropName: m.cropName,
        availableQuantity: m.availableQuantity,
        qualityGrade: m.qualityGrade,
        qualityScore: null,
        pricePerUnit: m.pricePerUnit,
        location: '',
        distanceKm: m.distanceKm,
        deliveryEstimateDays: m.deliveryEstimateDays,
        matchScore: m.matchScore,
        scoreBreakdown: m.scoreBreakdown as any,
        reasons: m.reasons as string[],
        eligible: m.eligible,
        allocatableQuantity: m.availableQuantity,
      })),
      requirement.quantity,
    );

    res.json(ok({ requirement, matches: decoded, plan }));
  }),
);

// Public-ish matching surface (Phase 6 contract): score against a requirement id.
router.get(
  '/matching/requirement/:id',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const requirement = await prisma.requirement.findUnique({ where: { id: req.params.id } });
    if (!requirement) return res.status(404).json(fail('Requirement not found', 'NOT_FOUND'));

    const matches = await matchingService.findMatches({
      id: requirement.id,
      cropName: requirement.cropName,
      quantity: requirement.quantity,
      unit: requirement.unit,
      qualityRequired: requirement.qualityRequired,
      minPrice: requirement.minPrice,
      maxPrice: requirement.maxPrice,
      deliveryLocation: requirement.deliveryLocation,
      deadline: requirement.deadline,
    });

    res.json(ok({
      requirement,
      weights: matchingService.WEIGHTS,
      matches,
      plan: matchingService.planAggregation(matches, requirement.quantity),
    }));
  }),
);

/** Ad-hoc scoring — no requirement row, used by the farmer "demand" screens. */
router.post(
  '/matching/preview',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const parsed = z.object({
      cropName: z.string().min(2),
      quantity: z.number().positive(),
      qualityRequired: z.string().default('A'),
      minPrice: z.number().nullable().optional(),
      maxPrice: z.number().nullable().optional(),
      deliveryLocation: z.string().default('Pune'),
      deadline: z.string().nullable().optional(),
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }
    const matches = await matchingService.findMatches({
      ...parsed.data,
      unit: 'kg',
      minPrice: parsed.data.minPrice ?? null,
      maxPrice: parsed.data.maxPrice ?? null,
      deadline: parsed.data.deadline ?? null,
    });
    res.json(ok({
      weights: matchingService.WEIGHTS,
      matches,
      plan: matchingService.planAggregation(matches, parsed.data.quantity),
    }));
  }),
);

// ---------------------------------------------------------------------------
// Proposals (single supplier + multi-supplier aggregation)
// ---------------------------------------------------------------------------

/**
 * Build a proposal.
 *
 * body.allocations may be supplied explicitly (the buyer curates the mix), and
 * otherwise the system aggregates automatically from the persisted matches.
 */
router.post(
  '/buyer/requirements/:id/proposals',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const owned = await loadOwnedRequirement(req, res);
    if (!owned) return;
    const { requirement } = owned;

    if (['EXPIRED', 'CANCELLED', 'FULFILLED'].includes(requirement.status)) {
      return res.status(409).json(fail(`Cannot propose against a ${requirement.status} requirement`, 'INVALID_STATE'));
    }

    const bodySchema = z.object({
      notes: z.string().optional(),
      allocations: z.array(z.object({
        supplierType: z.enum(['FARMER', 'FPO']),
        supplierId: z.string(),
        supplierName: z.string(),
        listingId: z.string().nullable().optional(),
        cropName: z.string(),
        quantity: z.number().positive(),
        pricePerUnit: z.number().positive(),
        qualityGrade: z.string().default('A'),
        pickupLocation: z.string().default('Maharashtra'),
        matchScore: z.number().default(0),
      })).optional(),
    });
    const parsed = bodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }

    let allocations = parsed.data.allocations ?? [];

    if (!allocations.length) {
      // Auto-aggregate from persisted (or freshly computed) matches.
      let rows = await prisma.requirementMatch.findMany({
        where: { requirementId: requirement.id, eligible: true },
        orderBy: { matchScore: 'desc' },
      });
      if (!rows.length) {
        await computeAndPersistMatches(requirement);
        rows = await prisma.requirementMatch.findMany({
          where: { requirementId: requirement.id, eligible: true },
          orderBy: { matchScore: 'desc' },
        });
      }
      if (!rows.length) {
        return res.status(409).json(fail('No eligible suppliers to propose', 'NO_MATCHES'));
      }
      allocations = matchingService
        .planAggregation(
          rows.map((m) => ({
            supplierType: m.supplierType as 'FARMER' | 'FPO',
            supplierId: m.supplierId,
            supplierName: m.supplierName,
            listingId: m.listingId,
            cropName: m.cropName,
            availableQuantity: m.availableQuantity,
            qualityGrade: m.qualityGrade,
            qualityScore: null,
            pricePerUnit: m.pricePerUnit,
            location: '',
            distanceKm: m.distanceKm,
            deliveryEstimateDays: m.deliveryEstimateDays,
            matchScore: m.matchScore,
            scoreBreakdown: safeJson(m.scoreBreakdown, {}) as any,
            reasons: safeJson(m.reasons, []),
            eligible: m.eligible,
            allocatableQuantity: m.availableQuantity,
          })),
          requirement.quantity,
        )
        .allocations.map((a) => ({
          supplierType: a.supplierType,
          supplierId: a.supplierId,
          supplierName: a.supplierName,
          listingId: a.listingId,
          cropName: a.cropName,
          quantity: a.allocatableQuantity,
          pricePerUnit: a.pricePerUnit,
          qualityGrade: a.qualityGrade,
          pickupLocation: a.location || 'Maharashtra',
          matchScore: a.matchScore,
        }));
    }

    if (!allocations.length) {
      return res.status(409).json(fail('No allocations to propose', 'EMPTY_PROPOSAL'));
    }

    const totalQuantity = allocations.reduce((s, a) => s + a.quantity, 0);
    const totalValue = allocations.reduce((s, a) => s + a.quantity * a.pricePerUnit, 0);
    const kind = allocations.length > 1 ? 'MULTI_SUPPLIER' : 'SINGLE_SUPPLIER';

    const proposal = await prisma.procurementProposal.create({
      data: {
        proposalCode: proposalCode(),
        requirementId: requirement.id,
        kind,
        status: 'PROPOSED',
        totalQuantity,
        totalValue,
        supplierCount: allocations.length,
        coveragePct: requirement.quantity > 0
          ? Math.round((totalQuantity / requirement.quantity) * 1000) / 10
          : 0,
        notes: parsed.data.notes ?? null,
        allocations: {
          create: allocations.map((a) => ({
            supplierType: a.supplierType,
            supplierId: a.supplierId,
            supplierName: a.supplierName,
            listingId: a.listingId ?? null,
            cropName: a.cropName,
            quantity: a.quantity,
            pricePerUnit: a.pricePerUnit,
            lineTotal: a.quantity * a.pricePerUnit,
            qualityGrade: a.qualityGrade,
            pickupLocation: a.pickupLocation,
            matchScore: a.matchScore,
            status: 'ALLOCATED',
          })),
        },
      },
      include: { allocations: true },
    });

    await prisma.requirement.update({
      where: { id: requirement.id },
      data: { status: 'PROPOSALS_AVAILABLE' },
    });

    res.status(201).json(ok(proposal, `${allocations.length} supplier allocation(s) proposed`));
  }),
);

router.get(
  '/buyer/requirements/:id/proposals',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const owned = await loadOwnedRequirement(req, res);
    if (!owned) return;
    const proposals = await prisma.procurementProposal.findMany({
      where: { requirementId: req.params.id },
      include: { allocations: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(ok({ proposals }));
  }),
);

// ---------------------------------------------------------------------------
// Accept a proposal → reserve inventory + create the procurement order(s)
// ---------------------------------------------------------------------------

/**
 * Turn an accepted proposal into orders.
 *
 * This is the multi-supplier core. The buyer sees ONE requirement fulfilled by
 * N sources, so we create:
 *
 *   • a PARENT order (the requirement-level procurement, parentProcurementId
 *     null) that carries the total and the buyer's delivery details, and
 *   • one CHILD order per supplier allocation, each pointing at the parent
 *     through `parentProcurementId`.
 *
 * Inventory is reserved inside a single transaction with an optimistic
 * `availableQuantity: { gte: qty }` guard, so concurrent accepts cannot
 * oversell the same listing.
 */
router.post(
  '/buyer/proposals/:id/accept',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const buyer = await resolveBuyer(req.userId!);
    if (!buyer) return res.status(403).json(fail('No buyer profile for this account', 'NO_BUYER_PROFILE'));

    const proposal = await prisma.procurementProposal.findUnique({
      where: { id: req.params.id },
      include: { allocations: true, requirement: true },
    });
    if (!proposal) return res.status(404).json(fail('Proposal not found', 'NOT_FOUND'));
    if (proposal.requirement.buyerId !== buyer.id) {
      return res.status(403).json(fail('This proposal belongs to another buyer', 'FORBIDDEN'));
    }
    if (proposal.status !== 'PROPOSED') {
      return res.status(409).json(fail(`Proposal is already ${proposal.status}`, 'INVALID_STATE'));
    }

    const requirement = proposal.requirement;
    if (['CANCELLED', 'EXPIRED'].includes(requirement.status)) {
      return res.status(409).json(fail(`Requirement is ${requirement.status}`, 'INVALID_STATE'));
    }

    // ---- validate stock BEFORE opening the transaction -------------------
    for (const alloc of proposal.allocations) {
      if (!alloc.listingId) continue;
      const listing = await prisma.produceListing.findUnique({ where: { id: alloc.listingId } });
      if (!listing) {
        return res.status(409).json(fail(`${alloc.cropName} listing no longer exists`, 'LISTING_MISSING'));
      }
      // Requirements are in kg; listings are in quintals.
      const unit = (listing.unit || 'qtl').toLowerCase();
      const factor = unit.includes('qtl') || unit.includes('quintal') ? 100 : 1;
      const availableKg = listing.availableQuantity * factor;
      if (availableKg < alloc.quantity) {
        return res.status(409).json(
          fail(
            `${alloc.supplierName} has only ${Math.round(availableKg)} kg of ${alloc.cropName} available (needs ${alloc.quantity} kg). Re-run matching.`,
            'INSUFFICIENT_STOCK',
          ),
        );
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const parentNumber = `KNX-PROC-${Date.now().toString().slice(-6)}`;
      const subtotal = proposal.totalValue;
      const transport = Math.round(subtotal * 0.02);
      const total = subtotal + transport;

      // Resolve every allocation's listing up front. OrderItem.cropId is a
      // foreign key to Crop, so it must come from the listing — a placeholder
      // value makes the whole insert fail with a constraint violation.
      const resolved = [] as {
        alloc: (typeof proposal.allocations)[number];
        listing: NonNullable<Awaited<ReturnType<typeof tx.produceListing.findUnique>>>;
        decrement: number;
      }[];

      for (const alloc of proposal.allocations) {
        if (!alloc.listingId) continue;
        const listing = await tx.produceListing.findUnique({ where: { id: alloc.listingId } });
        if (!listing) throw new Error(`LISTING_MISSING:${alloc.supplierName}`);
        const unit = (listing.unit || 'qtl').toLowerCase();
        const factor = unit.includes('qtl') || unit.includes('quintal') ? 100 : 1;
        resolved.push({ alloc, listing, decrement: alloc.quantity / factor });
      }

      if (!resolved.length) throw new Error('NO_RESOLVABLE_ALLOCATIONS');

      // --- parent procurement order ---------------------------------------
      // The parent aggregates the requirement; its farmerId points at the
      // first allocation's true seller so existing farmer-scoped queries work.
      const parent = await tx.order.create({
        data: {
          orderNumber: parentNumber,
          buyerId: buyer.id,
          farmerId: resolved[0].listing.farmerId,
          status: 'PENDING_PAYMENT',
          subtotal,
          transportCost: transport,
          totalAmount: total,
          shippingAddress: requirement.deliveryLocation,
          deliveryDate: requirement.deadline,
          notes: `Bulk procurement for ${requirement.requirementCode} · ${resolved.length} supplier(s)`,
          items: {
            create: resolved.map(({ alloc, listing }) => ({
              cropId: listing.cropId,
              listingId: listing.id,
              quantity: alloc.quantity,
              pricePerUnit: alloc.pricePerUnit,
              total: alloc.quantity * alloc.pricePerUnit,
              // Allocation quantities are in the requirement's unit, which may
              // differ from the unit the listing is quoted in. Recording it here
              // lets the logistics planner convert correctly instead of
              // assuming the listing's unit (which inflated a 500 kg
              // procurement order into a 50,000 kg shipment load).
              unit: requirement.unit || 'kg',
            })),
          },
          timeline: {
            create: {
              status: 'PENDING_PAYMENT',
              note: `Bulk procurement created from proposal ${proposal.proposalCode} (${resolved.length} supplier(s)).`,
            },
          },
        },
      });

      await tx.payment.create({
        data: {
          orderId: parent.id,
          farmerId: parent.farmerId,
          amount: total,
          method: 'UPI',
          status: 'PENDING',
        },
      });

      // --- child order per supplier + inventory reservation ---------------
      const childIds: string[] = [];
      for (const { alloc, listing, decrement } of resolved) {
        // Optimistic reserve: only decrements while stock still covers it, so
        // two concurrent accepts cannot oversell the same listing.
        const guard = await tx.produceListing.updateMany({
          where: { id: listing.id, availableQuantity: { gte: decrement } },
          data: { availableQuantity: { decrement } },
        });
        if (guard.count === 0) {
          throw new Error(`INSUFFICIENT_STOCK:${alloc.supplierName}`);
        }

        if (listing.availableQuantity - decrement <= 0) {
          await tx.produceListing.update({ where: { id: listing.id }, data: { status: 'SOLD_OUT' } });
        }

        // Tag the source listing to the supplying FPO on accept, so the child
        // order falls inside that FPO's listing-based orders scope (and the
        // farmer keeps visibility via farmerId as before).
        if (alloc.supplierType === 'FPO' && listing.fpoId !== alloc.supplierId) {
          await tx.produceListing.update({ where: { id: listing.id }, data: { fpoId: alloc.supplierId } });
        }

        const childNumber = `KNX-ALLOC-${Date.now().toString().slice(-5)}${childIds.length}`;
        const child = await tx.order.create({
          data: {
            orderNumber: childNumber,
            buyerId: buyer.id,
            farmerId: listing.farmerId,
            parentProcurementId: parent.id,
            status: 'CONFIRMED',
            subtotal: alloc.lineTotal,
            transportCost: 0,
            totalAmount: alloc.lineTotal,
            shippingAddress: requirement.deliveryLocation,
            deliveryDate: requirement.deadline,
            notes: `Allocation from ${requirement.requirementCode} · supplier ${alloc.supplierName}`,
            items: {
              create: {
                cropId: listing.cropId,
                listingId: listing.id,
                quantity: alloc.quantity,
                pricePerUnit: alloc.pricePerUnit,
                total: alloc.lineTotal,
              },
            },
            timeline: {
              create: { status: 'CONFIRMED', note: `Allocated to ${alloc.supplierName} from procurement ${parentNumber}.` },
            },
          },
        });
        childIds.push(child.id);

        await tx.procurementAllocation.update({
          where: { id: alloc.id },
          data: { status: 'RESERVED', orderId: child.id },
        });

        // The supplier learns about the allocation immediately.
        const supplierUserId = alloc.supplierType === 'FPO'
          ? alloc.supplierId
          : (await tx.farmerProfile.findUnique({ where: { id: alloc.supplierId } }))?.userId;
        if (supplierUserId) {
          await tx.notification.create({
            data: {
              userId: supplierUserId,
              title: 'New procurement allocation',
              message: `${alloc.quantity} kg ${alloc.cropName} allocated to ${buyer.companyName} under ${parentNumber}.`,
              type: 'ORDER',
              orderId: child.id,
            },
          }).catch(() => null);
        }
      }

      await tx.procurementProposal.update({
        where: { id: proposal.id },
        data: { status: 'ALLOCATED' },
      });

      const fullyCovered = proposal.coveragePct >= 99.5;
      await tx.requirement.update({
        where: { id: requirement.id },
        data: {
          status: fullyCovered ? 'ACCEPTED' : 'PARTIALLY_FULFILLED',
          isOpen: !fullyCovered,
        },
      });

      return { parent, childIds, subtotal, transport, total };
    });

    // Audit trail for the procurement event (outside the tx — best effort).
    await blockchainService
      .createRecord('ORDER_EVENT', result.parent.id, {
        orderNumber: result.parent.orderNumber,
        event: 'PROCUREMENT_ALLOCATED',
        proposalCode: proposal.proposalCode,
        supplierCount: proposal.allocations.length,
        timestamp: Date.now(),
      })
      .catch(() => null);

    const parentOrder = await prisma.order.findUnique({
      where: { id: result.parent.id },
      include: {
        items: { include: { crop: true, listing: true } },
        timeline: true,
        payment: true,
        buyer: true,
      },
    });

    const children = await prisma.order.findMany({
      where: { parentProcurementId: result.parent.id },
      include: { items: { include: { crop: true, listing: true } }, payment: true },
    });

    res.status(201).json(ok({
      order: parentOrder,
      allocations: children,
      supplierCount: children.length,
      summary: {
        totalQuantity: proposal.totalQuantity,
        subtotal: result.subtotal,
        transport: result.transport,
        total: result.total,
        coveragePct: proposal.coveragePct,
      },
    }, `Procurement order ${result.parent.orderNumber} created from ${children.length} supplier(s)`));
  }),
);

router.post(
  '/buyer/proposals/:id/reject',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const buyer = await resolveBuyer(req.userId!);
    if (!buyer) return res.status(403).json(fail('No buyer profile for this account', 'NO_BUYER_PROFILE'));

    const proposal = await prisma.procurementProposal.findUnique({
      where: { id: req.params.id },
      include: { requirement: true },
    });
    if (!proposal) return res.status(404).json(fail('Proposal not found', 'NOT_FOUND'));
    if (proposal.requirement.buyerId !== buyer.id) {
      return res.status(403).json(fail('This proposal belongs to another buyer', 'FORBIDDEN'));
    }
    if (proposal.status !== 'PROPOSED') {
      return res.status(409).json(fail(`Proposal is already ${proposal.status}`, 'INVALID_STATE'));
    }

    const updated = await prisma.procurementProposal.update({
      where: { id: proposal.id },
      data: { status: 'REJECTED' },
    });
    res.json(ok(updated, 'Proposal rejected'));
  }),
);

// ---------------------------------------------------------------------------
// Procurement hub aggregate
// ---------------------------------------------------------------------------

router.get(
  '/buyer/procurement',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const buyer = await resolveBuyer(req.userId!);
    if (!buyer) {
      return res.json(ok({
        requirements: [], proposals: [], allocations: [], stats: emptyProcurementStats(),
      }));
    }

    const [requirements, proposals, allocations, parentOrders] = await Promise.all([
      prisma.requirement.findMany({
        where: { buyerId: buyer.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.procurementProposal.findMany({
        where: { requirement: { buyerId: buyer.id } },
        include: { allocations: true, requirement: { select: { requirementCode: true, cropName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.procurementAllocation.findMany({
        where: { proposal: { requirement: { buyerId: buyer.id } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.order.findMany({
        where: { buyerId: buyer.id, parentProcurementId: null, notes: { contains: 'Bulk procurement' } },
        include: { items: { include: { crop: true } }, payment: true, escrow: true },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    const orderedQuantity = allocations
      .filter((a) => a.status === 'RESERVED')
      .reduce((s, a) => s + a.quantity, 0);

    res.json(ok({
      requirements,
      proposals,
      allocations,
      orders: parentOrders,
      stats: {
        openRequirements: requirements.filter((r) => r.status === 'OPEN').length,
        proposalsAvailable: requirements.filter((r) => r.status === 'PROPOSALS_AVAILABLE').length,
        acceptedRequirements: requirements.filter((r) => ['ACCEPTED', 'PARTIALLY_FULFILLED', 'FULFILLED'].includes(r.status)).length,
        totalProcured: Math.round(orderedQuantity),
        multiSupplierOrders: proposals.filter((p) => p.kind === 'MULTI_SUPPLIER').length,
        suppliersEngaged: new Set(allocations.map((a) => a.supplierId)).size,
        totalSpend: Math.round(parentOrders.reduce((s, o) => s + o.totalAmount, 0)),
      },
    }));
  }),
);

function emptyProcurementStats() {
  return {
    openRequirements: 0,
    proposalsAvailable: 0,
    acceptedRequirements: 0,
    totalProcured: 0,
    multiSupplierOrders: 0,
    suppliersEngaged: 0,
    totalSpend: 0,
  };
}

// ---------------------------------------------------------------------------
// Supply-side view: an FPO / farmer sees which buyer requirements it can serve
// ---------------------------------------------------------------------------

router.get(
  '/requirements/open',
  authMiddleware,
  asyncHandler(async (req, res) => {
    // Demand board visible to suppliers. Role-gated to the supply side so the
    // endpoint cannot be used to enumerate other buyers' requirements.
    if (!['FPO', 'FARMER', 'ADMIN'].includes(String(req.userRole))) {
      return res.status(403).json(fail('Access denied. Requires role: FPO, FARMER or ADMIN', 'FORBIDDEN'));
    }

    const requirements = await prisma.requirement.findMany({
      where: { status: { in: ['OPEN', 'PROPOSALS_AVAILABLE', 'MATCHING'] }, isOpen: true },
      include: { buyer: { select: { companyName: true, location: true, district: true, rating: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    // Score each open requirement against this supplier's own stock so the
    // board is actionable ("you can serve 62% of this") rather than a list.
    let ownCropNames: string[] = [];
    if (req.userRole === 'FPO') {
      const rows = await prisma.produceListing.findMany({
        where: { fpoId: { in: await fpoScopeIds(req.userId!) }, status: 'ACTIVE' },
        select: { cropName: true },
        distinct: ['cropName'],
      });
      ownCropNames = rows.map((r) => r.cropName.toLowerCase());
    } else if (req.userRole === 'FARMER') {
      const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
      if (farmer) {
        const rows = await prisma.produceListing.findMany({
          where: { farmerId: farmer.id, status: 'ACTIVE' },
          select: { cropName: true },
          distinct: ['cropName'],
        });
        ownCropNames = rows.map((r) => r.cropName.toLowerCase());
      }
    }

    const enriched = requirements.map((r) => {
      const crop = r.cropName.toLowerCase();
      const canServe = ownCropNames.some((c) => c.includes(crop) || crop.includes(c));
      return {
        ...r,
        canServe,
        // Deterministic relevance: crop fit + deadline urgency.
        relevance: canServe ? 90 : 25,
      };
    }).sort((a, b) => b.relevance - a.relevance);

    res.json(ok({ requirements: enriched, total: enriched.length }));
  }),
);

// ---------------------------------------------------------------------------
// Buyer subscriptions (recurring procurement)
// The procurement hub's subscription tab used to append hardcoded rows in
// React state. These are real BuyerSubscription rows owned by the buyer.
// ---------------------------------------------------------------------------

const SUBSCRIPTION_FREQUENCIES = ['weekly', 'biweekly', 'monthly'] as const;
const FREQUENCY_DAYS: Record<string, number> = { weekly: 7, biweekly: 14, monthly: 30 };

function nextDeliveryFor(sub: { startDate?: string | null; frequency: string }): string | null {
  // Parse date-only strings as local time; `new Date('2026-12-14')` is UTC
  // midnight, which is the previous evening in IST and shifted the result.
  const base = sub.startDate && /^\d{4}-\d{2}-\d{2}$/.test(sub.startDate)
    ? new Date(`${sub.startDate}T00:00:00`)
    : sub.startDate
      ? new Date(sub.startDate)
      : new Date();
  if (Number.isNaN(base.getTime())) return null;
  const days = FREQUENCY_DAYS[sub.frequency] ?? 7;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const next = new Date(base);
  next.setHours(0, 0, 0, 0);
  while (next < today) next.setDate(next.getDate() + days);
  return next.toISOString().slice(0, 10);
}

function serializeSubscription(sub: any) {
  return {
    ...sub,
    nextDelivery: sub.status === 'ACTIVE' ? nextDeliveryFor(sub) : null,
  };
}

async function loadOwnedSubscription(req: any, res: any) {
  const buyer = await resolveBuyer(req.userId!);
  if (!buyer) {
    res.status(403).json(fail('No buyer profile for this account', 'NO_BUYER_PROFILE'));
    return null;
  }
  const subscription = await prisma.buyerSubscription.findUnique({ where: { id: req.params.id } });
  if (!subscription) {
    res.status(404).json(fail('Subscription not found', 'NOT_FOUND'));
    return null;
  }
  if (subscription.buyerId !== buyer.id) {
    res.status(403).json(fail('This subscription belongs to another buyer', 'FORBIDDEN'));
    return null;
  }
  return { buyer, subscription };
}

const subscriptionCreateSchema = z.object({
  cropName: z.string().min(2),
  quantity: z.number().positive(),
  frequency: z.enum(SUBSCRIPTION_FREQUENCIES).default('weekly'),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  deliveryLocation: z.string().min(2),
});

router.get(
  '/buyer/subscriptions',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const buyer = await resolveBuyer(req.userId!);
    if (!buyer) return res.status(403).json(fail('No buyer profile for this account', 'NO_BUYER_PROFILE'));
    const rows = await prisma.buyerSubscription.findMany({
      where: { buyerId: buyer.id },
      orderBy: { createdAt: 'desc' },
    });
    res.json(ok({ subscriptions: rows.map(serializeSubscription), total: rows.length }));
  })
);

router.post(
  '/buyer/subscriptions',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const buyer = await resolveBuyer(req.userId!);
    if (!buyer) return res.status(403).json(fail('No buyer profile for this account', 'NO_BUYER_PROFILE'));

    const parsed = subscriptionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }

    // Snapshot the latest mandi modal price for the crop as the indicative
    // rate (per quintal). 0 = no mandi data yet; the UI shows "price TBD".
    const crop = await prisma.crop.findFirst({
      where: { name: { contains: parsed.data.cropName } },
      select: { id: true },
    });
    let pricePerQtl = 0;
    if (crop) {
      const prices = await prisma.marketPrice.findMany({
        where: { cropId: crop.id },
        select: { modalPrice: true, date: true },
        orderBy: { date: 'desc' },
        take: 20,
      });
      if (prices.length) {
        pricePerQtl = Math.round(prices.reduce((s, p) => s + p.modalPrice, 0) / prices.length);
      }
    }

    const subscription = await prisma.buyerSubscription.create({
      data: { ...parsed.data, buyerId: buyer.id, pricePerQtl },
    });
    res.status(201).json(ok(serializeSubscription(subscription), 'Subscription created'));
  })
);

router.patch(
  '/buyer/subscriptions/:id',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const owned = await loadOwnedSubscription(req, res);
    if (!owned) return;

    const patchSchema = subscriptionCreateSchema.partial().extend({
      status: z.enum(['ACTIVE', 'PAUSED', 'CANCELLED']).optional(),
    });
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }

    const updated = await prisma.buyerSubscription.update({
      where: { id: owned.subscription.id },
      data: parsed.data as any,
    });
    res.json(ok(serializeSubscription(updated), 'Subscription updated'));
  })
);

router.delete(
  '/buyer/subscriptions/:id',
  authMiddleware,
  requireRole('BUYER'),
  asyncHandler(async (req, res) => {
    const owned = await loadOwnedSubscription(req, res);
    if (!owned) return;
    // Soft-cancel so the History tab can offer a reorder from the same terms.
    const updated = await prisma.buyerSubscription.update({
      where: { id: owned.subscription.id },
      data: { status: 'CANCELLED' },
    });
    res.json(ok(serializeSubscription(updated), 'Subscription cancelled'));
  })
);

export default router;
