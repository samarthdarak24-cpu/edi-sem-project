import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Search, 
  MapPin, 
  ArrowUpRight, 
  CheckCircle2
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CROP_PRODUCTS, CropProduct } from '../data/mockData';

export const MarketplacePreview: React.FC = () => {
  const { setSelectedProduct, setQuoteModalProduct, setCursorLabel } = useApp();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const categories = ['All', 'Vegetables', 'Grains', 'Fruits', 'Cash Crops'];

  const filteredItems = CROP_PRODUCTS.filter((item) => {
    const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          item.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          item.sellerName.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesSearch;
  });

  return (
    <section id="marketplace-preview" className="py-24 sm:py-32 bg-background relative overflow-hidden">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 relative">
        
        {/* Header Title & Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-12 sm:mb-16 gap-6">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-border text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-4 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-brand-fresh animate-pulse" />
              <span>Illustrative Marketplace Preview</span>
            </div>
            <h2 className="text-3xl sm:text-5xl font-extrabold text-foreground tracking-tight leading-[1.08]">
              A Look Inside the Exchange <br />
              <span className="text-brand-deep">Direct from Verified Growers.</span>
            </h2>
            <p className="text-foreground-secondary text-base sm:text-lg mt-3 leading-relaxed">
              Sample harvest batches showing how quality grades, single-origin traceability and transparent pricing appear in KisanNexus. Sign in to browse live inventory.
            </p>
          </div>

          {/* Quick Search Input */}
          <div className="w-full lg:w-80 relative">
            <Search className="w-4 h-4 text-foreground-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search crop, mandi, location..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white border border-border text-sm text-foreground placeholder:text-foreground-muted focus:outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-light/50 transition-all shadow-xs"
            />
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-8 scrollbar-none">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-all duration-200 cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-brand-deep text-white shadow-sm'
                  : 'bg-white border border-border text-foreground-secondary hover:text-foreground hover:bg-stone-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Commodity Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
          <AnimatePresence>
            {filteredItems.slice(0, 6).map((item, index) => (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.4, delay: index * 0.05 }}
                className="group bg-white rounded-3xl overflow-hidden border border-border/80 hover:border-brand-primary/40 hover:shadow-xl hover:shadow-brand-deep/5 transition-all duration-300 flex flex-col justify-between"
                onMouseEnter={() => setCursorLabel('VIEW')}
                onMouseLeave={() => setCursorLabel('')}
              >
                <div>
                  {/* Card Visual Header */}
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-brand-light">
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                    />
                    
                    {/* Top Badges */}
                    <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 backdrop-blur-md text-[11px] font-bold text-foreground shadow-xs border border-white/60">
                        <span className="w-1.5 h-1.5 rounded-full bg-brand-fresh" />
                        <span>{item.grade}</span>
                      </div>
                      
                      <div className="px-2.5 py-1 rounded-full bg-brand-deep/85 backdrop-blur-md text-white text-[10px] font-mono font-semibold">
                        {item.variety}
                      </div>
                    </div>

                    {/* Bottom Harvest Overlay */}
                    <div className="absolute bottom-3 left-3.5 text-white text-[11px] font-medium bg-black/40 backdrop-blur-md px-2.5 py-1 rounded-full">
                      Harvest: {item.harvestDate}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className="text-lg sm:text-xl font-bold text-foreground group-hover:text-brand-deep transition-colors">
                        {item.name}
                      </h3>
                      <div className="text-right shrink-0">
                        <div className="text-lg sm:text-xl font-extrabold text-brand-deep font-mono">
                          ₹{item.pricePerQuintal}
                        </div>
                        <span className="text-[11px] text-foreground-secondary font-normal">
                          / Quintal
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-foreground-secondary mb-4">
                      <MapPin className="w-3.5 h-3.5 text-brand-primary shrink-0" />
                      <span>{item.location}</span>
                      <span className="text-border">•</span>
                      <span className="font-semibold text-foreground">{item.sellerName}</span>
                    </div>

                    {/* Available Quantity & Moisture Grid */}
                    <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-background text-xs mb-5">
                      <div>
                        <span className="text-[10px] text-foreground-muted uppercase tracking-wider block font-mono">Available</span>
                        <span className="font-bold text-foreground font-mono">{item.quantityAvailable.toLocaleString()} KG</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-foreground-muted uppercase tracking-wider block font-mono">Moisture / Grade</span>
                        <span className="font-bold text-foreground font-mono">{item.qualitySpecs?.moisture || '11.5%'} ({item.grade})</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Action Buttons */}
                <div className="px-5 sm:px-6 pb-5 sm:pb-6 pt-0 flex items-center gap-2">
                  <button
                    onClick={() => {
                      setSelectedProduct(item);
                    }}
                    className="flex-1 py-2.5 px-3 rounded-full bg-background border border-border text-xs font-semibold text-foreground hover:bg-brand-light hover:border-brand-primary/30 transition-all text-center cursor-pointer"
                  >
                    View Batch Specs
                  </button>

                  <button
                    onClick={() => {
                      setQuoteModalProduct(item);
                    }}
                    className="py-2.5 px-4 rounded-full bg-brand-deep text-white text-xs font-semibold hover:bg-brand-primary transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <span>Procure</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

      </div>
    </section>
  );
};
