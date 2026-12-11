import React, { useState, useEffect, useMemo } from 'react';
import { Truck, Package, Clock, TrendingDown, MapPin, Navigation, Phone, Star, ChevronRight, Loader2, AlertCircle, CheckCircle2, Route, Radio, Info } from 'lucide-react';
import { useToast, Modal } from '../components/dashboard/ui';
import { CheckAllBar, CheckAllCheckbox, CheckAllStatus, Checkbox } from '../components/selection/CheckboxUI';
import { useSelection } from '../components/selection/useSelection';
import { ErrorState } from '../components/ui/ErrorState';
import {
  getLogisticsStats,
  getActiveShipments,
  getShipmentDetails,
  optimizeRoute,
  optimizeFleet,
  getDeliveryHistory,
  advanceShipmentStatus,
  AVG_SPEED_KMPH,
  costPerKm,
  type Shipment,
  type ShipmentStatus,
  type RouteOptimization,
  type FleetOptimization,
  type OptimizedStopView,
  type LogisticsStats,
  type DeliveryHistory
} from '../system/logistics-service';

/** Next legal step for the operator, mirroring the backend state machine. */
const NEXT_STATUS: Partial<Record<ShipmentStatus, { to: ShipmentStatus; label: string }>> = {
  PLANNED: { to: 'PICKUP_SCHEDULED', label: 'Schedule pickup' },
  PICKUP_SCHEDULED: { to: 'PICKED_UP', label: 'Mark picked up' },
  PICKED_UP: { to: 'IN_TRANSIT', label: 'Start transit' },
  IN_TRANSIT: { to: 'DELIVERED', label: 'Mark delivered' },
  AT_RISK: { to: 'IN_TRANSIT', label: 'Resume transit' },
};

