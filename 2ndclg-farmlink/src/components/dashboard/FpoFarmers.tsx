import React, { useState, useMemo, useCallback } from 'react';
import { toast } from './ui';
import {
  Search, Filter, Plus, Users, MapPin, Phone, Award, Package,
  ChevronRight, X, Calendar, TrendingUp, Eye, Edit3, Wheat,
  Leaf, CheckCircle, Clock, Loader2, FileDown, Trash2,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { useFpoFarmers, type MemberFarmerRow } from './fpoLive';
import { CheckAllPanel, type Id } from '../selection';
import { downloadCsv } from '../../system/csv';
import { httpFpo } from '../../system/http';
import { syncNow } from '../../system/backend-sync';

const BulkActions: React.FC<{ selected: Id[]; rows: MemberFarmerRow[]; onDone: () => void }> = ({ selected, rows, onDone }) => (
  <>
    <button
      onClick={() => {
        const picked = rows.filter((r) => selected.includes(r.id));
        if (!picked.length) {
          toast.error('Select at least one member to export.');
          return;
        }
        const saved = downloadCsv(
          picked,
          [
            { header: 'Farmer', value: (r) => r.name },
            { header: 'Village', value: (r) => r.village },
            { header: 'Location', value: (r) => r.location },
            { header: 'Phone', value: (r) => r.phone },
            { header: 'Crops', value: (r) => r.crops.join('; ') },
            { header: 'Total (kg)', value: (r) => r.totalQuantity },
            { header: 'Grade', value: (r) => r.quality },
            { header: 'Land', value: (r) => r.landArea },
            { header: 'Status', value: (r) => r.status },
          ],
          'fpo-members-selection.csv',
        );
        toast.success(`Exported ${saved} member${saved === 1 ? '' : 's'}.`);
        onDone();
      }}
      className="h-8 px-3 rounded-lg bg-brand-deep text-white text-xs font-medium hover:bg-brand-primary flex items-center gap-1"
      data-testid="bulk-export"
    >
      <FileDown className="w-3 h-3" /> Export
    </button>
    <a
      href={`tel:${rows.filter((r) => selected.includes(r.id))[0]?.phone || ''}`}
      className={`h-8 px-3 rounded-lg border border-border bg-white text-xs font-medium flex items-center gap-1 hover:border-brand-fresh ${
        rows.filter((r) => selected.includes(r.id) && r.phone).length === 1 ? 'text-foreground' : 'text-foreground-muted pointer-events-none opacity-50'
      }`}
      data-testid="bulk-call"
    >
      <Phone className="w-3 h-3" /> Call member
    </a>
  </>
);

const FpoFarmers: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState('All');
  const [cropFilter, setCropFilter] = useState('All');
  const [selectedFarmer, setSelectedFarmer] = useState<MemberFarmerRow | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showRecordCollection, setShowRecordCollection] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Id[]>([]);
  // Bumped after a bulk action so the panel drops its own selection too; see
  // the note in FpoInventory — resetting only the mirror leaves rows checked.
  const [clearSignal, setClearSignal] = useState(0);

  // Form state for the two write actions. Both call the backend; neither is a
  // toast-only stub any more.
  const [farmerCode, setFarmerCode] = useState('');
  const [addingFarmer, setAddingFarmer] = useState(false);
  const [collection, setCollection] = useState({
    farmerId: '',
    crop: 'Wheat',
    quantity: '',
    price: '',
    grade: 'A',
    notes: '',
  });
  const [savingCollection, setSavingCollection] = useState(false);

  // The member roster comes from the shared store (fpoFarmers -> farmers ->
  // users/farms/produce), so a farmer added or a collection recorded anywhere in
  // the app shows up here immediately.
  const farmers = useFpoFarmers();

  const allFarmerIds = useMemo(() => farmers.map((f) => f.id), [farmers]);

  // Every crop the roster actually supplies, for the filter dropdown.
  const cropOptions = useMemo(
    () => [...new Set(farmers.flatMap((f) => f.crops))].filter(Boolean).sort(),
    [farmers],
  );

  const filteredFarmers = useMemo(() => {
    let result = farmers;
    if (statusFilter !== 'All') result = result.filter(f => f.status === statusFilter);
    if (cropFilter !== 'All') result = result.filter(f => f.crops.includes(cropFilter));
    return result;
  }, [farmers, statusFilter, cropFilter]);

  const handleSelectionChange = useCallback((ids: Id[]) => setSelectedIds(ids), []);
  const clearSelection = useCallback(() => {
    setSelectedIds([]);
    setClearSignal((n) => n + 1);
  }, []);

  const stats = useMemo(() => ({
    total: farmers.length,
    active: farmers.filter(f => f.status === 'Active').length,
    pending: farmers.filter(f => f.status === 'Pending').length,
    totalQuantity: farmers.reduce((s, f) => s + f.totalQuantity, 0),
  }), [farmers]);

  const topFarmers = [...farmers].sort((a, b) => b.totalQuantity - a.totalQuantity).slice(0, 5);

  // Attach an existing farmer account to this FPO by their farmer ID code.
  // The backend links membership by tagging the farmer's listings with this
  // FPO, so the code (not a name) is what it needs.
  const handleAddFarmer = async () => {
    const code = farmerCode.trim();
    if (!code) {
      toast.error('Enter the farmer ID code.');
      return;
    }
    setAddingFarmer(true);
    try {
      const res = await httpFpo.addFarmer(code);
      if (!res?.success) {
        toast.error(res?.message || 'Could not add that farmer.');
        return;
      }
      await syncNow();
      toast.success(`Farmer ${code} added.`);
      setFarmerCode('');
      setShowAddForm(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add that farmer.');
    } finally {
      setAddingFarmer(false);
    }
  };

  const [removingId, setRemovingId] = useState('');

  // Detach a member: the backend unlinks their listings from this FPO
  // (DELETE /fpo/farmers/:id). There was previously no way to remove a member
  // from this screen at all.
  const handleRemoveFarmer = async (farmer: MemberFarmerRow) => {
    if (!window.confirm(`Remove ${farmer.name} from this FPO? Their listings will no longer be attributed to this FPO.`)) return;
    setRemovingId(farmer.id);
    try {
      const res = await httpFpo.removeFarmer(farmer.id);
      if (!res?.success) {
        toast.error(res?.message || 'Could not remove the farmer.');
        return;
      }
      await syncNow();
      toast.success(`${farmer.name} removed from the FPO.`);
      if (selectedFarmer?.id === farmer.id) setSelectedFarmer(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove the farmer.');
    } finally {
      setRemovingId('');
    }
  };

  // Recording a collection publishes the harvested quantity as FPO stock under
  // the selected member, which is what the backend models a collection as.
  const handleRecordCollection = async () => {
    const farmerId = collection.farmerId || selectedFarmer?.id || '';
    const qty = Number(collection.quantity);
    const price = Number(collection.price);
    if (!farmerId) {
      toast.error('Choose the farmer this collection came from.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error('Enter a quantity greater than zero.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      toast.error('Enter the price per unit.');
      return;
    }
    setSavingCollection(true);
    try {
      const res = await httpFpo.createListing({
        cropName: collection.crop,
        quantity: qty,
        expectedPrice: price,
        // Attribute the collection to the member it was recorded for, not to
        // whichever member the backend happens to list first.
        farmerId,
        unit: 'kg',
        qualityGrade: collection.grade,
        harvestDate: new Date().toISOString().slice(0, 10),
        status: 'ACTIVE',
      });
      if (!res?.success) {
        toast.error(res?.message || 'Could not record the collection.');
        return;
      }
      await syncNow();
      toast.success(`Recorded ${qty} kg of ${collection.crop}.`);
      setCollection({ farmerId: '', crop: 'Wheat', quantity: '', price: '', grade: 'A', notes: '' });
      setShowRecordCollection(false);
      setSelectedFarmer(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not record the collection.');
    } finally {
      setSavingCollection(false);
    }
  };

  const openCollectionFor = (farmer: MemberFarmerRow) => {
    setCollection({
      farmerId: farmer.id,
      crop: farmer.crops[0] ?? 'Wheat',
      quantity: '',
      price: '',
      grade: farmer.quality || 'A',
      notes: '',
    });
    setSelectedFarmer(farmer);
    setShowRecordCollection(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Member Farmers</h1>
          <p className="text-sm text-foreground-secondary mt-1">Manage farmer profiles, collections, and contributions</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowRecordCollection(true)} className="px-4 py-2.5 bg-white border border-border rounded-lg text-sm font-medium text-foreground hover:bg-background-secondary transition-colors shadow-sm">
            Record Collection
          </button>
          <button onClick={() => setShowAddForm(true)} className="px-4 py-2.5 bg-brand-deep text-white rounded-lg text-sm font-medium hover:bg-brand-primary transition-colors shadow-sm flex items-center gap-2">
            <Plus className="w-4 h-4" /> Add Farmer
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl p-4 border border-border/70 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-foreground-secondary">Total Members</span>
            <Users className="w-4 h-4 text-brand-deep" />
          </div>
          <div className="text-xl font-bold text-foreground">{stats.total}</div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-emerald-200 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-emerald-600">Active</span>
            <CheckCircle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-emerald-700">{stats.active}</div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-amber-200 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-amber-600">Pending</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-amber-700">{stats.pending}</div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-border/70 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-foreground-secondary">Total Collection</span>
            <Package className="w-4 h-4 text-foreground-muted" />
          </div>
          <div className="text-xl font-bold text-foreground">{(stats.totalQuantity / 1000).toFixed(1)} T</div>
        </div>
      </div>

      {/* Top Contributing Farmers Chart */}
      <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
        <h3 className="font-bold text-foreground mb-4">Top Contributing Farmers</h3>
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topFarmers.map(f => ({ name: f.name.split(' ')[0], quantity: f.totalQuantity / 1000 }))} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}T`} />
              <Tooltip contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, fontSize: 12 }}
                formatter={(v: any) => [`${v} T`, 'Quantity']} />
              <Bar dataKey="quantity" fill="#3F6B3F" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Status filter. Search itself lives in CheckAllPanel so the filtered
          rows and the select-all scope can never drift apart. */}
      <div className="flex flex-col sm:flex-row gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
          aria-label="Filter by status"
        >
          <option value="All">All Status</option>
          <option value="Active">Active</option>
          <option value="Pending">Pending</option>
          <option value="Inactive">Inactive</option>
        </select>
        <select
          value={cropFilter}
          onChange={(e) => setCropFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
          aria-label="Filter by crop"
        >
          <option value="All">All Crops</option>
          {cropOptions.map((crop) => (
            <option key={crop} value={crop}>{crop}</option>
          ))}
        </select>
      </div>

      {/* Members list with check-all selection */}
      <CheckAllPanel<MemberFarmerRow>
        title="Member Farmers"
        subtitle="Select members to message, grade or schedule collections in bulk"
        noun="farmer"
        items={filteredFarmers}
        allIds={allFarmerIds}
        getId={(f) => f.id}
        searchText={(f) => `${f.name} ${f.village} ${f.crops.join(' ')} ${f.status}`}
        columns={[
          { key: 'name', label: 'Farmer', className: 'flex-1' },
          { key: 'village', label: 'Village', className: 'w-40 hidden lg:block' },
          { key: 'qty', label: 'Contribution', className: 'w-32' },
          { key: 'status', label: 'Status', className: 'w-24' },
          { key: 'actions', label: '', className: 'w-32' },
        ]}
        bulkActions={
          <BulkActions selected={selectedIds} rows={filteredFarmers} onDone={clearSelection} />
        }
        onSelectionChange={handleSelectionChange}
        clearSignal={clearSignal}
        renderCells={(farmer) => (
          <>
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="w-9 h-9 rounded-full bg-brand-fresh/20 grid place-items-center text-brand-deep font-bold text-sm shrink-0">
                {farmer.name.charAt(0)}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground truncate">{farmer.name}</div>
                <div className="text-xs text-foreground-secondary truncate">
                  {farmer.id} · {farmer.crops.join(', ')}
                </div>
              </div>
            </div>
            <div className="w-40 shrink-0 hidden lg:block text-xs text-foreground-secondary truncate">
              <MapPin className="w-3.5 h-3.5 inline mr-1" />
              {farmer.village}
            </div>
            <div className="w-32 shrink-0 text-sm font-medium text-brand-deep">
              {(farmer.totalQuantity / 1000).toFixed(1)} T
            </div>
            <div className="w-24 shrink-0">
              <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                farmer.status === 'Active' ? 'bg-emerald-50 text-emerald-700' :
                farmer.status === 'Pending' ? 'bg-amber-50 text-amber-700' :
                'bg-gray-50 text-gray-600'
              }`}>
                {farmer.status}
              </span>
            </div>
            <div className="w-40 shrink-0 flex gap-1.5">
              <button
                onClick={() => setSelectedFarmer(farmer)}
                aria-label={`View ${farmer.name}`}
                className="h-8 px-2.5 rounded-lg border border-border text-xs font-medium text-foreground hover:border-brand-fresh flex items-center gap-1"
              >
                <Eye className="w-3 h-3" /> View
              </button>
              <button
                onClick={() => openCollectionFor(farmer)}
                aria-label={`Record collection for ${farmer.name}`}
                className="h-8 px-2.5 rounded-lg bg-brand-deep text-white text-xs font-medium hover:bg-brand-primary"
              >
                Collect
              </button>
              <button
                onClick={() => void handleRemoveFarmer(farmer)}
                disabled={removingId === farmer.id}
                aria-label={`Remove ${farmer.name} from FPO`}
                className="h-8 px-2.5 rounded-lg border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50 flex items-center gap-1 disabled:opacity-50"
              >
                {removingId === farmer.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />} Remove
              </button>
            </div>
          </>
        )}
      />

      {/* Farmer Detail Modal */}
      {selectedFarmer && !showRecordCollection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedFarmer(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-brand-fresh/20 grid place-items-center text-brand-deep font-bold text-lg">
                  {selectedFarmer.name.charAt(0)}
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-foreground">{selectedFarmer.name}</h3>
                  <p className="text-sm text-foreground-secondary">{selectedFarmer.id} · {selectedFarmer.village}</p>
                </div>
              </div>
              <button onClick={() => setSelectedFarmer(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Phone</span><span className="font-medium text-foreground">{selectedFarmer.phone}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Land Area</span><span className="font-medium text-foreground">{selectedFarmer.landArea}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Join Date</span><span className="font-medium text-foreground">{selectedFarmer.joinDate}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Quality Grade</span><span className="font-medium text-brand-deep">{selectedFarmer.quality}</span></div>
              </div>
              <div>
                <span className="text-xs text-foreground-secondary block mb-2">Crops Supplied</span>
                <div className="flex flex-wrap gap-2">
                  {selectedFarmer.crops.map(crop => (
                    <span key={crop} className="px-3 py-1 rounded-full bg-[#EEF3E8] text-sm font-medium text-brand-deep flex items-center gap-1">
                      {crop === 'Wheat' ? <Wheat className="w-3.5 h-3.5" /> : <Leaf className="w-3.5 h-3.5" />}
                      {crop}
                    </span>
                  ))}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F6EF]">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-foreground-secondary">Total Contribution</span>
                  <span className="text-lg font-bold text-brand-deep">{(selectedFarmer.totalQuantity / 1000).toFixed(1)} T</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => { if (selectedFarmer) openCollectionFor(selectedFarmer); else { setShowRecordCollection(true); } }} className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary">Record Collection</button>
                <button onClick={() => setSelectedFarmer(null)} className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground">Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Farmer Modal */}
      {showAddForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setShowAddForm(false)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <h3 className="text-lg font-semibold text-foreground">Add New Farmer</h3>
              <button onClick={() => setShowAddForm(false)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-foreground-secondary">
                Membership is linked by the farmer's ID code. The farmer must already have an
                account with at least one unassigned produce listing.
              </p>
              <div>
                <label className="text-xs text-foreground-secondary block mb-1">Farmer ID Code *</label>
                <input
                  value={farmerCode}
                  onChange={(e) => setFarmerCode(e.target.value)}
                  placeholder="e.g. FRM-1024"
                  className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={() => { setShowAddForm(false); setFarmerCode(''); }} className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground">Cancel</button>
                <button
                  onClick={handleAddFarmer}
                  disabled={addingFarmer}
                  className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {addingFarmer ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Add Farmer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Collection Modal */}
      {showRecordCollection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => { setShowRecordCollection(false); setSelectedFarmer(null); }}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <h3 className="text-lg font-semibold text-foreground">Record Collection</h3>
              <button onClick={() => { setShowRecordCollection(false); setSelectedFarmer(null); }} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              {selectedFarmer && (
                <div className="p-3 rounded-xl bg-[#EEF3E8] text-sm text-brand-deep">
                  Collecting from: <strong>{selectedFarmer.name}</strong> ({selectedFarmer.village})
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-xs text-foreground-secondary block mb-1">Farmer</label>
                  <select
                    value={collection.farmerId}
                    onChange={(e) => setCollection((c) => ({ ...c, farmerId: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  >
                    <option value="">Select farmer…</option>
                    {farmers.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </div>
                <div><label className="text-xs text-foreground-secondary block mb-1">Crop</label>
                  <select
                    value={collection.crop}
                    onChange={(e) => setCollection((c) => ({ ...c, crop: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  >
                    {['Wheat', 'Tomato', 'Onion', 'Pomegranate', 'Grapes', 'Soybean', 'Potato'].map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-foreground-secondary block mb-1">Quantity (KG)</label>
                  <input
                    type="number"
                    value={collection.quantity}
                    onChange={(e) => setCollection((c) => ({ ...c, quantity: e.target.value }))}
                    placeholder="500"
                    className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  />
                </div>
                <div>
                  <label className="text-xs text-foreground-secondary block mb-1">Price / KG (₹)</label>
                  <input
                    type="number"
                    value={collection.price}
                    onChange={(e) => setCollection((c) => ({ ...c, price: e.target.value }))}
                    placeholder="25"
                    className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-foreground-secondary block mb-1">Quality Grade</label>
                <select
                  value={collection.grade}
                  onChange={(e) => setCollection((c) => ({ ...c, grade: e.target.value }))}
                  className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                >
                  <option value="A+">A+</option><option value="A">A</option><option value="B">B</option><option value="C">C</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-foreground-secondary block mb-1">Notes</label>
                <textarea
                  value={collection.notes}
                  onChange={(e) => setCollection((c) => ({ ...c, notes: e.target.value }))}
                  placeholder="Any observations..."
                  className="w-full h-16 px-3 py-2 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh resize-none"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={() => { setShowRecordCollection(false); setSelectedFarmer(null); }} className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground">Cancel</button>
                <button
                  onClick={handleRecordCollection}
                  disabled={savingCollection}
                  className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {savingCollection ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Record Collection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FpoFarmers;
