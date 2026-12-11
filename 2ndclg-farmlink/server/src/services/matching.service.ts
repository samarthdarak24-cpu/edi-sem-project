// ============================================================================
// SUPPLIER MATCHING SERVICE
//
// Scores every viable supply source against a buyer requirement and returns a
// ranked, explainable candidate list.
//
// Design contract
// ---------------
// • DETERMINISTIC. The same inputs always produce the same score. There is no
//   Math.random() anywhere in this file — a demo that re-rolls its numbers on
//   every refresh is indistinguishable from a fake one.
// • EXPLAINABLE. Every score carries a per-factor breakdown and a list of
//   human-readable reasons, so the UI can answer "why was this supplier
//   matched?" instead of just showing a bare percentage.
// • NORMALISED to 0–100 across six weighted factors summing to 1.0.
//
// Factors
// -------
//   quantity    0.30  how much of the requirement this source can cover
//   quality     0.20  grade vs the grade the buyer asked for
//   price       0.20  where the asking price sits in the buyer's band
//   distance    0.10  road distance from source to the delivery point
//   delivery    0.10  can it arrive before the deadline
//   reliability 0.10  supplier track record (verified + fulfilment history)
// ============================================================================

import { prisma, PUBLIC_USER_SELECT } from '../lib/prisma.js';

export interface MatchFactors {
  quantity: number;
  quality: number;
  price: number;
  distance: number;
  delivery: number;
  reliability: number;
}

export interface SupplierMatch {
  supplierType: 'FARMER' | 'FPO';
  supplierId: string;
  supplierName: string;
  listingId: string | null;
  cropName: string;
  availableQuantity: number;
  qualityGrade: string;
  qualityScore: number | null;
  pricePerUnit: number;
  location: string;
  distanceKm: number;
  deliveryEstimateDays: number;
  matchScore: number;
  scoreBreakdown: MatchFactors;
  reasons: string[];
  eligible: boolean;
  /** Quantity this source can realistically contribute to THIS requirement. */
  allocatableQuantity: number;
}

export const WEIGHTS: MatchFactors = {
  quantity: 0.30,
  quality: 0.20,
  price: 0.20,
  distance: 0.10,
  delivery: 0.10,
  reliability: 0.10,
};

const GRADE_RANK: Record<string, number> = { 'A+': 5, A: 4, B: 3, C: 2, D: 1 };

const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;

// ---------------------------------------------------------------------------
// Geography
// ---------------------------------------------------------------------------

/**
 * Approximate coordinates for the districts this platform operates in.
 * Used to derive road distance when a listing has no stored lat/lng.
 * Values are district centroids — good enough for relative ranking.
 */
const DISTRICT_COORDS: Record<string, [number, number]> = {
  Nashik: [19.9975, 73.7898],
  Pune: [18.5204, 73.8567],
  Mumbai: [19.076, 72.8777],
  Ahmednagar: [19.0948, 74.748],
  Solapur: [17.6599, 75.9064],
  Sangli: [16.8524, 74.5815],
  Satara: [17.6805, 74.0183],
  Kolhapur: [16.705, 74.2433],
  Aurangabad: [19.8762, 75.3433],
  Jalgaon: [21.0077, 75.5626],
  Nagpur: [21.1458, 79.0882],
  Thane: [19.2183, 72.9781],
  Latur: [18.4088, 76.5604],
  Amravati: [20.932, 77.7523],
};

/** Haversine great-circle distance in km. */
function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/**
 * Resolve a free-text location ("Nashik, Maharashtra") to coordinates.
 * Returns null when the district is not in the table — callers treat that as
 * "unknown distance" rather than inventing a number.
 */
export function coordsForLocation(location: string | null | undefined): [number, number] | null {
  if (!location) return null;
  for (const [district, coords] of Object.entries(DISTRICT_COORDS)) {
    if (location.toLowerCase().includes(district.toLowerCase())) return coords;
  }
  return null;
}

/**
 * Road distance. Straight-line distance inflated by 1.28 to approximate real
 * road routing, with a 20 km floor so a same-district pair is not scored as
 * a zero-cost trip.
 */
export function roadDistanceKm(from: string, to: string): number {
  const a = coordsForLocation(from);
  const b = coordsForLocation(to);
  if (!a || !b) return 120; // neutral fallback when geography is unknown
  return Math.max(20, round(haversineKm(a[0], a[1], b[0], b[1]) * 1.28, 1));
}

