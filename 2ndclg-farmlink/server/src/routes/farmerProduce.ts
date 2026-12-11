import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authMiddleware } from '../middleware/auth.js';
import { asyncHandler, ok, fail } from '../config/response.js';
import { listingWithImages, listingsWithImages } from '../lib/images.js';
import { blockchainService } from '../services/blockchain.service.js';
import { z } from 'zod';

const router = Router();
router.use(authMiddleware);

/**
 * Resolve a crop name to a Crop row, creating one if it does not yet exist.
 * The voice assistant only knows a crop *name* (e.g. "tomato"), never a
 * cropId, so this keeps the produce-create contract name-only.
 */
async function resolveCrop(cropName: string, variety?: string) {
  const name = cropName.trim();
  // NOTE: SQLite (this project's DB) does not support Prisma `mode: 'insensitive'`,
  // so we match by exact name. Crops are created by this route, so exact match is fine.
  let crop = variety
    ? await prisma.crop.findFirst({ where: { name, variety } })
    : await prisma.crop.findFirst({ where: { name } });
  if (crop) return crop;
  try {
    crop = await prisma.crop.create({ data: { name, variety: variety || null, category: 'GENERAL' } });
  } catch {
    // Race / unique-constraint: someone else created it concurrently.
    crop = await prisma.crop.findFirst({ where: { name } });
  }
  if (!crop) throw new Error(`Unable to resolve crop "${name}"`);
  return crop;
}

