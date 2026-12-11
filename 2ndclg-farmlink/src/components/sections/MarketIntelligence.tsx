import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { TrendingUp, MapPin, Sparkles, BarChart3 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

export const MarketIntelligence: React.FC = () => {
  const [commodities, setCommodities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string>('Tomato');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/mandi/commodities');
        if (res.ok) {
          const data = await res.json();
          const list = data.data?.commodities ?? data.commodities ?? [];
          setCommodities(list);
          if (list.length > 0 && !selected) setSelected(list[0].name);
        }
      } catch { /* keep empty */ }
      finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/mandi/prices/${encodeURIComponent(selected)}`);
        if (res.ok) {
          const data = await res.json();
          const pd = data.data ?? data;
          setCommodities((prev) => prev.map((c) => c.name === selected ? { ...c, ...pd } : c));
        }
      } catch { /* keep existing */ }
    })();
    return () => { cancelled = true; };
  }, [selected]);

  const item = commodities.find((c) => c.name === selected);
  const priceData = item?.priceHistory ?? [];
  const previousPrice = priceData.at(-2)?.price ?? 0;
  const latestPrice = priceData.at(-1)?.price ?? 0;
  const priceChangePct = previousPrice ? ((latestPrice - previousPrice) / previousPrice) * 100 : 0;
  const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

  const chartData = priceData.map((d: any) => ({ month: d.date, v: d.price }));

  return (
    <section className="py-24 sm:py-32 bg-background">
      <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
        <Reveal>
          <SectionHeading
            label="Market Intelligence"
            title={<>See where the<br />market is moving.</>}
            subtitle="Live multi-mandi analytics turn fragmented price signals into clear, actionable decisions."
          />
        </Reveal>

        <div className="mt-12 grid lg:grid-cols-12 gap-6">
          <Reveal className="lg:col-span-5">
            <div className="glass-card rounded-3xl p-6 sm:p-8 h-full">
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-brand-primary" />
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-brand-primary">Price Trend</span>
                </div>
                <span className="text-xs font-bold text-brand-deep">{loading ? 'Loading…' : selected}</span>
              </div>
              {loading ? (
                <div className="h-64 flex items-center justify-center">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-brand-deep" />
                </div>
              ) : (
                <div className="flex items-baseline gap-2 mb-1">
                  <span className="text-foreground-secondary line-through text-sm">₹{inr.format(previousPrice)}</span>
                  <span className="font-display font-extrabold text-2xl text-brand-deep font-mono">₹{inr.format(latestPrice)}</span>
                  <span className="text-brand-primary font-semibold text-sm">{priceChangePct >= 0 ? '+' : ''}{priceChangePct.toFixed(1)}%</span>
                </div>
              )}
              <div className="h-44 mt-3">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 6, right: 4, left: -24, bottom: 0 }}>
                    <XAxis dataKey="month" stroke="#8A938A" fontSize={10} tickLine={false} axisLine={false} />
                    <YAxis stroke="#8A938A" fontSize={10} tickLine={false} axisLine={false} domain={[0, 'auto']} />
                    <Tooltip
                      contentStyle={{ background: '#fff', border: '1px solid rgba(30,50,30,0.12)', borderRadius: 12, fontSize: 12 }}
                      formatter={(v: any) => [`₹${v}`, 'Mandi']}
                    />
                    <Bar dataKey="v" radius={[6, 6, 0, 0]}>
                      {chartData.map((_, i) => (
                        <Cell key={i} fill={i === chartData.length - 1 ? '#9CCB45' : '#D7E0CC'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </Reveal>

          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-6">
            {commodities.map((c) => (
              <Reveal key={c.id || c.name} delay={0.1}>
                <div className="glass-card rounded-3xl p-6 h-full">
                  <div className="flex items-center gap-2 mb-3">
                    <TrendingUp className="w-4 h-4 text-brand-primary" />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-brand-primary">Price</span>
                  </div>
                  <div className="font-display font-extrabold text-3xl text-brand-deep">{c.name}</div>
                  <div className="mt-2 inline-flex items-center gap-1 text-brand-primary font-semibold">
                    {c.priceTrend === 'UP' ? 'Trend ↑' : c.priceTrend === 'DOWN' ? 'Trend ↓' : 'Stable'} {Math.abs(c.changePct ?? 0)}%
                  </div>
                  <p className="mt-3 text-sm text-foreground-secondary leading-relaxed">
                    {c.basis ?? 'Live mandi data from KisanNexus network'}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-4">
                    <div className="p-3 rounded-xl bg-background-secondary/50 border border-border/50">
                      <p className="text-[10px] font-bold text-foreground-secondary uppercase">Current</p>
                      <p className="font-mono font-bold text-foreground">{c.currentPrice > 0 ? `₹${c.currentPrice}` : '—'}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-background-secondary/50 border border-border/50">
                      <p className="text-[10px] font-bold text-foreground-secondary uppercase">Fair Price</p>
                      <p className="font-mono font-bold text-foreground">{c.predictedPrice > 0 ? `₹${c.predictedPrice}` : '—'}</p>
                    </div>
                  </div>
                  <div className="mt-3 p-3 rounded-xl bg-background-secondary/50 border border-border/50">
                    <p className="text-[10px] font-bold text-foreground-secondary uppercase">Markets</p>
                    <p className="font-mono text-foreground">{c.market ?? 'Multiple'}</p>
                  </div>
                </div>
              </Reveal>
            ))}
            {commodities.length === 0 && !loading && (
              <div className="col-span-2 flex flex-col items-center justify-center py-20 text-center">
                <p className="text-foreground-secondary">No market data available. Connect to backend API.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
