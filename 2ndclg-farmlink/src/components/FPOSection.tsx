import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { 
  Building2, 
  Users, 
  Package, 
  TrendingUp, 
  ArrowRight, 
  Layers, 
  CheckCircle2, 
  Boxes,
  Sparkles
} from 'lucide-react';
import { Link } from 'react-router-dom';

export const FPOSection: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'inventory' | 'farmers' | 'orders'>('inventory');

  return (
    <section className="py-24 sm:py-32 bg-[#10271D] text-white relative overflow-hidden">
      
      {/* Editorial Grid Background */}
      <div className="absolute inset-0 editorial-grid-dark pointer-events-none opacity-25" />
      <div className="absolute top-1/2 left-0 w-80 h-80 bg-brand-primary/15 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-16 sm:mb-20">
          <div>

            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.05]">
              Built for FPOs. <br />
              <span className="text-brand-light">Better for Farmers.</span>
            </h2>
          </div>
          <p className="text-white/70 text-base sm:text-lg max-w-md mt-4 lg:mt-0 font-normal">
            Manage your farmers, collect produce, and fulfill large orders for retailers and exporters.
          </p>
        </div>

        <p className="text-[11px] uppercase tracking-widest text-brand-light/60 mb-6 font-mono">
          Illustrative dashboard — sample figures, not live platform metrics
        </p>

        {/* 4 Metric Counters */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-12">
          {[
            { label: 'Aggregated Farmers', value: '1,248', unit: 'Members', icon: Users },
            { label: 'Aggregated Produce', value: '482', unit: 'Metric Tons', icon: Package },
            { label: 'Active Orders', value: '86', unit: 'Fulfillment Queues', icon: Boxes },
            { label: 'Monthly Trade Volume', value: '₹4.8Cr', unit: 'Gross Escrow', icon: TrendingUp },
          ].map((m, idx) => {
            const Icon = m.icon;
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: idx * 0.1 }}
                className="glass-panel-dark p-5 sm:p-6 rounded-3xl border border-white/15 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-mono text-white/60 uppercase">{m.unit}</span>
                  <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-brand-accent">
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tracking-tight">
                    {m.value}
                  </div>
                  <div className="text-xs sm:text-sm text-white/80 font-medium mt-1">
                    {m.label}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Live Miniature FPO Dashboard Preview */}
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7 }}
          className="glass-panel-dark rounded-3xl p-6 sm:p-8 border border-white/20 overflow-hidden shadow-2xl"
        >
          {/* Dashboard Topbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-white/10 gap-4 mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-brand-fresh text-brand-dark flex items-center justify-center font-bold font-mono">
                SPF
              </div>
              <div>
                <h4 className="text-base font-bold text-white">
                  Sahyadri Producer Co. Hub • Satara District
                </h4>
                <div className="text-xs text-white/60 font-mono">
                  FPO ID: #MH-FPO-992 • 14 Village Collection Centers
                </div>
              </div>
            </div>

            {/* Sub-tabs */}
            <div className="flex items-center gap-2 bg-black/40 p-1 rounded-2xl border border-white/10">
              {(['inventory', 'farmers', 'orders'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`text-xs capitalize px-3.5 py-1.5 rounded-xl font-medium transition-all ${
                    activeTab === tab 
                      ? 'bg-brand-accent text-brand-dark font-bold shadow-xs' 
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Content Based on Tab */}
          {activeTab === 'inventory' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { name: 'Red Onion (Lasalgaon)', qty: '180 MT', price: '₹3,150/Qtl', status: 'Ready for Dispatch', fullness: 85 },
                  { name: 'Tomato (Abhinav Hybrid)', qty: '95 MT', price: '₹2,780/Qtl', status: 'In Cold Storage (12°C)', fullness: 60 },
                  { name: 'Soybean (Non-GMO)', qty: '210 MT', price: '₹4,650/Qtl', status: 'Grading Completed', fullness: 92 },
                ].map((item, i) => (
                  <div key={i} className="p-4 rounded-2xl bg-white/5 border border-white/10 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-bold text-white">{item.name}</span>
                        <span className="text-xs font-mono text-brand-accent font-bold">{item.qty}</span>
                      </div>
                      <div className="text-xs text-white/60 mb-3">{item.status}</div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-white/50 mb-1">
                        <span>Contract Benchmark</span>
                        <span className="font-mono text-white">{item.price}</span>
                      </div>
                      <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-brand-accent h-full rounded-full" style={{ width: `${item.fullness}%` }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'farmers' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { name: 'Rameshwar Patil', village: 'Khed', crop: 'Tomato 14 Acres', kyc: 'Aadhaar Verified' },
                { name: 'Nitin Gaikwad', village: 'Niphad', crop: 'Grapes 8 Acres', kyc: 'Aadhaar Verified' },
                { name: 'Sanjay Shinde', village: 'Dindori', crop: 'Onion 12 Acres', kyc: 'Aadhaar Verified' },
                { name: 'Eknath Jadhav', village: 'Sinnar', crop: 'Soybean 10 Acres', kyc: 'Aadhaar Verified' },
              ].map((f, i) => (
                <div key={i} className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-xs">
                  <div className="font-bold text-white">{f.name}</div>
                  <div className="text-white/60 text-[11px]">{f.village} • {f.crop}</div>
                  <div className="mt-2 text-[10px] font-mono text-brand-accent flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{f.kyc}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-2">
              {[
                { id: '#PO-8821', buyer: 'FreshRoots Retail Ltd.', lot: '50 MT Red Onion', val: '₹15,75,000', status: 'Escrow Locked • Reefer In-Transit' },
                { id: '#PO-8822', buyer: 'AgroPure Processing Co.', lot: '30 MT Tomato', val: '₹8,34,000', status: 'Payment Released • Delivered' },
              ].map((ord, i) => (
                <div key={i} className="p-3.5 rounded-2xl bg-white/5 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-brand-accent">{ord.id}</span>
                    <div>
                      <span className="font-bold text-white">{ord.buyer}</span>
                      <span className="text-white/60 ml-2">({ord.lot})</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-mono font-bold text-white">{ord.val}</span>
                    <span className="text-[11px] bg-brand-fresh/20 text-brand-light px-2.5 py-1 rounded-full border border-brand-fresh/40">
                      {ord.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Bottom Action */}
          <div className="mt-6 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="text-xs text-white/70">
              Need multi-village collection aggregation or export packing documentation?
            </span>
            <Link
              to="/fpo"
              className="inline-flex items-center gap-2 text-xs font-bold text-brand-accent hover:text-white transition-colors self-start sm:self-auto"
            >
              <span>Explore Full FPO Management Suite</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </motion.div>

      </div>
    </section>
  );
};
