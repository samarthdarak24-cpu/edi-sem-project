import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Filter, Plus, Package, TrendingUp, Sprout, Eye, Edit3, Trash2,
  Pause, Copy, ChevronRight, X, Check, AlertCircle, Clock, Leaf,
  Thermometer, Calendar, ArrowRight, ShoppingCart, Award, BarChart3,
} from 'lucide-react';
import { GlassCard } from '../ui/GlassCard';
import { Loading } from '../ui/Loading';
import { ErrorState } from '../ui/ErrorState';
import { db } from '../../system/store';
import { useSystem } from '../../system/SystemContext';
import { getActorIds } from '../../system/session';
import { httpFarmer } from '../../system/http';
import { imagesFor } from '../../system/cropImages';
import { syncNow } from '../../system/backend-sync';
import type { ProduceListing } from '../../system/types';
import { CheckAllBar, CheckAllCheckbox, CheckAllStatus, Checkbox } from '../selection/CheckboxUI';
import { useSelection } from '../selection/useSelection';
import { FairPriceCard, type SuggestedBand } from '../FairPriceCard';
import { VoiceInput } from '../VoiceInput';
import { useLang } from '../../i18n/index.ts';

import {
  CROP_IMAGES,
  type Produce, type ProduceStatus, type ListingStatus,
} from './produceData';

type StatusFilter = 'ALL' | ProduceStatus;
type SortBy = 'newest' | 'oldest' | 'highest_qty' | 'lowest_qty' | 'highest_price' | 'nearest_harvest';

const STATUS_CONFIG: Record<ProduceStatus, { label: string; color: string; bg: string }> = {
  GROWING: { label: 'Growing', color: 'text-green-700', bg: 'bg-green-50 border-green-200' },
  READY_TO_HARVEST: { label: 'Ready to Harvest', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  HARVESTED: { label: 'Harvested', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  LISTED: { label: 'Listed', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  PARTIALLY_SOLD: { label: 'Partially Sold', color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200' },
  SOLD: { label: 'Sold', color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200' },
};

const LISTING_CONFIG: Record<ListingStatus, { label: string; icon: React.ReactNode; color: string }> = {
  LISTED: { label: 'Listed', icon: <Check className="w-3 h-3" />, color: 'text-emerald-600' },
  NOT_LISTED: { label: 'Not Listed', icon: <Clock className="w-3 h-3" />, color: 'text-gray-500' },
  EXPIRING: { label: 'Expiring', icon: <AlertCircle className="w-3 h-3" />, color: 'text-amber-600' },
  SOLD: { label: 'Sold', icon: <Check className="w-3 h-3" />, color: 'text-blue-600' },
};

const formatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const currencyFormatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08, delayChildren: 0.05 } },
};

const item = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] } },
};

const SkeletonCard: React.FC = () => (
  <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5 animate-pulse">
    <div className="h-32 bg-[#E7ECE2] rounded-xl mb-4" />
    <div className="h-4 w-24 bg-[#E7ECE2] rounded mb-2" />
    <div className="h-3 w-32 bg-[#E7ECE2] rounded mb-3" />
    <div className="h-6 w-20 bg-[#E7ECE2] rounded" />
  </div>
);

/**
 * Crop lifecycle inside the farmer's own inventory.
 *
 * The backend stores the marketplace listing state (DRAFT/ACTIVE/SOLD_OUT/…),
 * not the crop lifecycle. Mapping every ACTIVE row to "Listed" left the
 * Growing / Ready / Harvested / Partial / Sold tabs empty even when the farmer
 * had drafts, partly sold stock and sold-out rows. Derive the lifecycle from
 * real quantities and the harvest date instead.
 */
function produceStatusFrom(l: {
  status?: string | null;
  quantity?: number | null;
  availableQuantity?: number | null;
  harvestDate?: string | null;
}): ProduceStatus {
  const status = String(l.status ?? '').toUpperCase();
  const quantity = Number(l.quantity ?? 0);
  const available = Number(l.availableQuantity ?? quantity);

  if (status === 'SOLD_OUT' || available <= 0) return 'SOLD';
  if (quantity > 0 && available < quantity) return 'PARTIALLY_SOLD';

  if (status === 'DRAFT') {
    const harvest = l.harvestDate ? new Date(l.harvestDate).getTime() : NaN;
    if (!Number.isFinite(harvest)) return 'GROWING';
    const days = Math.ceil((harvest - Date.now()) / 864e5);
    if (days > 7) return 'GROWING';
    if (days >= 0) return 'READY_TO_HARVEST';
    return 'HARVESTED';
  }

  if (status === 'EXPIRED' || status === 'CANCELLED') return 'HARVESTED';
  if (status === 'RESERVED') return 'PARTIALLY_SOLD';
  return 'LISTED';
}

/**
 * Map a store/API ProduceListing to the Produce view-model this page expects.
 * Reserved/sold are derived from the synced orders for this listing:
 * reserved = quantities on in-flight orders, sold = quantities on delivered
 * orders. Available comes from the backend-maintained availableQuantity
 * (total − reserved − sold), so the three always reconcile.
 */
