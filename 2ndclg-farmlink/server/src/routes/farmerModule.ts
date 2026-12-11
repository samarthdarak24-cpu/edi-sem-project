// Farmer module endpoints that are not covered by farmerProduceRouter.
//
//   GET/PUT  /api/farmer/profile            profile details
//   GET/POST /api/farmer/farms              farm list, create
//   PUT      /api/farmer/farms/:id          update a farm
//   POST     /api/farmer/farms/:id/crops    attach a crop to a farm
//   PUT      /api/farmer/notifications/read-all   mark every notification read
//
// Mounted at /api/farmer alongside farmerProduceRouter.

import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler, ok, fail } from '../config/response.js';

export const farmerModuleRouter = Router();

farmerModuleRouter.use(authMiddleware);
farmerModuleRouter.use(requireRole('FARMER', 'ADMIN'));

async function requireProfile(userId: string) {
  return prisma.farmerProfile.findUnique({ where: { userId } });
}

// PUT /api/farmer/notifications/read-all
// Declared BEFORE any '/notifications/:id' style route so it is not captured.
farmerModuleRouter.put(
  '/notifications/read-all',
  asyncHandler(async (req: AuthRequest, res) => {
    const result = await prisma.notification.updateMany({
      where: { userId: req.userId!, read: false },
      data: { read: true },
    });
    res.json(ok({ updated: result.count }));
  })
);

// GET /api/farmer/profile
farmerModuleRouter.get(
  '/profile',
  asyncHandler(async (req: AuthRequest, res) => {
    const profile = await requireProfile(req.userId!);
    if (!profile) return res.status(404).json(fail('Farmer profile not found', 'NOT_FOUND'));
    const user = await prisma.user.findUnique({
      where: { id: profile.userId },
      select: { id: true, name: true, email: true, phone: true, avatar: true },
    });
    res.json(ok({ ...profile, user: user ?? null }));
  })
);

// PUT /api/farmer/profile
farmerModuleRouter.put(
  '/profile',
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      village: z.string().optional(),
      district: z.string().optional(),
      state: z.string().optional(),
      pincode: z.string().optional(),
      totalLandArea: z.number().nonnegative().optional(),
      landUnit: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('Invalid profile payload', 'VALIDATION_ERROR'));
    }

    const profile = await requireProfile(req.userId!);
    if (!profile) return res.status(404).json(fail('Farmer profile not found', 'NOT_FOUND'));

    const updated = await prisma.farmerProfile.update({
      where: { id: profile.id },
      data: parsed.data,
    });
    // Mirror contact fields onto the account so the unified Profile page and
    // every other role read the same values (schema fields are additive).
    const mirror: Record<string, any> = {};
    for (const key of ['village', 'district', 'state', 'pincode'] as const) {
      if (parsed.data[key] !== undefined) mirror[key] = parsed.data[key];
    }
    if (Object.keys(mirror).length) {
      await prisma.user.update({ where: { id: profile.userId }, data: mirror });
    }
    res.json(ok({ ...updated, user: {
      id: profile.userId,
      ...(await prisma.user.findUnique({
        where: { id: profile.userId },
        select: { name: true, email: true, phone: true, avatar: true },
      }) ?? {}),
    } }));
  })
);

// GET /api/farmer/farms
farmerModuleRouter.get(
  '/farms',
  asyncHandler(async (req: AuthRequest, res) => {
    const profile = await requireProfile(req.userId!);
    if (!profile) return res.status(404).json(fail('Farmer profile not found', 'NOT_FOUND'));

    const farms = await prisma.farm.findMany({
      where: { farmerId: profile.id },
      include: { plots: true },
      orderBy: { createdAt: 'asc' },
    });

    const totalAcreage = farms.reduce((s, f) => s + (f.totalArea ?? 0), 0);
    res.json(ok({ farms, total: farms.length, totalAcreage }));
  })
);

// POST /api/farmer/farms
farmerModuleRouter.post(
  '/farms',
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().min(1),
      // Farm.location is a single required string in the schema.
      location: z.string().optional(),
      village: z.string().optional(),
      district: z.string().optional(),
      state: z.string().optional(),
      totalArea: z.number().nonnegative().optional(),
      soilType: z.string().optional(),
      irrigationType: z.string().optional(),
      latitude: z.number().optional(),
      longitude: z.number().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('Invalid farm payload', 'VALIDATION_ERROR'));
    }

    const profile = await requireProfile(req.userId!);
    if (!profile) return res.status(404).json(fail('Farmer profile not found', 'NOT_FOUND'));

    const { village, district, state, location, ...rest } = parsed.data;
    const farm = await prisma.farm.create({
      data: {
        ...rest,
        // Compose a location string when the caller supplies address parts only.
        location:
          location ??
          [village ?? profile.village, district ?? profile.district, state ?? profile.state]
            .filter(Boolean)
            .join(', '),
        totalArea: parsed.data.totalArea ?? 0,
        farmerId: profile.id,
      },
    });
    res.status(201).json(ok(farm));
  })
);

