// FPO module endpoints beyond the analytics summary.
//
//   GET  /api/fpo/farmers        member farmers (derived from listings)
//   POST /api/fpo/farmers        attach a farmer by their farmerId code
//   GET  /api/fpo/inventory      aggregated stock by crop
//   GET  /api/fpo/aggregation    aggregation batches
//   POST /api/fpo/aggregation    create a batch
//   GET  /api/fpo/payments       receivables
//   GET  /api/fpo/settlements    farmer payouts
//
// There is no Fpo or FpoMember table: an FPO is a User with role FPO, and
// membership is expressed by ProduceListing.fpoId. Everything here derives from
// those two facts plus Order/Payment rows.

import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole, type AuthRequest } from '../middleware/auth.js';
import { listingsWithImages } from '../lib/images.js';
import { asyncHandler, ok, fail } from '../config/response.js';
import { blockchainService } from '../services/blockchain.service.js';

export const fpoModuleRouter = Router();

fpoModuleRouter.use(authMiddleware);
fpoModuleRouter.use(requireRole('FPO', 'ADMIN'));

const IN_FLIGHT = [
  'PENDING_PAYMENT', 'PAYMENT_PROCESSING', 'ESCROW_FUNDED', 'PENDING', 'CONFIRMED',
  'QUALITY_VERIFIED', 'PREPARING', 'PROCESSING', 'PICKUP_SCHEDULED',
  'READY_FOR_DISPATCH', 'SHIPPED', 'IN_TRANSIT', 'BUYER_CONFIRMATION',
];
const REALISED = ['DELIVERED', 'PAYMENT_RELEASED', 'COMPLETED'];

/**
 * User ids that count as "this FPO" for read scoping.
 *
 * The demo seed creates TWO accounts for the same organisation — Sahyadri
 * Cooperative FPO as `fpo@demo.com` (the login printed in README/RUN.md and
 * the dev launcher) and as `sahyadri@kisanexus.com` (the login the API test
 * harnesses use). Member listings are stamped with only ONE of those ids
 * (`ProduceListing.fpoId` is a single column), so scoping reads by the
 * caller's exact user id made the other account see an FPO with zero
 * members, zero stock and zero orders. Both accounts are the same FPO, so
 * reads widen to both ids; writes keep stamping the caller's own id.
 */
const FPO_ALIAS_GROUPS: string[][] = [
  ['fpo@demo.com', 'sahyadri@kisanexus.com'],
];

export async function fpoScopeIds(userId: string): Promise<string[]> {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  const email = me?.email?.toLowerCase();
  if (!email) return [userId];
  const group = FPO_ALIAS_GROUPS.find((g) => g.includes(email));
  if (!group) return [userId];
  const rows = await prisma.user.findMany({
    where: { email: { in: group } },
    select: { id: true },
  });
  const ids = [...new Set(rows.map((r) => r.id))];
  return ids.length ? ids : [userId];
}

/** Member farmer profile ids for the FPO identified by `userId`. */
async function memberIds(userId: string): Promise<string[]> {
  const rows = await prisma.produceListing.findMany({
    where: { fpoId: { in: await fpoScopeIds(userId) } },
    select: { farmerId: true },
    distinct: ['farmerId'],
  });
  return rows.map((r) => r.farmerId);
}

/** Quantity multiplier from a listing's unit to kilograms. */
function kgFactor(unit: string | null | undefined): number {
  const u = String(unit ?? 'kg').toLowerCase();
  if (u.includes('qtl') || u.includes('quintal')) return 100;
  if (u.includes('ton') || u.includes('tonne')) return 1000;
  return 1;
}

/** Listing price is quoted per listing unit; the API compares in ₹/kg. */
function pricePerKg(listing: { expectedPrice: number; unit?: string | null }): number {
  return Number(listing.expectedPrice) / kgFactor(listing.unit);
}

function asKg(listing: { availableQuantity: number; unit?: string | null }): number {
  return Number(listing.availableQuantity) * kgFactor(listing.unit);
}

/**
 * Resolve a crop name to a Crop row, creating one if it does not yet exist.
 * Mirrors the farmer-produce route so the FPO listing contract is name-only.
 */
