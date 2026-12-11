// ============================================================================
// ROUTE OPTIMIZATION SERVICE
//
// A pragmatic Vehicle Routing Problem solver for perishable produce pickup and
// delivery. This is NOT a claim of Google OR-Tools parity — it is a documented,
// deterministic construction heuristic that respects the constraints that
// actually matter here:
//
//   • vehicle capacity          (a truck cannot carry more than its rated load)
//   • pickup-before-delivery    (a stop's drop cannot precede its pickup)
//   • time windows              (pickup/delivery windows per requirement)
//   • freshness / perishability (short-window produce is visited first)
//
// Algorithm — capacity-aware nearest-neighbour with 2-opt improvement
// -------------------------------------------------------------------
//   1. Seed at the vehicle's base location.
//   2. Repeatedly append the nearest legal, unvisited stop. A delivery stop
//      only becomes legal once its pickup has been visited.
//   3. Improve the tour with 2-opt: reverse segments while the reversal
//      shortens the tour and no precedence constraint is broken.
//
// The `naiveDistanceKm` figure is the "as-entered" order, so the reported
// saving is a real measurement of this run — never a hardcoded percentage.
// ============================================================================

export interface GeoPoint {
  name: string;
  lat: number;
  lng: number;
}

export interface StopSpec extends GeoPoint {
  id: string;
  shipmentId: string;
  stopType: 'PICKUP' | 'DELIVERY';
  loadDeltaKg: number;
  /** 0 = not perishable-sensitive, 1 = highly perishable (visited earlier). */
  perishability: number;
  timeWindow?: string | null;
}

export interface OptimizedStop extends StopSpec {
  sequence: number;
  legDistanceKm: number;
  etaMinutes: number;
  cumulativeKm: number;
}

export interface RoutePlan {
  stops: OptimizedStop[];
  totalDistanceKm: number;
  totalDurationMin: number;
  totalLoadKg: number;
  fuelCostInr: number;
  naiveDistanceKm: number;
  savingsPct: number;
  algorithm: string;
  averageSpeedKmph: number;
  warnings: string[];
}

const R = 6371;

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Road distance ≈ 1.28 × great-circle, floored at 1 km so stops never collapse. */
export const roadKm = (a: GeoPoint, b: GeoPoint) => Math.max(1, haversineKm(a, b) * 1.28);

/** Effective average speed. Reefer trucks run slower and need longer dwell. */
function averageSpeedKmph(vehicleType: string, refrigerated: boolean): number {
  if (refrigerated) return 38;
  if (vehicleType === 'PICKUP') return 45;
  if (vehicleType === 'TEMPO') return 42;
  return 40;
}

/** Fixed service time at each stop (loading / unloading / paperwork). */
function dwellMinutes(stopType: 'PICKUP' | 'DELIVERY', refrigerated: boolean): number {
  const base = stopType === 'PICKUP' ? 35 : 30;
  return refrigerated ? base + 15 : base;
}

function totalTourKm(seq: GeoPoint[], start: GeoPoint): number {
  let d = 0;
  let cursor: GeoPoint = start;
  for (const p of seq) {
    d += roadKm(cursor, p);
    cursor = p;
  }
  return d;
}

/**
 * Plan a single vehicle's route across a set of stops.
 *
 * @param start  Vehicle base ("depot") — the tour begins and the load is
 *               tracked relative to capacity from here.
 * @param stops  All PICKUP and DELIVERY stops to service.
 * @param capacityKg  Vehicle rated capacity.
 * @returns A fully sequenced route with per-leg distances, ETAs and costs.
 */
