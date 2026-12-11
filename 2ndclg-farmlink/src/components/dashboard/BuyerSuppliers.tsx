import React, { useState, useMemo, useCallback } from 'react';
import { toast } from './ui';
import {
  Search, Star, MapPin, Phone, Mail, Heart, Eye, X,
  Award, Clock, Package, ChevronRight, TrendingUp, Users,
  MessageSquare, CheckCircle, Truck,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from 'recharts';
import { useBuyerSuppliers, type SupplierProfile } from './buyerLive';
import { httpRequirements } from '../../system/http';
import { downloadCsv } from '../../system/csv';
import {
  CheckAllBar, CheckAllCheckbox, CheckAllStatus, Checkbox, useSelection,
} from '../selection';

/** Favourites survive a reload, unlike the in-memory Set this used to be. */
const FAVOURITES_KEY = 'kisannexus_buyer_supplier_favourites';

function readFavourites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAVOURITES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function persistFavorites(next: Set<string>): void {
  try {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([...next]));
  } catch {
    // Storage full or blocked — the in-memory flag still works this session.
  }
}

const BuyerSuppliers: React.FC = () => {
  const { suppliers: baseSuppliers, performance } = useBuyerSuppliers();
  const [favorites, setFavorites] = useState<Set<string>>(() => readFavourites());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierProfile | null>(null);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);

  // Real RFQ composer. The "Create RFQ" button used to show a toast and do
  // nothing; it now posts a procurement requirement through the same endpoint
  // as the Requirements screen and immediately runs supplier matching.
  const [rfqSupplier, setRfqSupplier] = useState<SupplierProfile | null>(null);
  const [rfqBusy, setRfqBusy] = useState(false);
  const [rfqForm, setRfqForm] = useState({
    cropName: '',
    quantity: '100',
    unit: 'kg',
    qualityRequired: 'A',
    minPrice: '',
    maxPrice: '',
    deliveryLocation: '',
    deliveryWindow: '',
    deadline: '',
    requirements: '',
  });

  const openRfq = (supplier: SupplierProfile) => {
    setRfqSupplier(supplier);
    setRfqForm({
      cropName: supplier.crops[0] ?? 'Tomato',
      quantity: '100',
      unit: 'kg',
      qualityRequired: 'A',
      minPrice: '',
      maxPrice: '',
      deliveryLocation: '',
      deliveryWindow: '',
      deadline: '',
      requirements: '',
    });
  };

  const submitRfq = async () => {
    if (!rfqSupplier) return;
    const quantity = Number(rfqForm.quantity);
    if (!rfqForm.cropName.trim()) return toast.error('Select a crop.');
    if (!Number.isFinite(quantity) || quantity <= 0) return toast.error('Enter a quantity greater than zero.');
    if (!rfqForm.deliveryLocation.trim()) return toast.error('Enter a delivery location.');

    const minPrice = rfqForm.minPrice === '' ? null : Number(rfqForm.minPrice);
    const maxPrice = rfqForm.maxPrice === '' ? null : Number(rfqForm.maxPrice);
    if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
      return toast.error('Minimum price cannot exceed the maximum price.');
    }

    setRfqBusy(true);
    try {
      const res: any = await httpRequirements.create({
        cropName: rfqForm.cropName,
        quantity,
        unit: rfqForm.unit,
        qualityRequired: rfqForm.qualityRequired,
        minPrice,
        maxPrice,
        deliveryLocation: rfqForm.deliveryLocation.trim(),
        deliveryDistrict: rfqForm.deliveryLocation.split(',')[0]?.trim(),
        deliveryWindow: rfqForm.deliveryWindow || undefined,
        deadline: rfqForm.deadline || null,
        requirements: rfqForm.requirements || undefined,
        status: 'OPEN',
      });
      if (!res?.success) {
        toast.error(res?.message ?? 'Could not create the RFQ.');
        return;
      }
      const created = res.data;
      // Run matching right away so the RFQ is actionable from the first paint.
      try { await httpRequirements.match(created.id); } catch { /* matching is best-effort */ }
      toast.success(`RFQ ${created.requirementCode} created for ${rfqSupplier.name}.`);
      setRfqSupplier(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create the RFQ.');
    } finally {
      setRfqBusy(false);
    }
  };

  // Directory rows come from the shared store; "favorite" is a local UI flag.
  const suppliers = useMemo(
    () => baseSuppliers.map((s) => ({ ...s, favorite: favorites.has(s.id) })),
    [baseSuppliers, favorites],
  );

  const filteredSuppliers = useMemo(() => {
    let result = suppliers;
    if (showFavoritesOnly) result = result.filter(s => s.favorite);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(s =>
        s.name.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q) ||
        s.crops.some(c => c.toLowerCase().includes(q))
      );
    }
    return result;
  }, [suppliers, searchQuery, showFavoritesOnly]);

  // Check-all selection over the filtered directory. `allIds` is the whole
  // roster so picks survive a favourites/search filter and the readout can
  // report how many sit outside the current view.
  const filteredIds = useMemo(() => filteredSuppliers.map((s) => s.id), [filteredSuppliers]);
  const allSupplierIds = useMemo(() => suppliers.map((s) => s.id), [suppliers]);
  const {
    selected: selectedIds,
    selectedSet,
    summary,
    toggle: toggleOne,
    toggleAll,
    clear: clearSelection,
    invert: invertSelection,
  } = useSelection({ ids: filteredIds, allIds: allSupplierIds });

  const handleCardCheck = useCallback(
    (id: string, next: boolean) => {
      if (next !== selectedSet.has(id)) toggleOne(id);
    },
    [selectedSet, toggleOne],
  );

  const toggleFavorite = (id: string) => {
    setFavorites(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      persistFavorites(next);
      return next;
    });
  };

  const stats = {
    total: suppliers.length,
    favorites: suppliers.filter(s => s.favorite).length,
    avgQuality: suppliers.length ? Math.round(suppliers.reduce((s, sup) => s + sup.qualityScore, 0) / suppliers.length) : 0,
    avgReliability: suppliers.length ? Math.round(suppliers.reduce((s, sup) => s + sup.reliabilityScore, 0) / suppliers.length) : 0,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[#18221C]">Supplier / FPO Directory</h1>
          <p className="text-xs text-[#687268]">Manage your network of verified FPO suppliers</p>
        </div>
        <button onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
          className={`h-10 px-4 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors ${
            showFavoritesOnly ? 'bg-amber-50 border border-amber-200 text-amber-700' : 'border border-[rgba(30,50,30,0.12)] bg-white text-[#18221C] hover:border-[#3F6B3F]'
          }`}>
          <Star className="w-4 h-4" fill={showFavoritesOnly ? 'currentColor' : 'none'} /> Favorites
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-4">
          <div className="text-xs text-[#687268] mb-1">Total Suppliers</div>
          <div className="text-lg font-bold text-[#18221C] font-mono">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-4">
          <div className="text-xs text-[#687268] mb-1">Favorites</div>
          <div className="text-lg font-bold text-amber-600 font-mono">{stats.favorites}</div>
        </div>
        <div className="rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-4">
          <div className="text-xs text-[#687268] mb-1">Avg Quality</div>
          <div className="text-lg font-bold text-emerald-600 font-mono">{stats.avgQuality}%</div>
        </div>
        <div className="rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-4">
          <div className="text-xs text-[#687268] mb-1">Avg Reliability</div>
          <div className="text-lg font-bold text-[#3F6B3F] font-mono">{stats.avgReliability}%</div>
        </div>
      </div>

      {/* Search + check-all toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A938A] absolute" />
          <input type="text" placeholder="Search by name, location, or crop..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" />
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-[#687268]" data-testid="suppliers-rowcount">
            {filteredSuppliers.length} of {suppliers.length} suppliers
          </span>
          <CheckAllCheckbox
            summary={summary}
            onToggleAll={toggleAll}
            noun="suppliers"
            testId="suppliers-check-all"
          />
        </div>
      </div>

      {/* Check-all selection state: raw tri-state, counts and live ids. */}
      <CheckAllStatus
        summary={summary}
        selectedIds={selectedIds}
        idPrefix="suppliers-check-all"
        testId="suppliers-check-all-status"
      />

      <CheckAllBar
        summary={summary}
        noun="supplier"
        onClear={clearSelection}
        onInvert={invertSelection}
        idPrefix="suppliers-check-all"
        testId="suppliers-check-all-bar"
        actions={
          <>
            <button
              onClick={() => {
                const picked = filteredSuppliers.filter((s) => selectedSet.has(s.id));
                if (!picked.length) {
                  toast.error('Select at least one supplier.');
                  return;
                }
                // Contact details in a file the buyer can act on from a phone.
                const saved = downloadCsv(
                  picked,
                  [
                    { header: 'Supplier', value: (s) => s.name },
                    { header: 'Contact person', value: (s) => s.contactPerson },
                    { header: 'Location', value: (s) => s.location },
                    { header: 'Phone', value: (s) => s.phone },
                    { header: 'Crops', value: (s) => s.crops.join('; ') },
                    { header: 'Quality %', value: (s) => s.qualityScore },
                    { header: 'Reliability %', value: (s) => s.reliabilityScore },
                  ],
                  'buyer-supplier-contacts.csv',
                );
                toast.success(`Exported ${saved} contact${saved === 1 ? '' : 's'}.`);
                clearSelection();
              }}
              className="h-8 rounded-lg border border-border bg-white px-3 text-xs font-medium text-foreground hover:border-brand-primary"
              data-testid="suppliers-bulk-message"
            >
              <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" /> Export contacts</span>
            </button>
            <button
              onClick={() => {
                const picked = filteredSuppliers.filter((s) => selectedSet.has(s.id));
                if (!picked.length) {
                  toast.error('Select at least one supplier.');
                  return;
                }
                // Favourites are persisted, so the flag survives a reload.
                setFavorites((prev) => {
                  const next = new Set(prev);
                  picked.forEach((s) => next.add(s.id));
                  persistFavorites(next);
                  return next;
                });
                toast.success(`Added ${picked.length} supplier(s) to favourites.`);
                clearSelection();
              }}
              className="h-8 rounded-lg bg-brand-deep px-3 text-xs font-medium text-white hover:bg-brand-primary"
              data-testid="suppliers-bulk-favorite"
            >
              Add to favourites
            </button>
          </>
        }
      />

      {/* Supplier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredSuppliers.length === 0 ? (
          <p className="col-span-full rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-10 text-center text-sm text-[#8A938A]">
            No suppliers match the current filters.
          </p>
        ) : filteredSuppliers.map((supplier) => {
          const checked = selectedSet.has(supplier.id);
          return (
          <div
            key={supplier.id}
            className={`rounded-2xl border bg-white p-4 transition-shadow ${checked ? 'border-[#3F6B3F] ring-1 ring-[#3F6B3F]/30' : 'border-[rgba(30,50,30,0.12)] hover:shadow-md'}`}
            data-testid="supplier-card"
            data-row-id={supplier.id}
            data-checked={checked ? 'true' : 'false'}
          >
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={checked}
                  onChange={(next) => handleCardCheck(supplier.id, next)}
                  label={`Select supplier ${supplier.name}`}
                  testId={`supplier-check-${supplier.id}`}
                />
                <div className="w-10 h-10 rounded-full bg-[#EEF3E8] grid place-items-center text-[#3F6B3F] font-bold text-sm">
                  {supplier.name.charAt(0)}
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-[#18221C]">{supplier.name}</h4>
                  <p className="text-xs text-[#687268] flex items-center gap-1"><MapPin className="w-3 h-3" /> {supplier.location}</p>
                </div>
              </div>
              <button onClick={() => toggleFavorite(supplier.id)} className="p-1">
                <Star className={`w-4 h-4 ${supplier.favorite ? 'text-amber-500 fill-amber-500' : 'text-[#8A938A]'}`} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="text-center p-2 rounded-lg bg-[#F5F6EF]">
                <div className="text-xs text-[#8A938A]">Quality</div>
                <div className="text-sm font-bold text-emerald-600 font-mono">{supplier.qualityScore}%</div>
              </div>
              <div className="text-center p-2 rounded-lg bg-[#F5F6EF]">
                <div className="text-xs text-[#8A938A]">Reliability</div>
                <div className="text-sm font-bold text-[#3F6B3F] font-mono">{supplier.reliabilityScore}%</div>
              </div>
              <div className="text-center p-2 rounded-lg bg-[#F5F6EF]">
                <div className="text-xs text-[#8A938A]">Orders</div>
                <div className="text-sm font-bold text-[#18221C] font-mono">{supplier.completedOrders}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1 mb-3">
              {supplier.crops.slice(0, 4).map(crop => (
                <span key={crop} className="text-[10px] px-2 py-0.5 rounded-full bg-[#EEF3E8] text-[#3F6B3F] font-medium">{crop}</span>
              ))}
              {supplier.crops.length > 4 && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F5F6EF] text-[#687268]">+{supplier.crops.length - 4}</span>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-[#687268] mb-3">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" /> {supplier.avgDeliveryTime ? `${supplier.avgDeliveryTime} days avg` : 'No deliveries yet'}
              </span>
              <span className="flex items-center gap-1"><Truck className="w-3 h-3" /> {supplier.distance ? `${supplier.distance} km` : supplier.state}</span>
            </div>

            <div className="flex gap-2">
              <button onClick={() => setSelectedSupplier(supplier)} className="flex-1 h-8 rounded-lg bg-[#3F6B3F] text-white text-xs font-medium hover:bg-[#2d5a3d] flex items-center justify-center gap-1">
                <Eye className="w-3 h-3" /> View
              </button>
              <a
                href={supplier.phone ? `tel:${supplier.phone}` : undefined}
                aria-label={`Call ${supplier.name}`}
                className={`h-8 px-3 rounded-lg border border-[rgba(30,50,30,0.12)] flex items-center justify-center hover:border-[#3F6B3F] ${supplier.phone ? '' : 'opacity-40 pointer-events-none'}`}
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#687268]" />
              </a>
            </div>
          </div>
          );
        })}
      </div>

      {filteredSuppliers.length === 0 && (
        <div className="text-center py-12 text-sm text-[#8A938A]">
          <Users className="w-8 h-8 mx-auto mb-2 opacity-30" />
          <p>No suppliers found matching your criteria.</p>
        </div>
      )}

      {/* AI Recommendations */}
      <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-5">
        <div className="flex items-center gap-2 mb-3">
          <TrendingUp className="w-4 h-4 text-violet-600" />
          <h3 className="text-sm font-semibold text-[#18221C]">AI Supplier Recommendations</h3>
        </div>
        <p className="text-xs text-[#687268] mb-3">Based on your procurement patterns, these FPOs match your quality and pricing requirements:</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {suppliers.filter(s => s.qualityScore >= 90 && !s.favorite).slice(0, 2).map(s => (
            <div key={s.id} className="flex items-center justify-between p-3 rounded-lg bg-white border border-violet-100">
              <div>
                <span className="text-sm font-medium text-[#18221C]">{s.name}</span>
                <span className="text-xs text-[#687268] ml-2">Quality: {s.qualityScore}%</span>
              </div>
              <button onClick={() => toggleFavorite(s.id)} className="text-xs text-violet-600 font-medium hover:underline">Add to Favorites</button>
            </div>
          ))}
        </div>
      </div>

      {/* Supplier Detail Modal */}
      {selectedSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedSupplier(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="h-32 bg-[#EEF3E8] relative overflow-hidden">
              {selectedSupplier.image ? (
                <img src={selectedSupplier.image} alt={selectedSupplier.name} className="w-full h-full object-cover" />
              ) : (
                <div className="grid h-full w-full place-items-center text-[#3F6B3F]">
                  <Users className="w-8 h-8 opacity-40" />
                </div>
              )}
              <button onClick={() => setSelectedSupplier(null)} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-[#18221C]">{selectedSupplier.name}</h3>
                  <p className="text-sm text-[#687268] flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {selectedSupplier.location}</p>
                </div>
                <button onClick={() => toggleFavorite(selectedSupplier.id)} className="p-2">
                  <Star className={`w-5 h-5 ${selectedSupplier.favorite ? 'text-amber-500 fill-amber-500' : 'text-[#8A938A]'}`} />
                </button>
              </div>

              <p className="text-sm text-[#687268]">{selectedSupplier.description}</p>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Contact</span><span className="font-medium text-[#18221C]">{selectedSupplier.contactPerson}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Phone</span><span className="font-mono text-[#18221C]">{selectedSupplier.phone}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Partner Since</span><span className="font-mono text-[#18221C]">{selectedSupplier.since}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Region</span><span className="font-mono text-[#18221C]">{selectedSupplier.state}</span></div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="text-center p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <Award className="w-4 h-4 text-emerald-600 mx-auto mb-1" />
                  <div className="text-lg font-bold text-emerald-700 font-mono">{selectedSupplier.qualityScore}%</div>
                  <div className="text-[10px] text-[#687268]">Quality</div>
                </div>
                <div className="text-center p-3 rounded-xl bg-blue-50 border border-blue-200">
                  <CheckCircle className="w-4 h-4 text-blue-600 mx-auto mb-1" />
                  <div className="text-lg font-bold text-blue-700 font-mono">{selectedSupplier.reliabilityScore}%</div>
                  <div className="text-[10px] text-[#687268]">Reliability</div>
                </div>
                <div className="text-center p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <Package className="w-4 h-4 text-amber-600 mx-auto mb-1" />
                  <div className="text-lg font-bold text-amber-700 font-mono">{selectedSupplier.completedOrders}</div>
                  <div className="text-[10px] text-[#687268]">Orders</div>
                </div>
              </div>

              {/* Performance Chart */}
              <div>
                <span className="text-xs font-medium text-[#687268] block mb-2">Performance Trend (6 months)</span>
                <div className="h-32">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={performance}>
                      <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#8A938A' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#8A938A' }} axisLine={false} tickLine={false} domain={[80, 100]} />
                      <Tooltip />
                      <Line type="monotone" dataKey="quality" stroke="#3F6B3F" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="delivery" stroke="#3b82f6" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="price" stroke="#f59e0b" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex gap-4 justify-center text-[10px]">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#3F6B3F]" /> Quality</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" /> Delivery</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Price</span>
                </div>
              </div>

              <div>
                <span className="text-xs font-medium text-[#687268] block mb-2">Crops Supplied</span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedSupplier.crops.map(crop => (
                    <span key={crop} className="text-xs px-3 py-1 rounded-full bg-[#EEF3E8] text-[#3F6B3F] font-medium">{crop}</span>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <a
                  href={selectedSupplier.phone ? `tel:${selectedSupplier.phone}` : undefined}
                  className={`flex-1 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] text-sm font-medium text-[#18221C] hover:border-[#3F6B3F] flex items-center justify-center gap-2 ${selectedSupplier.phone ? '' : 'opacity-40 pointer-events-none'}`}
                >
                  <Phone className="w-4 h-4" /> Contact
                </a>
                <button onClick={() => openRfq(selectedSupplier)} className="flex-1 h-10 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] flex items-center justify-center gap-2">
                  Create RFQ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RFQ composer — real POST /buyer/requirements */}
      {rfqSupplier && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm"
          onClick={() => { if (!rfqBusy) setRfqSupplier(null); }}
        >
          <div
            className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-[rgba(30,50,30,0.08)]">
              <div>
                <h3 className="text-base font-semibold text-[#18221C]">Create RFQ</h3>
                <p className="text-xs text-[#687268]">Send a procurement requirement to {rfqSupplier.name}</p>
              </div>
              <button
                onClick={() => { if (!rfqBusy) setRfqSupplier(null); }}
                className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"
                aria-label="Close RFQ form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#687268]">Crop</span>
                  <select
                    value={rfqForm.cropName}
                    onChange={(e) => setRfqForm((f) => ({ ...f, cropName: e.target.value }))}
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
                  >
                    {(rfqSupplier.crops.length ? rfqSupplier.crops : ['Tomato', 'Onion', 'Wheat']).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#687268]">Quantity</span>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="number"
                      min="1"
                      value={rfqForm.quantity}
                      onChange={(e) => setRfqForm((f) => ({ ...f, quantity: e.target.value }))}
                      className="flex-1 h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
                    />
                    <select
                      value={rfqForm.unit}
                      onChange={(e) => setRfqForm((f) => ({ ...f, unit: e.target.value }))}
                      className="w-20 h-10 px-2 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
                    >
                      {['kg', 'qtl', 'tonne'].map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#687268]">Min price (₹/{rfqForm.unit})</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="Optional"
                    value={rfqForm.minPrice}
                    onChange={(e) => setRfqForm((f) => ({ ...f, minPrice: e.target.value }))}
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#687268]">Max price (₹/{rfqForm.unit})</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="Optional"
                    value={rfqForm.maxPrice}
                    onChange={(e) => setRfqForm((f) => ({ ...f, maxPrice: e.target.value }))}
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-[#687268]">Delivery location *</span>
                <input
                  type="text"
                  placeholder="e.g. Vashi, Navi Mumbai"
                  value={rfqForm.deliveryLocation}
                  onChange={(e) => setRfqForm((f) => ({ ...f, deliveryLocation: e.target.value }))}
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#687268]">Quality grade</span>
                  <select
                    value={rfqForm.qualityRequired}
                    onChange={(e) => setRfqForm((f) => ({ ...f, qualityRequired: e.target.value }))}
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
                  >
                    {['A', 'B', 'C'].map((g) => <option key={g} value={g}>Grade {g}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#687268]">Deadline</span>
                  <input
                    type="date"
                    value={rfqForm.deadline}
                    onChange={(e) => setRfqForm((f) => ({ ...f, deadline: e.target.value }))}
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-[#687268]">Notes</span>
                <textarea
                  rows={2}
                  placeholder="Packaging, shelf-life or delivery instructions"
                  value={rfqForm.requirements}
                  onChange={(e) => setRfqForm((f) => ({ ...f, requirements: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
                />
              </label>
            </div>

            <div className="flex gap-2 p-5 pt-0">
              <button
                onClick={() => { if (!rfqBusy) setRfqSupplier(null); }}
                className="flex-1 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] text-sm font-medium text-[#18221C] hover:border-[#3F6B3F]"
              >
                Cancel
              </button>
              <button
                onClick={submitRfq}
                disabled={rfqBusy}
                className="flex-1 h-10 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] disabled:opacity-60"
              >
                {rfqBusy ? 'Publishing…' : 'Publish RFQ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BuyerSuppliers;