async function resolveCrop(cropName: string) {
  const name = cropName.trim();
  let crop = await prisma.crop.findFirst({ where: { name } });
  if (crop) return crop;
  try {
    crop = await prisma.crop.create({ data: { name, category: 'GENERAL' } });
  } catch {
    crop = await prisma.crop.findFirst({ where: { name } });
  }
  if (!crop) throw new Error(`Unable to resolve crop "${name}"`);
  return crop;
}

// GET /api/fpo/farmers
fpoModuleRouter.get(
  '/farmers',
  asyncHandler(async (req: AuthRequest, res) => {
    const ids = await memberIds(req.userId!);
    if (!ids.length) return res.json(ok({ farmers: [], total: 0 }));

    const farmers = await prisma.farmerProfile.findMany({
      where: { id: { in: ids } },
      include: { user: { select: { name: true, email: true, phone: true } } },
      orderBy: { farmerId: 'asc' },
    });

    // Contribution per farmer, so the FPO can see who supplies what.
    const totals = await prisma.produceListing.groupBy({
      by: ['farmerId'],
      where: { farmerId: { in: ids } },
      _sum: { quantity: true },
      _count: true,
    });
    const contrib = new Map(totals.map((t) => [t.farmerId, t]));

    res.json(
      ok({
        farmers: farmers.map((f) => ({
          id: f.id,
          farmerId: f.farmerId,
          name: f.user?.name ?? null,
          email: f.user?.email ?? null,
          phone: f.user?.phone ?? null,
          village: f.village,
          district: f.district,
          state: f.state,
          verificationStatus: f.verificationStatus,
          totalSupplied: contrib.get(f.id)?._sum.quantity ?? 0,
          listingCount: contrib.get(f.id)?._count ?? 0,
        })),
        total: farmers.length,
      })
    );
  })
);

// POST /api/fpo/farmers  { farmerCode }
fpoModuleRouter.post(
  '/farmers',
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z.object({ farmerCode: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail('farmerCode is required', 'VALIDATION_ERROR'));
    }

    const farmer = await prisma.farmerProfile.findUnique({
      where: { farmerId: parsed.data.farmerCode },
      include: { listings: true },
    });
    if (!farmer) return res.status(404).json(fail('No farmer with that code', 'NOT_FOUND'));

    // Membership is expressed by tagging the farmer's listings with this FPO.
    const target = farmer.listings.filter((l) => l.fpoId === null);
    if (!target.length) {
      return res.status(409).json(
        fail('Farmer has no unassigned listings to attach', 'ALREADY_MEMBER')
      );
    }

    await prisma.produceListing.updateMany({
      where: { id: { in: target.map((l) => l.id) } },
      data: { fpoId: req.userId! },
    });

    res.status(201).json(
      ok({ farmerId: farmer.farmerId, attachedListings: target.length })
    );
  })
);

