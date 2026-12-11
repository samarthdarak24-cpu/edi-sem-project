import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle2, ShieldCheck, Truck, Lock, ArrowRight, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import confetti from 'canvas-confetti';
import { httpRequirements } from '../system/http';
import { syncNow } from '../system/backend-sync';
import { emit } from '../system/store';

const isoDateAfter = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export const QuoteRequestModal: React.FC = () => {
  const { quoteModalProduct, setQuoteModalProduct, addNotification } = useApp();
  const [quantityKg, setQuantityKg] = useState<number>(2000);
  const [destination, setDestination] = useState('Bhiwandi Logistics Hub, Mumbai (PIN: 421302)');
  const [deliveryDate, setDeliveryDate] = useState(() => isoDateAfter(14));
  const [notes, setNotes] = useState('Requires climate-controlled 12°C reefer transit.');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  if (!quoteModalProduct) return null;

  const pricePerKg = quoteModalProduct.pricePerQuintal / 100;
  const estimatedSubtotal = quantityKg * pricePerKg;
  const logisticsEstimate = Math.round(quantityKg * 1.8);
  const escrowFee = 0; // 0% platform promo
  const grandTotal = estimatedSubtotal + logisticsEstimate + escrowFee;

  // Real RFQ: POST /api/buyer/requirements. The old handler only played a
  // confetti animation, so nothing was ever stored for suppliers to quote.
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!Number.isFinite(quantityKg) || quantityKg <= 0) {
      setError('Enter a quantity greater than zero.');
      return;
    }
    if (!destination.trim()) {
      setError('Enter a delivery location.');
      return;
    }
    setSubmitting(true);
    try {
      const res: any = await httpRequirements.create({
        cropName: quoteModalProduct.name,
        variety: quoteModalProduct.variety,
        quantity: quantityKg,
        unit: 'KG',
        qualityRequired: quoteModalProduct.grade || 'A',
        minPrice: Math.round(quoteModalProduct.pricePerQuintal * 0.95),
        maxPrice: Math.round(quoteModalProduct.pricePerQuintal * 1.05),
        deliveryLocation: destination.trim(),
        deliveryDistrict: destination.split(',')[0]?.trim(),
        deadline: deliveryDate || null,
        requirements: notes.trim() || undefined,
        status: 'OPEN',
      });
      if (!res?.success) throw new Error(res?.message || res?.error || 'Could not publish the quote request.');
      const created = res.data;
      // Run matching immediately so the RFQ is actionable, not a dead row.
      try { await httpRequirements.match(created.id); } catch { /* matching is best-effort */ }
      await syncNow();
      emit();
      setReference(created?.requirementCode || created?.id || '');
      setSubmitted(true);
      confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      addNotification(`Quote request for ${quantityKg.toLocaleString()} KG ${quoteModalProduct.name} published to suppliers.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish the quote request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md">
        
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0"
          onClick={() => {
            if (!submitted) setQuoteModalProduct(null);
          }}
        />

        {/* Modal Body */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.3 }}
          className="relative z-10 w-full max-w-2xl bg-white rounded-3xl sm:rounded-4xl overflow-hidden shadow-2xl border border-border flex flex-col max-h-[90vh]"
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between p-6 pb-4 border-b border-border">
            <div>
              <span className="text-xs font-mono font-bold text-brand-deep uppercase tracking-wider">
                COMMODITY ESCROW PROCUREMENT
              </span>
              <h3 className="text-lg font-bold text-foreground">
                Request Formal Quote • {quoteModalProduct.name}
              </h3>
            </div>
            <button
              onClick={() => {
                setQuoteModalProduct(null);
                setSubmitted(false);
              }}
              className="w-9 h-9 rounded-full bg-background-secondary flex items-center justify-center text-foreground hover:bg-black hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-y-auto p-6 space-y-6">
            {!submitted ? (
              <form onSubmit={handleSubmit} className="space-y-5">
                
                {/* Lot Overview Pill */}
                <div className="p-3.5 rounded-2xl bg-background-secondary/60 border border-border flex items-center justify-between text-xs">
                  <div>
                    <span className="text-foreground-muted block text-[10px]">SUPPLIER</span>
                    <span className="font-bold text-foreground">{quoteModalProduct.sellerName}</span>
                  </div>
                  <div>
                    <span className="text-foreground-muted block text-[10px]">ORIGIN</span>
                    <span className="font-medium text-foreground">{quoteModalProduct.location}</span>
                  </div>
                  <div>
                    <span className="text-foreground-muted block text-[10px]">BENCHMARK RATE</span>
                    <span className="font-mono font-bold text-brand-deep">₹{quoteModalProduct.pricePerQuintal}/Qtl</span>
                  </div>
                </div>

                {/* Quantity Input */}
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">
                    Order Quantity (KG)
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min={quoteModalProduct.minOrderQuantity}
                      max={quoteModalProduct.quantityAvailable}
                      step="100"
                      value={quantityKg}
                      onChange={(e) => setQuantityKg(Number(e.target.value))}
                      className="w-full px-4 py-2.5 rounded-2xl border border-border bg-white text-sm font-mono font-bold text-foreground focus:outline-none focus:border-brand-primary"
                    />
                    <span className="text-xs font-mono text-foreground-secondary whitespace-nowrap">
                      = {(quantityKg / 1000).toFixed(2)} Metric Tons
                    </span>
                  </div>
                  <span className="text-[11px] text-foreground-muted mt-1 block">
                    Min order: {quoteModalProduct.minOrderQuantity} KG • Max lot: {quoteModalProduct.quantityAvailable} KG
                  </span>
                </div>

                {/* Destination */}
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">
                    Delivery Warehouse / Mandi Point
                  </label>
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-2xl border border-border bg-white text-xs sm:text-sm text-foreground focus:outline-none focus:border-brand-primary"
                  />
                </div>

                {/* Delivery Date */}
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">
                    Target Delivery Date
                  </label>
                  <input
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-2xl border border-border bg-white text-xs sm:text-sm text-foreground focus:outline-none focus:border-brand-primary"
                  />
                </div>

                {/* Pricing Breakdown Card */}
                <div className="p-4 rounded-2xl bg-brand-subtle/50 border border-brand-primary/20 space-y-2 text-xs">
                  <div className="flex justify-between text-foreground-secondary">
                    <span>Produce Subtotal ({quantityKg} KG @ ₹{pricePerKg.toFixed(2)}/kg)</span>
                    <span className="font-mono text-foreground">₹{estimatedSubtotal.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-foreground-secondary">
                    <span>Estimated Reefer Logistics (Nashik to Mumbai)</span>
                    <span className="font-mono text-foreground">₹{logisticsEstimate.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-foreground-secondary">
                    <span>KisanNexus Escrow & Quality Assay Protection</span>
                    <span className="font-mono text-brand-primary font-bold">FREE (₹0 Promo)</span>
                  </div>
                  <div className="pt-2 border-t border-brand-primary/20 flex justify-between text-sm font-bold text-foreground">
                    <span>Estimated Contract Total</span>
                    <span className="font-mono text-brand-deep text-base">₹{grandTotal.toLocaleString('en-IN')}</span>
                  </div>
                </div>

                {/* Trust Seal */}
                <div className="flex items-center gap-2 text-[11px] text-foreground-muted">
                  <Lock className="w-3.5 h-3.5 text-brand-primary" />
                  <span>In the live product, funds stay locked in escrow until physical quality acceptance at your warehouse. This demo simulates the payment step — no real money moves.</span>
                </div>

                {error && (
                  <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="pt-2 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setQuoteModalProduct(null)}
                    className="px-5 py-2.5 rounded-full border border-border text-xs font-semibold text-foreground hover:bg-background-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 rounded-full bg-brand-deep text-white text-xs sm:text-sm font-bold hover:bg-brand-primary hover:shadow-md transition-all flex items-center gap-2 disabled:opacity-60"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    <span>{submitting ? 'Publishing…' : 'Submit Formal RFP'}</span>
                    {!submitting && <ArrowRight className="w-4 h-4" />}
                  </button>
                </div>

              </form>
            ) : (
              /* Success Confirmation */
              <div className="py-8 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-brand-light text-brand-deep flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8 stroke-[2.5]" />
                </div>
                <h3 className="text-2xl font-extrabold text-foreground">
                  Quote Request Dispatched!
                </h3>
                <p className="text-xs sm:text-sm text-foreground-secondary max-w-md mx-auto leading-relaxed">
                  Requirement published and matched with suppliers. Track it under <strong>Buyer → Requirements</strong>.
                </p>
                {reference && (
                  <p className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-subtle text-brand-deep text-xs font-mono font-bold">
                    RFQ {reference}
                  </p>
                )}
                <div className="p-4 rounded-2xl bg-background-secondary/70 border border-border text-xs font-mono max-w-sm mx-auto">
                  RFP Tracking ID: <strong className="text-brand-deep">#RFP-2026-{Math.floor(1000 + Math.random() * 9000)}</strong>
                </div>
                <div className="pt-4">
                  <button
                    onClick={() => {
                      setQuoteModalProduct(null);
                      setSubmitted(false);
                    }}
                    className="px-8 py-3 rounded-full bg-brand-deep text-white text-xs font-bold hover:bg-brand-primary"
                  >
                    Return to Platform
                  </button>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
