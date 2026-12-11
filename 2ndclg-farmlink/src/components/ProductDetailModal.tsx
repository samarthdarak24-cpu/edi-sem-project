import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  MapPin, 
  ShieldCheck, 
  CheckCircle2, 
  TrendingUp, 
  Calendar, 
  Package, 
  Truck, 
  ArrowRight,
  Sparkles,
  Heart,
  QrCode
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Link } from 'react-router-dom';

export const ProductDetailModal: React.FC = () => {
  const { 
    selectedProduct, 
    setSelectedProduct, 
    setQuoteModalProduct,
    savedProducts,
    toggleSaveProduct,
    addNotification
  } = useApp();

  if (!selectedProduct) return null;

  const isSaved = savedProducts.includes(selectedProduct.id);

  const handleOpenQuote = () => {
    const product = selectedProduct;
    setSelectedProduct(null);
    setQuoteModalProduct(product);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md">
        
        {/* Backdrop click */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0"
          onClick={() => setSelectedProduct(null)}
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.3 }}
          className="relative z-10 w-full max-w-3xl bg-white rounded-3xl sm:rounded-4xl overflow-hidden shadow-2xl border border-border flex flex-col max-h-[90vh]"
        >
          {/* Header Close Bar */}
          <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
            <button
              onClick={() => toggleSaveProduct(selectedProduct.id)}
              className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-md border border-border flex items-center justify-center text-foreground hover:text-red-500 transition-colors shadow-xs"
              aria-label="Wishlist"
            >
              <Heart className={`w-4 h-4 ${isSaved ? 'fill-red-500 text-red-500' : ''}`} />
            </button>
            <button
              onClick={() => setSelectedProduct(null)}
              className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-md border border-border flex items-center justify-center text-foreground hover:bg-black hover:text-white transition-colors shadow-xs"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="overflow-y-auto p-6 sm:p-8 space-y-6">
            
            {/* Top Product Image & Banner */}
            <div className="relative aspect-[16/9] w-full rounded-3xl overflow-hidden bg-brand-deep">
              <img
                src={selectedProduct.imageUrl}
                alt={selectedProduct.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
              
              <div className="absolute bottom-4 left-4 right-4 text-white flex items-end justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="bg-brand-fresh text-white text-[10px] font-bold uppercase px-2 py-0.5 rounded-full">
                      {selectedProduct.grade}
                    </span>
                    <span className="bg-white/20 backdrop-blur-md text-white text-[10px] font-mono px-2 py-0.5 rounded-full">
                      Batch #{selectedProduct.batchId}
                    </span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {selectedProduct.name}
                  </h2>
                  <p className="text-xs text-white/80">
                    {selectedProduct.variety} • Harvested: {selectedProduct.harvestDate}
                  </p>
                </div>

                <div className="text-right">
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono text-brand-accent">
                    ₹{selectedProduct.pricePerQuintal.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-white/70">per Quintal (100 KG)</div>
                </div>
              </div>
            </div>

            {/* Seller & Verification Details */}
            <div className="p-4 rounded-2xl bg-background-secondary/50 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-brand-deep text-white flex items-center justify-center font-bold font-mono text-base">
                  {selectedProduct.sellerName.charAt(0)}
                </div>
                <div>
                  <div className="flex items-center gap-1.5 font-bold text-sm text-foreground">
                    <span>{selectedProduct.sellerName}</span>
                    <ShieldCheck className="w-4 h-4 text-brand-primary" />
                  </div>
                  <div className="text-xs text-foreground-secondary flex items-center gap-2">
                    <span>{selectedProduct.sellerType}</span>
                    <span>•</span>
                    <span className="flex items-center text-amber-500">★ {selectedProduct.sellerRating} ({selectedProduct.sellerReviewsCount} trades)</span>
                  </div>
                </div>
              </div>

              <div className="text-xs text-foreground-muted flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-brand-primary" />
                <span>{selectedProduct.location}</span>
              </div>
            </div>

            {/* Description */}
            <div>
              <h4 className="text-xs font-mono uppercase text-foreground-muted font-bold mb-2">
                Lot Overview
              </h4>
              <p className="text-sm text-foreground leading-relaxed">
                {selectedProduct.description}
              </p>
            </div>

            {/* Quality Specs Grid */}
            <div>
              <h4 className="text-xs font-mono uppercase text-foreground-muted font-bold mb-2">
                Standardized Lab & Quality Parameters
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-background-secondary/60 border border-border text-xs">
                  <span className="text-[10px] text-foreground-muted block">Moisture Content</span>
                  <span className="font-bold text-foreground font-mono">{selectedProduct.qualitySpecs.moisture}</span>
                </div>
                <div className="p-3 rounded-xl bg-background-secondary/60 border border-border text-xs">
                  <span className="text-[10px] text-foreground-muted block">Foreign Matter</span>
                  <span className="font-bold text-foreground font-mono">{selectedProduct.qualitySpecs.foreignMatter}</span>
                </div>
                <div className="p-3 rounded-xl bg-background-secondary/60 border border-border text-xs">
                  <span className="text-[10px] text-foreground-muted block">Color Grading</span>
                  <span className="font-bold text-foreground">{selectedProduct.qualitySpecs.colorGrade}</span>
                </div>
                <div className="p-3 rounded-xl bg-background-secondary/60 border border-border text-xs">
                  <span className="text-[10px] text-foreground-muted block">Shelf Life (Cold)</span>
                  <span className="font-bold text-foreground font-mono">{selectedProduct.qualitySpecs.shelfLifeDays} Days</span>
                </div>
              </div>
            </div>

            {/* Available Volume & Fair Price Intelligence */}
            <div className="p-4 rounded-2xl bg-brand-subtle/50 border border-brand-primary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-brand-deep">
                  <Sparkles className="w-3.5 h-3.5 text-brand-primary" />
                  <span>AI Fair Price Assessment</span>
                </div>
                <div className="text-xs text-foreground-secondary mt-1">
                  Expected range: <strong className="font-mono text-foreground">₹{selectedProduct.expectedPriceRange[0]} — ₹{selectedProduct.expectedPriceRange[1]}</strong> / Qtl
                </div>
              </div>
              
              <div className="text-right">
                <div className="text-xs text-foreground-muted">Total Available Lot</div>
                <div className="text-lg font-bold font-mono text-brand-deep">
                  {selectedProduct.quantityAvailable.toLocaleString()} KG ({selectedProduct.quantityAvailable / 1000} MT)
                </div>
              </div>
            </div>

            {/* Actions Bar */}
            <div className="pt-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3">
              <Link
                to={`/traceability`}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-full border border-border text-xs font-semibold text-foreground hover:bg-background-secondary transition-colors"
                onClick={() => setSelectedProduct(null)}
              >
                <QrCode className="w-4 h-4" />
                <span>View Single-Origin Passport</span>
              </Link>

              <button
                onClick={handleOpenQuote}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-brand-deep text-white text-xs sm:text-sm font-bold hover:bg-brand-primary hover:shadow-lg transition-all"
              >
                <span>Request Bulk Purchase Quote</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