// GET /api/fpo/listings  — all produce listings attributed to this FPO
fpoModuleRouter.get(
  '/listings',
  asyncHandler(async (req: AuthRequest, res) => {
    const listings = await prisma.produceListing.findMany({
      where: { fpoId: { in: await fpoScopeIds(req.userId!) } },
      include: { crop: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(ok(listingsWithImages(listings)));
  })
);

// POST /api/fpo/listings
//   { cropName, quantity, expectedPrice, unit?, location?, qualityGrade?, harvestDate?, status? }
// Creates a ProduceListing owned by the FPO. A ProduceListing requires a
// farmerId (FK) but there is no Fpo table — an FPO aggregates member produce,
// so we attribute the listing to a member farmer when one exists, otherwise we
// (re)use a FarmerProfile owned by the FPO user so the FPO can list its own
// bulk / aggregated stock.
fpoModuleRouter.post(
  '/listings',
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        cropName: z.string().min(1),
        quantity: z.number().positive(),
        expectedPrice: z.number().positive(),
        // The collection form knows which member supplied the stock. Without
        // this the endpoint always attributed every collection to the first
        // member, so recording for Rajesh silently created Samarth's stock.
        farmerId: z.string().nullish(),
        unit: z.string().nullish(),
        location: z.string().nullish(),
        qualityGrade: z.string().nullish(),
        harvestDate: z.string().nullish(),
        status: z.string().nullish(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json(fail('cropName, quantity and expectedPrice are required', 'VALIDATION_ERROR'));
    }
    const b = parsed.data;

    const crop = await resolveCrop(b.cropName);

    const members = await memberIds(req.userId!);
    let farmerId = b.farmerId && members.includes(b.farmerId) ? b.farmerId : members[0];
    if (b.farmerId && !members.includes(b.farmerId)) {
      return res.status(400).json(
        fail('That farmer is not a member of this FPO', 'NOT_A_MEMBER')
      );
    }
    if (!farmerId) {
      const existing = await prisma.farmerProfile.findUnique({
        where: { userId: req.userId! },
      });
      if (existing) {
        farmerId = existing.id;
      } else {
        // The first listing an FPO creates used to mint a FarmerProfile owned
        // by the FPO *user*. That single row then became the FPO's only
        // "member", so `memberIds()` returned the collective itself and every
        // member-derived view (settlements, procurement, aggregation) silently
        // reported one member with no orders. Post the stock under the first
        // real member instead; if there is none yet, refuse rather than
        // fabricate a member.
        const firstMember = await prisma.produceListing.findFirst({
          where: { fpoId: { in: await fpoScopeIds(req.userId!) }, farmerId: { not: '' } },
          select: { farmerId: true },
        });
        if (!firstMember) {
          return res.status(400).json(
            fail(
              'Add a member farmer before publishing FPO stock — listings must be attributed to a member.',
              'NO_MEMBERS'
            )
          );
        }
        farmerId = firstMember.farmerId;
      }
    }

    const listing = await prisma.produceListing.create({
      data: {
        farmerId,
        fpoId: req.userId!,
        cropId: crop.id,
        cropName: b.cropName,
        quantity: b.quantity,
        availableQuantity: b.quantity,
        unit: b.unit || 'qtl',
        expectedPrice: b.expectedPrice,
        minimumOrderQuantity: 1,
        qualityGrade: b.qualityGrade || 'A',
        status: (b.status as any) || 'ACTIVE',
        harvestDate: b.harvestDate || null,
        location: b.location || '',
        images: '[]',
      },
    });

    res.status(201).json(ok(listing, 'Listing created'));
  })
);

/**
 * PATCH /api/fpo/listings/:id — edit a listing owned by this FPO.
 * The generic /api/marketplace/listings/:id handlers only recognise FarmerProfile
 * ownership, so an FPO that created bulk stock could never change its price,
 * quantity or status. Ownership here is the `fpoId` column written at creation.
 */
fpoModuleRouter.patch(
  '/listings/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        quantity: z.number().positive().optional(),
        availableQuantity: z.number().nonnegative().optional(),
        expectedPrice: z.number().positive().optional(),
        status: z.string().optional(),
        location: z.string().optional(),
        qualityGrade: z.string().optional(),
        unit: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }
    const listing = await prisma.produceListing.findUnique({ where: { id: req.params.id } });
    if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
    const scopeIds = await fpoScopeIds(req.userId!);
    if ((!listing.fpoId || !scopeIds.includes(listing.fpoId)) && req.userRole !== 'ADMIN') {
      return res.status(403).json(fail('Not authorized for this FPO listing', 'FORBIDDEN'));
    }
    try {
      const updated = await prisma.produceListing.update({
        where: { id: listing.id },
        data: parsed.data as any,
      });
      res.json(ok(listingsWithImages([updated])[0], 'Listing updated'));
    } catch (err: any) {
      res.status(400).json(fail(err.message, 'UPDATE_FAILED'));
    }
  })
);