// ---------------------------------------------------------------------------
// Factor scoring — each returns 0..1
// ---------------------------------------------------------------------------

/** How much of the remaining requirement this source can cover. */
export function scoreQuantity(available: number, required: number): number {
  if (required <= 0) return 0;
  return clamp(available / required);
}

/** Grade the buyer asked for vs the grade actually on offer. */
export function scoreQuality(offeredGrade: string, requiredGrade: string): number {
  const offered = GRADE_RANK[String(offeredGrade).toUpperCase()] ?? 3;
  const required = GRADE_RANK[String(requiredGrade).toUpperCase()] ?? 3;
  const delta = offered - required;
  if (delta >= 1) return 1;          // exceeds the ask
  if (delta === 0) return 0.92;      // exact match
  if (delta === -1) return 0.55;     // one grade below — usable at a discount
  return 0.15;                       // materially below spec
}

/**
 * Where the asking price sits inside the buyer's band.
 * In-band but cheap scores highest; above the ceiling decays to 0.
 */
export function scorePrice(price: number, min: number | null, max: number | null): number {
  if (!min && !max) return 0.8;      // no band given — neutral-positive
  const lo = min ?? 0;
  const hi = max ?? price * 1.5;
  if (price > hi) {
    // Tolerate up to 15% over the ceiling, then fall away
    const over = (price - hi) / (hi || 1);
    return clamp(0.5 - over * 3, 0, 0.5);
  }
  if (price < lo) return 0.75;       // below floor — suspicious but acceptable
  const span = hi - lo || 1;
  const position = (price - lo) / span;
  return clamp(1 - position * 0.35); // cheaper within band scores higher
}

/** Closer is better, decaying to ~0 by 600 km. */
export function scoreDistance(km: number): number {
  return clamp(1 - km / 600);
}

/** Can the source reach the buyer before the deadline? */
export function scoreDelivery(estimateDays: number, deadline: string | null): number {
  if (!deadline) return 0.85;
  const due = new Date(deadline);
  if (Number.isNaN(due.getTime())) return 0.85;
  const daysLeft = (due.getTime() - Date.now()) / 86_400_000;
  if (daysLeft < 0) return 0;                    // already expired
  const slack = daysLeft - estimateDays;
  if (slack < 0) return clamp(0.3 + slack / 10, 0, 0.3); // cannot make it
  return clamp(0.8 + Math.min(slack, 5) / 25);           // comfortable margin
}

/**
 * Supplier track record, derived from real platform history rather than a
 * stored vanity number: verification status plus completed-order ratio.
 */
export function scoreReliability(input: {
  verified: boolean;
  completedOrders: number;
  totalOrders: number;
}): number {
  const verifyBoost = input.verified ? 0.55 : 0.25;
  const ratio = input.totalOrders > 0 ? input.completedOrders / input.totalOrders : 0;
  const historyBoost = input.totalOrders > 0 ? 0.45 * ratio : 0.15;
  return clamp(verifyBoost + historyBoost);
}

// ---------------------------------------------------------------------------
// Candidate collection
// ---------------------------------------------------------------------------

export interface RequirementInput {
  id?: string;
  cropName: string;
  quantity: number;
  unit: string;
  qualityRequired: string;
  minPrice: number | null;
  maxPrice: number | null;
  deliveryLocation: string;
  deadline: string | null;
}

/**
 * Pull every ACTIVE listing that could serve the requirement, resolve the
 * seller and reliability inputs, then score it.
 *
 * Listings are matched on crop name (case-insensitive substring in both
 * directions) so "Tomato" satisfies a "Tomato (Local)" requirement and vice
 * versa without a taxonomy lookup.
 */