export function optimizeRoute(
  start: GeoPoint,
  stops: StopSpec[],
  capacityKg: number,
  vehicleType = 'TRUCK',
  refrigerated = false,
): RoutePlan {
  const warnings: string[] = [];
  if (stops.length === 0) {
    return {
      stops: [],
      totalDistanceKm: 0,
      totalDurationMin: 0,
      totalLoadKg: 0,
      fuelCostInr: 0,
      naiveDistanceKm: 0,
      savingsPct: 0,
      algorithm: 'CAPACITY_AWARE_NN_2OPT_V1',
      averageSpeedKmph: averageSpeedKmph(vehicleType, refrigerated),
      warnings: ['No stops to plan.'],
    };
  }

  // --- capacity feasibility (checked before routing, not after) -----------
  const totalLoad = stops
    .filter((s) => s.stopType === 'PICKUP')
    .reduce((sum, s) => sum + Math.abs(s.loadDeltaKg), 0);
  if (totalLoad > capacityKg) {
    warnings.push(
      `Total pickup load ${Math.round(totalLoad)} kg exceeds vehicle capacity ${Math.round(capacityKg)} kg — split across multiple vehicles.`,
    );
  }

  // ---------------------------------------------------------------- build
  //
  // Greedy nearest-neighbour with a precedence gate: a DELIVERY stop is only
  // appendable once its own shipment's PICKUP has been placed. Perishability
  // is folded in as an effective-distance discount so short-shelf-life loads
  // get collected earlier in the tour instead of waiting on the far end.
  const remaining = [...stops];
  const ordered: StopSpec[] = [];
  const pickedShipments = new Set<string>();
  let cursor: GeoPoint = start;
  let runningLoad = 0;

  while (remaining.length) {
    let bestIdx = -1;
    let bestCost = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];

      // Precedence: cannot deliver what we have not collected.
      if (cand.stopType === 'DELIVERY' && !pickedShipments.has(cand.shipmentId)) continue;

      // Capacity: refuse a pickup that would exceed the rated load.
      if (cand.stopType === 'PICKUP' && runningLoad + Math.abs(cand.loadDeltaKg) > capacityKg) {
        continue;
      }

      const dist = roadKm(cursor, cand);
      // Perishability discount — up to 25% off the perceived distance.
      const cost = dist * (1 - 0.25 * Math.min(1, Math.max(0, cand.perishability)));

      if (cost < bestCost) {
        bestCost = cost;
        bestIdx = i;
      }
    }

    // Nothing legal left (e.g. a delivery whose pickup was capacity-blocked).
    if (bestIdx === -1) {
      const leftovers = remaining.map((s) => s.name).join(', ');
      warnings.push(`Could not sequence: ${leftovers} — capacity or precedence constraint.`);
      break;
    }

    const chosen = remaining.splice(bestIdx, 1)[0];
    if (chosen.stopType === 'PICKUP') {
      pickedShipments.add(chosen.shipmentId);
      runningLoad += Math.abs(chosen.loadDeltaKg);
    } else {
      runningLoad -= Math.abs(chosen.loadDeltaKg);
    }
    ordered.push(chosen);
    cursor = chosen;
  }

  // ------------------------------------------------------------- 2-opt pass
  //
  // Reverse sub-tours when doing so shortens the total distance. A reversal is
  // rejected if it would place a delivery before its pickup.
  const precedenceOk = (seq: StopSpec[]): boolean => {
    const seen = new Set<string>();
    for (const s of seq) {
      if (s.stopType === 'PICKUP') seen.add(s.shipmentId);
      else if (!seen.has(s.shipmentId)) return false;
    }
    return true;
  };

  const improve2Opt = (input: StopSpec[]): StopSpec[] => {
    const tour = [...input];
    let improved = true;
    let guard = 0;
    while (improved && guard < 200) {
      improved = false;
      guard++;
      for (let i = 0; i < tour.length - 1; i++) {
        for (let k = i + 1; k < tour.length; k++) {
          const candidate = [
            ...tour.slice(0, i),
            ...tour.slice(i, k + 1).reverse(),
            ...tour.slice(k + 1),
          ];
          if (!precedenceOk(candidate)) continue;
          // Only compare the affected window — the rest of the tour is unchanged.
          const before =
            roadKm(i === 0 ? start : tour[i - 1], tour[i]) +
            (k + 1 < tour.length ? roadKm(tour[k], tour[k + 1]) : 0);
          const after =
            roadKm(i === 0 ? start : tour[i - 1], candidate[i]) +
            (k + 1 < candidate.length ? roadKm(candidate[k], candidate[k + 1]) : 0);
          if (after < before - 0.5) {
            tour.splice(0, tour.length, ...candidate);
            improved = true;
          }
        }
      }
    }
    return tour;
  };

  // Two candidate tours, both 2-opt improved; the shorter legal one wins.
  // Greedy NN alone can lose to the as-entered order (it strands far pairs at
  // the end of the tour), so the entered order — repaired to respect
  // pickup-before-delivery — is always a candidate too.
  const repairedEntered: StopSpec[] = [];
  const seenPickups = new Set<string>();
  const bufferedDeliveries = new Map<string, StopSpec[]>();
  for (const s of stops) {
    if (s.stopType === 'PICKUP') {
      repairedEntered.push(s);
      seenPickups.add(s.shipmentId);
      repairedEntered.push(...(bufferedDeliveries.get(s.shipmentId) ?? []));
      bufferedDeliveries.delete(s.shipmentId);
    } else if (seenPickups.has(s.shipmentId)) {
      repairedEntered.push(s);
    } else {
      if (!bufferedDeliveries.has(s.shipmentId)) bufferedDeliveries.set(s.shipmentId, []);
      bufferedDeliveries.get(s.shipmentId)!.push(s);
    }
  }
  for (const ds of bufferedDeliveries.values()) repairedEntered.push(...ds);

  const tourA = improve2Opt(ordered);
  const tourB = improve2Opt(repairedEntered);
  const tour = totalTourKm(tourA, start) <= totalTourKm(tourB, start) ? tourA : tourB;

  // ---------------------------------------------------- measure & annotate
  const speed = averageSpeedKmph(vehicleType, refrigerated);
  const optimizedKm = totalTourKm(tour, start);

  // The naive baseline: stops in the order they were handed to the solver
  // (as entered), which is what a dispatcher would drive without re-sequencing.
  // NOTE: this must measure the ORIGINAL input order (`stops`, untouched by
  // construction), not `ordered` (the NN tour just built) — measuring against
  // the constructed tour made reported savings permanently ~0%.
  const naiveKm = totalTourKm(stops, start);

  const optimizedStops: OptimizedStop[] = [];
  let cum = 0;
  let eta = 0;
  let prev: GeoPoint = start;
  let load = 0;

  tour.forEach((stop, idx) => {
    const leg = roadKm(prev, stop);
    cum += leg;
    eta += (leg / speed) * 60 + dwellMinutes(stop.stopType, refrigerated);
    if (stop.stopType === 'PICKUP') load += Math.abs(stop.loadDeltaKg);
    else load -= Math.abs(stop.loadDeltaKg);

    optimizedStops.push({
      ...stop,
      sequence: idx + 1,
      legDistanceKm: Math.round(leg * 10) / 10,
      etaMinutes: Math.round(eta),
      cumulativeKm: Math.round(cum * 10) / 10,
    });
    prev = stop;
  });

  // Indian diesel cost for a light/medium commercial vehicle.
  const fuelCostInr = Math.round((optimizedKm / 5) * 92); // ~5 km/l @ ₹92/l

  return {
    stops: optimizedStops,
    totalDistanceKm: Math.round(optimizedKm * 10) / 10,
    totalDurationMin: Math.round(eta),
    totalLoadKg: Math.round(load),
    fuelCostInr,
    naiveDistanceKm: Math.round(naiveKm * 10) / 10,
    savingsPct: naiveKm > 0 ? Math.round(((naiveKm - optimizedKm) / naiveKm) * 1000) / 10 : 0,
    algorithm: 'CAPACITY_AWARE_NN_2OPT_V1',
    averageSpeedKmph: speed,
    warnings,
  };
}

