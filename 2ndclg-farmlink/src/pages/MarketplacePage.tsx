import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Search, MapPin, RefreshCw, Loader2, Truck, ShieldCheck } from 'lucide-react';
import { httpMarketplace, httpOrders } from '../system/http';
import { useAuth } from '../system/AuthContext';
import { Modal } from '../components/dashboard/ui';
import { FinalCTA } from '../components/FinalCTA';

const INR = (n: number) => '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN');

interface ListingItem {
  id: string;
  cropName: string;
  quantity: number;
  availableQuantity: number;
  unit: string;
  expectedPrice: number;
  qualityGrade: string;
  status: string;
  harvestDate?: string | null;
  location: string;
  images: string[];
  createdAt: string;
  farmer: { id: string; farmerId: string; user: { name?: string | null } } | null;
}

export const MarketplacePage: React.FC = () => {
  const { user } = useAuth();
  const [listings, setListings] = useState<ListingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [cropFilter, setCropFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedListing, setSelectedListing] = useState<ListingItem | null>(null);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [orderQuantity, setOrderQuantity] = useState('1');
  const [orderPlacing, setOrderPlacing] = useState(false);

  const crops = ['All', 'Tomato', 'Onion', 'Potato', 'Wheat', 'Pomegranate', 'Grapes'];

  const loadListings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await httpMarketplace.getListings({
        crop: cropFilter === 'All' ? undefined : cropFilter,
        location: search || undefined,
        page,
        limit: 12,
      });
      if (res.success && res.listings) {
        setListings(res.listings.map((l: any) => ({
          id: l.id,
          cropName: l.cropName || l.crop?.name || 'Produce',
          quantity: Number(l.quantity ?? 0),
          availableQuantity: Number(l.availableQuantity ?? 0),
          unit: l.unit || 'qtl',
          expectedPrice: Number(l.expectedPrice ?? 0),
          qualityGrade: l.qualityGrade || 'A',
          status: l.status || 'ACTIVE',
          harvestDate: l.harvestDate ?? null,
          location: l.location || '',
          images: Array.isArray(l.images) ? l.images : [],
          createdAt: l.createdAt,
          farmer: l.farmer ? { id: l.farmer.id, farmerId: l.farmer.farmerId, user: l.farmer.user || {} } : null,
        })));
        setTotalPages(res.totalPages ?? 1);
      } else {
        setError(res.message || 'Failed to load listings');
      }
    } catch (err: any) {
      setError(err.message || 'Backend unavailable');
    } finally {
      setLoading(false);
    }
  }, [search, cropFilter, page]);

  useEffect(() => { loadListings(); }, [loadListings]);

  const handleOpenOrder = (listing: ListingItem) => {
    setSelectedListing(listing);
    setOrderQuantity(String(Math.min(1, listing.availableQuantity)));
    setShowOrderModal(true);
  };

  const handlePlaceOrder = async () => {
    if (!selectedListing) return;
    const qty = Number(orderQuantity);
    if (!qty || qty <= 0 || qty > selectedListing.availableQuantity) {
      setError('Invalid quantity');
      return;
    }
    setOrderPlacing(true);
    try {
      if (!user) {
        setError('Please sign in as a buyer to place an order.');
        return;
      }
      const res: any = await httpOrders.placeOrder({
        produceId: selectedListing.id,
        quantity: qty,
        deliveryLocation: selectedListing.location,
        notes: `Order for ${selectedListing.cropName} from marketplace`,
      });
      if (res.success) {
        setShowOrderModal(false);
        setOrderPlacing(false);
        setOrderQuantity('1');
        setSelectedListing(null);
        await loadListings();
        alert('Order placed successfully! Track it in My Orders.');
      } else {
        setError(res.message || 'Failed to place order');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to place order');
    } finally {
      setOrderPlacing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background pt-20 flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-brand-deep mx-auto" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pt-20">
      <section className="pt-20 pb-16 sm:pb-20 bg-background border-b border-border/60">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-3xl"
          >
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-foreground leading-tight mb-6">
              Marketplace
            </h1>
            <p className="text-lg sm:text-xl text-foreground-secondary leading-relaxed">
              Browse available produce from verified farmers and FPOs.
            </p>
          </motion.div>

          <div className="mt-10 flex flex-wrap items-end gap-4">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground-muted" />
              <input
                type="text"
                placeholder="Search crop, location, farmer..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white border border-border text-sm text-foreground placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-brand-fresh"
              />
            </div>
            <select
              value={cropFilter}
              onChange={(e) => { setCropFilter(e.target.value); setPage(1); }}
              className="px-4 py-3 rounded-2xl bg-white border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-brand-fresh"
            >
              {crops.map((c) => (<option key={c} value={c}>{c}</option>))}
            </select>
            <button
              onClick={loadListings}
              disabled={loading}
              className="px-5 py-3 rounded-2xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-deep/90 disabled:opacity-50 transition-colors flex items-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              Refresh
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 mb-6">
        <p className="text-sm text-foreground-secondary">
          {listings.length} listing{listings.length !== 1 ? 's' : ''} · page {page} of {totalPages}
        </p>
      </div>

      <section className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {listings.length === 0 ? (
            <div className="col-span-full text-center py-20">
              <div className="w-16 h-16 rounded-full bg-background mx-auto mb-4 flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 text-foreground-muted"><path d="M20 6h-9l-4 4H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2Z" /><line x1="6" x2="18" y1="2" y2="2" /><line x1="6" x2="18" y1="14" y2="14" /><line x1="6" x2="6" y1="2" y2="14" /><line x1="18" x2="18" y1="2" y2="14" /></svg>
              </div>
              <p className="text-sm text-foreground-secondary">{error || 'No produce listings available.'}</p>
              {!error && <button onClick={loadListings} className="mt-4 text-sm font-medium text-brand-deep hover:underline">Try refreshing</button>}
            </div>
          ) : (
            listings.map((listing) => (
              <motion.div
                key={listing.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="group bg-white rounded-3xl overflow-hidden border border-border hover:border-brand-primary/40 hover:shadow-xl transition-all flex flex-col"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-brand-light">
                  {listing.images?.[0] ? (
                    <img src={listing.images[0]} alt={listing.cropName} className="w-full h-full object-cover group-hover:scale-105 transition-transform" loading="lazy" />
                  ) : (
                    <div className="w-full h-full grid place-items-center text-foreground-muted"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-10 h-10 opacity-40"><path d="M20 6h-9l-4 4H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2Z" /><line x1="6" x2="18" y1="2" y2="2" /><line x1="6" x2="18" y1="14" y2="14" /><line x1="6" x2="6" y1="2" y2="14" /><line x1="18" x2="18" y1="2" y2="14" /></svg></div>
                  )}
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                    <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur text-[11px] font-bold text-foreground border border-white/60">
                      <span className="w-1.5 h-1.5 rounded-full bg-brand-fresh" />
                      <span>Grade {listing.qualityGrade}</span>
                    </div>
                    <div className="px-2 py-1 rounded-full bg-brand-deep/90 backdrop-blur text-white text-[11px] font-mono font-semibold">
                      {INR(listing.expectedPrice)}/{listing.unit}
                    </div>
                  </div>
                </div>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="text-lg font-bold text-foreground group-hover:text-brand-deep transition-colors">{listing.cropName}</h3>
                    <span className="text-xs font-mono font-bold text-brand-deep bg-brand-fresh/10 px-1.5 py-0.5 rounded">
                      {listing.availableQuantity} {listing.unit} avail.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-foreground-secondary mb-4">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{listing.location}</span>
                    <span className="text-border">•</span>
                    <span className="font-medium">{listing.farmer?.user?.name || listing.farmer?.farmerId || 'Farmer'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-5">
                    <div className="p-2.5 rounded-xl bg-background text-xs">
                      <span className="text-foreground-muted block">Available</span>
                      <span className="font-bold font-mono">{listing.availableQuantity.toLocaleString()} {listing.unit}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-background text-xs">
                      <span className="text-foreground-muted block">Harvest</span>
                      <span className="font-bold font-mono">{listing.harvestDate || '—'}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between mb-5">
                    <div>
                      <span className="text-[11px] text-foreground-secondary block">Price</span>
                      <span className="text-xl font-bold font-mono text-foreground">{INR(listing.expectedPrice)}</span>
                      <span className="text-[10px] text-foreground-secondary">/{listing.unit}</span>
                    </div>
                    <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-100">
                      <ShieldCheck className="w-3 h-3" />
                      Verified
                    </div>
                  </div>
                  <button
                    onClick={() => handleOpenOrder(listing)}
                    disabled={listing.availableQuantity <= 0 || !user}
                    className={`w-full py-3 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                      listing.availableQuantity <= 0 || !user
                        ? 'bg-background text-foreground-muted border border-border cursor-not-allowed'
                        : 'bg-brand-deep text-white hover:bg-brand-deep/90'
                    }`}
                  >
                    {listing.availableQuantity <= 0 ? 'Sold Out' : !user ? 'Sign in to Buy' : <><Truck className="w-4 h-4" /> Buy Now</>}
                  </button>
                </div>
              </motion.div>
            ))
          )}
        </div>
        {listings.length > 0 && (
          <div className="mt-8 flex justify-center gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="px-4 py-2 rounded-xl border border-border bg-white text-sm text-foreground disabled:opacity-50">← Prev</button>
            <span className="px-2 py-1 rounded-xl bg-background text-sm text-foreground-secondary">Page {page} of {totalPages}</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="px-4 py-2 rounded-xl border border-border bg-white text-sm text-foreground disabled:opacity-50">Next →</button>
          </div>
        )}
      </section>

      <Modal
        open={showOrderModal}
        onClose={() => setShowOrderModal(false)}
        title="Place Order"
        subtitle={`Order ${selectedListing?.cropName} from ${selectedListing?.farmer?.user?.name || 'Farmer'}`}
        widthClass="max-w-md"
      >
        <div className="space-y-5">
          <div className="rounded-2xl p-4 bg-background border border-border">
            <div className="flex justify-between mb-2"><span className="text-sm text-foreground-secondary">Produce</span><span className="text-sm font-medium text-foreground">{selectedListing?.cropName}</span></div>
            <div className="flex justify-between mb-2"><span className="text-sm text-foreground-secondary">Grade</span><span className="text-sm font-medium text-foreground">Grade {selectedListing?.qualityGrade}</span></div>
            <div className="flex justify-between mb-2"><span className="text-sm text-foreground-secondary">Price</span><span className="text-sm font-medium text-foreground">{INR(selectedListing?.expectedPrice ?? 0)}/{selectedListing?.unit}</span></div>
            <div className="flex justify-between"><span className="text-sm text-foreground-secondary">Available</span><span className="text-sm font-medium text-foreground">{selectedListing?.availableQuantity?.toLocaleString() ?? 0} {selectedListing?.unit}</span></div>
          </div>
          <div>
            <label className="text-xs font-semibold text-foreground-secondary uppercase tracking-wider block mb-2">Quantity ({selectedListing?.unit || 'qtl'})</label>
            <input type="number" min="1" max={selectedListing?.availableQuantity || 1} value={orderQuantity} onChange={(e) => setOrderQuantity(e.target.value)} className="w-full h-10 px-4 rounded-xl border border-border bg-white text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-brand-fresh" />
            <p className="text-[11px] text-foreground-secondary mt-1">Estimated total: {orderQuantity ? INR(Number(orderQuantity) * selectedListing?.expectedPrice) : '—'}</p>
          </div>
          <div className="flex gap-3">
            <button onClick={() => setShowOrderModal(false)} className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground bg-white hover:bg-background-secondary transition-colors">Cancel</button>
            <button onClick={handlePlaceOrder} disabled={orderPlacing || !user || !selectedListing?.availableQuantity} className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-deep/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2">
              {orderPlacing ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Place Order'}
            </button>
          </div>
          {!user && (
            <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-100"><p className="text-xs text-amber-800">Sign in as a buyer to place orders.</p></div>
          )}
        </div>
      </Modal>

      <FinalCTA />
    </div>
  );
};