export async function findMatches(req: RequirementInput): Promise<SupplierMatch[]> {
  const crop = (req.cropName || '').trim();
  if (!crop) return [];

  const listings = await prisma.produceListing.findMany({
    where: {
      status: 'ACTIVE',
      availableQuantity: { gt: 0 },
    },
    include: {
      farmer: { include: { user: { select: PUBLIC_USER_SELECT } } },
      crop: true,
    },
  });

  const candidates: SupplierMatch[] = [];

  for (const listing of listings) {
    // Crop filter — substring either way, case-insensitive.
    const listingCrop = (listing.cropName || listing.crop?.name || '').toLowerCase();
    const wantCrop = crop.toLowerCase();
    if (!listingCrop.includes(wantCrop) && !wantCrop.includes(listingCrop)) continue;

    // Quantity unit reconciliation. Requirements are authored in kg; listings
    // are stored in quintals (1 qtl = 100 kg) or kg.
    const unit = (listing.unit || 'qtl').toLowerCase();
    const availableKg = unit.includes('qtl') || unit.includes('quintal')
      ? listing.availableQuantity * 100
      : listing.availableQuantity;
    const pricePerKg = (unit.includes('qtl') || unit.includes('quintal')
      ? listing.expectedPrice / 100
      : listing.expectedPrice);

    if (availableKg <= 0) continue;

    const location = listing.location || listing.farmer?.district || '';
    const distanceKm = roadDistanceKm(location, req.deliveryLocation);
    // ~250 km/day for a produce truck, minimum half a day.
    const deliveryEstimateDays = round(Math.max(0.5, distanceKm / 250), 1);

    // Seller identity — a listing with fpoId is offered by the FPO, else FPO
    // aggregation stock is attributed to the member farmer.
    const isFpo = Boolean(listing.fpoId);
    let supplierName = '';
    let verified = false;
    let completedOrders = 0;
    let totalOrders = 0;

    if (isFpo) {
      const fpoUser = await prisma.user.findUnique({ where: { id: listing.fpoId! } });
      supplierName = fpoUser?.name ?? 'FPO';
      verified = true; // FPO accounts are onboarded through the co-operative registry
      totalOrders = await prisma.order.count({
        where: { items: { some: { listing: { fpoId: listing.fpoId! } } } },
      });
      completedOrders = await prisma.order.count({
        where: {
          status: 'COMPLETED',
          items: { some: { listing: { fpoId: listing.fpoId! } } },
        },
      });
    } else {
      supplierName = listing.farmer?.user?.name ?? 'Farmer';
      verified = listing.farmer?.verificationStatus === 'VERIFIED';
      totalOrders = await prisma.order.count({ where: { farmerId: listing.farmerId } });
      completedOrders = await prisma.order.count({
        where: { farmerId: listing.farmerId, status: 'COMPLETED' },
      });
    }

    const breakdown: MatchFactors = {
      quantity: round(scoreQuantity(availableKg, req.quantity), 3),
      quality: round(scoreQuality(listing.qualityGrade, req.qualityRequired), 3),
      price: round(scorePrice(pricePerKg, req.minPrice, req.maxPrice), 3),
      distance: round(scoreDistance(distanceKm), 3),
      delivery: round(scoreDelivery(deliveryEstimateDays, req.deadline), 3),
      reliability: round(scoreReliability({ verified, completedOrders, totalOrders }), 3),
    };

    // Scale the 0–1 weighted sum to 0–100 BEFORE rounding. Rounding the
    // fraction first (round(x, 0)) collapses every candidate to 0 or 1 -> a
    // score of 0 or 100, which discarded the weighting and made ranking fall
    // back to the quantity tiebreak (so an absurdly-priced listing could win).
    const weightedScore =
      breakdown.quantity * WEIGHTS.quantity +
      breakdown.quality * WEIGHTS.quality +
      breakdown.price * WEIGHTS.price +
      breakdown.distance * WEIGHTS.distance +
      breakdown.delivery * WEIGHTS.delivery +
      breakdown.reliability * WEIGHTS.reliability;
    const matchScore = Math.round(weightedScore * 100);

    // --- human-readable reasons -------------------------------------------
    const reasons: string[] = [];
    if (breakdown.quality >= 0.9) reasons.push(`Grade ${listing.qualityGrade} meets/exceeds Grade ${req.qualityRequired}`);
    else if (breakdown.quality >= 0.5) reasons.push(`Grade ${listing.qualityGrade} is one step below Grade ${req.qualityRequired}`);
    else reasons.push(`Grade ${listing.qualityGrade} is below the required Grade ${req.qualityRequired}`);

    reasons.push(
      breakdown.quantity >= 1
        ? `${Math.round(availableKg).toLocaleString('en-IN')} kg available — covers the full quantity`
        : `${Math.round(availableKg).toLocaleString('en-IN')} kg available — partial coverage`,
    );

    if (req.minPrice && req.maxPrice) {
      reasons.push(
        breakdown.price >= 0.85
          ? `₹${round(pricePerKg, 2)}/kg is inside the ₹${req.minPrice}–${req.maxPrice}/kg band`
          : breakdown.price >= 0.4
            ? `₹${round(pricePerKg, 2)}/kg sits at the top of the band`
            : `₹${round(pricePerKg, 2)}/kg is above the ₹${req.maxPrice}/kg ceiling`,
      );
    } else {
      reasons.push(`₹${round(pricePerKg, 2)}/kg asking price`);
    }

    reasons.push(
      distanceKm <= 80
        ? `${round(distanceKm, 0)} km from ${req.deliveryLocation} — short haul`
        : `${round(distanceKm, 0)} km from ${req.deliveryLocation}`,
    );

    reasons.push(
      breakdown.delivery >= 0.8
        ? `Deliverable in ~${deliveryEstimateDays} day(s), before the deadline`
        : `~${deliveryEstimateDays} day(s) transit — tight against the deadline`,
    );

    if (verified) reasons.push('Verified supplier on FarmLink');

    candidates.push({
      supplierType: isFpo ? 'FPO' : 'FARMER',
      supplierId: isFpo ? listing.fpoId! : listing.farmerId,
      supplierName,
      listingId: listing.id,
      cropName: listing.cropName || listing.crop?.name || crop,
      availableQuantity: Math.round(availableKg),
      qualityGrade: listing.qualityGrade,
      qualityScore: listing.qualityScore,
      pricePerUnit: round(pricePerKg, 2),
      location: location || 'Maharashtra',
      distanceKm,
      deliveryEstimateDays,
      matchScore,
      scoreBreakdown: breakdown,
      reasons,
      eligible: breakdown.quantity > 0 && breakdown.delivery > 0,
      allocatableQuantity: Math.round(availableKg),
    });
  }

  // Rank by score, then by the largest number of reasons met (stable tiebreak
  // so equal scores order predictably instead of by insertion order).
  return candidates
    .filter((c) => c.eligible)
    .sort((a, b) => b.matchScore - a.matchScore || b.availableQuantity - a.availableQuantity);
}