// PUT /api/farmer/farms/:id
farmerModuleRouter.put(
  '/farms/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const profile = await requireProfile(req.userId!);
    if (!profile) return res.status(404).json(fail('Farmer profile not found', 'NOT_FOUND'));

    // Scope the lookup to the caller's own farms so one farmer cannot edit another's.
    const existing = await prisma.farm.findFirst({
      where: { id: req.params.id, farmerId: profile.id },
    });
    if (!existing) return res.status(404).json(fail('Farm not found', 'NOT_FOUND'));

    const schema = z.object({
      name: z.string().min(1).optional(),
      location: z.string().optional(),
      totalArea: z.number().nonnegative().optional(),
      soilType: z.string().optional(),
      irrigationType: z.string().optional(),
      latitude: z.number().optional(),
      longitude: z.number().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('Invalid farm payload', 'VALIDATION_ERROR'));
    }

    const farm = await prisma.farm.update({ where: { id: existing.id }, data: parsed.data });
    res.json(ok(farm));
  })
);

// POST /api/farmer/farms/:id/crops
farmerModuleRouter.post(
  '/farms/:id/crops',
  asyncHandler(async (req: AuthRequest, res) => {
    const profile = await requireProfile(req.userId!);
    if (!profile) return res.status(404).json(fail('Farmer profile not found', 'NOT_FOUND'));

    const farm = await prisma.farm.findFirst({
      where: { id: req.params.id, farmerId: profile.id },
    });
    if (!farm) return res.status(404).json(fail('Farm not found', 'NOT_FOUND'));

    // Accept either a real cropId or a human crop name. The web client's
    // addFarmCrop() helper passes whatever the caller has to hand, which is
    // usually the crop name, so resolving (and lazily creating) by name keeps
    // that call from failing on vocabulary alone.
    const schema = z.object({
      cropId: z.string().min(1).optional(),
      cropName: z.string().min(1).optional(),
      name: z.string().optional(),
      area: z.number().nonnegative().optional(),
      plantingDate: z.string().optional(),
      expectedHarvestDate: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('Invalid crop payload', 'VALIDATION_ERROR'));
    }

    let cropId = parsed.data.cropId;
    if (!cropId) {
      const wanted = (parsed.data.cropName ?? parsed.data.name ?? '').trim();
      if (!wanted) {
        return res.status(400).json(fail('Provide cropId or cropName', 'VALIDATION_ERROR'));
      }
      const found = await prisma.crop.findFirst({
        where: { name: { equals: wanted } },
      });
      cropId = found?.id
        ?? (await prisma.crop.create({ data: { name: wanted, category: 'GENERAL' } })).id;
    }

    const crop = await prisma.crop.findUnique({ where: { id: cropId } });
    if (!crop) return res.status(404).json(fail('Crop not found', 'NOT_FOUND'));

    const toDate = (v?: string) => (v ? new Date(v) : undefined);
    const plot = await prisma.farmPlot.create({
      data: {
        farmId: farm.id,
        cropId,
        // FarmPlot.name is required — default to the crop's own name.
        name: parsed.data.name ?? crop.name,
        area: parsed.data.area ?? 0,
        plantingDate: toDate(parsed.data.plantingDate),
        expectedHarvestDate: toDate(parsed.data.expectedHarvestDate),
      },
    });
    res.status(201).json(ok(plot));
  })
);

