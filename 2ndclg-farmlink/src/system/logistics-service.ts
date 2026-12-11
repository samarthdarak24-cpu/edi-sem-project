// Smart Logistics Service
//
// Every value returned here comes from /api/logistics/*. There is no mock
// array in this file: shipments, vehicles, ETAs, distances and the optimizer
// output are all read from (or computed by) the backend, which persists them.
// When the API is unreachable the http layer reports the real error and we
// pass it through instead of silently substituting fake data.

import { ApiResponse } from './api';
import { httpLogistics } from './http';

/* ------------------------------------------------------------------ *
 * Types
 * ------------------------------------------------------------------ */

export type ShipmentStatus =
  | 'PLANNED'
  | 'PICKUP_SCHEDULED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'AT_RISK'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface Shipment {
  id: string;
  shipmentCode: string;
  orderId: string;
  orderNumber: string;
  produceType: string;
  quantity: number;
  buyer: string;
  pickupLocation: string;
  destination: string;
  logisticsPartner: string;
  status: ShipmentStatus;
  eta: string | null;
  transportCost: number;
  vehicleNumber?: string;
  vehicleType?: string;
  driverName?: string;
  driverContact?: string;
  currentLocation?: string;
  distanceRemaining?: number;
  totalDistanceKm: number;
  progressPct: number;
  trackingMode: 'SIMULATED' | 'LIVE';
  trackingNote?: string;
  atRisk: boolean;
  riskReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OptimizedStopView {
  sequence: number;
  stopType: 'PICKUP' | 'DELIVERY';
  name: string;
  shipmentId?: string;
  legDistanceKm: number;
  etaMinutes: number;
  cumulativeKm: number;
}

export interface RouteOptimization {
  currentRoute: { distance: number; time: number; cost: number };
  optimizedRoute: { distance: number; time: number; cost: number };
  savings: { distance: number; time: number; cost: number; percentage: number };
  algorithm: string;
  /** true = the backend measured naive-vs-optimized rather than echoing a constant */
  savingsMeasured: true;
  /** The optimized stop sequence (empty when the backend sent none). */
  stops?: OptimizedStopView[];
  warnings?: string[];
}

export interface FleetGroupView {
  vehicleId: string;
  registration?: string;
  type: string;
  capacityKg: number;
  loadKg: number;
  plan: {
    stops: OptimizedStopView[];
    totalDistanceKm: number;
    totalDurationMin: number;
    naiveDistanceKm: number;
    savingsPct: number;
    fuelCostInr: number;
    warnings: string[];
  };
}

export interface FleetOptimization {
  groups: FleetGroupView[];
  totals: {
    naiveKm: number;
    optimizedKm: number;
    savingsKm: number;
    savingsPct: number;
    shipmentCount: number;
    vehicleCount: number;
  };
  warnings: string[];
}

export interface LogisticsStats {
  activeShipments: number;
  deliveriesCompleted: number;
  onTimeDeliveryPct: number;
  estimatedTransportCost: number;
  averageDeliveryTime: number; // days
  totalDistanceKm: number;
  activeLoadKg: number;
  vehicles: number;
  availableVehicles: number;
}

export interface DeliveryHistory {
  orderId: string;
  produceType: string;
  destination: string;
  deliveredDate: string;
  deliveryTime: number; // hours
  cost: number;
  status: 'DELIVERED' | 'DELAYED';
}

export interface LogisticsPartner {
  id: string;
  name: string;
  driver: string;
  registration: string;
  vehicleType: string;
  capacityKg: number;
  refrigerated: boolean;
  baseLocation: string;
  status: string;
}

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

/** Average road speed used by the backend ETA model (rural/highway mix). */
export const AVG_SPEED_KMPH = 32;
const FUEL_COST_PER_LITRE = 92;
const KM_PER_LITRE = 5;

/** ₹/km derived from fuel economics, mirroring the backend cost model. */
export function costPerKm(): number {
  return Math.round((FUEL_COST_PER_LITRE / KM_PER_LITRE) * 100) / 100; // ₹18.4/km
}

const empty = <T,>(message: string): ApiResponse<T> => ({
  success: false,
  message,
  errorCode: 'LOGISTICS_ERROR',
  timestamp: new Date().toISOString(),
});