/** DELETE /api/fpo/listings/:id — remove an FPO-owned listing with no dependants. */
fpoModuleRouter.delete(
  '/listings/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const listing = await prisma.produceListing.findUnique({ where: { id: req.params.id } });
    if (!listing) return res.status(404).json(fail('Listing not found', 'NOT_FOUND'));
    const scopeIds = await fpoScopeIds(req.userId!);
    if ((!listing.fpoId || !scopeIds.includes(listing.fpoId)) && req.userRole !== 'ADMIN') {
      return res.status(403).json(fail('Not authorized for this FPO listing', 'FORBIDDEN'));
    }
    const orderItemCount = await prisma.orderItem.count({ where: { listingId: listing.id } });
    if (orderItemCount > 0) {
      return res.status(409).json(fail('Listing has orders and cannot be deleted', 'LISTING_IN_USE'));
    }
    try {
      await prisma.produceListing.delete({ where: { id: listing.id } });
      res.json(ok({ id: listing.id }, 'Listing deleted'));
    } catch (err: any) {
      res.status(409).json(fail('Listing has orders or quality scans and cannot be deleted', 'LISTING_IN_USE'));
    }
  })
);

// GET /api/fpo/inventory
fpoModuleRouter.get(
  '/inventory',
  asyncHandler(async (req: AuthRequest, res) => {
    const listings = await prisma.produceListing.findMany({
      where: { fpoId: { in: await fpoScopeIds(req.userId!) } },
      select: {
        id: true,
        cropId: true,
        quantity: true,
        expectedPrice: true,
        status: true,
        unit: true,
        qualityGrade: true,
      },
    });

    const crops = await prisma.crop.findMany({
      where: { id: { in: [...new Set(listings.map((l) => l.cropId))] } },
      select: { id: true, name: true, category: true },
    });
    const cropMap = new Map(crops.map((c) => [c.id, c]));

    const GRADE_SCORE: Record<string, number> = { A: 3, B: 2, C: 1 };
    const rows = new Map<
      string,
      { cropId: string; cropName: string; category: string | null; available: number; sold: number; value: number; gradeScoreSum: number; gradeCount: number }
    >();
    for (const l of listings) {
      const crop = cropMap.get(l.cropId);
      const key = l.cropId;
      const row =
        rows.get(key) ??
        {
          cropId: key,
          cropName: crop?.name ?? 'Unknown',
          category: crop?.category ?? null,
          available: 0,
          sold: 0,
          value: 0,
          gradeScoreSum: 0,
          gradeCount: 0,
        };
      const gs = GRADE_SCORE[String(l.qualityGrade ?? '').toUpperCase()];
      if (gs) {
        row.gradeScoreSum += gs;
        row.gradeCount += 1;
      }
      // Inventory screens label quantities in KG. Listings are seeded in a mix
      // of quintals and kilograms, so convert before summing or a 180 qtl lot
      // was displayed as 180 kg and the stock/value cards were wrong by 100x.
      const factor = kgFactor(l.unit);
      const qtyKg = Number(l.quantity) * factor;
      if (l.status === 'ACTIVE') {
        row.available += qtyKg;
        // `expectedPrice` is per listing unit, so quantity * price is already
        // the rupee value of the lot regardless of the unit.
        row.value += Number(l.quantity) * Number(l.expectedPrice);
      } else {
        row.sold += qtyKg;
      }
      rows.set(key, row);
    }

    // Average grade across the crop's lots (A=3..C=1, rounded to a letter);
    // null when no lot carries a grade so the UI can say "Ungraded" instead
    // of dressing the crop category up as a grade.
    const inventory = [...rows.values()]
      .map(({ gradeScoreSum, gradeCount, ...row }) => ({
        ...row,
        avgGrade:
          gradeCount === 0
            ? null
            : gradeScoreSum / gradeCount >= 2.5
              ? 'A'
              : gradeScoreSum / gradeCount >= 1.5
                ? 'B'
                : 'C',
      }))
      .sort((a, b) => b.available - a.available);
    res.json(
      ok({
        inventory,
        total: inventory.length,
        totalAvailable: inventory.reduce((s, r) => s + r.available, 0),
        totalValue: inventory.reduce((s, r) => s + r.value, 0),
      })
    );
  })
);