// POST /api/farmer/requirements/:id/quotes
//
// Farmer counterpart of the FPO quotation endpoint. The farmer marketplace
// "Submit Offer" action used to set a success flag in React state after a
// timer; nothing reached the server and the buyer never saw a bid. This
// creates a real ProcurementProposal + allocation against the farmer's own
// ACTIVE listing, which the buyer's bids screen can accept or decline.
farmerModuleRouter.post(
  '/requirements/:id/quotes',
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        pricePerKg: z.number().positive(),
        quantityKg: z.number().positive(),
        listingId: z.string().optional(),
        notes: z.string().max(2000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }

    const profile = await requireProfile(req.userId!);
    if (!profile) return res.status(404).json(fail('Farmer profile not found', 'NOT_FOUND'));

    const requirement = await prisma.requirement.findUnique({
      where: { id: req.params.id },
      include: { buyer: { select: { companyName: true, email: true } } },
    });
    if (!requirement) return res.status(404).json(fail('Requirement not found', 'NOT_FOUND'));
    if (!requirement.isOpen || !['OPEN', 'MATCHING', 'PROPOSALS_AVAILABLE'].includes(requirement.status)) {
      return res.status(409).json(fail(`Requirement is ${requirement.status}`, 'INVALID_STATE'));
    }

    const duplicate = await prisma.procurementProposal.findFirst({
      where: {
        requirementId: requirement.id,
        status: 'PROPOSED',
        allocations: { some: { supplierType: 'FARMER', supplierId: profile.id } },
      },
      select: { proposalCode: true },
    });
    if (duplicate) {
      return res.status(409).json(
        fail(`You already submitted quotation ${duplicate.proposalCode} for this requirement`, 'DUPLICATE_QUOTE')
      );
    }

    // SQLite equality is case-sensitive and requirement crop names are
    // free text, so match the farmer's own listings case-insensitively in JS.
    const listings = await prisma.produceListing.findMany({
      where: { farmerId: profile.id, status: 'ACTIVE', availableQuantity: { gt: 0 } },
      orderBy: { availableQuantity: 'desc' },
    });
    const toKg = (l: (typeof listings)[number]) => {
      const u = String(l.unit ?? '').toLowerCase();
      const factor = u.includes('ton') ? 1000 : u.includes('qtl') || u.includes('quintal') ? 100 : 1;
      return l.availableQuantity * factor;
    };
    const candidates = listings
      .filter((l) => l.cropName.trim().toLowerCase() === requirement.cropName.trim().toLowerCase())
      .map((l) => ({ listing: l, availableKg: toKg(l) }));
    if (!candidates.length) {
      return res.status(409).json(
        fail(`You have no active ${requirement.cropName} listing to quote from`, 'NO_STOCK')
      );
    }

    const chosen =
      (parsed.data.listingId
        ? candidates.find((c) => c.listing.id === parsed.data.listingId)
        : candidates.find((c) => c.availableKg >= parsed.data.quantityKg) ?? candidates[0]) ?? null;
    if (!chosen) return res.status(404).json(fail('Listing not found for this farmer', 'LISTING_NOT_FOUND'));

    const quantityKg = Math.min(parsed.data.quantityKg, chosen.availableKg);
    if (quantityKg <= 0) return res.status(409).json(fail('No stock available for this quote', 'NO_STOCK'));

    const user = await prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true } });
    const totalValue = Math.round(quantityKg * parsed.data.pricePerKg * 100) / 100;
    const proposalCode = `PRP-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`;

    const proposal = await prisma.procurementProposal.create({
      data: {
        proposalCode,
        requirementId: requirement.id,
        kind: 'SINGLE_SUPPLIER',
        status: 'PROPOSED',
        totalQuantity: quantityKg,
        totalValue,
        supplierCount: 1,
        coveragePct:
          requirement.quantity > 0
            ? Math.round((quantityKg / requirement.quantity) * 1000) / 10
            : 0,
        notes: parsed.data.notes ?? null,
        allocations: {
          create: {
            supplierType: 'FARMER',
            supplierId: profile.id,
            supplierName: user?.name ?? 'Farmer',
            listingId: chosen.listing.id,
            cropName: requirement.cropName,
            quantity: quantityKg,
            pricePerUnit: parsed.data.pricePerKg,
            lineTotal: totalValue,
            qualityGrade: chosen.listing.qualityGrade,
            pickupLocation: chosen.listing.location || 'Maharashtra',
            matchScore: 0,
            status: 'ALLOCATED',
          },
        },
      },
      include: { allocations: true },
    });

    await prisma.requirement.update({
      where: { id: requirement.id },
      data: { status: 'PROPOSALS_AVAILABLE' },
    });

    const buyerUser = await prisma.user.findUnique({
      where: { email: requirement.buyer.email },
      select: { id: true },
    });
    if (buyerUser) {
      await prisma.notification.create({
        data: {
          userId: buyerUser.id,
          type: 'SYSTEM',
          title: 'New quotation received',
          message: `Quotation ${proposalCode} for ${requirement.cropName} (${quantityKg} kg) was submitted by ${user?.name ?? 'a farmer'}.`,
        },
      });
    }

    res.status(201).json(ok(proposal, `Quotation ${proposalCode} submitted to ${requirement.requirementCode}`));
  })
);

export default farmerModuleRouter;
