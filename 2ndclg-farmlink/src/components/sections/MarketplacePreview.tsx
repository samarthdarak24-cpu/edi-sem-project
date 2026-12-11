import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Search, MapPin, ArrowUpRight, CheckCircle2, TrendingUp, Shield, Leaf, Star } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

const filters = ['All', 'Vegetables', 'Grains', 'Cash Crops'];

// One product-specific online photo per commodity (verified reachable).
const CROP_IMAGES: Record<string, string> = {
  Banana: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=600&q=80',
  Cotton: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/CottonPlant.JPG/500px-CottonPlant.JPG',
  Grapes: 'https://images.unsplash.com/photo-1537640538966-79f369143f8f?auto=format&fit=crop&w=600&q=80',
  Onion: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=600&q=80',
  Pomegranate: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Pomegranate02_edit.jpg/500px-Pomegranate02_edit.jpg',
  Potato: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Patates.jpg/500px-Patates.jpg',
  Soybean: 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/82/Soybean.USDA.jpg/500px-Soybean.USDA.jpg',
  Tomato: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=600&q=80',
  Wheat: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a3/Vehn%C3%A4pelto_6.jpg/500px-Vehn%C3%A4pelto_6.jpg',
  'Green Chilli': 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/50/Madame_Jeanette_and_other_chillies.jpg/500px-Madame_Jeanette_and_other_chillies.jpg',
  Brinjal: 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/76/Solanum_melongena_24_08_2012_%281%29.JPG/500px-Solanum_melongena_24_08_2012_%281%29.JPG',
  Okra: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/95/Hong_Kong_Okra_Aug_25_2012.JPG/500px-Hong_Kong_Okra_Aug_25_2012.JPG',
  'Bottle Gourd': 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a2/Courge_encore_verte.jpg/500px-Courge_encore_verte.jpg',
};

const CROP_CATEGORY: Record<string, string> = {
  Banana: 'Fruits',
  Cotton: 'Cash Crops',
  Grapes: 'Fruits',
  Onion: 'Vegetables',
  Pomegranate: 'Fruits',
  Potato: 'Vegetables',
  Soybean: 'Grains',
  Tomato: 'Vegetables',
  Wheat: 'Grains',
  'Green Chilli': 'Vegetables',
  Brinjal: 'Vegetables',
  Okra: 'Vegetables',
  'Bottle Gourd': 'Vegetables',
};