// GET /api/fpo/aggregation
fpoModuleRouter.get(
  '/aggregation',
  asyncHandler(async (req: AuthRequest, res) => {
    const ids = await memberIds(req.userId!);
    const batches = await prisma.traceabilityBatch.findMany({
      where: { farmerId: { in: ids.length ? ids : ['__none__'] } },
      include: {
        events: {
          where: { eventType: 'AGGREGATED' },
          orderBy: { timestamp: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const crops = await prisma.crop.findMany({
      select: { id: true, name: true },
    });
    const cropMap = new Map(crops.map((c) => [c.id, c.name]));

    // Resolve member names for the contribution table without a join on the
    // event's JSON metadata.
    const contributionRows = batches.flatMap((b) =>
      b.events
        .map((e) => {
          try {
            return { eventId: e.id, ...(JSON.parse(e.metadata || '{}') as any) };
          } catch {
            return null;
          }
        })
        .filter(Boolean)
    );
    const farmerIds = [...new Set(contributionRows.map((r: any) => r.farmerId).filter(Boolean))];
    const farmers = await prisma.farmerProfile.findMany({
      where: { id: { in: farmerIds } },
      include: { user: { select: { name: true } } },
    });
    const farmerMap = new Map(farmers.map((f) => [f.id, f.user?.name ?? f.farmerId]));

    // Fallback pool value for legacy batches that have no contribution events:
    // use the latest mandi modal price, converting kg batches to quintals.
    const mps = await prisma.marketPrice.findMany({
      where: { cropId: { in: crops.map((c) => c.id) } },
      select: { cropId: true, modalPrice: true, date: true },
      orderBy: { date: 'desc' },
    });
    const priceMap = new Map<string, number>();
    for (const m of mps) if (!priceMap.has(m.cropId)) priceMap.set(m.cropId, m.modalPrice);

    res.json(
      ok({
        batches: batches.map((b) => {
          const items = b.events
            .map((e) => {
              let meta: any = {};
              try {
                meta = JSON.parse(e.metadata || '{}');
              } catch {
                meta = {};
              }
              return {
                id: e.id,
                farmerId: meta.farmerId ?? '',
                farmer: { name: farmerMap.get(meta.farmerId) ?? meta.farmerId ?? 'Member farmer' },
                produceId: meta.produceId ?? '',
                quantity: Number(meta.quantity ?? 0),
                qualityGrade: meta.qualityGrade ?? b.qualityGrade ?? 'B',
                pricePerKg: Number(meta.pricePerKg ?? 0),
                crop: cropMap.get(b.cropId) ?? 'Unknown',
              };
            })
            .filter((i) => i.quantity > 0);

          const qtyKg = b.unit === 'kg' ? Number(b.quantity) : Number(b.quantity) * kgFactor(b.unit);
          const marketPricePerKg = (priceMap.get(b.cropId) ?? 0) / 100;

          // Legacy/seeded batches were created without AGGREGATED event
          // metadata, so the contribution table was empty and the UI printed
          // "No member lots recorded" on every batch. Fall back to the batch's
          // own farmer + quantity, which is a real stored contribution.
          if (!items.length && qtyKg > 0) {
            items.push({
              id: b.id,
              farmerId: b.farmerId,
              farmer: { name: farmerMap.get(b.farmerId) ?? b.farmerId },
              produceId: '',
              quantity: qtyKg,
              qualityGrade: b.qualityGrade ?? 'B',
              pricePerKg: marketPricePerKg,
              crop: cropMap.get(b.cropId) ?? 'Unknown',
            });
          }

          const eventValue = items.reduce((s, i) => s + i.quantity * i.pricePerKg, 0);
          const marketValue = qtyKg * marketPricePerKg;

          return {
            id: b.id,
            batchCode: b.batchCode,
            status: b.verified ? 'GRADED' : 'LISTED',
            value: Math.round(eventValue || marketValue),
            createdAt: b.createdAt,
            unit: 'kg',
            supplier: null,
            items,
            totalQuantity: qtyKg,
            qualityGrade: b.qualityGrade ?? 'B',
          };
        }).filter((b) => b.totalQuantity > 0),
        total: batches.filter((b) => Number(b.quantity) > 0).length,
      })
    );
  })
);

// POST /api/fpo/aggregation
//
// Body: { cropId|cropName, items?: [{ farmerId, produceId, quantity(kg),
//         qualityGrade?, pricePerKg? }] }
//
// Creating a batch with items is the Stock Hub's primary action. It used to
// create only a traceability shell: member stock stayed on the member's listing
// and nothing appeared in FPO inventory, despite the UI promising a bulk
// listing. The transaction below now moves the pooled quantity: it decrements
// each member lot, creates one FPO-owned bulk listing in kilograms, and records
// the member contributions as traceability events.
fpoModuleRouter.post(
  '/aggregation',
  asyncHandler(async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        cropId: z.string().min(1).optional(),
        cropName: z.string().min(1).optional(),
        items: z
          .array(
            z.object({
              farmerId: z.string().min(1),
              produceId: z.string().min(1),
              quantity: z.number().positive(),
              qualityGrade: z.string().optional(),
              pricePerKg: z.number().positive().optional(),
            })
          )
          .max(200)
          .optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(fail(parsed.error.issues.map((i) => i.message).join('; '), 'VALIDATION_ERROR'));
    }

    // Resolve the crop by id first, then by name, then create it. Callers
    // (the web client and the voice assistant) frequently pass a crop *name*
    // in the cropId slot, which used to 404 with "Crop not found".
    let crop = parsed.data.cropId
      ? await prisma.crop.findUnique({ where: { id: parsed.data.cropId } })
      : null;

    if (!crop) {
      const wanted = (parsed.data.cropName ?? parsed.data.cropId ?? '').trim();
      if (!wanted) {
        return res.status(400).json(fail('cropId or cropName is required', 'VALIDATION_ERROR'));
      }
      crop = await prisma.crop.findFirst({ where: { name: wanted } });
      if (!crop) {
        crop = await prisma.crop.create({ data: { name: wanted, category: 'GENERAL' } });
      }
    }
    if (!crop) return res.status(404).json(fail('Crop not found', 'NOT_FOUND'));

    const ids = await memberIds(req.userId!);
    const farmerId = ids[0];
    if (!farmerId) return res.status(400).json(fail('FPO must have a member farmer before creating a batch', 'NO_MEMBERS'));

    const items = parsed.data.items ?? [];
    let result: {
      batch: any;
      listing: any | null;
      contributions: Array<{ farmerId: string; produceId: string; quantity: number; pricePerKg: number; qualityGrade: string }>;
    };

    try {
      result = await prisma.$transaction(async (tx) => {
        const batch = await tx.traceabilityBatch.create({
          data: {
            batchCode: `FPO-${Date.now()}`,
            cropId: crop!.id,
            farmerId,
            quantity: 0,
            unit: 'kg',
            origin: 'FPO aggregation hub',
            harvestDate: new Date().toISOString().slice(0, 10),
          },
        });

        if (!items.length) {
          return { batch, listing: null, contributions: [] };
        }

        let totalKg = 0;
        let totalValue = 0;
        const contributions: Array<{
          farmerId: string;
          produceId: string;
          quantity: number;
          pricePerKg: number;
          qualityGrade: string;
        }> = [];

        for (const item of items) {
          if (!ids.includes(item.farmerId)) throw new Error('NOT_A_MEMBER');

          const listing = await tx.produceListing.findUnique({ where: { id: item.produceId } });
          if (
            !listing ||
            listing.farmerId !== item.farmerId ||
            listing.cropId !== crop!.id ||
            listing.status !== 'ACTIVE'
          ) {
            throw new Error('LISTING_NOT_AVAILABLE');
          }

          const factor = kgFactor(listing.unit);
          const availableKg = Number(listing.availableQuantity) * factor;
          if (availableKg + 1e-6 < item.quantity) {
            throw new Error('INSUFFICIENT_STOCK');
          }

          const decrement = item.quantity / factor;
          const remaining = Number(listing.availableQuantity) - decrement;
          await tx.produceListing.update({
            where: { id: listing.id },
            data: {
              availableQuantity: { decrement },
              ...(remaining <= 1e-6 ? { status: 'SOLD_OUT' as const } : {}),
            },
          });

          const rate = item.pricePerKg ?? pricePerKg(listing);
          totalKg += item.quantity;
          totalValue += item.quantity * rate;
          contributions.push({
            farmerId: item.farmerId,
            produceId: listing.id,
            quantity: item.quantity,
            pricePerKg: Math.round(rate * 100) / 100,
            qualityGrade: item.qualityGrade ?? listing.qualityGrade,
          });
        }

        const grade = contributions[0]?.qualityGrade ?? 'A';
        const bulkListing = await tx.produceListing.create({
          data: {
            farmerId,
            fpoId: req.userId!,
            cropId: crop!.id,
            cropName: crop!.name,
            quantity: totalKg,
            availableQuantity: totalKg,
            unit: 'kg',
            expectedPrice: Math.round((totalValue / totalKg) * 100) / 100,
            minimumOrderQuantity: 1,
            qualityGrade: grade,
            status: 'ACTIVE',
            harvestDate: new Date().toISOString().slice(0, 10),
            location: 'FPO aggregation hub',
            description: `Aggregation batch ${batch.batchCode}`,
            images: '[]',
          },
        });

        const updatedBatch = await tx.traceabilityBatch.update({
          where: { id: batch.id },
          data: { quantity: totalKg, qualityGrade: grade },
        });

        return { batch: updatedBatch, listing: bulkListing, contributions };
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'AGGREGATION_FAILED';
      if (code === 'NOT_A_MEMBER') {
        return res.status(400).json(fail('One of the selected lots is not owned by a member farmer', 'NOT_A_MEMBER'));
      }
      if (code === 'LISTING_NOT_AVAILABLE') {
        return res.status(409).json(fail('A selected lot is no longer available for this crop', 'LISTING_NOT_AVAILABLE'));
      }
      if (code === 'INSUFFICIENT_STOCK') {
        return res.status(409).json(fail('One of the selected lots has less stock than requested', 'INSUFFICIENT_STOCK'));
      }
      throw err;
    }

    // Blockchain proof is best-effort: the stock movement is already committed,
    // so a ledger hiccup must not roll back a completed aggregation.
    for (const item of result.contributions) {
      await blockchainService
        .addEvent(
          result.batch.id,
          'AGGREGATED',
          `${item.quantity} kg added to batch ${result.batch.batchCode}`,
          'FPO aggregation hub',
          req.userId!,
          item
        )
        .catch(() => null);
    }

    res.status(201).json(
      ok(
        {
          batch: result.batch,
          cropName: crop.name,
          listing: result.listing,
          itemsAdded: result.contributions.length,
        },
        result.contributions.length
          ? `${result.contributions.length} member lot(s) pooled into ${result.batch.batchCode}`
          : 'Batch created'
      )
    );
  })
);

// POST /api/fpo/requirements/:id/quotes
//
// The FPO marketplace "Submit Quotation" button used to set a success flag in
// React state and close the modal. Nothing was sent to the server, so the buyer
// never received a bid and no database row existed. This endpoint creates a
// real ProcurementProposal + allocation, which the buyer's Supplier Bids screen
// can accept (reserving the listing) or decline.
fpoModuleRouter.post(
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

    const requirement = await prisma.requirement.findUnique({ where: { id: req.params.id } });
    if (!requirement) return res.status(404).json(fail('Requirement not found', 'NOT_FOUND'));
    if (!requirement.isOpen || !['OPEN', 'MATCHING', 'PROPOSALS_AVAILABLE'].includes(requirement.status)) {
      return res.status(409).json(fail(`Requirement is ${requirement.status}`, 'INVALID_STATE'));
    }

    // Stock can come from an FPO-owned listing or a member farmer's listing.
    // Either way the FPO is the supplier of record, and accepting the proposal
    // reserves the underlying lot.
    const ids = await memberIds(req.userId!);
    const listings = await prisma.produceListing.findMany({
      where: {
        cropName: { equals: requirement.cropName },
        status: 'ACTIVE',
        availableQuantity: { gt: 0 },
        // Own-tagged listings, plus UNtagged member-farmer listings. A listing
        // tagged to a DIFFERENT FPO must not be quotable here — accepting such
        // a quote produced orders invisible to the quoting FPO's scope.
        OR: [
          { fpoId: { in: await fpoScopeIds(req.userId!) } },
          { farmerId: { in: ids.length ? ids : ['__none__'] }, fpoId: null },
        ],
      },
      orderBy: { availableQuantity: 'desc' },
    });

    if (!listings.length) {
      return res.status(409).json(fail(`No active ${requirement.cropName} stock to quote`, 'NO_STOCK'));
    }

    const candidates = listings.map((l) => ({
      listing: l,
      availableKg: asKg(l),
      ratePerKg: pricePerKg(l),
    }));
    const chosen =
      (parsed.data.listingId
        ? candidates.find((c) => c.listing.id === parsed.data.listingId)
        : candidates.find((c) => c.availableKg >= parsed.data.quantityKg) ?? candidates[0]) ?? null;
    if (!chosen) return res.status(404).json(fail('Listing not found for this FPO', 'LISTING_NOT_FOUND'));

    const quantityKg = Math.min(parsed.data.quantityKg, chosen.availableKg);
    if (quantityKg <= 0) return res.status(409).json(fail('No stock available for this quote', 'NO_STOCK'));

    const fpoUser = await prisma.user.findUnique({
      where: { id: req.userId! },
      select: { name: true },
    });
    const supplierName = fpoUser?.name ?? 'FPO';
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
            supplierType: 'FPO',
            supplierId: req.userId!,
            supplierName,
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

    res.status(201).json(ok(proposal, `Quotation ${proposalCode} submitted to ${requirement.requirementCode}`));
  })
);

// GET /api/fpo/payments
fpoModuleRouter.get(
  '/payments',
  asyncHandler(async (req: AuthRequest, res) => {
    const ids = await memberIds(req.userId!);
    if (!ids.length) return res.json(ok({ payments: [], total: 0 }));

    const payments = await prisma.payment.findMany({
      where: { farmerId: { in: ids } },
      include: {
        farmer: { select: { farmerId: true, user: { select: { name: true } } } },
        order: { select: { orderNumber: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(
      ok({
        payments: payments.map((p) => ({
          id: p.id,
          orderNumber: p.order?.orderNumber ?? null,
          farmer: p.farmer?.user?.name ?? p.farmer?.farmerId ?? null,
          amount: p.amount,
          status: p.status,
          method: p.method,
          paidAt: p.paidAt,
          createdAt: p.createdAt,
        })),
        total: payments.length,
        received: payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0),
        pending: payments
          .filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING')
          .reduce((s, p) => s + p.amount, 0),
      })
    );
  })
);

// GET /api/fpo/settlements
fpoModuleRouter.get(
  '/settlements',
  asyncHandler(async (req: AuthRequest, res) => {
    const ids = await memberIds(req.userId!);
    if (!ids.length) return res.json(ok({ settlements: [], total: 0 }));

    const farmers = await prisma.farmerProfile.findMany({
      where: { id: { in: ids } },
      include: { user: { select: { name: true } } },
    });

    // Per-farmer payout position: realised order value vs what has been paid.
    const orders = await prisma.order.findMany({
      where: { farmerId: { in: ids } },
      select: { farmerId: true, status: true, totalAmount: true },
    });
    const payments = await prisma.payment.findMany({
      where: { farmerId: { in: ids } },
      select: { farmerId: true, status: true, amount: true },
    });

    const settlements = farmers.map((f) => {
      const earned = orders
        .filter((o) => o.farmerId === f.id && REALISED.includes(o.status))
        .reduce((s, o) => s + o.totalAmount, 0);
      const paid = payments
        .filter((p) => p.farmerId === f.id && p.status === 'PAID')
        .reduce((s, p) => s + p.amount, 0);
      return {
        farmerId: f.farmerId,
        name: f.user?.name ?? null,
        village: f.village,
        earned,
        paid,
        outstanding: Math.max(0, earned - paid),
      };
    });

    res.json(
      ok({
        settlements,
        total: settlements.length,
        totalOutstanding: settlements.reduce((s, r) => s + r.outstanding, 0),
      })
    );
  })
);

export default fpoModuleRouter;
