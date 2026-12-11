import React, { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, TrendingUp, ArrowUpDown, ChevronRight, X, Layers,
  Warehouse, FileDown, Loader2, Package,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { useFpoInventory, useFpoInventoryMovement, type InventoryRow } from './fpoLive';
import { toast } from './ui';
import { CheckAllPanel, type Id } from '../selection';
import { downloadCsv } from '../../system/csv';
import { httpFpo } from '../../system/http';
import { syncNow } from '../../system/backend-sync';

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  'In Stock': { label: 'In Stock', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  'Low Stock': { label: 'Low Stock', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  'Reserved': { label: 'Reserved', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  'In Transit': { label: 'In Transit', color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200' },
};

const BulkActions: React.FC<{
  selected: Id[];
  rows: InventoryRow[];
  allSelected: boolean;
  onDone: () => void;
  onReserve: (rows: InventoryRow[]) => Promise<void>;
  busy: boolean;
}> = ({ selected, rows, allSelected, onDone, onReserve, busy }) => {
  const picked = rows.filter((r) => selected.includes(r.id));
  const tonnes = picked.reduce((s, r) => s + r.available, 0);

  // Real CSV of exactly the rows that are ticked.
  const exportPicked = () => {
    if (!picked.length) {
      toast.error('Select at least one batch to export.');
      return;
    }
    const saved = downloadCsv(
      picked,
      [
        { header: 'Batch', value: (r) => r.batchNo },
        { header: 'Crop', value: (r) => r.crop },
        { header: 'Variety', value: (r) => r.variety },
        { header: 'Total (kg)', value: (r) => r.totalStock },
        { header: 'Available (kg)', value: (r) => r.available },
        { header: 'Reserved (kg)', value: (r) => r.reserved },
        { header: 'Grade', value: (r) => r.quality },
        { header: 'Storage', value: (r) => r.storageLocation },
        { header: 'Status', value: (r) => r.status },
      ],
      'fpo-inventory-selection.csv',
    );
    toast.success(`Exported ${saved} batch${saved === 1 ? '' : 'es'}.`);
    onDone();
  };

  return (
    <>
      <span className="text-xs text-foreground-secondary mr-1" data-testid="bulk-summary">
        {tonnes > 0 ? `${(tonnes / 1000).toFixed(1)} T available in this pick` : 'Nothing available'}
        {allSelected ? ' · whole page' : ''}
      </span>
      <button
        onClick={() => onReserve(picked)}
        disabled={busy || !picked.length}
        className="h-8 px-3 rounded-lg bg-brand-deep text-white text-xs font-medium hover:bg-brand-primary flex items-center gap-1 disabled:opacity-50"
        data-testid="bulk-reserve"
      >
        {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : null} Reserve
      </button>
      <button
        onClick={exportPicked}
        className="h-8 px-3 rounded-lg border border-border bg-white text-xs font-medium text-foreground hover:border-brand-fresh flex items-center gap-1"
        data-testid="bulk-export"
      >
        <FileDown className="w-3 h-3" /> Export
      </button>
    </>
  );
};

const FpoInventory: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'stock' | 'available' | 'crop' | 'batch'>('crop');
  const [selectedItem, setSelectedItem] = useState<InventoryRow | null>(null);
  const [reserving, setReserving] = useState(false);
  const navigate = useNavigate();

  // The live selection, mirrored out of CheckAllPanel so the bulk actions and
  // the summary line can read it too.
  const [selectedIds, setSelectedIds] = useState<Id[]>([]);
  const [allOnPageSelected, setAllOnPageSelected] = useState(false);
  // Bumped to tell the panel to drop its own selection after a bulk action.
  // Without this the panel keeps the rows checked and re-notifies the parent,
  // so the selection visibly survives the action that consumed it.
  const [clearSignal, setClearSignal] = useState(0);

  // Stock on hand and reserved quantities come from the shared store, so they
  // move the moment a buyer places an order.
  const items = useFpoInventory();
  const movement = useFpoInventoryMovement();

  // Stable id list — passing a fresh array each render would restart the
  // selection effect on every paint.
  const allIds = useMemo(() => items.map((i) => i.id), [items]);

  const filteredInventory = useMemo(() => {
    let result = items;
    if (statusFilter !== 'All') result = result.filter(i => i.status === statusFilter);
    // Sorting is real: it used to open a toast.
    const sorted = [...result];
    if (sortBy === 'stock') sorted.sort((a, b) => b.totalStock - a.totalStock);
    else if (sortBy === 'available') sorted.sort((a, b) => b.available - a.available);
    else if (sortBy === 'batch') sorted.sort((a, b) => a.batchNo.localeCompare(b.batchNo));
    else sorted.sort((a, b) => a.crop.localeCompare(b.crop));
    return sorted;
  }, [items, statusFilter, sortBy]);

  const handleSelectionChange = useCallback(
    (ids: Id[], summary: { all: boolean }) => {
      setSelectedIds(ids);
      setAllOnPageSelected(summary.all);
    },
    [],
  );

  // Clear both the mirrored copy and the panel's own state, otherwise the
  // panel immediately re-reports the stale selection back to us.
  const clearSelection = useCallback(() => {
    setSelectedIds([]);
    setAllOnPageSelected(false);
    setClearSignal((n) => n + 1);
  }, []);

  const stats = useMemo(() => ({
    totalStock: items.reduce((s, i) => s + i.totalStock, 0),
    available: items.reduce((s, i) => s + i.available, 0),
    reserved: items.reduce((s, i) => s + i.reserved, 0),
    lowStock: items.filter(i => i.status === 'Low Stock').length,
  }), [items]);

  const cropSummary = useMemo(() => {
    const map = new Map<string, { total: number; available: number }>();
    items.forEach(i => {
      const existing = map.get(i.crop) || { total: 0, available: 0 };
      map.set(i.crop, { total: existing.total + i.totalStock, available: existing.available + i.available });
    });
    return Array.from(map.entries()).map(([crop, data]) => ({ crop, ...data }));
  }, [items]);

  // Reserve = pull the picked crops into an aggregation batch on the backend.
  // The old button only printed a toast, so nothing was ever reserved.
  const handleReserve = async (picked: InventoryRow[]) => {
    if (!picked.length) {
      toast.error('Select at least one batch to reserve.');
      return;
    }
    setReserving(true);
    const crops = [...new Set(picked.map((r) => r.crop))];
    let created = 0;
    try {
      for (const crop of crops) {
        const res = await httpFpo.createBatch({ cropId: crop, cropName: crop });
        if (res?.success) created += 1;
      }
      if (created) {
        await syncNow();
        toast.success(`Reserved ${created} crop batch${created === 1 ? '' : 'es'}.`);
        clearSelection();
      } else {
        toast.error('Could not create the aggregation batch.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reservation failed');
    } finally {
      setReserving(false);
    }
  };

  const exportReport = () => {
    if (!items.length) {
      toast.error('No inventory rows to export.');
      return;
    }
    const saved = downloadCsv(
      items,
      [
        { header: 'Batch', value: (r) => r.batchNo },
        { header: 'Crop', value: (r) => r.crop },
        { header: 'Category', value: (r) => r.category ?? '' },
        { header: 'Variety', value: (r) => r.variety },
        { header: 'Total (kg)', value: (r) => r.totalStock },
        { header: 'Available (kg)', value: (r) => r.available },
        { header: 'Reserved (kg)', value: (r) => r.reserved },
        { header: 'Grade', value: (r) => r.quality },
        { header: 'Storage', value: (r) => r.storageLocation },
        { header: 'Type', value: (r) => r.storageType },
        { header: 'Intake', value: (r) => r.intakeDate },
        { header: 'Expiry', value: (r) => r.expiryDate },
        { header: 'Value (INR)', value: (r) => r.value ?? '' },
        { header: 'Status', value: (r) => r.status },
      ],
      'fpo-inventory-report.csv',
    );
    toast.success(`Exported ${saved} inventory row${saved === 1 ? '' : 's'}.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Inventory Management</h1>
          <p className="text-sm text-foreground-secondary mt-1">Track stock levels, batches, and storage locations</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => navigate('/fpo/marketplace?new=1')} className="px-4 py-2.5 bg-white border border-border rounded-lg text-sm font-medium text-foreground hover:bg-background-secondary transition-colors shadow-sm">
            + Add Stock
          </button>
          <button onClick={exportReport} className="px-4 py-2.5 bg-brand-deep text-white rounded-lg text-sm font-medium hover:bg-brand-primary transition-colors shadow-sm">
            Export Report
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl p-4 border border-border/70 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-foreground-secondary">Total Stock</span>
            <Package className="w-4 h-4 text-brand-deep" />
          </div>
          <div className="text-xl font-bold text-foreground">{(stats.totalStock / 1000).toFixed(1)} T</div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-emerald-200 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-emerald-600">Available</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-emerald-700">{(stats.available / 1000).toFixed(1)} T</div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-blue-200 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-blue-600">Reserved</span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-bold text-blue-700">{(stats.reserved / 1000).toFixed(1)} T</div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-amber-200 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-amber-600">Low Stock Alerts</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-amber-700">{stats.lowStock}</div>
        </div>
      </div>

      {/* Low Stock Alerts */}
      {items.filter(i => i.status === 'Low Stock').length > 0 && (
        <div className="space-y-2">
          {items.filter(i => i.status === 'Low Stock').map(item => (
            <div key={item.id} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 flex items-center gap-3 text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="text-foreground"><strong>{item.crop}</strong> ({item.batchNo}) — Only {(item.available / 1000).toFixed(1)} T available</span>
              <button onClick={() => setSelectedItem(item)} className="ml-auto text-xs text-brand-deep font-medium hover:underline flex items-center gap-1">
                View <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Inventory Movement Chart */}
      <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
        <h3 className="font-bold text-foreground mb-4">Inventory Movement (Last 10 Days)</h3>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={movement} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, fontSize: 12 }} />
              <Bar dataKey="incoming" fill="#3F6B3F" radius={[4, 4, 0, 0]} name="Incoming (KG)" />
              <Bar dataKey="outgoing" fill="#9CCB45" radius={[4, 4, 0, 0]} name="Outgoing (KG)" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
          aria-label="Filter by status"
        >
          <option value="All">All Status</option>
          <option value="In Stock">In Stock</option>
          <option value="Low Stock">Low Stock</option>
          <option value="Reserved">Reserved</option>
          <option value="In Transit">In Transit</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
          aria-label="Sort inventory"
        >
          <option value="crop">Sort: Crop A–Z</option>
          <option value="batch">Sort: Batch no.</option>
          <option value="stock">Sort: Total stock</option>
          <option value="available">Sort: Available</option>
        </select>
      </div>

      {/* Inventory list with check-all selection.
          Selecting here drives the bulk actions below, and the state readout
          prints the live counts + ids so the behaviour can be verified on
          screen without devtools. */}
      <CheckAllPanel<InventoryRow>
        title="Inventory"
        subtitle="Select batches to reserve, list or write off in bulk"
        noun="batch"
        plural="batches"
        items={filteredInventory}
        allIds={allIds}
        getId={(item) => item.id}
        searchText={(item) => `${item.crop} ${item.variety} ${item.batchNo} ${item.storageLocation} ${item.status}`}
        columns={[
          { key: 'crop', label: 'Crop / Batch', className: 'flex-1' },
          { key: 'stock', label: 'Stock', className: 'w-40' },
          { key: 'store', label: 'Storage', className: 'w-40 hidden lg:block' },
          { key: 'status', label: 'Status', className: 'w-24' },
          { key: 'actions', label: '', className: 'w-16' },
        ]}
        bulkActions={
          <BulkActions
            selected={selectedIds}
            rows={filteredInventory}
            allSelected={allOnPageSelected}
            onDone={clearSelection}
            onReserve={handleReserve}
            busy={reserving}
          />
        }
        onSelectionChange={handleSelectionChange}
        clearSignal={clearSignal}
        renderCells={(item) => (
          <>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-foreground truncate">{item.crop}</div>
              <div className="text-xs text-foreground-secondary truncate">
                {item.variety} · {item.batchNo}
              </div>
            </div>
            <div className="w-40 shrink-0">
              <div className="flex justify-between text-[11px] text-foreground-secondary mb-1">
                <span>{(item.available / 1000).toFixed(1)} T avail</span>
                <span>{(item.totalStock / 1000).toFixed(1)} T</span>
              </div>
              <div className="h-1.5 bg-[#EEF3E8] rounded-full overflow-hidden">
                <div
                  className="h-full bg-brand-deep rounded-full"
                  style={{ width: `${item.totalStock === 0 ? 0 : (item.available / item.totalStock) * 100}%` }}
                />
              </div>
            </div>
            <div className="w-40 shrink-0 hidden lg:block text-xs text-foreground-secondary truncate">
              <Warehouse className="w-3.5 h-3.5 inline mr-1" />
              {item.storageLocation}
            </div>
            <div className="w-24 shrink-0">
              <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${STATUS_CONFIG[item.status].bg} ${STATUS_CONFIG[item.status].color}`}>
                {item.status}
              </span>
            </div>
            <button
              onClick={() => setSelectedItem(item)}
              aria-label={`View details for ${item.crop} ${item.batchNo}`}
              className="w-16 shrink-0 h-8 rounded-lg border border-border text-xs font-medium text-foreground hover:border-brand-fresh flex items-center justify-center gap-1"
            >
              View <ChevronRight className="w-3 h-3" />
            </button>
          </>
        )}
      />

      {/* Crop-wise Summary */}
      <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
        <h3 className="font-bold text-foreground mb-4">Crop-wise Stock Summary</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {cropSummary.map((c) => (
            <div key={c.crop} className="p-3 rounded-xl bg-[#F5F6EF] border border-border/40">
              <div className="text-sm font-medium text-foreground mb-1">{c.crop}</div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-foreground-secondary">Available</span>
                <span className="text-xs font-mono font-medium text-brand-deep">{(c.available / 1000).toFixed(1)} T</span>
              </div>
              <div className="h-1.5 bg-[#EEF3E8] rounded-full overflow-hidden mt-1">
                <div className="h-full bg-brand-deep rounded-full" style={{ width: `${(c.available / c.total) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Detail Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedItem(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <div>
                <h3 className="text-lg font-semibold text-foreground">{selectedItem.crop}</h3>
                <p className="text-sm text-foreground-secondary">{selectedItem.variety} · {selectedItem.batchNo}</p>
              </div>
              <button onClick={() => setSelectedItem(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border ${STATUS_CONFIG[selectedItem.status].bg} ${STATUS_CONFIG[selectedItem.status].color}`}>
                  {selectedItem.status}
                </span>
                <span className="text-xs text-foreground-secondary">Quality: {selectedItem.quality}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Total Stock</span><span className="font-medium text-foreground">{(selectedItem.totalStock / 1000).toFixed(1)} T</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Available</span><span className="font-medium text-emerald-600">{(selectedItem.available / 1000).toFixed(1)} T</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Reserved</span><span className="font-medium text-blue-600">{(selectedItem.reserved / 1000).toFixed(1)} T</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Storage</span><span className="font-medium text-foreground">{selectedItem.storageLocation}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Intake Date</span><span className="font-medium text-foreground">{selectedItem.intakeDate}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Expiry Date</span><span className="font-medium text-foreground">{selectedItem.expiryDate}</span></div>
              </div>
              <div>
                <div className="h-3 bg-[#EEF3E8] rounded-full overflow-hidden">
                  <div className="h-full bg-brand-deep rounded-full" style={{ width: `${(selectedItem.available / selectedItem.totalStock) * 100}%` }} />
                </div>
                <div className="flex justify-between mt-1 text-xs text-foreground-secondary">
                  <span>{Math.round((selectedItem.available / selectedItem.totalStock) * 100)}% available</span>
                  <span>{Math.round((selectedItem.reserved / selectedItem.totalStock) * 100)}% reserved</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => { const row = selectedItem; setSelectedItem(null); if (row) handleReserve([row]); }}
                  disabled={reserving}
                  className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground hover:border-brand-fresh disabled:opacity-50"
                >
                  Reserve Stock
                </button>
                <button
                  onClick={() => { setSelectedItem(null); navigate('/fpo/marketplace'); }}
                  className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary"
                >
                  Create Listing
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FpoInventory;