export const mintListingBatchCode = () =>
  `TB-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

/** Mint the traceability batch for a freshly published listing (best-effort). */
export async function mintBatchForListing(listing: {
  id: string; cropId: string; farmerId: string; quantity: number; unit: string;
  location: string; harvestDate: string | null; qualityGrade: string;
}) {
  const batchCode = mintListingBatchCode();
  await blockchainService.createBatch({
    batchCode,
    cropId: listing.cropId,
    farmerId: listing.farmerId,
    quantity: listing.quantity,
    unit: listing.unit,
    origin: listing.location || 'Farm',
    harvestDate: listing.harvestDate || new Date().toISOString().slice(0, 10),
    qualityGrade: listing.qualityGrade,
  });
  await prisma.produceListing.update({ where: { id: listing.id }, data: { batchCode } });
  return batchCode;
}

function requireFarmer(req: any) {
  return prisma.farmerProfile.findUnique({ where: { userId: req.userId! } });
}

// POST /api/farmer/produce
router.post('/produce', asyncHandler(async (req: any, res) => {
  const farmer = await requireFarmer(req);
  if (!farmer) return res.status(403).json(fail('Only farmers can add produce', 'FORBIDDEN'));

  const body = z
    .object({
      cropName: z.string(),
      variety: z.string().nullish(),
      description: z.string().nullish(),
      quantity: z.number().positive(),
      // Cap catches the common slip of entering the total lot value (or a
      // voice mis-hearing ×1000) as the per-unit price — e.g. ₹50,00,000/qtl.
      expectedPrice: z.number().positive().max(1_000_000, 'Expected price looks too high — enter the price per quintal, not the total value.'),
      // `.nullish()` because callers (the voice tools) send explicit `null`
      // for fields they don't know, and SQLite/zod rejects bare `.optional()`.
      unit: z.string().nullish(),
      location: z.string().nullish(),
      qualityGrade: z.string().nullish(),
      harvestDate: z.string().nullish(),
      availableFrom: z.string().nullish(),
      status: z.string().nullish(),
      minimumOrderQuantity: z.number().positive().nullish(),
      fpoId: z.string().nullish(),
      images: z.array(z.string().max(3_000_000)).max(8).nullish(),
    })
    .parse(req.body);

  // Optional FPO association: tagging this FPO (its user id) makes the
  // listing discoverable in that FPO's inventory without transferring
  // ownership — the farmer remains the seller of record.
  let fpoId: string | null = null;
  if (body.fpoId) {
    const fpoUser = await prisma.user.findUnique({ where: { id: body.fpoId }, select: { role: true } });
    if (!fpoUser || fpoUser.role !== 'FPO') {
      return res.status(400).json(fail('Associated FPO not found', 'VALIDATION_ERROR'));
    }
    fpoId = body.fpoId;
  }

  const crop = await resolveCrop(body.cropName, body.variety || undefined);

  const listing = await prisma.produceListing.create({
    data: {
      farmerId: farmer.id,
      cropId: crop.id,
      cropName: body.cropName,
      quantity: body.quantity,
      availableQuantity: body.quantity,
      unit: body.unit || 'qtl',
      expectedPrice: body.expectedPrice,
      qualityGrade: body.qualityGrade || 'A',
      harvestDate: body.harvestDate || body.availableFrom || null,
      location: body.location || '',
      description: body.description || null,
      fpoId,
      status: (body.status as any) || 'ACTIVE',
      minimumOrderQuantity: body.minimumOrderQuantity ?? 1,
      images: JSON.stringify(body.images ?? []),
    },
  });

  // A published listing gets its traceability batch immediately (drafts get
  // one on publish — see gaps.ts). Best-effort: never fail the create.
  let batchCode: string | null = listing.batchCode ?? null;
  if (listing.status === 'ACTIVE') {
    try {
      batchCode = await mintBatchForListing(listing);
    } catch (err) {
      console.error('[produce] batch mint failed', (err as Error).message);
    }
  }

  if (fpoId) {
    await prisma.notification.create({
      data: {
        userId: fpoId,
        type: 'SYSTEM',
        title: 'New produce linked to your FPO',
        message: `${body.quantity} ${body.unit || 'qtl'} of ${body.cropName} was listed by a farmer and associated with your FPO.`,
      },
    }).catch(() => undefined);
  }

  const created = batchCode && batchCode !== listing.batchCode
    ? { ...listing, batchCode }
    : listing;
  res.status(201).json(ok(listingWithImages(created as any), 'Produce created'));
}));

// GET /api/farmer/produce (current farmer's listings)
router.get('/produce', asyncHandler(async (req: any, res) => {
  const farmer = await requireFarmer(req);
  const listings = await prisma.produceListing.findMany({
    where: { farmerId: farmer?.id },
    include: { crop: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json(ok(listingsWithImages(listings)));
}));

// GET /api/farmer/produce/:id
router.get('/produce/:id', asyncHandler(async (req: any, res) => {
  const listing = await prisma.produceListing.findUnique({
    where: { id: req.params.id },
    include: { crop: true },
  });
  if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
  res.json(ok(listingWithImages(listing)));
}));

// PUT /api/farmer/produce/:id
router.put('/produce/:id', asyncHandler(async (req: any, res) => {
  const farmer = await requireFarmer(req);
  if (!farmer) return res.status(403).json(fail('Not authorized', 'FORBIDDEN'));

  const listing = await prisma.produceListing.findUnique({ where: { id: req.params.id } });
  if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
  if (listing.farmerId !== farmer.id)
    return res.status(403).json(fail('Not authorized', 'FORBIDDEN'));

  const { expectedPrice, quantity, location, qualityGrade, status, description, harvestDate, minimumOrderQuantity, fpoId, variety } = req.body;
  const data: any = {};
  if (expectedPrice !== undefined) {
    const p = Number(expectedPrice);
    if (!(p > 0) || p > 1_000_000) {
      return res.status(400).json(fail('Expected price looks too high — enter the price per quintal, not the total value.', 'VALIDATION_ERROR'));
    }
    data.expectedPrice = p;
  }
  if (quantity !== undefined) {
    data.quantity = quantity;
    data.availableQuantity = quantity;
  }
  if (location !== undefined) data.location = location;
  if (qualityGrade !== undefined) data.qualityGrade = qualityGrade;
  if (description !== undefined) data.description = description || null;
  if (harvestDate !== undefined) data.harvestDate = harvestDate || null;
  if (minimumOrderQuantity !== undefined) data.minimumOrderQuantity = minimumOrderQuantity;
  if (Array.isArray(req.body.images)) data.images = JSON.stringify(req.body.images.slice(0, 8));
  if (fpoId !== undefined) {
    if (fpoId) {
      const fpoUser = await prisma.user.findUnique({ where: { id: String(fpoId) }, select: { role: true } });
      if (!fpoUser || fpoUser.role !== 'FPO') {
        return res.status(400).json(fail('Associated FPO not found', 'VALIDATION_ERROR'));
      }
    }
    data.fpoId = fpoId || null;
  }
  if (variety !== undefined && listing.cropId) {
    await prisma.crop.update({ where: { id: listing.cropId }, data: { variety: variety || null } });
  }
  if (status !== undefined) data.status = status;

  const updated = await prisma.produceListing.update({
    where: { id: req.params.id },
    data,
  });
  res.json(ok(listingWithImages(updated), 'Produce updated'));
}));

// DELETE /api/farmer/produce/:id
router.delete('/produce/:id', asyncHandler(async (req: any, res) => {
  const farmer = await requireFarmer(req);
  if (!farmer) return res.status(403).json(fail('Not authorized', 'FORBIDDEN'));

  const listing = await prisma.produceListing.findUnique({ where: { id: req.params.id } });
  if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
  if (listing.farmerId !== farmer.id)
    return res.status(403).json(fail('Not authorized', 'FORBIDDEN'));

  await prisma.produceListing.delete({ where: { id: req.params.id } });
  res.json(ok(null, 'Produce deleted'));
}));

export default router;