function listingToProduce(l: ProduceListing, orders?: Array<{ status: string; items: Array<{ produceId: string; quantity: number }> }>): Produce {
  const reservedQuantity = (orders ?? [])
    .filter((o) => ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED'].includes(o.status))
    .flatMap((o) => o.items)
    .filter((i) => i.produceId === l.id)
    .reduce((s, i) => s + Number(i.quantity ?? 0), 0);
  const soldQuantity = (orders ?? [])
    .filter((o) => o.status === 'DELIVERED')
    .flatMap((o) => o.items)
    .filter((i) => i.produceId === l.id)
    .reduce((s, i) => s + Number(i.quantity ?? 0), 0);
  const statusMap: Record<string, ProduceStatus> = {
    ACTIVE: 'LISTED',
    RESERVED: 'PARTIALLY_SOLD',
    SOLD_OUT: 'SOLD',
    EXPIRED: 'HARVESTED',
    CANCELLED: 'HARVESTED',
    DRAFT: 'GROWING',
  };
  const listingMap: Record<string, ListingStatus> = {
    ACTIVE: 'LISTED',
    RESERVED: 'LISTED',
    SOLD_OUT: 'SOLD',
    EXPIRED: 'EXPIRING',
    CANCELLED: 'NOT_LISTED',
    DRAFT: 'NOT_LISTED',
  };
  const cropImage = imagesFor(l)[0] || CROP_IMAGES[l.cropName] || '';
  return {
    id: l.id,
    crop: l.cropName,
    variety: l.variety || 'Standard',
    farm: l.location,
    quantity: Number(l.quantity ?? 0),
    availableQuantity: Number(l.availableQuantity ?? l.quantity ?? 0),
    listedQuantity: reservedQuantity,
    reservedQuantity,
    soldQuantity,
    status: produceStatusFrom(l) || statusMap[l.status] || 'HARVESTED',
    listingStatus: listingMap[l.status] || 'NOT_LISTED',
    quality: l.qualityGrade,
    qualityScore: l.qualityScore,
    harvestDate: l.harvestDate || '',
    expectedPrice: l.expectedPrice,
    marketPrice: Math.round(l.expectedPrice * 1.1),
    minPrice: l.minimumPrice || Math.round(l.expectedPrice * 0.85),
    // `cropImage` already resolves uploaded photos via imagesFor(); indexing
    // l.images directly yields "[" when the API/store hands back a JSON string.
    image: cropImage,
    views: 0,
    buyerInterest: 0,
    bestOffer: 0,
    createdAt: l.createdAt,
  } as Produce;
}

export const ProducePage: React.FC = () => {
  const { version } = useSystem();
  const { lang } = useLang();
  const [voiceNote, setVoiceNote] = useState('');
  const [error, setError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [selectedProduce, setSelectedProduce] = useState<Produce | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [editingDetail, setEditingDetail] = useState(false);
  const [editQty, setEditQty] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [showAddProduce, setShowAddProduce] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [savingProduce, setSavingProduce] = useState(false);
  const [produceFormError, setProduceFormError] = useState('');
  const [produceForm, setProduceForm] = useState({
    cropName: 'Tomato',
    variety: '',
    description: '',
    quantity: '',
    unit: 'kg',
    harvestDate: '',
    qualityGrade: 'A',
    expectedPrice: '',
    location: '',
    fpoId: '',
    imageUrl: '',
  });
  const EMPTY_PRODUCE_FORM = { cropName: 'Tomato', variety: '', description: '', quantity: '', unit: 'kg', harvestDate: '', qualityGrade: 'A', expectedPrice: '', location: '', fpoId: '', imageUrl: '' };

  // The store only receives the marketplace feed (ACTIVE listings), so drafts,
  // sold-out stock and partial rows never reached this page. Load the farmer's
  // full inventory from the backend instead, and keep the store view as the
  // first-paint fallback while that request is in flight.
  const [liveProduce, setLiveProduce] = useState<Produce[] | null>(null);
  const [loadingProduce, setLoadingProduce] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoadingProduce(true);

    (async () => {
      try {
        const res = await httpFarmer.getProduce({ limit: 200 });
        const rows = Array.isArray(res.data)
          ? res.data
          : ((res.data as any)?.produce ?? []);
        if (cancelled || !res.success || !Array.isArray(rows)) return;
        setLiveProduce(rows.map((row: any) => listingToProduce({
          ...row,
          cropName: row.cropName ?? row.crop?.name ?? '',
          harvestDate: row.harvestDate ?? '',
          images: row.images ?? [],
        } as ProduceListing, db.orders)));
      } catch {
        // Keep whatever the store sync already loaded.
      } finally {
        if (!cancelled) setLoadingProduce(false);
      }
    })();

    return () => { cancelled = true; };
  }, [version]);

  const storeProduce = useMemo(() => {
    const actor = getActorIds('FARMER');
    if (!actor.farmerId) return [];
    return db.produce
      .filter((p) => p.farmerId === actor.farmerId)
      .map((p) => listingToProduce(p, db.orders));
  }, [version]);

  const produce = liveProduce ?? storeProduce;

  // Only show the skeleton when there is genuinely nothing to paint yet.
  const loading = loadingProduce && storeProduce.length === 0 && liveProduce === null;

  // Derive alerts from store data — produce that is low on stock or near harvest.
  const produceAlerts = useMemo(() => {
    const alerts: { id: string; type: 'warning' | 'info'; message: string; action: string }[] = [];
    produce.forEach((p) => {
      if (p.availableQuantity > 0 && p.availableQuantity < p.quantity * 0.2) {
        alerts.push({ id: `low-${p.id}`, type: 'warning', message: `${p.crop} stock is running low (${p.availableQuantity} kg remaining).`, action: p.id });
      }
      const harvestDate = new Date(p.harvestDate);
      if (!Number.isFinite(harvestDate.getTime())) return;
      const daysUntil = Math.ceil((harvestDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      if (daysUntil >= 0 && daysUntil <= 7) {
        alerts.push({ id: `harvest-${p.id}`, type: 'info', message: `${p.crop} harvest in ${daysUntil} day${daysUntil !== 1 ? 's' : ''} (${p.harvestDate}).`, action: p.id });
      }
    });
    return alerts;
  }, [produce]);

  // Derive harvest calendar from store produce.
  const harvestCalendar = useMemo(() => {
    return produce
      .filter((p) => {
        if (!p.harvestDate) return false;
        return Number.isFinite(new Date(p.harvestDate).getTime());
      })
      .map((p) => {
        const harvestDate = new Date(p.harvestDate);
        const daysUntil = Math.ceil((harvestDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        return {
          date: p.harvestDate,
          crop: p.crop,
          quantity: p.quantity,
          status: daysUntil <= 3 ? 'ready' : 'upcoming' as 'ready' | 'upcoming',
        };
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(0, 5);
  }, [produce]);

  const stats = useMemo(() => {
    const totalProduce = produce.reduce((s, p) => s + p.quantity, 0);
    const available = produce.reduce((s, p) => s + p.availableQuantity, 0);
    const listed = produce.reduce((s, p) => s + p.listedQuantity, 0);
    const sold = produce.reduce((s, p) => s + p.soldQuantity, 0);
    const readyToHarvest = produce.filter((p) => p.status === 'READY_TO_HARVEST').reduce((s, p) => s + p.quantity, 0);
    const activeListings = produce.filter((p) => p.listingStatus === 'LISTED').length;
    return { totalProduce, available, listed, sold, readyToHarvest, activeListings };
  }, [produce]);

  const filteredProduce = useMemo(() => {
    let result = produce;

    if (statusFilter !== 'ALL') {
      result = result.filter((p) => p.status === statusFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((p) =>
        p.crop.toLowerCase().includes(q) ||
        p.variety.toLowerCase().includes(q) ||
        p.farm.toLowerCase().includes(q)
      );
    }

    switch (sortBy) {
      case 'newest': result = [...result].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()); break;
      case 'oldest': result = [...result].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()); break;
      case 'highest_qty': result = [...result].sort((a, b) => b.quantity - a.quantity); break;
      case 'lowest_qty': result = [...result].sort((a, b) => a.quantity - b.quantity); break;
      case 'highest_price': result = [...result].sort((a, b) => b.expectedPrice - a.expectedPrice); break;
      case 'nearest_harvest': result = [...result].sort((a, b) => new Date(a.harvestDate).getTime() - new Date(b.harvestDate).getTime()); break;
    }

    return result;
  }, [produce, statusFilter, searchQuery, sortBy]);

  // Check-all selection. Scoped to the *filtered* rows so "select all" means
  // "everything I can currently see", while `allIds` keeps picks alive across
  // filter changes (that is how a search can be cleared without losing picks).
  const produceIds = useMemo(() => filteredProduce.map((p) => p.id), [filteredProduce]);
  const allProduceIds = useMemo(() => produce.map((p) => p.id), [produce]);
  const selection = useSelection({ ids: produceIds, allIds: allProduceIds });

  const bulkProduce = useMemo(
    () => produce.filter((p) => selection.selectedSet.has(p.id)),
    [produce, selection.selectedSet],
  );

  const [bulkNotice, setBulkNotice] = useState('');

  const clearProduceSelection = () => selection.clear();

  const bulkListSelected = async () => {
    const drafts = bulkProduce.filter((p) => p.listingStatus === 'NOT_LISTED');
    if (drafts.length === 0) {
      setBulkNotice('Only draft crops can be listed. Publish a draft to place it on the marketplace.');
      return;
    }
    setBulkNotice(`Listing ${drafts.length} crop${drafts.length === 1 ? '' : 's'} on the marketplace…`);
    await Promise.allSettled(drafts.map((p) => httpFarmer.publishProduce(p.id)));
    await syncNow();
    setBulkNotice(`${drafts.length} crop${drafts.length === 1 ? '' : 's'} listed on the marketplace.`);
    clearProduceSelection();
  };

  const bulkRemoveSelected = async () => {
    const ids = new Set(selection.selected);
    if (ids.size === 0) return;
    setBulkNotice(`Removing ${ids.size} crop${ids.size === 1 ? '' : 's'} from your inventory…`);
    await Promise.allSettled([...ids].map((id) => httpFarmer.deleteProduce(id)));
    await syncNow();
    setBulkNotice(`Removed ${ids.size} crop${ids.size === 1 ? '' : 's'} from your inventory.`);
    clearProduceSelection();
    if (selectedProduce && ids.has(selectedProduce.id)) closeDetail();
  };

  const openDetail = (p: Produce) => { setSelectedProduce(p); setShowDetail(true); setEditingDetail(false); setEditQty(String(p.quantity)); setEditPrice(String(p.expectedPrice)); };
  const closeDetail = () => { setShowDetail(false); setSelectedProduce(null); setEditingDetail(false); };

  const saveDetailEdit = async () => {
    if (!selectedProduce) return;
    const q = Number(editQty), pr = Number(editPrice);
    if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(pr) || pr <= 0) return;
    setEditSaving(true);
    try {
      await httpFarmer.updateProduce(selectedProduce.id, { quantity: q, expectedPrice: pr });
      await syncNow();
      setSelectedProduce({ ...selectedProduce, quantity: q, availableQuantity: q, expectedPrice: pr });
      setEditingDetail(false);
    } finally { setEditSaving(false); }
  };

  const saveProduce = async (status: 'DRAFT' | 'ACTIVE') => {
    const quantity = Number(produceForm.quantity);
    const expectedPrice = Number(produceForm.expectedPrice);
    if (!produceForm.cropName || quantity <= 0 || expectedPrice <= 0) {
      setProduceFormError('Enter a crop, quantity greater than zero, and expected price greater than zero.');
      return;
    }

    setSavingProduce(true);
    setProduceFormError('');
    const response = await httpFarmer.createProduce({
      cropName: produceForm.cropName,
      variety: produceForm.variety.trim() || undefined,
      description: produceForm.description.trim() || undefined,
      quantity,
      expectedPrice,
      qualityGrade: produceForm.qualityGrade,
      harvestDate: produceForm.harvestDate || undefined,
      location: produceForm.location,
      unit: produceForm.unit,
      status,
      fpoId: produceForm.fpoId || undefined,
      images: produceForm.imageUrl.trim() ? [produceForm.imageUrl.trim()] : undefined,
    });
    if (!response.success) {
      setProduceFormError(response.message ?? 'Could not save produce.');
      setSavingProduce(false);
      return;
    }

    await syncNow();
    setProduceForm(EMPTY_PRODUCE_FORM);
    setSavingProduce(false);
    setShowAddProduce(false);
  };

  const handleDelete = async (id: string) => {
    // Persist the delete on the backend, then re-sync so the store reflects the
    // server (this previously only spliced the in-memory store — the listing
    // reappeared on the next sync and other roles never saw the change).
    try {
      await httpFarmer.deleteProduce(id);
    } catch { /* a failed delete is reconciled by the sync below */ }
    setDeleteConfirm(null);
    if (selectedProduce?.id === id) closeDetail();
    await syncNow();
  };

  // AI suggested price band, reported by FairPriceCard from the backend
  // /ai/price outlook. This used to be derived from the local db.marketPrices
  // store, whose rows were synced with empty crop names (the /mandi/prices
  // payload uses `commodity`, not `crop.name`), so the hint permanently read
  // "pick a crop…" even with a crop selected. One source of truth now: the
  // same response that renders the card below drives this banner.
  const [aiSuggestion, setAiSuggestion] = useState<{
    status: 'loading' | 'ready' | 'unavailable';
    band?: SuggestedBand;
  }>({ status: 'loading' });

  // The suggestion must actually become the price, not just sit in a banner:
  // an untouched Expected Price field auto-fills from the band, and clicking
  // the card's refresh applies the fresh band even over a typed value.
  // (Previously users clicked refresh, saw the same band, and their typed
  // price — e.g. ₹30,000 for wheat — stayed untouched.)
  const applySuggestionRef = useRef(false);
  const handleSuggestion = (status: 'loading' | 'ready' | 'unavailable', band?: SuggestedBand) => {
    setAiSuggestion(band ? { status, band } : { status });
    if (status === 'ready' && band) {
      const force = applySuggestionRef.current;
      applySuggestionRef.current = false;
      setProduceForm((f) =>
        force || !f.expectedPrice
          ? { ...f, expectedPrice: String(band.fairPrice) }
          : f,
      );
    } else if (status === 'unavailable') {
      applySuggestionRef.current = false;
    }
  };

  const marketForLocation = (loc: string) =>
    /nashik/i.test(loc) ? 'Nashik' : /mumbai/i.test(loc) ? 'Mumbai' : 'Pune';

  // Rendered in EVERY branch below.
  //
  // This used to live only in the main return. A farmer with no produce hits the
  // `produce.length === 0` early return, so the empty-state "Add Produce" button
  // flipped state that nothing rendered — a brand-new farmer could never add
  // their first crop.
  const addProduceModal = showAddProduce ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setShowAddProduce(false)}>
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-[rgba(30,50,30,0.08)]">
          <h3 className="text-base font-semibold text-[#18221C]">Add Produce</h3>
          <button onClick={() => setShowAddProduce(false)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#687268] block mb-1">Crop</label>
              <select value={produceForm.cropName} onChange={(e) => setProduceForm({ ...produceForm, cropName: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"><option>Tomato</option><option>Onion</option><option>Wheat</option><option>Pomegranate</option><option>Potato</option><option>Soybean</option><option>Cotton</option><option>Grapes</option></select>
              <div className="mt-1 flex items-center gap-2">
                <VoiceInput
                  lang={lang}
                  label="Speak the crop name"
                  onTranscript={(text) => {
                    const found = ['Tomato', 'Onion', 'Wheat', 'Pomegranate', 'Potato', 'Soybean', 'Cotton', 'Grapes']
                      .find((crop) => text.toLowerCase().includes(crop.toLowerCase()));
                    if (found) setProduceForm((form) => ({ ...form, cropName: found }));
                    setVoiceNote(found ? `Heard: ${text}` : `Heard “${text}” — choose the crop manually.`);
                  }}
                />
                {voiceNote && <span className="text-[10px] text-[#687268]">{voiceNote}</span>}
              </div>
            </div>
            <div><label className="text-xs text-[#687268] block mb-1">Location</label><input value={produceForm.location} onChange={(e) => setProduceForm({ ...produceForm, location: e.target.value })} placeholder="e.g. Nashik" className="w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs text-[#687268] block mb-1">Variety (optional)</label><input value={produceForm.variety} onChange={(e) => setProduceForm({ ...produceForm, variety: e.target.value })} placeholder="e.g. Hybrid Roma" className="w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" /></div>
            <div><label className="text-xs text-[#687268] block mb-1">Associated FPO (optional)</label><select value={produceForm.fpoId} onChange={(e) => setProduceForm({ ...produceForm, fpoId: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"><option value="">No FPO — sell direct</option>{db.fpos.map((f) => <option key={f.id} value={f.userId || f.id}>{f.name}</option>)}</select></div>
          </div>
          <div>
            <label className="text-xs text-[#687268] block mb-1">Description (optional)</label>
            <textarea value={produceForm.description} onChange={(e) => setProduceForm({ ...produceForm, description: e.target.value })} rows={2} placeholder="Size, freshness, harvest practices…" className="w-full px-3 py-2 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs text-[#687268] block mb-1">Total Quantity</label>
              <div className="flex gap-2">
                <input type="number" min="1" value={produceForm.quantity} onChange={(e) => setProduceForm({ ...produceForm, quantity: e.target.value })} placeholder="2500" className="flex-1 h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" />
                <select value={produceForm.unit} onChange={(e) => setProduceForm({ ...produceForm, unit: e.target.value })} className="h-10 px-2 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"><option value="kg">kg</option><option value="qtl">qtl</option></select>
              </div>
            </div>
            <div><label className="text-xs text-[#687268] block mb-1">Harvest Date</label><input type="date" value={produceForm.harvestDate} onChange={(e) => setProduceForm({ ...produceForm, harvestDate: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" /></div>
          </div>
          <div>
            <label className="text-xs text-[#687268] block mb-1">Product image (optional) — paste a URL or upload a photo (≤2 MB)</label>
            <div className="flex gap-2">
              <input value={produceForm.imageUrl} onChange={(e) => setProduceForm({ ...produceForm, imageUrl: e.target.value })} placeholder="https://… or upload →" className="flex-1 h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" />
              <label className="h-10 px-3 inline-flex items-center rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-xs font-medium cursor-pointer hover:border-[#3F6B3F]">
                Upload
                <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2 * 1024 * 1024) { setProduceFormError('Image must be under 2 MB.'); return; }
                  const reader = new FileReader();
                  reader.onload = () => setProduceForm((f) => ({ ...f, imageUrl: String(reader.result || '') }));
                  reader.readAsDataURL(file);
                }} />
              </label>
            </div>
            {produceForm.imageUrl.startsWith('data:') && <img src={produceForm.imageUrl} alt="Uploaded produce preview" className="mt-2 h-20 w-auto rounded-xl object-cover border border-[rgba(30,50,30,0.12)]" />}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs text-[#687268] block mb-1">Quality Grade</label><select value={produceForm.qualityGrade} onChange={(e) => setProduceForm({ ...produceForm, qualityGrade: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"><option>A</option><option>B</option><option>C</option></select></div>
            <div><label className="text-xs text-[#687268] block mb-1">Expected Price (₹/q)</label><input type="number" min="1" value={produceForm.expectedPrice} onChange={(e) => setProduceForm({ ...produceForm, expectedPrice: e.target.value })} placeholder="2800" className="w-full h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" /></div>
          </div>
          <div className="rounded-xl bg-[#EEF3E8] p-3 text-xs text-[#3F6B3F] flex items-center gap-2 flex-wrap">
            <BarChart3 className="w-4 h-4 shrink-0" />
            {aiSuggestion.status === 'ready' && aiSuggestion.band ? (
              <span>
                AI suggested price:{' '}
                <strong>₹{aiSuggestion.band.fairPrice.toLocaleString('en-IN')}/q</strong>
                {' '}(band ₹{aiSuggestion.band.low.toLocaleString('en-IN')}–₹{aiSuggestion.band.high.toLocaleString('en-IN')}) based on latest mandi rates.{' '}
                <button
                  type="button"
                  onClick={() => setProduceForm((f) => ({ ...f, expectedPrice: String(aiSuggestion.band!.fairPrice) }))}
                  className="font-semibold underline underline-offset-2 hover:text-[#2d5a3d]"
                >
                  Use ₹{aiSuggestion.band.fairPrice.toLocaleString('en-IN')}/q
                </button>
              </span>
            ) : aiSuggestion.status === 'loading' ? (
              <span>AI suggested price: loading the live mandi-based range for {produceForm.cropName}…</span>
            ) : (
              <span>AI suggested price: no live mandi range available for {produceForm.cropName} yet — see the fair-price card below.</span>
            )}
          </div>
          <FairPriceCard
            crop={produceForm.cropName}
            grade={produceForm.qualityGrade}
            district={produceForm.location}
            market={marketForLocation(produceForm.location)}
            mandi={Number(produceForm.expectedPrice) || undefined}
            onRefreshStart={() => { applySuggestionRef.current = true; }}
            onSuggestion={handleSuggestion}
          />
          {produceFormError && <p className="text-sm text-red-600">{produceFormError}</p>}
          <div className="flex gap-2">
            <button disabled={savingProduce} onClick={() => saveProduce('DRAFT')} className="flex-1 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] text-sm font-medium text-[#18221C] disabled:opacity-50">{savingProduce ? 'Saving...' : 'Save Draft'}</button>
            <button disabled={savingProduce} onClick={() => saveProduce('ACTIVE')} className="flex-1 h-10 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] disabled:opacity-50">{savingProduce ? 'Saving...' : 'Publish Produce'}</button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[1,2,3,4,5,6].map((i) => <SkeletonCard key={i} />)}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1,2,3].map((i) => <SkeletonCard key={i} />)}
        </div>
      </div>
    );
  }

  if (error) {
    return <ErrorState message="Your produce information is temporarily unavailable." onRetry={() => setError(false)} />;
  }

  if (produce.length === 0) {
    return (
      <>
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <Sprout className="w-10 h-10 text-[#8A938A] opacity-30" />
          <p className="text-[#687268] text-sm font-medium">No produce added yet</p>
          <p className="text-[#8A938A] text-xs text-center max-w-xs">Add your crops to start managing inventory and selling to buyers.</p>
          <button onClick={() => setShowAddProduce(true)} className="mt-2 h-10 px-5 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] flex items-center gap-2">
            <Plus className="w-4 h-4" /> Add Produce
          </button>
        </div>
        {addProduceModal}
      </>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[#18221C]">My Produce</h1>
          <p className="text-xs text-[#687268]">Manage your crops, inventory, and marketplace listings</p>
        </div>
        <button onClick={() => setShowAddProduce(true)} className="h-10 px-4 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] flex items-center gap-2">
          <Plus className="w-4 h-4" /> Add Produce
        </button>
      </div>

      {/* 1. Produce Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <GlassCard className="p-4"><div className="text-xs text-[#687268] mb-1">Total Produce</div><div className="text-lg font-bold text-[#18221C] font-mono">{(stats.totalProduce / 1000).toFixed(1)}t</div></GlassCard>
        <GlassCard className="p-4"><div className="text-xs text-[#687268] mb-1">Available</div><div className="text-lg font-bold text-emerald-700 font-mono">{(stats.available / 1000).toFixed(1)}t</div></GlassCard>
        <GlassCard className="p-4"><div className="text-xs text-[#687268] mb-1">Listed</div><div className="text-lg font-bold text-blue-700 font-mono">{(stats.listed / 1000).toFixed(1)}t</div></GlassCard>
        <GlassCard className="p-4"><div className="text-xs text-[#687268] mb-1">Sold</div><div className="text-lg font-bold text-violet-700 font-mono">{(stats.sold / 1000).toFixed(1)}t</div></GlassCard>
        <GlassCard className="p-4"><div className="text-xs text-[#687268] mb-1">Ready to Harvest</div><div className="text-lg font-bold text-amber-700 font-mono">{(stats.readyToHarvest / 1000).toFixed(1)}t</div></GlassCard>
        <GlassCard className="p-4"><div className="text-xs text-[#687268] mb-1">Active Listings</div><div className="text-lg font-bold text-[#18221C] font-mono">{stats.activeListings}</div></GlassCard>
      </div>

      {/* 11. Produce Alerts */}
      {produceAlerts.length > 0 && (
        <div className="space-y-2">
          {produceAlerts.map((alert) => (
            <div key={alert.id} className={`rounded-xl border px-4 py-2.5 flex items-center gap-3 text-sm ${
              alert.type === 'warning' ? 'bg-amber-50 border-amber-200' : 'bg-blue-50 border-blue-200'
            }`}>
              {alert.type === 'warning' ? <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" /> : <TrendingUp className="w-4 h-4 text-blue-600 shrink-0" />}
              <span className="text-[#18221C]">{alert.message}</span>
              <button onClick={() => { const p = produce.find((x) => x.id === alert.action); if (p) openDetail(p); }} className="ml-auto text-xs text-[#3F6B3F] font-medium hover:underline flex items-center gap-1">
                View <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 12. Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A938A]" />
          <input type="text" placeholder="Search crop or variety..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          className="h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]">
          <option value="ALL">All Status</option>
          <option value="GROWING">Growing</option>
          <option value="READY_TO_HARVEST">Ready to Harvest</option>
          <option value="HARVESTED">Harvested</option>
          <option value="LISTED">Listed</option>
          <option value="PARTIALLY_SOLD">Partially Sold</option>
          <option value="SOLD">Sold</option>
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}
          className="h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]">
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="highest_qty">Highest Quantity</option>
          <option value="lowest_qty">Lowest Quantity</option>
          <option value="highest_price">Highest Price</option>
          <option value="nearest_harvest">Nearest Harvest</option>
        </select>
      </div>

      {/* 3. Status Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(['ALL', 'GROWING', 'READY_TO_HARVEST', 'HARVESTED', 'LISTED', 'PARTIALLY_SOLD', 'SOLD'] as StatusFilter[]).map((s) => {
          const count = s === 'ALL' ? produce.length : produce.filter((p) => p.status === s).length;
          return (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
                statusFilter === s ? 'bg-[#3F6B3F] text-white border-[#3F6B3F]' : 'bg-white text-[#687268] border-[rgba(30,50,30,0.12)] hover:border-[#3F6B3F]'
              }`}>
              {s === 'ALL' ? 'All' : s === 'READY_TO_HARVEST' ? 'Ready' : s === 'PARTIALLY_SOLD' ? 'Partial' : s.charAt(0) + s.slice(1).toLowerCase()} ({count})
            </button>
          );
        })}
      </div>

      {/* Check-all toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <CheckAllCheckbox
          summary={selection.summary}
          onToggleAll={selection.toggleAll}
          noun="crops"
          testId="produce-check-all"
        />
        <span className="text-xs text-[#8A938A] font-mono" data-testid="produce-rowcount">
          {filteredProduce.length} of {produce.length} crops shown
        </span>
      </div>

      <CheckAllStatus
        summary={selection.summary}
        selectedIds={selection.selected}
        idPrefix="produce-check-all"
      />

      <CheckAllBar
        summary={selection.summary}
        noun="crop"
        onClear={clearProduceSelection}
        onInvert={selection.invert}
        idPrefix="produce-check-all"
        actions={
          <>
            <button
              onClick={bulkListSelected}
              className="h-8 px-3 rounded-lg border border-border bg-white text-xs font-medium text-foreground hover:border-brand-fresh"
              data-testid="produce-bulk-list"
            >
              List on marketplace
            </button>
            <button
              onClick={bulkRemoveSelected}
              className="h-8 px-3 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-600 hover:border-red-400"
              data-testid="produce-bulk-remove"
            >
              Remove
            </button>
          </>
        }
      />

      {bulkNotice && (
        <div
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          data-testid="produce-bulk-notice"
        >
          {bulkNotice}
        </div>
      )}

      {/* 2. Produce Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredProduce.length === 0 ? (
          <div className="col-span-full text-center py-12 text-sm text-[#8A938A]">
            <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p>No matching produce found.</p>
            <button onClick={() => { setSearchQuery(''); setStatusFilter('ALL'); }} className="mt-2 text-[#3F6B3F] text-xs font-medium hover:underline">Clear Filters</button>
          </div>
        ) : filteredProduce.map((p) => (
          <div
            key={p.id}
            data-testid="produce-card"
            data-row-id={p.id}
            data-checked={selection.selectedSet.has(p.id) ? 'true' : 'false'}
            className={`rounded-2xl border bg-white overflow-hidden hover:shadow-md transition-shadow group ${
              selection.selectedSet.has(p.id) ? 'border-brand-deep ring-1 ring-brand-deep/30' : 'border-[rgba(30,50,30,0.12)]'
            }`}
          >
            <div className="h-36 bg-[#EEF3E8] relative overflow-hidden">
              {p.image
                ? <img src={p.image} alt={p.crop} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                : <div className="w-full h-full grid place-items-center"><Leaf className="w-8 h-8 text-[#8A938A] opacity-40" /></div>}
              <div className="absolute top-2 left-2">
                <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${STATUS_CONFIG[p.status].bg} ${STATUS_CONFIG[p.status].color}`}>
                  {STATUS_CONFIG[p.status].label}
                </span>
              </div>
              <div className="absolute top-2 right-2 flex items-center gap-1.5">
                <div className="w-6 h-6 rounded-full bg-white/95 flex items-center justify-center">
                  <Checkbox
                    checked={selection.selectedSet.has(p.id)}
                    onChange={() => selection.toggle(p.id)}
                    label={`Select ${p.crop} ${p.variety}`}
                    testId={`produce-check-${p.id}`}
                  />
                </div>
                <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/90 border border-[rgba(30,50,30,0.1)] ${LISTING_CONFIG[p.listingStatus].color} flex items-center gap-1`}>
                  {LISTING_CONFIG[p.listingStatus].icon} {LISTING_CONFIG[p.listingStatus].label}
                </span>
              </div>
            </div>
            <div className="p-4">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-sm font-semibold text-[#18221C]">{p.crop}</h3>
                <span className="text-xs font-mono text-[#3F6B3F] bg-[#EEF3E8] px-1.5 py-0.5 rounded">{p.quality} Grade</span>
              </div>
              <p className="text-xs text-[#687268] mb-3">{p.variety}</p>

              <div className="grid grid-cols-2 gap-2 mb-3">
                <div><span className="text-[10px] text-[#8A938A] block">Available</span><span className="text-xs font-mono font-medium text-[#18221C]">{formatter.format(p.availableQuantity)} kg</span></div>
                <div><span className="text-[10px] text-[#8A938A] block">Harvest</span><span className="text-xs font-mono font-medium text-[#18221C]">{p.harvestDate}</span></div>
              </div>

              {/* 6. Quantity Visualization */}
              <div className="mb-3">
                <div className="h-1.5 bg-[#EEF3E8] rounded-full overflow-hidden">
                  <div className="h-full bg-[#3F6B3F] rounded-full transition-all" style={{ width: `${(p.availableQuantity / p.quantity) * 100}%` }} />
                </div>
                <div className="flex justify-between mt-1"><span className="text-[10px] text-[#8A938A]">{Math.round((p.availableQuantity / p.quantity) * 100)}% available</span><span className="text-[10px] text-[#8A938A]">{formatter.format(p.quantity)} kg total</span></div>
              </div>

              {/* 7. Price Insight */}
              <div className="flex items-center justify-between mb-3 p-2 rounded-lg bg-[#F5F6EF]">
                <div><span className="text-[10px] text-[#8A938A] block">Market</span><span className="text-xs font-mono text-[#18221C]">₹{formatter.format(p.marketPrice)}/q</span></div>
                <ArrowRight className="w-3 h-3 text-[#8A938A]" />
                <div className="text-right"><span className="text-[10px] text-[#8A938A] block">Your Price</span><span className="text-xs font-mono font-medium text-[#3F6B3F]">₹{formatter.format(p.expectedPrice)}/q</span></div>
              </div>

              {/* 9. Marketplace Connection */}
              {p.listingStatus === 'LISTED' && (
                <div className="flex items-center gap-3 mb-3 text-xs text-[#687268]">
                  <span className="flex items-center gap-1"><Eye className="w-3 h-3" /> {p.views}</span>
                  <span className="flex items-center gap-1"><ShoppingCart className="w-3 h-3" /> {p.buyerInterest} buyers</span>
                  <span className="flex items-center gap-1"><Award className="w-3 h-3" /> ₹{formatter.format(p.bestOffer)}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button onClick={() => openDetail(p)} className="flex-1 h-8 rounded-lg bg-[#3F6B3F] text-white text-xs font-medium hover:bg-[#2d5a3d] flex items-center justify-center gap-1">
                  <Eye className="w-3 h-3" /> View
                </button>
                <button onClick={() => openDetail(p)} className="w-8 h-8 rounded-lg border border-[rgba(30,50,30,0.12)] flex items-center justify-center hover:border-[#3F6B3F]">
                  <Edit3 className="w-3.5 h-3.5 text-[#687268]" />
                </button>
                <button onClick={() => setDeleteConfirm(p.id)} className="w-8 h-8 rounded-lg border border-[rgba(30,50,30,0.12)] flex items-center justify-center hover:border-red-300">
                  <Trash2 className="w-3.5 h-3.5 text-[#687268]" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 10. Harvest Calendar */}
      <GlassCard className="p-5">
        <h3 className="text-sm font-semibold text-[#18221C] mb-3 flex items-center gap-2"><Calendar className="w-4 h-4 text-[#3F6B3F]" /> Upcoming Harvests</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {harvestCalendar.map((h, i) => (
            <div key={i} className={`rounded-xl border p-3 ${h.status === 'ready' ? 'bg-amber-50 border-amber-200' : 'bg-[#F5F6EF] border-[rgba(30,50,30,0.08)]'}`}>
              <div className="text-xs font-medium text-[#687268]">{h.date}</div>
              <div className="text-sm font-semibold text-[#18221C] mt-0.5">{h.crop}</div>
              <div className="text-xs text-[#687268]">{formatter.format(h.quantity)} kg</div>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setDeleteConfirm(null)}>
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-[#18221C] mb-2">Remove Produce?</h3>
            <p className="text-sm text-[#687268] mb-4">Are you sure you want to remove this produce? This action cannot be undone.</p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteConfirm(null)} className="flex-1 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] text-sm font-medium text-[#18221C]">Cancel</button>
              <button onClick={() => handleDelete(deleteConfirm)} className="flex-1 h-10 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Produce Detail Modal */}
      {showDetail && selectedProduce && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={closeDetail}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="h-44 bg-[#EEF3E8] relative overflow-hidden">
              {selectedProduce.image
                ? <img src={selectedProduce.image} alt={selectedProduce.crop} className="w-full h-full object-cover" />
                : <div className="w-full h-full grid place-items-center"><Leaf className="w-10 h-10 text-[#8A938A] opacity-40" /></div>}
              <button onClick={closeDetail} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 flex items-center justify-center"><X className="w-4 h-4" /></button>
              <div className="absolute bottom-3 left-3"><span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${STATUS_CONFIG[selectedProduce.status].bg} ${STATUS_CONFIG[selectedProduce.status].color}`}>{STATUS_CONFIG[selectedProduce.status].label}</span></div>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div><h3 className="text-lg font-semibold text-[#18221C]">{selectedProduce.crop}</h3><p className="text-sm text-[#687268]">{selectedProduce.variety}</p></div>
                <span className="text-xs font-mono text-[#3F6B3F] bg-[#EEF3E8] px-2 py-1 rounded">{selectedProduce.quality} Grade</span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Available</span><span className="font-mono font-medium text-[#18221C]">{formatter.format(selectedProduce.availableQuantity)} kg</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Total</span><span className="font-mono font-medium text-[#18221C]">{formatter.format(selectedProduce.quantity)} kg</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Harvest Date</span><span className="font-mono font-medium text-[#18221C]">{selectedProduce.harvestDate}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Quality Score</span><span className="font-mono font-medium text-[#18221C]">{selectedProduce.qualityScore}/100</span></div>
              </div>

              <div>
                <div className="h-2 bg-[#EEF3E8] rounded-full overflow-hidden mb-1"><div className="h-full bg-[#3F6B3F] rounded-full" style={{ width: `${(selectedProduce.availableQuantity / selectedProduce.quantity) * 100}%` }} /></div>
                <div className="flex justify-between text-xs text-[#687268]"><span>{Math.round((selectedProduce.availableQuantity / selectedProduce.quantity) * 100)}% Available</span><span>Reserved: {formatter.format(selectedProduce.reservedQuantity ?? selectedProduce.listedQuantity)} kg · Sold: {formatter.format(selectedProduce.soldQuantity)} kg</span></div>
              </div>

              <div className="rounded-xl bg-[#F5F6EF] p-3 space-y-1.5 text-sm">
                <div className="flex justify-between"><span className="text-[#687268]">Market Price</span><span className="font-mono text-[#18221C]">₹{formatter.format(selectedProduce.marketPrice)}/q</span></div>
                <div className="flex justify-between"><span className="text-[#687268]">Your Price</span><span className="font-mono text-[#3F6B3F]">₹{formatter.format(selectedProduce.expectedPrice)}/q</span></div>
                <div className="flex justify-between"><span className="text-[#687268]">Min Price</span><span className="font-mono text-[#18221C]">₹{formatter.format(selectedProduce.minPrice)}/q</span></div>
              </div>

              {selectedProduce.listingStatus === 'LISTED' && (
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-[#F5F6EF]"><div className="text-xs text-[#687268]">Views</div><div className="text-sm font-semibold text-[#18221C]">{selectedProduce.views}</div></div>
                  <div className="p-2 rounded-lg bg-[#F5F6EF]"><div className="text-xs text-[#687268]">Buyers</div><div className="text-sm font-semibold text-[#18221C]">{selectedProduce.buyerInterest}</div></div>
                  <div className="p-2 rounded-lg bg-[#F5F6EF]"><div className="text-xs text-[#687268]">Best Offer</div><div className="text-sm font-semibold text-[#3F6B3F]">₹{formatter.format(selectedProduce.bestOffer)}</div></div>
                </div>
              )}

              {editingDetail ? (
                <div className="rounded-xl border border-[#3F6B3F] bg-white p-3 space-y-2">
                  <div className="text-sm font-semibold text-[#18221C]">Edit Produce</div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-[#687268]">Quantity (kg)
                      <input type="number" min="1" value={editQty} onChange={(e) => setEditQty(e.target.value)} className="w-full h-9 mt-1 px-2 rounded-lg border border-[rgba(30,50,30,0.12)] text-sm" />
                    </label>
                    <label className="text-xs text-[#687268]">Price (₹/q)
                      <input type="number" min="1" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} className="w-full h-9 mt-1 px-2 rounded-lg border border-[rgba(30,50,30,0.12)] text-sm" />
                    </label>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button onClick={saveDetailEdit} disabled={editSaving} className="flex-1 h-9 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium disabled:opacity-50">{editSaving ? 'Saving...' : 'Save Changes'}</button>
                    <button onClick={() => setEditingDetail(false)} className="flex-1 h-9 rounded-xl border border-[rgba(30,50,30,0.12)] text-sm font-medium">Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button onClick={() => setEditingDetail(true)} className="flex-1 h-10 rounded-xl border border-[#3F6B3F] text-sm font-medium text-[#3F6B3F] hover:bg-[#EEF3E8]">Edit Produce</button>
                  <button onClick={() => { closeDetail(); window.location.href = '/farmer/quality-verify'; }} className="flex-1 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] text-sm font-medium text-[#18221C] hover:border-[#3F6B3F]">Quality Verify</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. Add Produce Modal */}
      {addProduceModal}
    </div>
  );
};
