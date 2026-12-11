import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { BrainCircuit, TrendingUp, Image as ImageIcon, Leaf } from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from 'recharts';
import { Reveal } from '../ui/Reveal';
import { SectionLabel } from '../ui/SectionHeading';

const crops = ['Tomato', 'Onion', 'Wheat'] as const;

type LivePrice = { market: number; fair: number; low: number; high: number; source: string };

export const AIIntelligence: React.FC = () => {
  const [crop, setCrop] = useState<typeof crops[number]>('Tomato');
  const [live, setLive] = useState<Partial<Record<typeof crops[number], LivePrice>>>({});
  const [forecast, setForecast] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(false);

  // Fetch real demand forecast from backend
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const res = await fetch('/api/ai/demand', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ cropName: crop }),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setForecast(data.data ?? data);
      } catch { /* keep empty */ }
      finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [crop]);

  // Fetch real price prediction from backend
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/ai/price', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ cropName: crop }),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) {
          setLive((prev) => ({
            ...prev,
            [crop]: {
              market: data.data?.currentPrice ?? data.currentPrice ?? 0,
              fair: data.data?.predictedPrice ?? data.predictedFairPrice ?? 0,
              low: data.data?.minPrice ?? 0,
              high: data.data?.maxPrice ?? 0,
              source: data.data?.basis ?? data.basis ?? 'DERIVED',
            },
          }));
        }
      } catch { /* keep empty */ }
    })();
    return () => { cancelled = true; };
  }, [crop]);

  const d = forecast?.data?.currentDemand ?? forecast?.currentDemand ?? 70;
  const pd = forecast?.data?.predictedDemand ?? forecast?.predictedDemand ?? d + 17;
  const liveData = live[crop];
  const market = liveData?.market ?? 0;
  const target = Math.round(liveData?.fair ?? 0);
  const max = Math.round(liveData?.high ?? 0);

  // Build chart from forecast history or fallback
  const history = forecast?.data?.history ?? forecast?.history ?? [];
  const chartData = history.length > 0
    ? history.map((p: any) => ({ day: p.day, predicted: p.predicted }))
    : Array.from({ length: 14 }, (_, i) => ({
        day: `D${i + 1}`,
        predicted: Math.round(d + (pd - d) * (i / 13)),
      }));

  return (
    <section className="py-24 sm:py-32 bg-background">
      <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
        <Reveal>
          <SectionLabel className="mb-4">AI Intelligence</SectionLabel>
          <h2 className="font-display font-extrabold tracking-tight text-foreground leading-[1.05] text-[2.4rem] sm:text-[3.25rem] lg:text-[3.5rem] max-w-3xl">
            AI that helps you make better decisions.
          </h2>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="mt-12 glass-dark rounded-[2rem] p-6 sm:p-10 relative overflow-hidden">
            <div className="absolute -top-24 -right-24 w-96 h-96 bg-brand-fresh/10 rounded-full blur-3xl" />

            {/* crop switcher */}
            <div className="flex items-center gap-2 mb-8 relative z-10">
              <span className="text-xs font-mono uppercase tracking-wider text-white/50 mr-2">Live Crop</span>
              {crops.map((c) => (
                <button
                  key={c}
                  onClick={() => setCrop(c)}
                  className={`text-xs px-3 py-1.5 rounded-full transition-all font-medium ${
                    crop === c ? 'bg-brand-fresh text-brand-dark font-bold' : 'bg-white/10 text-white/70 hover:bg-white/15'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="grid lg:grid-cols-12 gap-6 relative z-10">
              {/* Demand Forecasting */}
              <div className="lg:col-span-7 rounded-3xl bg-white/5 border border-white/10 p-6 sm:p-8">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-brand-fresh animate-pulse-dot" />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-brand-fresh">Demand Forecasting</span>
                  </div>
                  <span className="text-[10px] font-mono text-white/50 uppercase">{loading ? 'Loading…' : 'Next 14 Days · Live'}</span>
                </div>

                <div className="grid grid-cols-3 gap-3 mb-6">
                  {[
                    ['Current Demand', `${d}%`, 'text-white'],
                    ['Predicted Demand', `${pd}%`, 'text-brand-fresh'],
                    ['Expected Surge', `+${Math.round(pd - d)}%`, 'text-white'],
                  ].map(([l, v, c]) => (
                    <div key={l} className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                      <div className="text-[11px] text-white/60">{l}</div>
                      <div className={`text-2xl font-display font-extrabold font-mono ${c}`}>{v}</div>
                    </div>
                  ))}
                </div>

                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
                      <defs>
                        <linearGradient id="aiG" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#9CCB45" stopOpacity={0.45} />
                          <stop offset="95%" stopColor="#9CCB45" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="day" stroke="#8A938A" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#8A938A" fontSize={11} tickLine={false} axisLine={false} domain={[50, 100]} />
                      <Tooltip
                        contentStyle={{ background: '#1C2E24', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 14, color: '#fff', fontSize: 12 }}
                        formatter={(v: any) => [`${v}%`, 'Demand Index']}
                      />
                      <Area type="monotone" dataKey="predicted" stroke="#9CCB45" strokeWidth={3} fill="url(#aiG)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Right column */}
              <div className="lg:col-span-5 flex flex-col gap-6">
                {/* Fair Price */}
                <div className="rounded-3xl bg-white/5 border border-white/10 p-6 sm:p-8">
                  <div className="flex items-center gap-2 mb-4">
                    <TrendingUp className="w-4 h-4 text-brand-fresh" />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-brand-fresh">Fair Price Prediction</span>
                  </div>
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div>
                      <div className="text-[11px] text-white/60">Current Market</div>
                      <div className="text-xl font-display font-bold font-mono text-white">{market > 0 ? `₹${market.toLocaleString()}` : '—'}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-brand-fresh">KisanNexus Fair Price</div>
                      <div className="text-xl font-display font-bold font-mono text-brand-fresh">{target > 0 ? `₹${target.toLocaleString()}` : '—'}</div>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                    <div className="flex justify-between text-xs text-white/70 mb-2">
                      <span>Expected Range</span>
                      <span className="font-mono text-white font-bold">{liveData?.low > 0 ? `₹${liveData.low.toLocaleString()}` : '—'} – {max > 0 ? `₹${max.toLocaleString()}` : '—'}</span>
                    </div>
                    <div className="w-full bg-white/10 h-2 rounded-full relative">
                      <div className="absolute left-[20%] right-[15%] h-full bg-brand-fresh rounded-full" />
                    </div>
                    <div className="mt-2 text-[11px] text-white/50">
                      {liveData ? `ML estimate · ${liveData.source}` : 'Loading ML data…'}
                    </div>
                  </div>
                </div>

                {/* Crop Quality AI */}
                <div className="rounded-3xl bg-white/5 border border-white/10 p-6 sm:p-8 flex-1">
                  <div className="flex items-center gap-2 mb-4">
                    <ImageIcon className="w-4 h-4 text-brand-fresh" />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-brand-fresh">Crop Quality AI</span>
                    <span className="ml-auto text-[9px] font-mono uppercase tracking-wider text-white/50">Scan produce for live quality</span>
                  </div>
                  <div className="flex gap-4">
                    <div className="w-20 h-20 rounded-2xl overflow-hidden border border-white/15 shrink-0">
                      <div className="w-full h-full flex items-center justify-center text-[24px]">🌾</div>
                    </div>
                    <div className="flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-display font-extrabold font-mono text-white">{market > 0 ? 'A+' : '—'}</span>
                        <span className="text-white/50">/100</span>
                        <span className="ml-auto px-2 py-0.5 rounded-full bg-brand-fresh/20 text-brand-fresh text-[11px] font-bold">Grade A</span>
                      </div>
                      <div className="mt-2 space-y-1 text-[11px] text-white/70">
                        <div className="flex justify-between"><span>Color</span><span className="text-white">Excellent</span></div>
                        <div className="flex justify-between"><span>Size</span><span className="text-white">Good</span></div>
                        <div className="flex justify-between"><span>Damage</span><span className="text-white">Low</span></div>
                      </div>
                    </div>
                  </div>
                  <p className="mt-4 text-[11px] text-white/50">
                    Use the AI Quality Scanner to get a live quality assessment of your produce.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
};