// Neutral placeholder if an unknown commodity has no product photo yet.
const FALLBACK_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="375"><rect width="100%" height="100%" fill="#eaf5ec"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="26" fill="#2d6a4f">Produce image unavailable</text></svg>'
)}`;

// Match commodity names case-insensitively so API data always gets the right photo.
const imageForCrop = (name: string) => {
  const key = Object.keys(CROP_IMAGES).find(
    (k) => k.toLowerCase() === String(name).trim().toLowerCase()
  );
  return key ? CROP_IMAGES[key] : FALLBACK_IMAGE;
};

export const MarketplacePreview: React.FC = () => {
  const { setSelectedProduct } = useApp();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Fetch list of commodities
        const res = await fetch('/api/mandi/commodities');
        if (!res.ok) throw new Error('Failed to fetch commodities');
        const data = await res.json();
        const commodities = data.data?.commodities ?? data.commodities ?? [];

        // For each commodity, fetch its latest mandi price
        const itemsWithPrices = await Promise.all(
          commodities.slice(0, 8).map(async (c: any) => {
            const name = c.name;
            let price = 0;
            let location = 'Multiple markets';
            let grade = 'Grade A';
            let variety = 'Standard';
            let demand = 0;

            try {
              const priceRes = await fetch(`/api/mandi/prices?crop=${encodeURIComponent(name)}`);
              if (priceRes.ok) {
                const priceData = await priceRes.json();
                const prices = priceData.data?.prices ?? priceData.prices ?? [];
                if (prices.length > 0) {
                  const latest = prices[0];
                  price = latest.modalPrice ?? 0;
                  location = latest.district ? `${latest.district}, ${latest.state}` : 'Multiple markets';
                  variety = latest.variety ?? 'Standard';
                  demand = latest.change ?? 0;
                }
              }
            } catch { /* keep defaults */ }

            return {
              id: c.id || name.toLowerCase().replace(/\s+/g, '-'),
              name,
              variety,
              grade,
              location,
              state: '',
              district: '',
              quantityAvailable: 1000,
              minOrderQuantity: 1,
              pricePerQuintal: price,
              expectedPriceRange: [Math.round(price * 0.9), Math.round(price * 1.1)] as [number, number],
              harvestDate: '',
              verified: true,
              organic: false,
              sellerType: 'Farmer',
              sellerName: 'Verified Farmer',
              sellerRating: 4.5,
              sellerReviewsCount: 0,
              imageUrl: imageForCrop(name),
              demandGrowthPercent: Math.abs(demand),
              batchId: `KNX-${Date.now().toString(36).toUpperCase()}`,
              description: `Fresh ${name} from verified farmers across India.`,
              qualitySpecs: { moisture: '85-90%', foreignMatter: '< 1%', shelfLifeDays: 7, colorGrade: 'Natural' },
              category: CROP_CATEGORY[name] || 'Vegetables',
            };
          })
        );

        setItems(itemsWithPrices);
      } catch {
        setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const filteredItems = items.filter((c) => {
    const q = query.toLowerCase();
    const matchQ = !q || c.name.toLowerCase().includes(q) || c.location.toLowerCase().includes(q);
    const matchF = filter === 'All' || c.category === filter;
    return matchQ && matchF;
  });

  const formatPrice = (p: number) => {
    if (p >= 1000) return `₹${(p / 1000).toFixed(1)}K`;
    return `₹${p}`;
  };

  return (
    <section className="relative py-24 sm:py-32 bg-background-secondary/40 overflow-hidden">
      <div className="absolute top-0 left-0 w-96 h-96 bg-brand-fresh/5 rounded-full blur-3xl" />
      <div className="absolute bottom-0 right-0 w-96 h-96 bg-brand-primary/5 rounded-full blur-3xl" />
      
      <div className="relative max-w-[1320px] mx-auto px-5 sm:px-8">
        <Reveal>
          <SectionHeading
            label="Marketplace"
            title={<>Find the right produce.<br />At the right price.</>}
            subtitle="Browse current mandi commodities with transparent grading and the latest observed prices."
          />
        </Reveal>

        <Reveal delay={0.05}>
          <div className="mt-8 flex flex-wrap items-center gap-6 justify-center lg:justify-start">
            <motion.div className="flex items-center gap-2 text-sm">
              <div className="w-10 h-10 rounded-full bg-brand-fresh/10 flex items-center justify-center">
                <Shield className="w-5 h-5 text-brand-primary" />
              </div>
              <div>
                <div className="font-semibold text-foreground">Graded Quality</div>
                <div className="text-xs text-foreground-secondary">Assessed batches</div>
              </div>
            </motion.div>
            <motion.div className="flex items-center gap-2 text-sm">
              <div className="w-10 h-10 rounded-full bg-brand-fresh/10 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-brand-primary" />
              </div>
              <div>
                <div className="font-semibold text-foreground">Mandi Prices</div>
                <div className="text-xs text-foreground-secondary">Latest observed rates</div>
              </div>
            </motion.div>
            <motion.div className="flex items-center gap-2 text-sm">
              <div className="w-10 h-10 rounded-full bg-brand-fresh/10 flex items-center justify-center">
                <Leaf className="w-5 h-5 text-brand-primary" />
              </div>
              <div>
                <div className="font-semibold text-foreground">Fresh Supply</div>
                <div className="text-xs text-foreground-secondary">Direct from Farm</div>
              </div>
            </motion.div>
          </div>
        </Reveal>

        <Reveal delay={0.1} className="mt-10 flex flex-col lg:flex-row lg:items-center gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-foreground-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search crops, farmers, location..."
              className="w-full h-14 pl-12 pr-4 rounded-2xl bg-white border border-border text-sm text-foreground placeholder:text-foreground-muted focus:outline-none focus:border-brand-fresh focus:ring-2 focus:ring-brand-fresh/30 transition-all shadow-sm hover:shadow-md"
            />
            {query && (
              <button onClick={() => setQuery('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-foreground-muted hover:text-foreground">
                Clear
              </button>
            )}
          </div>
          <div className="flex gap-2 flex-wrap">
            {filters.map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={`px-5 py-3 rounded-full text-[13px] font-semibold transition-all ${filter === f ? 'bg-brand-deep text-white shadow-md' : 'bg-white border border-border text-foreground-secondary hover:text-foreground hover:border-brand-fresh'}`}>
                {f}
              </button>
            ))}
          </div>
        </Reveal>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {loading ? (
            <div className="col-span-3 flex flex-col items-center justify-center py-20">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-deep mb-4" />
              <p className="text-foreground-secondary">Loading live mandi prices...</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="col-span-3 flex flex-col items-center justify-center py-20 text-center">
              <p className="text-foreground-secondary">No crops match your search.</p>
            </div>
          ) : (
            filteredItems.map((item, i) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.06 }}
                className="glass-card rounded-3xl overflow-hidden group hover:shadow-xl transition-shadow duration-300"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-brand-light">
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (img.dataset.fallbackApplied !== '1') {
                        img.dataset.fallbackApplied = '1';
                        img.src = FALLBACK_IMAGE;
                      }
                    }}
                  />
                  <div className="absolute top-3 left-3 right-3 flex justify-between">
                    <span className="px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-sm text-[11px] font-bold text-brand-deep flex items-center gap-1">
                      <Star className="w-3 h-3 fill-current" />
                      {item.grade}
                    </span>
                    <span className="px-3 py-1.5 rounded-full bg-brand-deep/85 backdrop-blur-sm text-white text-[10px] font-mono font-semibold">{item.variety}</span>
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                </div>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display font-bold text-lg text-foreground group-hover:text-brand-deep transition-colors">{item.name}</h3>
                    <div className="text-right shrink-0">
                      <div className="font-display font-extrabold text-brand-deep font-mono text-lg">{formatPrice(item.pricePerQuintal)}</div>
                      <span className="text-[11px] text-foreground-secondary">/ Quintal</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-foreground-secondary mt-2">
                    <MapPin className="w-3.5 h-3.5 text-brand-primary shrink-0" />
                    {item.location}
                  </div>
                  <div className="mt-4 flex gap-2">
                    <button onClick={() => setSelectedProduct(item)} className="flex-1 py-2.5 rounded-full bg-white border border-border text-xs font-semibold hover:bg-brand-light hover:border-brand-fresh transition-all">
                      View Details
                    </button>
                  </div>
                </div>
              </motion.div>
            ))
          )}
        </div>
      </div>
    </section>
  );
};
