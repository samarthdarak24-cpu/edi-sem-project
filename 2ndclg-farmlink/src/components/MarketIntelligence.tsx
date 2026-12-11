import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { 
  TrendingUp, 
  MapPin, 
  Sparkles, 
  BarChart2, 
  Layers, 
  ArrowUpRight,
  ArrowRight,
  ShieldCheck
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer,
  LineChart,
  Line
} from 'recharts';
import { PRICE_TREND_DATA, REGIONAL_DEMAND_HEATMAP } from '../data/mockData';
import { Link } from 'react-router-dom';

export const MarketIntelligence: React.FC = () => {
  const [selectedMandi, setSelectedMandi] = useState('Nashik APMC');

  return (
    <section className="py-24 sm:py-32 bg-background-secondary/30 relative overflow-hidden border-t border-border/60">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-16 sm:mb-20">
          <div>

            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-foreground leading-[1.05]">
              See the Market <br />
              <span className="text-brand-deep">Before You Sell.</span>
            </h2>
          </div>
          <p className="text-base sm:text-lg text-foreground-secondary max-w-md mt-4 lg:mt-0 font-normal">
            Real-time multi-mandi arbitrage analytics, regional consumption heatmaps, and price discovery tools to lock peak rates.
          </p>
        </div>

        {/* Intelligence Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Price Realization Spread Chart */}
          <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-8 border border-border shadow-card flex flex-col justify-between">
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-border/60 gap-2 mb-6">
                <div>
                  <h3 className="text-lg font-bold text-foreground">
                    KisanNexus Direct vs. Local Mandi Realization
                  </h3>
                  <p className="text-xs text-foreground-secondary">
                    Average price per quintal in ₹ (Last 6 Months + Forecast)
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-brand-deep" />
                    <span className="font-semibold text-foreground">KisanNexus</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-foreground-muted/40" />
                    <span className="text-foreground-secondary">Local Mandi</span>
                  </div>
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={PRICE_TREND_DATA} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <XAxis dataKey="month" stroke="#8A9189" fontSize={11} tickLine={false} />
                    <YAxis stroke="#8A9189" fontSize={11} tickLine={false} domain={[2000, 3100]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: 'rgba(20,30,20,0.12)',
                        borderRadius: '12px',
                        fontSize: '12px',
                        boxShadow: '0 10px 25px rgba(0,0,0,0.08)',
                      }}
                      formatter={(val: any) => [`₹${val}`, '']}
                    />
                    <Bar dataKey="KisanNexus" fill="#173D2B" radius={[6, 6, 0, 0]} name="KisanNexus Trade" />
                    <Bar dataKey="market" fill="#DCE8D6" radius={[6, 6, 0, 0]} name="APMC Mandi Avg" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-border/60 flex items-center justify-between text-xs">
              <span className="text-foreground-secondary">
                Direct trade yields on average <strong className="text-brand-deep">+₹145/Qtl premium</strong> via eliminated middleman cuts.
              </span>
            </div>
          </div>

          {/* Regional Demand Heatmap / Opportunities */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-border shadow-card flex flex-col justify-between flex-grow">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-bold text-foreground">
                    Regional Procurement Surges
                  </h3>
                  <span className="text-xs font-mono text-brand-primary bg-brand-light/70 px-2 py-0.5 rounded-full font-bold">
                    LIVE RADAR
                  </span>
                </div>

                <div className="space-y-3">
                  {REGIONAL_DEMAND_HEATMAP.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-2xl bg-background-secondary/40 border border-border/50 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-foreground">{item.region}</div>
                        <div className="text-foreground-muted text-[11px]">
                          Target Crop: <span className="text-brand-deep font-semibold">{item.crop}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-extrabold text-brand-deep text-sm">{item.trend}</div>
                        <div className="text-[10px] text-brand-primary font-medium">{item.status}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-border/60 flex items-center justify-between">
                <Link
                  to="/ai-insights"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-deep hover:text-brand-primary"
                >
                  <span>Open Full Regional Heatmap</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>

        </div>

      </div>
    </section>
  );
};