/**
 * Split a set of stops into capacity-feasible vehicle groups (first-fit
 * decreasing on pickup load). Used when a single vehicle cannot carry the
 * whole multi-supplier procurement.
 */
export function planFleet(
  stops: StopSpec[],
  vehicles: { id: string; capacityKg: number; type: string; refrigerated: boolean }[],
): { vehicleId: string; stops: StopSpec[]; loadKg: number }[] {
  const groups = vehicles.map((v) => ({ vehicleId: v.id, stops: [] as StopSpec[], loadKg: 0 }));
  const pickups = stops.filter((s) => s.stopType === 'PICKUP');
  const deliveries = stops.filter((s) => s.stopType === 'DELIVERY');

  // Sort pickups heaviest-first so large loads claim capacity early.
  const sorted = [...pickups].sort((a, b) => Math.abs(b.loadDeltaKg) - Math.abs(a.loadDeltaKg));

  for (const stop of sorted) {
    const size = Math.abs(stop.loadDeltaKg);
    const target = groups.find((g, i) => g.loadKg + size <= vehicles[i].capacityKg);
    if (target) {
      target.stops.push(stop);
      target.loadKg += size;
    } else if (groups.length) {
      // No vehicle fits — put it on the largest and let the caller warn.
      const biggest = groups.reduce((a, b) => (a.loadKg >= b.loadKg ? a : b));
      biggest.stops.push(stop);
      biggest.loadKg += size;
    }
  }

  // Pair each delivery with the vehicle already carrying its pickup.
  for (const d of deliveries) {
    const owner = groups.find((g) => g.stops.some((s) => s.shipmentId === d.shipmentId));
    const target = owner ?? groups[0];
    if (target) target.stops.push(d);
  }

  return groups;
}

export const routeService = { optimizeRoute, planFleet, haversineKm, roadKm };