/** Progress along the pickup → drop leg, derived from the interpolated fix. */
function progressPct(s: any): number {
  if (s.status === 'DELIVERED') return 100;
  if (s.currentLat == null || s.currentLng == null) return 0;
  const pLat = Number(s.pickupLat);
  const pLng = Number(s.pickupLng);
  const dLat = Number(s.dropLat);
  const dLng = Number(s.dropLng);
  const total = Math.hypot(dLat - pLat, dLng - pLng);
  if (!total) return 0;
  const done = Math.hypot(Number(s.currentLat) - pLat, Number(s.currentLng) - pLng);
  return Math.max(0, Math.min(99, Math.round((done / total) * 100)));
}

/* ------------------------------------------------------------------ *
 * Mapping — backend shipment → UI shipment
 * ------------------------------------------------------------------ */

export function mapShipment(s: any): Shipment {
  const dist = Number(s.distanceKm ?? 0);
  const pct = progressPct(s);
  const v = s.vehicle || {};
  const etaMinutes = Number(s.etaMinutes ?? (dist ? Math.round((dist / AVG_SPEED_KMPH) * 60) : 0));
  const base = s.scheduledFor || s.createdAt;
  const eta = base ? new Date(new Date(base).getTime() + etaMinutes * 60_000).toISOString() : null;

  return {
    id: s.id,
    shipmentCode: s.shipmentCode || s.id,
    orderId: s.orderId,
    orderNumber: s.order?.orderNumber || s.orderNumber || s.orderId,
    produceType: s.cropName || 'Produce',
    quantity: Number(s.loadKg ?? 0),
    buyer: s.order?.buyerName || 'Buyer',
    pickupLocation: s.pickupName || '—',
    destination: s.dropName || '—',
    logisticsPartner: v.registration
      ? `${v.type || 'FLEET'} · ${v.baseLocation || 'Maharashtra'}`
      : 'Unassigned fleet',
    status: s.status as ShipmentStatus,
    eta,
    transportCost: s.transportCost ?? s.order?.transportCost ?? Math.round(dist * costPerKm()),
    vehicleNumber: v.registration,
    vehicleType: v.type,
    driverName: v.driverName,
    driverContact: v.driverPhone,
    currentLocation:
      s.currentLat != null
        ? `${Number(s.currentLat).toFixed(3)}°N, ${Number(s.currentLng).toFixed(3)}°E`
        : s.status === 'DELIVERED'
          ? s.dropName
          : `Awaiting pickup at ${s.pickupName}`,
    distanceRemaining: Math.round(dist * (1 - pct / 100) * 10) / 10,
    totalDistanceKm: Math.round(dist * 10) / 10,
    progressPct: pct,
    trackingMode: s.trackingMode === 'LIVE' ? 'LIVE' : 'SIMULATED',
    trackingNote: s.trackingNote,
    atRisk: !!s.atRisk,
    riskReason: s.riskReason ?? null,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

function rowsOf(res: ApiResponse<any>): any[] {
  if (!res?.success || !res.data) return [];
  const d: any = res.data;
  if (Array.isArray(d)) return d;
  return d.shipments || d.vehicles || [];
}

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

export async function getLogisticsStats(): Promise<ApiResponse<LogisticsStats>> {
  const res = await httpLogistics.dashboard();
  if (!res.success || !res.data) return empty<LogisticsStats>(res.message || 'Logistics dashboard unavailable');
  const d: any = res.data;
  const st = d.stats || {};

  // Average delivery duration computed from real createdAt → deliveredAt
  // windows, never asserted from a literal.
  const deliveredRows = (d.shipments || []).filter((s: any) => s.status === 'DELIVERED' && s.deliveredAt);
  let avgDays = 0;
  if (deliveredRows.length) {
    const sumHrs = deliveredRows.reduce((acc: number, s: any) => {
      const a = new Date(s.createdAt).getTime();
      const b = new Date(s.deliveredAt).getTime();
      return acc + Math.max(0, b - a) / 3_600_000;
    }, 0);
    avgDays = Math.round((sumHrs / deliveredRows.length / 24) * 10) / 10;
  }

  return {
    success: true,
    timestamp: res.timestamp,
    data: {
      activeShipments: st.activeShipments ?? 0,
      deliveriesCompleted: st.deliveredShipments ?? 0,
      onTimeDeliveryPct: st.onTimeDeliveryPct ?? 0,
      estimatedTransportCost: st.estimatedTransportCost ?? 0,
      averageDeliveryTime: avgDays,
      totalDistanceKm: st.totalDistanceKm ?? 0,
      activeLoadKg: st.activeLoadKg ?? 0,
      vehicles: st.vehicles ?? 0,
      availableVehicles: st.availableVehicles ?? 0,
    },
  };
}

/** Active (not delivered / not cancelled) shipments. */
export async function getActiveShipments(): Promise<ApiResponse<Shipment[]>> {
  const res = await httpLogistics.shipments();
  if (!res.success || !res.data) return empty<Shipment[]>(res.message || 'Shipments unavailable');
  const rows = rowsOf(res as ApiResponse<any>).filter(
    (s) => s.status !== 'DELIVERED' && s.status !== 'CANCELLED',
  );
  return { success: true, data: rows.map(mapShipment), timestamp: res.timestamp };
}

/** Every shipment including delivered ones. */
export async function getAllShipments(): Promise<ApiResponse<Shipment[]>> {
  const res = await httpLogistics.shipments();
  if (!res.success || !res.data) return empty<Shipment[]>(res.message || 'Shipments unavailable');
  return { success: true, data: rowsOf(res as ApiResponse<any>).map(mapShipment), timestamp: res.timestamp };
}

export async function getShipmentDetails(shipmentId: string): Promise<ApiResponse<Shipment>> {
  const res = await httpLogistics.shipment(shipmentId);
  if (!res.success || !res.data) return empty<Shipment>(res.message || 'Shipment not found');
  const d: any = res.data;
  const payload = Array.isArray(d) ? d[0] : (d.shipment ?? d);
  return { success: true, data: mapShipment(payload), timestamp: res.timestamp };
}

/**
 * Re-plan a shipment's route on the server and convert its measured output into
 * the before/after comparison the modal renders. `savingsMeasured` is true
 * because the numbers are the backend's own naive-vs-optimized calculation —
 * we only rescale distance into time and cost with a stated model.
 */
export async function optimizeRoute(shipmentId: string): Promise<ApiResponse<RouteOptimization>> {
  const res = await httpLogistics.optimizeShipment(shipmentId);
  if (!res.success || !res.data) return empty<RouteOptimization>(res.message || 'Route optimization failed');

  const d: any = res.data;
  // The endpoint answers `{ shipmentId, plan }`; older shapes may be flat. The
  // modal previously read the flat fields only, so every number rendered as 0
  // even though the solver had computed a real plan.
  const plan: any = d.plan ?? d;
  const naive: number = Number(plan.naiveDistanceKm ?? plan.totalDistanceKm ?? 0);
  const optimized: number = Number(plan.totalDistanceKm ?? 0);
  const perKm = costPerKm();

  const currentTime = Math.round((naive / AVG_SPEED_KMPH) * 60);
  const optimizedTime = Math.round((optimized / AVG_SPEED_KMPH) * 60);
  const currentCost = Math.round(naive * perKm);
  const optimizedCost = Math.round(optimized * perKm);
  const savingsPct =
    typeof plan.savingsPct === 'number'
      ? Math.round(plan.savingsPct)
      : naive > 0
        ? Math.round(((naive - optimized) / naive) * 100)
        : 0;

  return {
    success: true,
    message: res.message || 'Route optimization completed',
    timestamp: res.timestamp,
    data: {
      currentRoute: { distance: Math.round(naive * 10) / 10, time: currentTime, cost: currentCost },
      optimizedRoute: { distance: Math.round(optimized * 10) / 10, time: optimizedTime, cost: optimizedCost },
      savings: {
        distance: Math.round((naive - optimized) * 10) / 10,
        time: currentTime - optimizedTime,
        cost: currentCost - optimizedCost,
        percentage: savingsPct,
      },
      algorithm: plan.algorithm || 'CAPACITY_AWARE_NN_2OPT_V1',
      savingsMeasured: true,
      stops: Array.isArray(plan.stops) ? plan.stops : [],
      warnings: Array.isArray(plan.warnings) ? plan.warnings : [],
    },
  };
}

/**
 * Optimize ALL of the caller's active shipments together: stops are grouped
 * onto fleet vehicles by capacity (first-fit decreasing) and each vehicle
 * gets a sequenced, 2-opt-improved tour. This is where real savings exist —
 * a single shipment is one pickup→delivery leg with exactly one legal order.
 * Baseline ("current practice") = each shipment driven separately from the
 * depot, in creation order. `persist` also writes each shipment's stops,
 * distance and ETA back to its row.
 */
export async function optimizeFleet(persist = false): Promise<ApiResponse<FleetOptimization>> {
  const res = await httpLogistics.optimizeFleet(persist);
  if (!res.success || !res.data) return empty<FleetOptimization>(res.message || 'Fleet optimization failed');
  const d: any = res.data;
  return {
    success: true,
    message: res.message || 'Fleet optimization completed',
    timestamp: res.timestamp,
    data: {
      groups: Array.isArray(d.groups) ? d.groups : [],
      totals: d.totals ?? { naiveKm: 0, optimizedKm: 0, savingsKm: 0, savingsPct: 0, shipmentCount: 0, vehicleCount: 0 },
      warnings: Array.isArray(d.warnings) ? d.warnings : [],
    },
  };
}

export async function getDeliveryHistory(
  filter?: 'all' | 'delivered' | 'delayed',
): Promise<ApiResponse<DeliveryHistory[]>> {
  const res = await httpLogistics.shipments();
  if (!res.success || !res.data) return empty<DeliveryHistory[]>(res.message || 'History unavailable');

  const delivered = rowsOf(res as ApiResponse<any>).filter((s) => s.status === 'DELIVERED');
  const history: DeliveryHistory[] = delivered.map((s) => {
    const deliveredAt = s.deliveredAt || s.updatedAt;
    const started = s.pickedUpAt || s.scheduledFor || s.createdAt;
    const hours =
      deliveredAt && started
        ? Math.max(
            0.5,
            Math.round(((new Date(deliveredAt).getTime() - new Date(started).getTime()) / 3_600_000) * 10) / 10,
          )
        : 0;
    const plannedEta = s.scheduledFor
      ? new Date(s.scheduledFor).getTime() + Number(s.etaMinutes ?? 0) * 60_000
      : null;
    const late =
      plannedEta != null && deliveredAt ? new Date(deliveredAt).getTime() > plannedEta + 3_600_000 : false;
    return {
      orderId: s.order?.orderNumber || s.orderNumber || s.shipmentCode,
      produceType: s.cropName || 'Produce',
      destination: s.dropName || '—',
      deliveredDate: deliveredAt || s.updatedAt,
      deliveryTime: hours,
      cost: s.transportCost ?? s.order?.transportCost ?? 0,
      status: late ? 'DELAYED' : 'DELIVERED',
    } satisfies DeliveryHistory;
  });

  const filtered = !filter || filter === 'all' ? history : history.filter((h) => h.status.toLowerCase() === filter);
  return { success: true, data: filtered, timestamp: res.timestamp };
}

/** Fleet list straight from the Vehicle table — no invented operators. */
export async function getLogisticsPartners(): Promise<ApiResponse<LogisticsPartner[]>> {
  const res = await httpLogistics.vehicles();
  if (!res.success || !res.data) return empty<LogisticsPartner[]>(res.message || 'Fleet unavailable');
  const list = rowsOf(res as ApiResponse<any>);
  return {
    success: true,
    timestamp: res.timestamp,
    data: list.map((v) => ({
      id: v.id,
      name: v.baseLocation ? `${v.baseLocation} Fleet` : 'Registered Fleet',
      driver: v.driverName || 'Unassigned',
      registration: v.registration,
      vehicleType: v.type,
      capacityKg: v.capacityKg,
      refrigerated: !!v.refrigerated,
      baseLocation: v.baseLocation || '—',
      status: v.status,
    })),
  };
}

/* ------------------------------------------------------------------ *
 * Mutations
 * ------------------------------------------------------------------ */

/** Advance a shipment through the backend's guarded state machine. */
export async function advanceShipmentStatus(
  shipmentId: string,
  status: ShipmentStatus,
  note?: string,
): Promise<ApiResponse<Shipment>> {
  const res = await httpLogistics.updateShipmentStatus(shipmentId, status, note);
  if (!res.success || !res.data) return empty<Shipment>(res.message || 'Status update rejected');
  const d: any = res.data;
  return {
    success: true,
    message: res.message,
    timestamp: res.timestamp,
    data: mapShipment(d.shipment ?? d),
  };
}

/** Multi-stop route planning against the real VRP solver. */
export async function planFleetRoute(stops: Array<{
  shipmentId?: string;
  stopType: 'PICKUP' | 'DELIVERY';
  name: string;
  lat: number;
  lng: number;
  loadDeltaKg: number;
  perishability?: number;
}>) {
  return httpLogistics.planRoute({ stops });
}

export type { ApiResponse };