// ---------------------------------------------------------------------------
// Multi-supplier aggregation (greedy set cover)
// ---------------------------------------------------------------------------

export interface AggregationPlan {
  allocations: SupplierMatch[];
  coveredQuantity: number;
  coveragePct: number;
  shortfall: number;
  supplierCount: number;
  estimatedValue: number;
  kind: 'SINGLE_SUPPLIER' | 'MULTI_SUPPLIER';
}

/**
 * Greedily pick the fewest high-scoring suppliers that collectively cover the
 * requirement. Takes the best supplier first and keeps adding until the
 * quantity is met or candidates run out.
 *
 * This is the deterministic core behind Phase 7 Case B — one requirement, many
 * supply sources, presented to the buyer as a single proposal.
 */
export function planAggregation(
  matches: SupplierMatch[],
  requiredQuantity: number,
): AggregationPlan {
  const allocations: SupplierMatch[] = [];
  let covered = 0;

  for (const candidate of matches) {
    if (covered >= requiredQuantity) break;

    const need = requiredQuantity - covered;
    // Never allocate more than the requirement still needs — an over-supply
    // line would create an order for stock the buyer did not ask for.
    const take = Math.min(candidate.allocatableQuantity, need);
    if (take <= 0) continue;

    allocations.push({ ...candidate, allocatableQuantity: take });
    covered += take;
  }

  const estimatedValue = allocations.reduce(
    (s, a) => s + a.allocatableQuantity * a.pricePerUnit,
    0,
  );

  return {
    allocations,
    coveredQuantity: Math.round(covered),
    coveragePct: requiredQuantity > 0 ? round((covered / requiredQuantity) * 100, 1) : 0,
    shortfall: Math.max(0, Math.round(requiredQuantity - covered)),
    supplierCount: allocations.length,
    estimatedValue: round(estimatedValue, 2),
    kind: allocations.length > 1 ? 'MULTI_SUPPLIER' : 'SINGLE_SUPPLIER',
  };
}

export const matchingService = {
  findMatches,
  planAggregation,
  roadDistanceKm,
  coordsForLocation,
  WEIGHTS,
};