export const FarmerLogisticsPage: React.FC = () => {
  const toast = useToast();
  const [stats, setStats] = useState<LogisticsStats | null>(null);
  const [activeShipments, setActiveShipments] = useState<Shipment[]>([]);
  const [deliveryHistory, setDeliveryHistory] = useState<DeliveryHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [optimizationOpen, setOptimizationOpen] = useState(false);
  const [optimization, setOptimization] = useState<RouteOptimization | null>(null);
  const [optimizing, setOptimizing] = useState(false);
  const [savingOptimization, setSavingOptimization] = useState(false);
  const [optimizationError, setOptimizationError] = useState<string | null>(null);
  const [fleetOpt, setFleetOpt] = useState<FleetOptimization | null>(null);
  const [fleetLoading, setFleetLoading] = useState(false);
  const [fleetSaving, setFleetSaving] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'delivered' | 'delayed'>('all');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);

  // Check-all over the delivery history. `orderId` is the natural key (rows were
  // previously keyed by array index, which is unstable once a filter is applied).
  const visibleHistory = useMemo(
    () => deliveryHistory.filter(h => historyFilter === 'all' || h.status.toLowerCase() === historyFilter),
    [deliveryHistory, historyFilter],
  );
  const historyIds = useMemo(() => visibleHistory.map(h => h.orderId), [visibleHistory]);
  const allHistoryIds = useMemo(() => deliveryHistory.map(h => h.orderId), [deliveryHistory]);
  const selection = useSelection({ ids: historyIds, allIds: allHistoryIds });
  const [bulkNotice, setBulkNotice] = useState('');
  const hasRouteSavings = !!optimization && (
    optimization.savings.distance > 0 ||
    optimization.savings.time > 0 ||
    optimization.savings.cost > 0
  );

  const bulkExportHistory = () => {
    const rows = deliveryHistory.filter(h => selection.selectedSet.has(h.orderId));
    const total = rows.reduce((s, h) => s + h.cost, 0);
    setBulkNotice(`Exported ${rows.length} deliver${rows.length === 1 ? 'y' : 'ies'} · ₹${total.toLocaleString()} freight`);
    selection.clear();
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const [statsRes, shipmentsRes, historyRes] = await Promise.all([
        getLogisticsStats(),
        getActiveShipments(),
        getDeliveryHistory('all'),
      ]);

      if (statsRes.success && statsRes.data) setStats(statsRes.data);
      else setLoadError(statsRes.message || 'Could not load logistics stats');

      if (shipmentsRes.success && shipmentsRes.data) setActiveShipments(shipmentsRes.data);
      else setLoadError(prev => prev || shipmentsRes.message || 'Could not load shipments');

      if (historyRes.success && historyRes.data) setDeliveryHistory(historyRes.data);
    } catch (error) {
      setLoadError('Failed to load logistics data');
    } finally {
      setLoading(false);
    }
  };

  const handleTrackShipment = async (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setTrackingOpen(true);
    // Refresh the interpolated position from the server for this one shipment.
    const res = await getShipmentDetails(shipment.id);
    if (res.success && res.data) setSelectedShipment(res.data);
  };

  /** Push the next legal transition to the backend and reflect the result. */
  const handleAdvance = async (shipment: Shipment) => {
    const next = NEXT_STATUS[shipment.status];
    if (!next) return;
    setAdvancing(true);
    try {
      const res = await advanceShipmentStatus(shipment.id, next.to);
      if (res.success && res.data) {
        setActiveShipments(prev =>
          res.data!.status === 'DELIVERED'
            ? prev.filter(s => s.id !== res.data!.id)
            : prev.map(s => (s.id === res.data!.id ? res.data! : s)),
        );
        setSelectedShipment(prev => (prev && prev.id === res.data!.id ? res.data! : prev));
        toast.success(`Shipment ${res.data.shipmentCode} → ${next.to.replace(/_/g, ' ').toLowerCase()}`);
        // A delivery changes the history table too.
        if (res.data.status === 'DELIVERED') {
          const h = await getDeliveryHistory('all');
          if (h.success && h.data) setDeliveryHistory(h.data);
          const s = await getLogisticsStats();
          if (s.success && s.data) setStats(s.data);
        }
      } else {
        toast.error(res.message || 'Status update rejected by the server');
      }
    } catch {
      toast.error('Error updating shipment status');
    } finally {
      setAdvancing(false);
    }
  };

  const handleOptimizeRoute = async (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setOptimizationOpen(true);
    setOptimizing(true);
    setOptimization(null);
    setOptimizationError(null);
    setFleetOpt(null);
    
    try {
      const res = await optimizeRoute(shipment.id);
      if (res.success && res.data) {
        setOptimization(res.data);
        const s = res.data.savings;
        toast.success(
          s.distance > 0 || s.time > 0 || s.cost > 0
            ? `Route optimized — ${s.distance} km shorter`
            : 'Route analyzed — already on the shortest pickup → delivery sequence',
        );
      } else {
        setOptimizationError(res.message || 'Failed to optimize route');
        toast.error(res.message || 'Failed to optimize route');
      }
    } catch (error) {
      setOptimizationError('Error optimizing route');
      toast.error('Error optimizing route');
    } finally {
      setOptimizing(false);
    }
  };

  /**
   * Optimize ALL active shipments together on shared vehicles. A single
   * shipment is one pickup→delivery leg with exactly one legal order, so it
   * can never show savings; pooling stops across vehicles is where the
   * solver earns its keep. persist=true writes stops/ETA/distance back.
   */
  const handleOptimizeFleet = async (persist: boolean) => {
    if (persist ? fleetSaving : fleetLoading) return;
    if (persist) setFleetSaving(true); else setFleetLoading(true);
    try {
      const res = await optimizeFleet(persist);
      if (!res.success || !res.data) {
        toast.error(res.message || 'Fleet optimization failed');
        return;
      }
      setFleetOpt(res.data);
      if (persist) {
        toast.success(`Fleet plan saved — ${res.data.totals.savingsKm} km saved across ${res.data.totals.shipmentCount} shipments`);
        await loadData();
      }
    } catch {
      toast.error('Fleet optimization failed');
    } finally {
      setFleetLoading(false);
      setFleetSaving(false);
    }
  };

  const renderStops = (stops: OptimizedStopView[]) => (
    <div className="space-y-1.5">
      {stops.map((s) => (
        <div key={s.sequence} className="flex items-center gap-3 rounded-xl border border-border bg-white px-3 py-2 text-xs">
          <span className="w-6 h-6 rounded-full bg-brand-deep text-white flex items-center justify-center font-bold text-[11px] shrink-0">{s.sequence}</span>
          {s.stopType === 'PICKUP'
            ? <Package className="w-3.5 h-3.5 text-brand-primary shrink-0" />
            : <MapPin className="w-3.5 h-3.5 text-green-600 shrink-0" />}
          <span className="font-semibold text-foreground truncate">{s.name}</span>
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${s.stopType === 'PICKUP' ? 'bg-brand-fresh/20 text-brand-deep' : 'bg-green-100 text-green-700'}`}>
            {s.stopType === 'PICKUP' ? 'Pickup' : 'Delivery'}
          </span>
          <span className="ml-auto shrink-0 text-foreground-secondary">{s.legDistanceKm} km · ETA {s.etaMinutes} min</span>
        </div>
      ))}
    </div>
  );

  /** Re-run the solver and persist the plan on the shipment (the modal CTA). */
  const handleSaveOptimizedRoute = async () => {
    if (!selectedShipment || savingOptimization) return;
    setSavingOptimization(true);
    try {
      const res = await optimizeRoute(selectedShipment.id);
      if (!res.success || !res.data) {
        toast.error(res.message || 'Could not apply the optimized route');
        return;
      }
      setOptimization(res.data);
      // The re-plan is persisted server-side; pull the fresh row so the ETA and
      // distance cards outside the modal stay in sync.
      const fresh = await getShipmentDetails(selectedShipment.id);
      if (fresh.success && fresh.data) setSelectedShipment(fresh.data);
      const s = res.data.savings;
      toast.success(
        s.distance > 0 || s.time > 0 || s.cost > 0
          ? `Route saved — ${s.distance} km, ${s.time} min and ₹${s.cost} saved`
          : 'Plan saved — this shipment is already on the shortest legal sequence',
      );
    } catch {
      toast.error('Could not apply the optimized route');
    } finally {
      setSavingOptimization(false);
    }
  };

  const getStatusColor = (status: Shipment['status']) => {
    const colors = {
      ORDER_CONFIRMED: 'bg-blue-100 text-blue-700',
      PICKUP_SCHEDULED: 'bg-purple-100 text-purple-700',
      PICKED_UP: 'bg-yellow-100 text-yellow-700',
      IN_TRANSIT: 'bg-orange-100 text-orange-700',
      OUT_FOR_DELIVERY: 'bg-green-100 text-green-700',
      DELIVERED: 'bg-emerald-100 text-emerald-700',
    };
    return colors[status] || 'bg-gray-100 text-gray-700';
  };

  const formatStatus = (status: string) => {
    return status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  };

  const formatETA = (eta: string) => {
    const date = new Date(eta);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();
    const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    
    if (diffHrs < 1) return `${diffMins} minutes`;
    if (diffHrs < 24) return `${diffHrs}h ${diffMins}m`;
    return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <Loader2 className="w-8 h-8 text-brand-fresh animate-spin mx-auto mb-3" />
          <p className="text-sm text-foreground-secondary">Loading logistics data...</p>
        </div>
      </div>
    );
  }

  if (loadError && !stats && activeShipments.length === 0) {
    return <ErrorState message={loadError} onRetry={loadData} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <h1 className="text-2xl font-bold text-foreground">Smart Logistics</h1>
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-brand-fresh/10 text-brand-fresh">
            AI-Optimized
          </span>
        </div>
        <p className="text-sm text-foreground-secondary">
          Track your produce, optimize delivery and reduce transportation delays.
        </p>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-border p-5 hover:shadow-card transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center">
                <Truck className="w-5 h-5 text-orange-600" />
              </div>
            </div>
            <p className="text-3xl font-bold text-foreground mb-1">{stats.activeShipments.toString().padStart(2, '0')}</p>
            <p className="text-xs text-foreground-secondary">Currently in transit</p>
          </div>

          <div className="bg-white rounded-2xl border border-border p-5 hover:shadow-card transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-green-600" />
              </div>
            </div>
            <p className="text-3xl font-bold text-foreground mb-1">{stats.deliveriesCompleted}</p>
            <p className="text-xs text-green-600 font-medium">{stats.onTimeDeliveryPct}% on-time delivery</p>
          </div>

          <div className="bg-white rounded-2xl border border-border p-5 hover:shadow-card transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
                <TrendingDown className="w-5 h-5 text-blue-600" />
              </div>
            </div>
            <p className="text-3xl font-bold text-foreground mb-1">₹{stats.estimatedTransportCost.toLocaleString()}</p>
            <p className="text-xs text-foreground-secondary">{stats.totalDistanceKm.toLocaleString()} km planned freight</p>
          </div>

          <div className="bg-white rounded-2xl border border-border p-5 hover:shadow-card transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center">
                <Clock className="w-5 h-5 text-purple-600" />
              </div>
            </div>
            <p className="text-3xl font-bold text-foreground mb-1">
              {stats.averageDeliveryTime > 0 ? `${stats.averageDeliveryTime} days` : '—'}
            </p>
            <p className="text-xs text-foreground-secondary">
              {stats.availableVehicles}/{stats.vehicles} vehicles free · {(stats.activeLoadKg / 1000).toFixed(1)}t in transit
            </p>
          </div>
        </div>
      )}

      {/* Active Shipments */}
      <div className="bg-white rounded-2xl border border-border overflow-hidden">
        <div className="p-5 border-b border-border">
          <h2 className="text-lg font-bold text-foreground">Active Shipments</h2>
          <p className="text-xs text-foreground-secondary mt-0.5">Real-time tracking for all in-transit produce</p>
        </div>
        <div className="p-5">
          {activeShipments.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 rounded-full bg-background mx-auto mb-4 flex items-center justify-center">
                <Package className="w-8 h-8 text-foreground-muted" />
              </div>
              <p className="text-sm font-medium text-foreground mb-1">No Active Shipments</p>
              <p className="text-xs text-foreground-secondary">Your shipments will appear here once orders are dispatched</p>
            </div>
          ) : (
            <div className="space-y-4">
              {activeShipments.map((shipment) => (
                <div key={shipment.id} className="border border-border rounded-xl p-4 hover:border-brand-fresh/30 hover:bg-brand-fresh/5 transition-all">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <p className="text-sm font-bold text-foreground">{shipment.shipmentCode}</p>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getStatusColor(shipment.status)}`}>
                          {formatStatus(shipment.status)}
                        </span>
                        {shipment.atRisk && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 inline-flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" /> At risk
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-foreground-secondary">
                        {shipment.produceType} • {shipment.quantity.toLocaleString()} kg • Order {shipment.orderNumber}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-foreground">₹{shipment.transportCost.toLocaleString()}</p>
                      <p className="text-xs text-foreground-secondary">{shipment.totalDistanceKm} km</p>
                    </div>
                  </div>

                  {/* Progress along the pickup → drop leg */}
                  <div className="mb-3">
                    <div className="h-1.5 w-full rounded-full bg-background-secondary overflow-hidden">
                      <div
                        className="h-full bg-brand-fresh rounded-full transition-all"
                        style={{ width: `${shipment.progressPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between mt-1.5">
                      <span className="text-[11px] text-foreground-muted">
                        {shipment.progressPct}% complete · {shipment.distanceRemaining} km left
                      </span>
                      <span
                        className={`text-[11px] inline-flex items-center gap-1 ${
                          shipment.trackingMode === 'LIVE' ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                        title={shipment.trackingNote || (shipment.trackingMode === 'SIMULATED' ? 'Positions interpolated from the planned route — no GPS feed configured.' : 'Live GPS feed')}
                      >
                        <Radio className="w-3 h-3" />
                        {shipment.trackingMode === 'LIVE' ? 'Live GPS' : 'Simulated tracking'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs font-medium text-foreground">{shipment.pickupLocation}</p>
                        <p className="text-xs text-foreground-secondary">Pickup</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs font-medium text-foreground">{shipment.destination}</p>
                        <p className="text-xs text-foreground-secondary">Destination</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-border">
                    <div className="flex items-center gap-4 text-xs text-foreground-secondary">
                      <div className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>ETA: {shipment.eta ? formatETA(shipment.eta) : '—'}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5" />
                        <span>{shipment.driverName || 'Unassigned'}</span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {NEXT_STATUS[shipment.status] && (
                        <button
                          onClick={() => handleAdvance(shipment)}
                          disabled={advancing}
                          data-testid={`advance-${shipment.id}`}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-brand-fresh hover:bg-brand-fresh/90 disabled:opacity-50 rounded-lg transition-colors"
                        >
                          {NEXT_STATUS[shipment.status]!.label}
                        </button>
                      )}
                      <button
                        onClick={() => handleOptimizeRoute(shipment)}
                        className="px-3 py-1.5 text-xs font-medium text-brand-deep bg-brand-fresh/10 hover:bg-brand-fresh/20 rounded-lg transition-colors"
                      >
                        Optimize
                      </button>
                      <button
                        onClick={() => handleTrackShipment(shipment)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-brand-deep hover:bg-brand-deep/90 rounded-lg transition-colors flex items-center gap-1"
                      >
                        Track
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Delivery History */}
      <div className="bg-white rounded-2xl border border-border overflow-hidden">
        <div className="p-5 border-b border-border">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-foreground">Delivery History</h2>
              <p className="text-xs text-foreground-secondary mt-0.5">Past shipments and performance</p>
            </div>
            <div className="flex gap-2">
              {(['all', 'delivered', 'delayed'] as const).map((filter) => (
                <button
                  key={filter}
                  onClick={() => setHistoryFilter(filter)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    historyFilter === filter
                      ? 'bg-brand-deep text-white'
                      : 'bg-background text-foreground-secondary hover:bg-background-secondary'
                  }`}
                >
                  {filter.charAt(0).toUpperCase() + filter.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Check-all toolbar */}
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <CheckAllCheckbox
              summary={selection.summary}
              onToggleAll={selection.toggleAll}
              noun="deliveries"
              testId="deliveries-check-all"
            />
            <span className="text-xs text-foreground-muted font-mono" data-testid="deliveries-rowcount">
              {visibleHistory.length} of {deliveryHistory.length} deliveries shown
            </span>
          </div>
        </div>

        <div className="px-5 pt-4 space-y-3">
          <CheckAllStatus
            summary={selection.summary}
            selectedIds={selection.selected}
            idPrefix="deliveries-check-all"
          />

          <CheckAllBar
            summary={selection.summary}
            noun="delivery"
            plural="deliveries"
            onClear={selection.clear}
            onInvert={selection.invert}
            idPrefix="deliveries-check-all"
            actions={
              <button
                onClick={bulkExportHistory}
                className="h-8 px-3 rounded-lg bg-brand-deep text-white text-xs font-medium hover:bg-brand-primary"
                data-testid="deliveries-bulk-export"
              >
                Export selected
              </button>
            }
          />

          {bulkNotice && (
            <div
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
              data-testid="deliveries-bulk-notice"
            >
              {bulkNotice}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-background text-xs text-foreground-secondary">
              <tr>
                <th className="px-5 py-3 w-10">
                  <Checkbox
                    checked={selection.summary.all}
                    indeterminate={selection.summary.some}
                    onChange={selection.toggleAll}
                    label={selection.summary.all ? 'Deselect all deliveries' : 'Select all deliveries'}
                    size="md"
                    testId="deliveries-head-checkbox"
                  />
                </th>
                <th className="px-5 py-3 text-left font-medium">Order ID</th>
                <th className="px-5 py-3 text-left font-medium">Produce</th>
                <th className="px-5 py-3 text-left font-medium">Destination</th>
                <th className="px-5 py-3 text-left font-medium">Delivered</th>
                <th className="px-5 py-3 text-left font-medium">Time</th>
                <th className="px-5 py-3 text-left font-medium">Cost</th>
                <th className="px-5 py-3 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleHistory.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-sm text-foreground-muted">
                    No deliveries match this filter.
                  </td>
                </tr>
              ) : visibleHistory.map((delivery) => (
                <tr
                  key={delivery.orderId}
                  className={`hover:bg-background/50 transition-colors ${
                    selection.selectedSet.has(delivery.orderId) ? 'bg-brand-subtle/60' : ''
                  }`}
                  data-testid="delivery-row"
                  data-row-id={delivery.orderId}
                  data-checked={selection.selectedSet.has(delivery.orderId) ? 'true' : 'false'}
                >
                  <td className="px-5 py-3">
                    <Checkbox
                      checked={selection.selectedSet.has(delivery.orderId)}
                      onChange={() => selection.toggle(delivery.orderId)}
                      label={`Select delivery ${delivery.orderId}`}
                      testId={`delivery-check-${delivery.orderId}`}
                    />
                  </td>
                  <td className="px-5 py-3 text-sm font-medium text-foreground">{delivery.orderId}</td>
                  <td className="px-5 py-3 text-sm text-foreground-secondary">{delivery.produceType}</td>
                  <td className="px-5 py-3 text-sm text-foreground-secondary">{delivery.destination}</td>
                  <td className="px-5 py-3 text-sm text-foreground-secondary">
                    {new Date(delivery.deliveredDate).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                  </td>
                  <td className="px-5 py-3 text-sm text-foreground-secondary">{delivery.deliveryTime}h</td>
                  <td className="px-5 py-3 text-sm font-medium text-foreground">₹{delivery.cost.toLocaleString()}</td>
                  <td className="px-5 py-3">
                    <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${
                      delivery.status === 'DELIVERED' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                    }`}>
                      {delivery.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Tracking Modal */}
      {selectedShipment && (
        <Modal
          open={trackingOpen}
          onClose={() => setTrackingOpen(false)}
          title="Live Shipment Tracking"
          subtitle={`Order ${selectedShipment.orderId}`}
          widthClass="max-w-2xl"
        >
          <div className="space-y-6">
            {/* Tracking map — renders the server's interpolated position along the
                planned pickup→drop leg. Labelled as a simulation because no GPS
                feed is configured in this deployment. */}
            <div className="relative h-64 bg-gradient-to-br from-brand-fresh/5 to-brand-deep/5 rounded-2xl border border-border overflow-hidden">
              <div className="absolute inset-0 p-6 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <div className="bg-white rounded-xl px-3 py-2 shadow-card">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${selectedShipment.trackingMode === 'LIVE' ? 'bg-green-500 animate-pulse' : 'bg-amber-500'}`} />
                      <p className="text-xs font-medium text-foreground">
                        {selectedShipment.trackingMode === 'LIVE' ? 'Live GPS' : 'Simulated position'}
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white/90 text-foreground shadow-card">
                    {selectedShipment.progressPct}%
                  </span>
                </div>

                {/* Route rail with origin, moving marker and destination */}
                <div className="relative px-2">
                  <div className="h-1.5 w-full rounded-full bg-border" />
                  <div
                    className="absolute -top-[3px] left-2 h-1.5 rounded-full bg-brand-fresh transition-all"
                    style={{ width: `calc((100% - 16px) * ${selectedShipment.progressPct / 100})` }}
                  />
                  <div className="absolute -top-1 left-2 w-3.5 h-3.5 rounded-full bg-green-600 ring-2 ring-white" title={selectedShipment.pickupLocation} />
                  <div
                    className="absolute -top-2.5 w-5 h-5 rounded-full bg-brand-deep ring-2 ring-white flex items-center justify-center text-white transition-all"
                    style={{ left: `calc(8px + (100% - 16px) * ${selectedShipment.progressPct / 100} - 10px)` }}
                    title={selectedShipment.currentLocation}
                  >
                    <Navigation className="w-2.5 h-2.5" />
                  </div>
                  <div className="absolute -top-1 right-2 w-3.5 h-3.5 rounded-full bg-red-600 ring-2 ring-white" title={selectedShipment.destination} />
                </div>

                <div className="flex items-center justify-between text-xs">
                  <div className="max-w-[45%]">
                    <p className="font-medium text-foreground truncate">{selectedShipment.pickupLocation}</p>
                    <p className="text-foreground-secondary">Pickup</p>
                  </div>
                  <div className="max-w-[45%] text-right">
                    <p className="font-medium text-foreground truncate">{selectedShipment.destination}</p>
                    <p className="text-foreground-secondary">Destination</p>
                  </div>
                </div>
              </div>

              <div className="absolute bottom-3 left-6 right-6 flex items-start gap-2 text-[11px] text-foreground-secondary">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  {selectedShipment.trackingMode === 'LIVE'
                    ? 'Receiving live telemetry from the carrier.'
                    : 'Position interpolated from the planned route and elapsed time — no GPS provider is connected in this environment.'}
                </span>
              </div>
            </div>

            {/* Tracking Info */}
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-background rounded-xl p-4">
                <p className="text-xs text-foreground-secondary mb-1">Distance Remaining</p>
                <p className="text-2xl font-bold text-foreground">{selectedShipment.distanceRemaining} km</p>
              </div>
              <div className="bg-background rounded-xl p-4">
                <p className="text-xs text-foreground-secondary mb-1">Total Route</p>
                <p className="text-2xl font-bold text-foreground">{selectedShipment.totalDistanceKm} km</p>
              </div>
              <div className="bg-background rounded-xl p-4">
                <p className="text-xs text-foreground-secondary mb-1">Estimated Arrival</p>
                <p className="text-2xl font-bold text-foreground">
                  {selectedShipment.eta ? formatETA(selectedShipment.eta) : '—'}
                </p>
              </div>
            </div>

            {selectedShipment.riskReason && (
              <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                <p className="text-sm text-red-800">{selectedShipment.riskReason}</p>
              </div>
            )}

            {/* Assigned fleet — from the Vehicle table */}
            <div className="bg-background rounded-xl p-4">
              <p className="text-sm font-bold text-foreground mb-3">Assigned Vehicle & Driver</p>
              {selectedShipment.vehicleNumber ? (
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-foreground-secondary mb-1">Registration</p>
                    <p className="font-medium text-foreground">{selectedShipment.vehicleNumber}</p>
                  </div>
                  <div>
                    <p className="text-xs text-foreground-secondary mb-1">Type</p>
                    <p className="font-medium text-foreground">{selectedShipment.vehicleType || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-foreground-secondary mb-1">Driver</p>
                    <p className="font-medium text-foreground">{selectedShipment.driverName || 'Unassigned'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-foreground-secondary mb-1">Contact</p>
                    {selectedShipment.driverContact ? (
                      <a href={`tel:${selectedShipment.driverContact}`} className="font-medium text-brand-fresh hover:underline flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        {selectedShipment.driverContact}
                      </a>
                    ) : (
                      <p className="font-medium text-foreground-muted">—</p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-foreground-muted">No vehicle has been assigned to this shipment yet.</p>
              )}
            </div>

            {/* Timeline — driven by the shipment's real status */}
            <div className="bg-background rounded-xl p-4">
              <p className="text-sm font-bold text-foreground mb-4">Shipment Timeline</p>
              <div className="space-y-3">
                {[
                  { label: 'Planned', status: 'PLANNED' },
                  { label: 'Pickup Scheduled', status: 'PICKUP_SCHEDULED' },
                  { label: 'Picked Up', status: 'PICKED_UP' },
                  { label: 'In Transit', status: 'IN_TRANSIT' },
                  { label: 'Delivered', status: 'DELIVERED' },
                ].map((step, idx, arr) => {
                  const order = arr.map(a => a.status);
                  const currentIdx = order.indexOf(
                    selectedShipment.status === 'AT_RISK' ? 'IN_TRANSIT' : selectedShipment.status,
                  );
                  const completed = currentIdx >= idx;
                  const isCurrent = currentIdx === idx;
                  return (
                    <div key={step.status} className="flex items-start gap-3">
                      <div className="relative">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                          completed ? 'bg-brand-fresh text-white' : 'bg-background-secondary text-foreground-muted'
                        } ${isCurrent ? 'ring-2 ring-brand-fresh/40' : ''}`}>
                          {completed ? <CheckCircle2 className="w-4 h-4" /> : <div className="w-2 h-2 rounded-full bg-current" />}
                        </div>
                        {idx < arr.length - 1 && (
                          <div className={`absolute left-4 top-8 w-0.5 h-6 ${completed ? 'bg-brand-fresh' : 'bg-border'}`} />
                        )}
                      </div>
                      <div className="flex-1 pt-1">
                        <p className={`text-sm font-medium ${completed ? 'text-foreground' : 'text-foreground-muted'}`}>
                          {step.label}
                        </p>
                        {isCurrent && (
                          <p className="text-xs text-brand-fresh">Current stage</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {NEXT_STATUS[selectedShipment.status] && (
                <button
                  onClick={() => handleAdvance(selectedShipment)}
                  disabled={advancing}
                  data-testid="advance-in-modal"
                  className="mt-4 w-full px-4 py-2.5 text-sm font-medium text-white bg-brand-fresh hover:bg-brand-fresh/90 disabled:opacity-50 rounded-xl transition-colors"
                >
                  {advancing ? 'Updating…' : NEXT_STATUS[selectedShipment.status]!.label}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Route Optimization Modal */}
      {selectedShipment && (
        <Modal
          open={optimizationOpen}
          onClose={() => setOptimizationOpen(false)}
          title="AI Route Optimization"
          subtitle={`Order ${selectedShipment.orderNumber || selectedShipment.orderId} · ${selectedShipment.shipmentCode}`}
          widthClass="max-w-2xl"
        >
          <div className="space-y-6">
            {optimizing ? (
              <div className="py-12 text-center">
                <div className="w-16 h-16 rounded-full bg-brand-fresh/10 mx-auto mb-4 flex items-center justify-center">
                  <Route className="w-8 h-8 text-brand-fresh animate-pulse" />
                </div>
                <p className="text-sm font-medium text-foreground mb-2">Analyzing Route...</p>
                <p className="text-xs text-foreground-secondary max-w-sm mx-auto">
                  Processing traffic data, distance constraints and delivery windows
                </p>
              </div>
            ) : optimizationError ? (
              <div className="py-10 text-center">
                <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
                <p className="text-sm font-medium text-foreground mb-1">Could not optimize this route</p>
                <p className="text-xs text-foreground-secondary mb-4">{optimizationError}</p>
                <button
                  onClick={() => selectedShipment && handleOptimizeRoute(selectedShipment)}
                  className="px-4 py-2 text-sm font-medium text-white bg-brand-deep hover:bg-brand-deep/90 rounded-xl transition-colors"
                >
                  Try again
                </button>
              </div>
            ) : optimization ? (
              <>
                {/* Comparison */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-background rounded-xl p-4 border-2 border-border">
                    <p className="text-xs text-foreground-secondary mb-3">Current Route</p>
                    <div className="space-y-2">
                      <div>
                        <p className="text-2xl font-bold text-foreground">{optimization.currentRoute.distance} km</p>
                        <p className="text-xs text-foreground-secondary">Distance</p>
                      </div>
                      <div>
                        <p className="text-lg font-bold text-foreground">{Math.floor(optimization.currentRoute.time / 60)}h {optimization.currentRoute.time % 60}m</p>
                        <p className="text-xs text-foreground-secondary">Time</p>
                      </div>
                      <div>
                        <p className="text-lg font-bold text-foreground">₹{optimization.currentRoute.cost.toLocaleString()}</p>
                        <p className="text-xs text-foreground-secondary">Cost</p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-gradient-to-br from-brand-fresh/10 to-brand-deep/10 rounded-xl p-4 border-2 border-brand-fresh">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-xs font-medium text-brand-deep">AI Optimized Route</p>
                      <span className="px-2 py-0.5 bg-brand-fresh text-white text-xs font-medium rounded-full">
                        {hasRouteSavings ? 'Recommended' : 'Already optimal'}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <div>
                        <p className="text-2xl font-bold text-foreground">{optimization.optimizedRoute.distance} km</p>
                        <p className={`text-xs font-medium ${optimization.savings.distance > 0 ? 'text-green-600' : 'text-foreground-secondary'}`}>
                          {optimization.savings.distance > 0 ? `-${optimization.savings.distance} km` : 'No shorter route'}
                        </p>
                      </div>
                      <div>
                        <p className="text-lg font-bold text-foreground">{Math.floor(optimization.optimizedRoute.time / 60)}h {optimization.optimizedRoute.time % 60}m</p>
                        <p className={`text-xs font-medium ${optimization.savings.time > 0 ? 'text-green-600' : 'text-foreground-secondary'}`}>
                          {optimization.savings.time > 0 ? `-${optimization.savings.time} min` : 'No faster route'}
                        </p>
                      </div>
                      <div>
                        <p className="text-lg font-bold text-foreground">₹{optimization.optimizedRoute.cost.toLocaleString('en-IN')}</p>
                        <p className={`text-xs font-medium ${optimization.savings.cost > 0 ? 'text-green-600' : 'text-foreground-secondary'}`}>
                          {optimization.savings.cost > 0 ? `Save ₹${optimization.savings.cost.toLocaleString('en-IN')}` : 'No cost change'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Optimized stop sequence */}
                {optimization.stops && optimization.stops.length > 0 && (
                  <div>
                    <p className="text-sm font-bold text-foreground mb-2 flex items-center gap-2"><Route className="w-4 h-4 text-brand-primary" /> Optimized stop sequence</p>
                    {renderStops(optimization.stops)}
                    {optimization.warnings && optimization.warnings.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {optimization.warnings.map((w, i) => (
                          <p key={i} className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-1.5"><AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />{w}</p>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Savings Summary */}
                <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center shrink-0">
                      <TrendingDown className="w-5 h-5 text-green-600" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-green-900 mb-1">Potential Savings</p>
                      {hasRouteSavings ? (
                        <div className="grid grid-cols-3 gap-4 text-xs">
                          <div>
                            <p className="text-green-700 font-medium">{optimization.savings.distance} km</p>
                            <p className="text-green-600">Shorter distance</p>
                          </div>
                          <div>
                            <p className="text-green-700 font-medium">{optimization.savings.time} min</p>
                            <p className="text-green-600">Faster delivery</p>
                          </div>
                          <div>
                            <p className="text-green-700 font-medium">₹{optimization.savings.cost.toLocaleString('en-IN')}</p>
                            <p className="text-green-600">{optimization.savings.percentage}% cost reduction</p>
                          </div>
                        </div>
                      ) : (
                        <>
                        <p className="text-xs text-green-700 leading-relaxed">
                          This order is a single pickup → delivery leg, so there is no alternative stop
                          order to save distance on. The solver confirmed the current sequence is already
                          the shortest legal route. Savings appear when one vehicle carries multiple stops.
                        </p>
                        {activeShipments.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => void handleOptimizeFleet(false)}
                            disabled={fleetLoading}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand-deep px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-deep/90 disabled:opacity-50 transition-colors"
                          >
                            {fleetLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Route className="w-3.5 h-3.5" />}
                            Optimize my active shipments together
                          </button>
                        )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Fleet optimization result */}
                {fleetOpt && (
                  <div className="space-y-3">
                    <p className="text-sm font-bold text-foreground flex items-center gap-2"><Truck className="w-4 h-4 text-brand-primary" /> Fleet plan — all active shipments</p>
                    <div className="grid grid-cols-3 gap-3 text-center">
                      <div className="rounded-xl bg-background border border-border p-3">
                        <p className="text-lg font-bold text-foreground">{fleetOpt.totals.naiveKm} km</p>
                        <p className="text-[11px] text-foreground-secondary">Separate trips today</p>
                      </div>
                      <div className="rounded-xl bg-gradient-to-br from-brand-fresh/10 to-brand-deep/10 border-2 border-brand-fresh p-3">
                        <p className="text-lg font-bold text-brand-deep">{fleetOpt.totals.optimizedKm} km</p>
                        <p className="text-[11px] text-foreground-secondary">Fleet optimized</p>
                      </div>
                      <div className="rounded-xl bg-green-50 border border-green-200 p-3">
                        <p className="text-lg font-bold text-green-700">{fleetOpt.totals.savingsKm} km · {fleetOpt.totals.savingsPct}%</p>
                        <p className="text-[11px] text-green-700">Saved · {fleetOpt.totals.shipmentCount} shipments · {fleetOpt.totals.vehicleCount} vehicles</p>
                      </div>
                    </div>
                    {fleetOpt.groups.map((g) => (
                      <div key={g.vehicleId} className="rounded-xl border border-border p-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
                          <Truck className="w-3.5 h-3.5 text-brand-primary" />
                          {g.registration || 'Vehicle'} · {g.type} · {g.loadKg} kg load
                          <span className="ml-auto font-mono text-brand-deep">{g.plan.totalDistanceKm} km</span>
                        </div>
                        <div className="mt-2">{renderStops(g.plan.stops)}</div>
                        {g.plan.warnings?.map((w, i) => (
                          <p key={i} className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-1.5"><AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />{w}</p>
                        ))}
                      </div>
                    ))}
                    {fleetOpt.warnings.length > 0 && fleetOpt.groups.length === 0 && (
                      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{fleetOpt.warnings.join(' ')}</p>
                    )}
                  </div>
                )}

                {/* Transparency + Action Buttons */}
                <p className="text-xs text-foreground-secondary">
                  Computed by <span className="font-mono">{optimization.algorithm}</span> — distance is the
                  server&rsquo;s measured optimized total vs the naive sequential baseline; time and cost are
                  derived at {AVG_SPEED_KMPH} km/h and ₹{costPerKm()}/km.
                </p>

                <div className="flex gap-3">
                  <button
                    onClick={() => setOptimizationOpen(false)}
                    className="flex-1 px-4 py-2.5 text-sm font-medium text-foreground bg-background hover:bg-background-secondary rounded-xl transition-colors"
                  >
                    Close
                  </button>
                  {fleetOpt ? (
                    <button
                      onClick={() => void handleOptimizeFleet(true)}
                      disabled={fleetSaving}
                      className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-brand-deep hover:bg-brand-deep/90 disabled:opacity-60 rounded-xl transition-colors"
                    >
                      {fleetSaving ? 'Saving fleet plan…' : 'Save fleet plan'}
                    </button>
                  ) : (
                    <button
                      onClick={handleSaveOptimizedRoute}
                      disabled={savingOptimization}
                      className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-brand-deep hover:bg-brand-deep/90 disabled:opacity-60 rounded-xl transition-colors"
                    >
                      {savingOptimization ? 'Saving…' : 'Re-run & save route'}
                    </button>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </Modal>
      )}
    </div>
  );
};

export default FarmerLogisticsPage;
