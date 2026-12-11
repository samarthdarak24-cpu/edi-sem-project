import React, { useState, useMemo, useCallback } from 'react';
import {
  Search, Filter, MapPin, Calendar, Star, ChevronRight, X,
  TrendingUp, Award, Package, CheckCircle, ArrowRight, Brain, Warehouse,
} from 'lucide-react';
import { useFpoRequirements, type RequirementRow } from './fpoLive';
import { httpFpo } from '../../system/http';
import { CheckAllBar, CheckAllCheckbox, CheckAllStatus, Checkbox } from '../selection/CheckboxUI';
import { useSelection } from '../selection/useSelection';

type TabFilter = 'All' | 'Recommended' | 'Local' | 'High Volume';

/** Requirements are stored in mixed units; the quote API always takes kg. */
function requirementUnitFactor(unit: string | null | undefined): number {
  const u = String(unit ?? 'kg').toLowerCase();
  if (u.includes('qtl') || u.includes('quintal')) return 100;
  if (u.includes('ton') || u.includes('tonne')) return 1000;
  return 1;
}

function requirementQuantityKg(quantity: number, unit: string | null | undefined): number {
  return quantity * requirementUnitFactor(unit);
}

function formatRequirementQuantity(quantity: number, unit: string | null | undefined): string {
  const u = String(unit ?? 'kg').toLowerCase();
  const kg = requirementQuantityKg(quantity, unit);
  if (u.includes('qtl') || u.includes('quintal')) {
    return `${quantity.toLocaleString('en-IN')} qtl (${kg.toLocaleString('en-IN')} kg)`;
  }
  if (u.includes('ton') || u.includes('tonne')) {
    return `${quantity.toLocaleString('en-IN')} T (${kg.toLocaleString('en-IN')} kg)`;
  }
  return kg >= 1000 ? `${(kg / 1000).toFixed(1)} T` : `${kg.toLocaleString('en-IN')} kg`;
}

/** Buyer ceiling is quoted per requirement unit; the quote form asks ₹/kg. */
function requirementPricePerKg(maxPrice: number, unit: string | null | undefined): number {
  return maxPrice / requirementUnitFactor(unit);
}

