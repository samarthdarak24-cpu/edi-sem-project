import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { 
  Sparkles, 
  TrendingUp, 
  BrainCircuit, 
  CheckCircle2, 
  ArrowRight,
  HelpCircle,
  Activity,
  Layers
} from 'lucide-react';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer,
  BarChart,
  Bar
} from 'recharts';
import { DEMAND_FORECAST_DATA, PRICE_TREND_DATA } from '../data/mockData';
import { Link } from 'react-router-dom';

const CROP_INSIGHTS = {
  Tomato: {
    current: 72, predicted: 91, surge: 19, market: 2650, target: 2780, max: 2900,
    quality: 91, grade: 'A', image: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=300&q=80',
    note: 'festive institutional procurement',
  },
  Onion: {
    current: 68, predicted: 84, surge: 16, market: 1850, target: 1940, max: 2100,
    quality: 88, grade: 'B+', image: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=300&q=80',
    note: 'restaurant and wholesale restocking',
  },
  Wheat: {
    current: 76, predicted: 88, surge: 12, market: 2150, target: 2240, max: 2350,
    quality: 94, grade: 'A', image: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=300&q=80',
    note: 'mill and institutional buying',
  },
} as const;

export const AIIntelligence: React.FC = () => {
  const [selectedCrop, setSelectedCrop] = useState<'Tomato' | 'Onion' | 'Wheat'>('Tomato');
  const insight = CROP_INSIGHTS[selectedCrop];
  const chartData = DEMAND_FORECAST_DATA.map((point, index) => ({
    ...point,
    predicted: Math.min(98, Math.round(insight.current + (insight.predicted - insight.current) * (index / (DEMAND_FORECAST_DATA.length - 1)))),
  }));

  return (
    <section className="py-24 sm:py-32 bg-[#10271D] text-white relative overflow-hidden">
      
      {/* Background Subtle Gradient Highlights */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-brand-primary/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-brand-fresh/15 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-16 sm:mb-20">
          <div>

            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.05]">
              Better Decisions <br />
              <span className="text-brand-light">Start With Better Intelligence.</span>
            </h2>
          </div>
          <div className="mt-6 lg:mt-0 max-w-md">
            <p className="text-white/70 text-base leading-relaxed">
              KisanNexus transforms millions of agricultural data points — Mandi feeds, satellite moisture indices, and buyer procurement inquiries — into actionable commercial predictions.
            </p>
            {/* Quick Crop Switcher */}
            <div className="flex items-center gap-2 mt-4">
              <span className="text-xs text-white/50 font-mono uppercase">Simulation Crop:</span>
              {(['Tomato', 'Onion', 'Wheat'] as const).map((crop) => (
                <button
                  key={crop}
                  onClick={() => setSelectedCrop(crop)}
                  className={`text-xs px-3 py-1 rounded-full transition-all font-medium ${
                    selectedCrop === crop
                      ? 'bg-brand-accent text-brand-dark font-bold'
                      : 'bg-white/10 text-white/70 hover:bg-white/20'
                  }`}
                >
                  {crop}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3 Large Glass AI Cards Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Card 1 — Demand Forecasting (Spans 7 cols on desktop) */}
          <motion.div
            initial={{ opacity: 0, y: 25 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="lg:col-span-7 glass-panel-dark rounded-3xl p-6 sm:p-8 border border-white/20 flex flex-col justify-between"
          >
            <div>
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-6">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-brand-accent animate-pulse" />
                    <span className="text-xs font-mono font-bold uppercase tracking-widest text-brand-accent">
                      DEMAND FORECAST
                    </span>
                  </div>
                  <div className="text-lg font-bold text-white mt-1">
                    {selectedCrop} — Maharashtra Agro Corridor
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-mono text-white/50 uppercase">Horizon</span>
                  <div className="text-xs font-bold text-white bg-white/10 px-2.5 py-1 rounded-full">
                    Next 14 Days
                  </div>
                </div>
              </div>

              {/* High-Level Metrics */}
              <div className="grid grid-cols-3 gap-4 mb-6">
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                  <div className="text-[11px] text-white/60 font-medium">Current Demand</div>
                    <div className="text-2xl font-extrabold text-white font-mono mt-0.5">{insight.current}%</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                  <div className="text-[11px] text-white/60 font-medium">Predicted Demand</div>
                    <div className="text-2xl font-extrabold text-brand-accent font-mono mt-0.5">{insight.predicted}%</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                  <div className="text-[11px] text-white/60 font-medium">Expected Surge</div>
                    <div className="text-2xl font-extrabold text-brand-light font-mono mt-0.5">+{insight.surge}%</div>
                </div>
              </div>

              {/* Recharts Area Chart */}
              <div className="h-60 w-full mt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                    <defs>
                      <linearGradient id="aiGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6F9C57" stopOpacity={0.4}/>
                        <stop offset="95%" stopColor="#6F9C57" stopOpacity={0.0}/>
                      </linearGradient>
                    </defs>
                    <XAxis 
                      dataKey="day" 
                      stroke="#8A9189" 
                      fontSize={11} 
                      tickLine={false}
                    />
                    <YAxis 
                      stroke="#8A9189" 
                      fontSize={11} 
                      tickLine={false}
                      domain={[50, 100]}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#10271D',
                        borderColor: 'rgba(255,255,255,0.2)',
                        borderRadius: '12px',
                        color: '#fff',
                        fontSize: '12px',
                      }}
                      formatter={(val: any) => [`${val}%`, 'Demand Index']}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="predicted" 
                      stroke="#A3D977" 
                      strokeWidth={3} 
                      fillOpacity={1} 
                      fill="url(#aiGradient)" 
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Bottom Insight Footer */}
            <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-white/80">
              <div className="flex items-center gap-2">
                <BrainCircuit className="w-4 h-4 text-brand-accent" />
                <span>AI Confidence: <strong className="text-white">94.8%</strong> (Derived from 12 Mandis + 4 Retail Buyer Queues)</span>
              </div>
            </div>
          </motion.div>

          {/* Right Column: Cards 2 & 3 */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            
            {/* Card 2 — Fair Price Intelligence */}
            <motion.div
              initial={{ opacity: 0, y: 25 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: 0.15 }}
              className="glass-panel-dark rounded-3xl p-6 sm:p-7 border border-white/20"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-mono font-bold uppercase tracking-widest text-brand-accent">
                  FAIR PRICE INTELLIGENCE
                </span>
                <span className="text-xs font-mono text-white/60 bg-white/10 px-2 py-0.5 rounded">
                  87% Confidence
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <div className="text-[11px] text-white/60">Current Mandi Avg</div>
                  <div className="text-xl font-bold text-white font-mono mt-0.5">
                    ₹{insight.market.toLocaleString()} <span className="text-xs font-normal text-white/60">/ Qtl</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-brand-accent">KisanNexus Target</div>
                  <div className="text-xl font-bold text-brand-accent font-mono mt-0.5">
                    ₹{insight.target.toLocaleString()} <span className="text-xs font-normal text-white/60">/ Qtl</span>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white/5 border border-white/10 mb-2">
                <div className="flex justify-between text-xs text-white/70 mb-1">
                  <span>Expected Trade Range</span>
                  <span className="font-mono text-white font-bold">₹{insight.market.toLocaleString()} — ₹{insight.max.toLocaleString()}</span>
                </div>
                <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden relative">
                  <div className="absolute left-[20%] right-[15%] h-full bg-brand-accent rounded-full" />
                </div>
              </div>
            </motion.div>

            {/* Card 3 — AI Recommendation */}
            <motion.div
              initial={{ opacity: 0, y: 25 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: 0.25 }}
              className="glass-panel-dark rounded-3xl p-6 sm:p-7 border border-white/20 flex flex-col justify-between flex-grow"
            >
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-7 h-7 rounded-lg bg-brand-fresh/20 flex items-center justify-center text-brand-accent">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-mono font-bold uppercase tracking-widest text-brand-light">
                    ACTIVE AI RECOMMENDATION
                  </span>
                </div>
                
                  <p className="text-sm sm:text-base text-white/90 leading-relaxed">
                  "{selectedCrop} demand is expected to rise by <strong>+{insight.surge}%</strong> in your region due to {insight.note}. Consider listing your produce within the next <strong>7 days</strong> to capture peak prices."
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between">
                <Link
                  to="/ai-insights"
                  className="inline-flex items-center gap-2 text-xs font-bold text-brand-accent hover:text-white transition-colors"
                >
                  <span>Explore Full AI Insights Hub</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/marketplace"
                  className="text-xs font-medium text-white/70 hover:text-white underline underline-offset-4"
                >
                  List Lot Now
                </Link>
              </div>
            </motion.div>

          </div>

        </div>

      </div>
    </section>
  );
};