const FpoMarketplace: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<TabFilter>('All');
  const [cropFilter, setCropFilter] = useState('All');
  const [selectedRequirement, setSelectedRequirement] = useState<RequirementRow | null>(null);
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const [quotePrice, setQuotePrice] = useState('');
  const [quoteQty, setQuoteQty] = useState('');
  const [compareList, setCompareList] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);

  // Create-listing modal state (replaces the old no-op alert stub). The
  // Inventory screen's "+ Add Stock" links here with ?new=1 so the form opens
  // immediately instead of dumping the user on a read-only page.
  const [showCreateListing, setShowCreateListing] = useState(
    () => new URLSearchParams(window.location.search).get('new') === '1',
  );
  const [listingForm, setListingForm] = useState({
    cropName: '',
    quantity: '',
    expectedPrice: '',
    location: '',
    qualityGrade: 'A',
    unit: 'qtl',
  });
  const [listingSubmitting, setListingSubmitting] = useState(false);
  const [listingError, setListingError] = useState('');
  const [listingSuccess, setListingSuccess] = useState(false);
  const [quoteSuccess, setQuoteSuccess] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quoteSubmitting, setQuoteSubmitting] = useState(false);
  const [quoteNotes, setQuoteNotes] = useState('');
  const [bulkNotice, setBulkNotice] = useState('');

  // Requirements are the buyer's own rows from the shared store — the same set
  // the buyer sees on their "Procurement Requirements" screen.
  const requirements = useFpoRequirements();

  // Open the quote form with a sensible starting rate and quantity instead of
  // blank fields. The rate is the buyer's ceiling in ₹/kg less 5%, and the
  // quantity defaults to the smaller of the buyer's need and the FPO's stock.
  const openQuoteForm = useCallback((req: RequirementRow) => {
    const kgRequired = requirementQuantityKg(req.quantity, req.unit);
    const qty = req.canSupply > 0 ? Math.min(kgRequired, req.canSupply) : kgRequired;
    const ceilingPerKg = requirementPricePerKg(req.maxPrice, req.unit);
    setSelectedRequirement(req);
    // Start from our own lowest asking rate when we hold the crop: the
    // buyer-ceiling default (95% of max) quotes ₹0.95/kg on the tomato RFQ
    // whose ceiling is recorded per quintal — far below cost.
    setQuotePrice(
      req.pricePerKg > 0
        ? String(Math.round(req.pricePerKg * 100) / 100)
        : ceilingPerKg > 0
          ? String(Math.round(ceilingPerKg * 0.95 * 100) / 100)
          : '',
    );
    setQuoteQty(qty > 0 ? String(Math.round(qty)) : '');
    setQuoteNotes('');
    setQuoteError('');
    setQuoteSuccess(false);
    setShowQuoteForm(true);
  }, []);

  const filteredRequirements = useMemo(() => {
    let result = requirements;

    if (activeTab === 'Recommended') result = result.filter(r => r.matchScore >= 85);
    if (activeTab === 'Local') result = result.filter(r => r.sameRegion);
    if (activeTab === 'High Volume') result = result.filter(r => requirementQuantityKg(r.quantity, r.unit) >= 5000);

    if (cropFilter !== 'All') result = result.filter(r => r.crop === cropFilter);

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(r =>
        r.crop.toLowerCase().includes(q) ||
        r.buyer.toLowerCase().includes(q) ||
        r.buyerLocation.toLowerCase().includes(q)
      );
    }

    return result;
  }, [requirements, activeTab, cropFilter, searchQuery]);

  const crops = ['All', ...Array.from(new Set(requirements.map(r => r.crop)))];

  // Check-all selection, kept separate from `compareList` (capped at 3, drives
  // the comparison table) so the two features cannot corrupt each other.
  const requirementIds = useMemo(() => filteredRequirements.map(r => r.id), [filteredRequirements]);
  const allRequirementIds = useMemo(() => requirements.map(r => r.id), [requirements]);
  const selection = useSelection({ ids: requirementIds, allIds: allRequirementIds });

  const bulkRequirements = useMemo(
    () => requirements.filter(r => selection.selectedSet.has(r.id)),
    [requirements, selection.selectedSet],
  );

  // Both bulk handlers must clear the panel afterwards. `selection.clear()` is
  // the only path that empties the whole selection (including rows hidden by
  // the active tab/crop filter).
  const clearAfterBulk = useCallback(() => {
    selection.clear();
    setCompareList([]);
  }, [selection]);

  const bulkSubmitQuotes = useCallback(async () => {
    if (!bulkRequirements.length) return;
    setBulkNotice('');
    let submitted = 0;
    const failed: string[] = [];

    for (const requirement of bulkRequirements) {
      const requirementId = requirement.backendId || requirement.id;
      if (!requirementId || requirement.pricePerKg <= 0 || requirement.canSupply <= 0) {
        failed.push(requirement.id);
        continue;
      }
      try {
        const res: any = await httpFpo.submitQuote(requirementId, {
          pricePerKg: Math.round(requirement.pricePerKg * 100) / 100,
          // requirement.quantity is in the requirement's own unit (1000 qtl),
          // the quote API takes kg — convert before comparing with stock.
          quantityKg: Math.min(requirementQuantityKg(requirement.quantity, requirement.unit), requirement.canSupply),
          notes: 'Bulk quotation submitted from the FPO marketplace.',
        });
        if (res?.success) submitted += 1;
        else failed.push(requirement.id);
      } catch {
        failed.push(requirement.id);
      }
    }

    clearAfterBulk();
    setBulkNotice(
      submitted
        ? `Submitted ${submitted} real quotation${submitted === 1 ? '' : 's'}${failed.length ? `; ${failed.length} could not be quoted` : ''}. The buyer can now accept or decline them under Supplier Bids.`
        : `No quotations were submitted${failed.length ? ` - ${failed.length} requirement(s) had no eligible stock` : ''}.`,
    );
  }, [bulkRequirements, clearAfterBulk]);

  const submitQuote = async () => {
    if (!selectedRequirement) return;
    setQuoteError('');
    const price = Number(quotePrice);
    const quantity = Number(quoteQty) || selectedRequirement.quantity;
    if (!Number.isFinite(price) || price <= 0) {
      setQuoteError('Enter a price greater than zero.');
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setQuoteError('Enter a quantity greater than zero.');
      return;
    }

    const requirementId = selectedRequirement.backendId || selectedRequirement.id;
    if (!requirementId) {
      setQuoteError('This requirement is missing its backend id. Refresh and try again.');
      return;
    }

    setQuoteSubmitting(true);
    try {
      const res: any = await httpFpo.submitQuote(requirementId, {
        pricePerKg: price,
        quantityKg: quantity,
        notes: quoteNotes.trim() || undefined,
      });
      if (!res?.success) {
        setQuoteError(res?.message || 'Could not submit the quotation.');
        return;
      }
      setQuoteSuccess(true);
      setTimeout(() => {
        setShowQuoteForm(false);
        setSelectedRequirement(null);
        setQuotePrice('');
        setQuoteQty('');
        setQuoteNotes('');
        setQuoteSuccess(false);
      }, 1200);
    } catch (e) {
      setQuoteError(e instanceof Error ? e.message : 'Could not submit the quotation.');
    } finally {
      setQuoteSubmitting(false);
    }
  };

  const toggleCompare = (id: string) => {
    setCompareList(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };

  const comparedItems = requirements.filter(r => compareList.includes(r.id));

  const submitListing = async () => {
    setListingError('');
    const { cropName, quantity, expectedPrice, location, qualityGrade, unit } = listingForm;
    if (!cropName.trim() || !Number(quantity) || !Number(expectedPrice)) {
      setListingError('Crop, quantity and expected price are required.');
      return;
    }
    setListingSubmitting(true);
    try {
      const res: any = await httpFpo.createListing({
        cropName: cropName.trim(),
        quantity: Number(quantity),
        expectedPrice: Number(expectedPrice),
        location: location.trim() || undefined,
        qualityGrade: qualityGrade || 'A',
        unit: unit || 'qtl',
      });
      if (!res || res.error) {
        setListingError(res?.error ?? 'Could not create listing.');
        return;
      }
      setListingSuccess(true);
      setListingForm({ cropName: '', quantity: '', expectedPrice: '', location: '', qualityGrade: 'A', unit: 'qtl' });
      setTimeout(() => { setShowCreateListing(false); setListingSuccess(false); }, 1200);
    } catch (e: any) {
      setListingError(e?.message ?? 'Could not create listing.');
    } finally {
      setListingSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Procurement Marketplace</h1>
          <p className="text-sm text-foreground-secondary mt-1">Browse buyer requirements and submit quotations</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCompare(true)}
            disabled={compareList.length < 2}
            className="px-4 py-2.5 bg-white border border-border rounded-lg text-sm font-medium text-foreground hover:bg-background-secondary transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Compare ({compareList.length})
          </button>
          <button onClick={() => setShowCreateListing(true)} className="px-4 py-2.5 bg-brand-deep text-white rounded-lg text-sm font-medium hover:bg-brand-primary transition-colors shadow-sm">
            Create Listing
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground-muted" />
          <input
            type="text"
            placeholder="Search by crop, buyer, or location..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
          />
        </div>
        <select
          value={cropFilter}
          onChange={(e) => setCropFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
        >
          {crops.map(c => <option key={c} value={c}>{c === 'All' ? 'All Crops' : c}</option>)}
        </select>
        <button onClick={() => { setSearchQuery(''); setCropFilter('All'); setActiveTab('All'); }} className="h-10 px-4 rounded-xl border border-border bg-white text-sm font-medium text-foreground flex items-center gap-2 hover:border-brand-fresh">
          <Filter className="w-4 h-4" /> Filters
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(['All', 'Recommended', 'Local', 'High Volume'] as TabFilter[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap border transition-colors ${
              activeTab === tab
                ? 'bg-brand-deep text-white border-brand-deep'
                : 'bg-white text-foreground-secondary border-border hover:border-brand-fresh'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Check-all toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <CheckAllCheckbox
          summary={selection.summary}
          onToggleAll={selection.toggleAll}
          noun="requirements"
          testId="marketplace-check-all"
        />
        <span className="text-xs text-foreground-muted font-mono" data-testid="marketplace-rowcount">
          {filteredRequirements.length} of {requirements.length} requirements shown
        </span>
      </div>

      <CheckAllStatus
        summary={selection.summary}
        selectedIds={selection.selected}
        idPrefix="marketplace-check-all"
      />

      <CheckAllBar
        summary={selection.summary}
        noun="requirement"
        onClear={clearAfterBulk}
        onInvert={selection.invert}
        idPrefix="marketplace-check-all"
        actions={
          <button
            onClick={bulkSubmitQuotes}
            className="h-8 px-3 rounded-lg bg-brand-deep text-white text-xs font-medium hover:bg-brand-primary"
            data-testid="marketplace-bulk-quote"
          >
            Submit quotes
          </button>
        }
      />

      {bulkNotice && (
        <div
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          data-testid="marketplace-bulk-notice"
        >
          {bulkNotice}
        </div>
      )}

      {/* Requirements Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredRequirements.length === 0 ? (
          <div className="col-span-full text-center py-12 text-sm text-foreground-muted">
            <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p>No requirements match your filters.</p>
            <button onClick={() => { setSearchQuery(''); setCropFilter('All'); setActiveTab('All'); }} className="mt-2 text-brand-deep text-xs font-medium hover:underline">Clear Filters</button>
          </div>
        ) : filteredRequirements.map((req) => (
          <div
            key={req.id}
            data-testid="marketplace-card"
            data-row-id={req.id}
            data-checked={selection.selectedSet.has(req.id) ? 'true' : 'false'}
            className={`bg-white rounded-2xl border shadow-card p-5 hover:shadow-lg transition-shadow ${
              selection.selectedSet.has(req.id) ? 'border-brand-deep ring-1 ring-brand-deep/30' : 'border-border/70'
            }`}
          >
            {/* Header */}
            <div className="flex items-start justify-between mb-3">
              <div>
                <h3 className="font-semibold text-foreground">{req.crop}</h3>
                <p className="text-xs text-foreground-secondary">{req.variety}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-6 h-6 rounded border border-border bg-white flex items-center justify-center">
                  <Checkbox
                    checked={selection.selectedSet.has(req.id)}
                    onChange={() => selection.toggle(req.id)}
                    label={`Select ${req.crop} requirement from ${req.buyer}`}
                    testId={`marketplace-check-${req.id}`}
                  />
                </div>
                <button
                  onClick={() => toggleCompare(req.id)}
                  title="Add to comparison (max 3)"
                  className={`w-6 h-6 rounded border flex items-center justify-center transition-colors ${
                    compareList.includes(req.id) ? 'bg-brand-deep border-brand-deep text-white' : 'border-border text-foreground-muted hover:border-brand-fresh'
                  }`}
                >
                  {compareList.includes(req.id) && <CheckCircle className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Match Score */}
            <div className="mb-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-foreground-secondary flex items-center gap-1"><Brain className="w-3 h-3 text-violet-500" /> AI Match</span>
                <span className={`text-xs font-bold ${req.matchScore >= 90 ? 'text-emerald-600' : req.matchScore >= 80 ? 'text-blue-600' : 'text-amber-600'}`}>{req.matchScore}%</span>
              </div>
              <div className="h-1.5 bg-[#EEF3E8] rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${req.matchScore >= 90 ? 'bg-emerald-500' : req.matchScore >= 80 ? 'bg-blue-500' : 'bg-amber-500'}`} style={{ width: `${req.matchScore}%` }} />
              </div>
            </div>

            {/* Details */}
            <div className="space-y-2 mb-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-foreground-secondary flex items-center gap-1"><Package className="w-3.5 h-3.5" /> Quantity</span>
                <span className="font-medium text-foreground">{formatRequirementQuantity(req.quantity, req.unit)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-foreground-secondary flex items-center gap-1"><Award className="w-3.5 h-3.5" /> Quality</span>
                <span className="font-medium text-foreground">{req.quality}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-foreground-secondary flex items-center gap-1"><Warehouse className="w-3.5 h-3.5" /> Your Stock</span>
                <span className={`font-medium ${req.canSupply > 0 ? 'text-foreground' : 'text-amber-600'}`}>
                  {req.canSupply > 0 ? `${req.canSupply.toLocaleString('en-IN')} kg` : 'None held'}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-foreground-secondary flex items-center gap-1"><TrendingUp className="w-3.5 h-3.5" /> Max Price</span>
                <span className="font-medium text-emerald-600">₹{req.maxPrice.toLocaleString()}/{req.unit || 'kg'}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-foreground-secondary flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> Location</span>
                <span className="font-medium text-foreground">{req.buyerLocation}{req.sameRegion && ` · ${req.region}`}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-foreground-secondary flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> Delivery</span>
                <span className="font-medium text-foreground">{req.deliveryDate}</span>
              </div>
            </div>

            {/* Buyer */}
            <div className="flex items-center gap-2 mb-4 p-2 rounded-lg bg-[#F5F6EF]">
              <div className="w-8 h-8 rounded-full bg-brand-fresh/20 grid place-items-center text-brand-deep font-bold text-xs">
                {req.buyer.charAt(0)}
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">{req.buyer}</p>
                <p className="text-[10px] text-foreground-secondary">Posted {req.postedDate}</p>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button
                onClick={() => setSelectedRequirement(req)}
                className="flex-1 h-9 rounded-lg border border-border text-sm font-medium text-foreground hover:border-brand-fresh flex items-center justify-center gap-1"
              >
                View Details <ChevronRight className="w-3 h-3" />
              </button>
              <button
                onClick={() => openQuoteForm(req)}
                className="flex-1 h-9 rounded-lg bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary flex items-center justify-center gap-1"
              >
                Submit Quote <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Detail Modal */}
      {selectedRequirement && !showQuoteForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedRequirement(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <h3 className="text-lg font-semibold text-foreground">Requirement Details</h3>
              <button onClick={() => setSelectedRequirement(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-brand-fresh/20 grid place-items-center text-brand-deep font-bold text-lg">{selectedRequirement.buyer.charAt(0)}</div>
                <div>
                  <h4 className="font-semibold text-foreground">{selectedRequirement.buyer}</h4>
                  <p className="text-sm text-foreground-secondary">
                    {selectedRequirement.buyerLocation}
                    {selectedRequirement.sameRegion ? ` · same region (${selectedRequirement.region})` : ' · interstate'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Crop</span><span className="font-medium text-foreground">{selectedRequirement.crop} ({selectedRequirement.variety})</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Quantity</span><span className="font-medium text-foreground">{formatRequirementQuantity(selectedRequirement.quantity, selectedRequirement.unit)}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Quality Required</span><span className="font-medium text-foreground">{selectedRequirement.quality}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Max Price</span><span className="font-medium text-emerald-600">₹{selectedRequirement.maxPrice.toLocaleString()}/{selectedRequirement.unit || 'kg'}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Delivery By</span><span className="font-medium text-foreground">{selectedRequirement.deliveryDate}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">AI Match Score</span><span className="font-medium text-brand-deep">{selectedRequirement.matchScore}%</span></div>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F6EF]">
                <span className="text-xs text-foreground-secondary block mb-1">Description</span>
                <p className="text-sm text-foreground">{selectedRequirement.description}</p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setSelectedRequirement(null)} className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground hover:border-brand-fresh">Close</button>
                <button onClick={() => openQuoteForm(selectedRequirement)} className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary">Submit Quotation</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quote Form Modal */}
      {showQuoteForm && selectedRequirement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => { setShowQuoteForm(false); setSelectedRequirement(null); }}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <h3 className="text-lg font-semibold text-foreground">Submit Quotation</h3>
              <button onClick={() => { setShowQuoteForm(false); setSelectedRequirement(null); }} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#EEF3E8] text-sm text-brand-deep">
                Quoting for: <strong>{selectedRequirement.buyer}</strong> — {selectedRequirement.crop} ({formatRequirementQuantity(selectedRequirement.quantity, selectedRequirement.unit)})
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-[#F5F6EF]">
                  <span className="text-xs text-foreground-secondary block">Your stock</span>
                  <span className="font-medium text-foreground">{selectedRequirement.canSupply.toLocaleString('en-IN')} kg</span>
                </div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]">
                  <span className="text-xs text-foreground-secondary block">Buyer ceiling</span>
                  <span className="font-medium text-emerald-600">₹{selectedRequirement.maxPrice.toLocaleString()}/{selectedRequirement.unit || 'kg'}</span>
                </div>
              </div>
              {quoteSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-sm flex items-center gap-2">
                  <CheckCircle className="w-4 h-4" /> Quotation submitted successfully!
                </div>
              )}
              {quoteError && (
                <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{quoteError}</div>
              )}
              <div>
                <label className="text-xs text-foreground-secondary block mb-1">Your Price (₹/kg)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={quotePrice}
                  disabled={quoteSubmitting || quoteSuccess}
                  onChange={(e) => setQuotePrice(e.target.value)}
                  placeholder="Rate per kilogram"
                  className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-xs text-foreground-secondary block mb-1">Available Quantity (kg)</label>
                <input
                  type="number"
                  min="0"
                  value={quoteQty}
                  disabled={quoteSubmitting || quoteSuccess}
                  onChange={(e) => setQuoteQty(e.target.value)}
                  placeholder={`Required: ${Math.round(requirementQuantityKg(selectedRequirement.quantity, selectedRequirement.unit))}`}
                  className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-xs text-foreground-secondary block mb-1">Remarks (optional)</label>
                <textarea
                  value={quoteNotes}
                  disabled={quoteSubmitting || quoteSuccess}
                  onChange={(e) => setQuoteNotes(e.target.value)}
                  placeholder="Add any notes for the buyer..."
                  className="w-full h-20 px-3 py-2 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh resize-none disabled:opacity-60"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => { setShowQuoteForm(false); setSelectedRequirement(null); }}
                  disabled={quoteSubmitting}
                  className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground disabled:opacity-60"
                >Cancel</button>
                <button
                  onClick={submitQuote}
                  disabled={quoteSubmitting || quoteSuccess}
                  className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary disabled:opacity-60"
                >
                  {quoteSubmitting ? 'Submitting...' : quoteSuccess ? 'Submitted' : 'Submit Quotation'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Compare Modal */}
      {showCompare && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setShowCompare(false)}>
          <div className="w-full max-w-3xl bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <h3 className="text-lg font-semibold text-foreground">Compare Requirements</h3>
              <button onClick={() => setShowCompare(false)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5">
              {comparedItems.length < 2 ? (
                <p className="text-center text-sm text-foreground-muted py-8">Select at least 2 requirements to compare</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left p-3 text-foreground-secondary font-medium">Attribute</th>
                        {comparedItems.map(item => (
                          <th key={item.id} className="text-left p-3 text-foreground font-medium">{item.buyer}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      <tr><td className="p-3 text-foreground-secondary">Crop</td>{comparedItems.map(i => <td key={i.id} className="p-3 text-foreground">{i.crop}</td>)}</tr>
                      <tr><td className="p-3 text-foreground-secondary">Quantity</td>{comparedItems.map(i => <td key={i.id} className="p-3 text-foreground">{formatRequirementQuantity(i.quantity, i.unit)}</td>)}</tr>
                      <tr><td className="p-3 text-foreground-secondary">Quality</td>{comparedItems.map(i => <td key={i.id} className="p-3 text-foreground">{i.quality}</td>)}</tr>
                      <tr><td className="p-3 text-foreground-secondary">Max Price</td>{comparedItems.map(i => <td key={i.id} className="p-3 text-emerald-600 font-medium">₹{i.maxPrice.toLocaleString()}/{i.unit || 'kg'}</td>)}</tr>
                      <tr><td className="p-3 text-foreground-secondary">Region</td>{comparedItems.map(i => <td key={i.id} className="p-3 text-foreground">{i.sameRegion ? i.region : 'Interstate'}</td>)}</tr>
                      <tr><td className="p-3 text-foreground-secondary">Delivery</td>{comparedItems.map(i => <td key={i.id} className="p-3 text-foreground">{i.deliveryDate}</td>)}</tr>
                      <tr><td className="p-3 text-foreground-secondary">AI Match</td>{comparedItems.map(i => <td key={i.id} className="p-3 text-brand-deep font-bold">{i.matchScore}%</td>)}</tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Listing Modal */}
      {showCreateListing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => !listingSubmitting && setShowCreateListing(false)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <h3 className="text-lg font-semibold text-foreground">Create Produce Listing</h3>
              <button onClick={() => !listingSubmitting && setShowCreateListing(false)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              {listingSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-sm flex items-center gap-2">
                  <CheckCircle className="w-4 h-4" /> Listing created successfully!
                </div>
              )}
              {listingError && (
                <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{listingError}</div>
              )}
              <div>
                <label className="text-xs text-foreground-secondary block mb-1">Crop Name</label>
                <input
                  type="text"
                  value={listingForm.cropName}
                  onChange={(e) => setListingForm({ ...listingForm, cropName: e.target.value })}
                  placeholder="e.g. Tomato"
                  className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-foreground-secondary block mb-1">Quantity ({listingForm.unit === 'kg' ? 'KG' : 'QTL'})</label>
                  <input
                    type="number"
                    value={listingForm.quantity}
                    onChange={(e) => setListingForm({ ...listingForm, quantity: e.target.value })}
                    placeholder="2500"
                    className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  />
                </div>
                <div>
                  <label className="text-xs text-foreground-secondary block mb-1">Expected Price (₹/{listingForm.unit})</label>
                  <input
                    type="number"
                    value={listingForm.expectedPrice}
                    onChange={(e) => setListingForm({ ...listingForm, expectedPrice: e.target.value })}
                    placeholder="2800"
                    className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-foreground-secondary block mb-1">Location</label>
                <input
                  type="text"
                  value={listingForm.location}
                  onChange={(e) => setListingForm({ ...listingForm, location: e.target.value })}
                  placeholder="e.g. Nashik, Maharashtra"
                  className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-foreground-secondary block mb-1">Quality Grade</label>
                  <select
                    value={listingForm.qualityGrade}
                    onChange={(e) => setListingForm({ ...listingForm, qualityGrade: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  >
                    {['A', 'B', 'C'].map((g) => <option key={g} value={g}>Grade {g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-foreground-secondary block mb-1">Unit</label>
                  <select
                    value={listingForm.unit}
                    onChange={(e) => setListingForm({ ...listingForm, unit: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  >
                    {['qtl', 'kg'].map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => !listingSubmitting && setShowCreateListing(false)} className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground">Cancel</button>
                <button
                  onClick={submitListing}
                  disabled={listingSubmitting}
                  className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary disabled:opacity-60"
                >
                  {listingSubmitting ? 'Creating…' : 'Create Listing'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FpoMarketplace;
