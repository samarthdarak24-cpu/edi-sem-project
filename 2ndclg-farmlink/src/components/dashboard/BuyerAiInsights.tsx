import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from './ui';
import {
  Brain, TrendingUp, TrendingDown, AlertTriangle, Clock, Target,
  ChevronRight, IndianRupee, Star, Zap, Calendar, ArrowUpRight,
  ArrowDownRight, Lightbulb, BarChart3, X,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from 'recharts';
import { db } from '../../system/store';
import { useSystem } from '../../system/SystemContext';
import { getActorIds } from '../../system/session';
import { httpAI } from '../../system/http';
import type { AIInsight } from './buyerData';

const INSIGHT_ICONS: Record<string, React.ReactNode> = {
  DEMAND_FORECAST: <TrendingUp className="w-4 h-4" />,
  PRICE_PREDICTION: <IndianRupee className="w-4 h-4" />,
  SUPPLIER_REC: <Star className="w-4 h-4" />,
  OPPORTUNITY: <Lightbulb className="w-4 h-4" />,
  ALERT: <AlertTriangle className="w-4 h-4" />,
  TIMING: <Clock className="w-4 h-4" />,
};

/**
 * Where "Take Action" lands for each insight type. The button used to fire a
 * toast and close; it now opens the screen where the advice can be acted on.
 */
const INSIGHT_TARGET: Record<string, string> = {
  DEMAND_FORECAST: '/buyer/marketplace',
  PRICE_PREDICTION: '/buyer/marketplace',
  SUPPLIER_REC: '/buyer/suppliers',
  OPPORTUNITY: '/buyer/requirements',
  ALERT: '/buyer/orders',
  TIMING: '/buyer/requirements',
};

const INSIGHT_COLORS: Record<string, { bg: string; border: string; iconBg: string; iconText: string }> = {
  DEMAND_FORECAST: { bg: 'bg-blue-50', border: 'border-blue-200', iconBg: 'bg-blue-100', iconText: 'text-blue-600' },
  PRICE_PREDICTION: { bg: 'bg-emerald-50', border: 'border-emerald-200', iconBg: 'bg-emerald-100', iconText: 'text-emerald-600' },
  SUPPLIER_REC: { bg: 'bg-violet-50', border: 'border-violet-200', iconBg: 'bg-violet-100', iconText: 'text-violet-600' },
  OPPORTUNITY: { bg: 'bg-amber-50', border: 'border-amber-200', iconBg: 'bg-amber-100', iconText: 'text-amber-600' },
  ALERT: { bg: 'bg-red-50', border: 'border-red-200', iconBg: 'bg-red-100', iconText: 'text-red-600' },
  TIMING: { bg: 'bg-sky-50', border: 'border-sky-200', iconBg: 'bg-sky-100', iconText: 'text-sky-600' },
};

// Chart series colours, indexed to the crops the buyer actually sources.
const SERIES_COLORS = ['#3F6B3F', '#f97316', '#f59e0b', '#8b5cf6'];

/** Price/demand series are fetched live (see the effect in the component) —
 *  they used to be hardcoded arrays, which silently diverged from the market. */

const BuyerAiInsights: React.FC = () => {
  const { version } = useSystem();
  const [selectedInsight, setSelectedInsight] = useState<AIInsight | null>(null);
  const navigate = useNavigate();

  // Stored recommendations carry no confidence/impact from the backend, so
  // do not invent one from the row index. Map their real type and show no
  // confidence bar for them; only live model output gets a confidence score.
  const insights = useMemo<AIInsight[]>(() => {
    const actor = getActorIds('BUYER');
    const recs = db.aiRecommendations.filter((r) => r.targetUserId === actor.userId || r.targetRole === 'BUYER');
    const typeOf = (raw: string): AIInsight['type'] => {
      const t = String(raw || '').toUpperCase();
      if (t.includes('DEMAND')) return 'DEMAND_FORECAST';
      if (t.includes('PRICE')) return 'PRICE_PREDICTION';
      if (t.includes('QUALITY') || t.includes('SUPPLIER')) return 'SUPPLIER_REC';
      if (t.includes('ALERT') || t.includes('RISK')) return 'ALERT';
      if (t.includes('TIME') || t.includes('TIMING')) return 'TIMING';
      return 'OPPORTUNITY';
    };
    return recs.map((r) => ({
      id: r.id,
      type: typeOf(r.type),
      title: `${r.crop || 'Market'} · ${r.type.replace(/_/g, ' ').toLowerCase()}`,
      message: r.message,
      confidence: 0, // not supplied by the backend — do not fabricate
      impact: 'MEDIUM' as AIInsight['impact'],
      actionable: true,
      createdAt: r.createdAt || '',
    })) as AIInsight[];
  }, [version]);

  // Crops the buyer actually sources — drives which series get forecast.
  const crops = useMemo(() => {
    const counts = new Map<string, number>();
    db.produce.forEach((p) => counts.set(p.cropName, (counts.get(p.cropName) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c]) => c);
  }, [version]);
  // "Best time to purchase" derived from the seeded mandi series (latest vs
  // previous reading per crop) instead of hardcoded Wheat/Pomegranate/Grapes
  // literals. Falling prices rank first as the best buying window.
  const purchaseTiming = useMemo(() => {
    const byCrop = new Map<string, { price: number; date: string; mandi: string }[]>();
    for (const m of db.marketPrices) {
      const arr = byCrop.get(m.crop) ?? [];
      arr.push({ price: m.price, date: String(m.date), mandi: m.mandi });
      byCrop.set(m.crop, arr);
    }
    const rows = [...byCrop.entries()].map(([crop, arr]) => {
      arr.sort((a, b) => a.date.localeCompare(b.date));
      const latest = arr[arr.length - 1];
      const prev = arr[arr.length - 2] ?? latest;
      const change = prev.price ? Math.round(((latest.price - prev.price) / prev.price) * 1000) / 10 : 0;
      return { crop, change, delta: Math.abs(Math.round(latest.price - prev.price)), mandi: latest.mandi };
    });
    return rows
      .sort((a, b) => a.change - b.change)
      .slice(0, 3)
      .map((r) => ({
        crop: r.crop,
        timing: r.change < -2 ? 'Now' : r.change < 0 ? 'Soon' : 'Hold',
        reason:
          r.change < 0
            ? `Price easing ${Math.abs(r.change)}% vs last reading`
            : `Price firming ${r.change}% — buy before it climbs`,
        savings: `₹${r.delta.toLocaleString('en-IN')}/q`,
        color: r.change < -2 ? 'emerald' : r.change < 0 ? 'amber' : 'red',
      }));
  }, [version]);

  const cropKey = crops.join('|');

  const [priceSeries, setPriceSeries] = useState<Record<string, any>[]>([]);
  const [demandSeries, setDemandSeries] = useState<{ crop: string; actual: number | null; predicted: number | null }[]>([]);
  const [liveInsights, setLiveInsights] = useState<AIInsight[]>([]);

  useEffect(() => {
    let cancelled = false;
    if (crops.length === 0) { setPriceSeries([]); setDemandSeries([]); setLiveInsights([]); return; }

    (async () => {
      try {
        const [prices, demands] = await Promise.all([
          Promise.all(crops.map((c) => httpAI.pricePrediction({ cropName: c, region: 'Nashik' }))),
          Promise.all(crops.map((c) => httpAI.demandForecast({ cropName: c, region: 'Nashik' }))),
        ]);
        if (cancelled) return;

        // One row per history index; the API returns the same number of points
        // per crop, and their dates are all "today", so index is the x-axis.
        const histories = prices.map((p, i) => ({
          key: crops[i].toLowerCase(),
          points: (((p?.data ?? p)?.priceHistory ?? []) as { date: string; price: number | null; projected?: number | null }[]),
        }));
        const len = Math.max(0, ...histories.map((h) => h.points.length));
        const rows: Record<string, any>[] = [];
        for (let i = 0; i < len; i += 1) {
          const row: Record<string, any> = { day: histories[0]?.points[i]?.date ?? `T${i + 1}` };
          histories.forEach((h) => {
            const point = h.points[i];
            const value = point ? point.price ?? point.projected ?? null : null;
            if (value != null) row[h.key] = value;
          });
          rows.push(row);
        }
        setPriceSeries(rows);

        setDemandSeries(demands.map((r, i) => {
          const d = r?.data ?? r ?? {};
          return {
            crop: crops[i],
            actual: Number(d.currentDemand ?? 0) || null,
            predicted: Number(d.predictedDemand ?? 0) || null,
          };
        }));

        // Turn the live forecasts into the same insight cards the seeded
        // recommendations use, so the list is never empty just because the
        // AIInsight table has no buyer-addressed rows.
        const generated: AIInsight[] = [];
        prices.forEach((res, i) => {
          const d = res?.data ?? res ?? {};
          const crop = crops[i];
          const current = Number(d.currentPrice ?? 0);
          const predicted = Number(d.predictedPrice ?? 0);
          if (!current || !predicted) return;
          const change = Math.round(((predicted - current) / current) * 1000) / 10;
          generated.push({
            id: `live-price-${crop}`,
            type: 'PRICE_PREDICTION',
            title: `${crop}: ${change >= 0 ? '+' : ''}${change}% price outlook`,
            message:
              `The model projects ${crop} at Rs ${predicted.toLocaleString('en-IN')}/qtl ` +
              `against the latest mandi modal price of Rs ${current.toLocaleString('en-IN')}/qtl. ` +
              (change < 0 ? 'Consider waiting for the dip before buying.' : 'Lock supply early if you need this crop.'),
            confidence: Math.round(Number(d.confidence ?? 0.6) * 100),
            impact: Math.abs(change) >= 5 ? 'HIGH' : Math.abs(change) >= 2 ? 'MEDIUM' : 'LOW',
            actionable: true,
            createdAt: new Date().toISOString().slice(0, 10),
          } as AIInsight);
        });
        demands.forEach((res, i) => {
          const d = res?.data ?? res ?? {};
          const crop = crops[i];
          const current = Number(d.currentDemand ?? 0);
          const predicted = Number(d.predictedDemand ?? 0);
          if (!current || !predicted) return;
          const change = Math.round(((predicted - current) / current) * 1000) / 10;
          generated.push({
            id: `live-demand-${crop}`,
            type: 'DEMAND_FORECAST',
            title: `${crop} demand ${change >= 0 ? 'rising' : 'easing'}`,
            message:
              `Procurement demand for ${crop} is forecast at ${predicted} units ` +
              `(currently ${current}), a ${change >= 0 ? '+' : ''}${change}% move. ` +
              (change > 0 ? 'Expect more competition for Grade A lots.' : 'Buyers may have more negotiating room.'),
            confidence: Math.round(Number(d.confidence ?? 0.6) * 100),
            impact: Math.abs(change) >= 5 ? 'HIGH' : 'MEDIUM',
            actionable: true,
            createdAt: new Date().toISOString().slice(0, 10),
          } as AIInsight);
        });
        setLiveInsights(generated);
      } catch {
        // Leave the charts empty rather than falling back to stale fixtures.
        if (!cancelled) { setPriceSeries([]); setDemandSeries([]); setLiveInsights([]); }
      }
    })();

    return () => { cancelled = true; };
  }, [cropKey]);

  const [activeTab, setActiveTab] = useState<'all' | 'forecast' | 'opportunities' | 'alerts'>('all');

  const allInsights = useMemo(() => {
    const seen = new Set<string>();
    return [...liveInsights, ...insights].filter((insight) => {
      if (seen.has(insight.id)) return false;
      seen.add(insight.id);
      return true;
    });
  }, [insights, liveInsights]);

  const filteredInsights = activeTab === 'all' ? allInsights :
    activeTab === 'forecast' ? allInsights.filter(i => i.type === 'DEMAND_FORECAST' || i.type === 'PRICE_PREDICTION' || i.type === 'TIMING') :
    activeTab === 'opportunities' ? allInsights.filter(i => i.type === 'OPPORTUNITY' || i.type === 'SUPPLIER_REC') :
    allInsights.filter(i => i.type === 'ALERT');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[#18221C]">AI Insights</h1>
          <p className="text-xs text-[#687268]">AI-powered procurement intelligence and recommendations</p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-violet-50 border border-violet-200">
          <Brain className="w-4 h-4 text-violet-600" />
          <span className="text-xs font-medium text-violet-700">{allInsights.length} Active Insights</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[
          { key: 'all', label: 'All Insights' },
          { key: 'forecast', label: 'Forecasts' },
          { key: 'opportunities', label: 'Opportunities' },
          { key: 'alerts', label: 'Alerts' },
        ].map(tab => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key as any)}
            className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
              activeTab === tab.key ? 'bg-[#3F6B3F] text-white border-[#3F6B3F]' : 'bg-white text-[#687268] border-[rgba(30,50,30,0.12)] hover:border-[#3F6B3F]'
            }`}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Price Forecast Chart */}
      <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-semibold text-[#18221C]">Price Forecast (Next 30 Days)</h3>
            <p className="text-xs text-[#687268]">AI-predicted crop prices based on market trends</p>
          </div>
          <div className="flex gap-3 text-[10px] flex-wrap">
            {crops.map((c, i) => (
              <span key={c} className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} /> {c}
              </span>
            ))}
          </div>
        </div>
        <div className="h-56">
          {priceSeries.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#8A938A]">No forecast data available.</div>
          ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={priceSeries}>
              <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#8A938A' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#8A938A' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`} />
              <Tooltip formatter={(value: number) => `₹${value.toLocaleString()}`} />
              {crops.map((c, i) => (
                <Area
                  key={c}
                  type="monotone"
                  dataKey={c.toLowerCase()}
                  stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                  strokeWidth={i < 2 ? 2 : 1.5}
                  fill="none"
                  strokeDasharray={i < 2 ? undefined : '4 4'}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Demand Forecast */}
      <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5">
        <h3 className="text-base font-semibold text-[#18221C] mb-4">Procurement Demand Forecast</h3>
        <div className="h-40">
          {demandSeries.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#8A938A]">No demand forecast available.</div>
          ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={demandSeries}>
              <XAxis dataKey="crop" tick={{ fontSize: 10, fill: '#8A938A' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#8A938A' }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(value: number) => `${value}`} />
              <Area type="monotone" dataKey="actual" stroke="#3F6B3F" strokeWidth={2} fill="url(#demandGrad)" />
              <Area type="monotone" dataKey="predicted" stroke="#8b5cf6" strokeWidth={2} fill="none" strokeDasharray="4 4" />
              <defs>
                <linearGradient id="demandGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3F6B3F" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#3F6B3F" stopOpacity={0} />
                </linearGradient>
              </defs>
            </AreaChart>
          </ResponsiveContainer>
          )}
        </div>
        <div className="flex gap-4 justify-center text-[10px] mt-2">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#3F6B3F]" /> Current</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-violet-500" /> Predicted</span>
        </div>
      </div>

      {/* Insights List */}
      <div className="space-y-3">
        {filteredInsights.map((insight) => {
          const colors = INSIGHT_COLORS[insight.type] || INSIGHT_COLORS.ALERT;
          return (
            <div key={insight.id} className={`rounded-xl border p-4 ${colors.bg} ${colors.border} hover:shadow-md transition-shadow cursor-pointer`}
              onClick={() => setSelectedInsight(insight)}>
              <div className="flex items-start gap-3">
                <div className={`w-9 h-9 rounded-lg grid place-items-center shrink-0 ${colors.iconBg} ${colors.iconText}`}>
                  {INSIGHT_ICONS[insight.type] || <Zap className="w-4 h-4" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-sm font-semibold text-[#18221C]">{insight.title}</h4>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                        insight.impact === 'HIGH' ? 'bg-red-100 text-red-700' :
                        insight.impact === 'MEDIUM' ? 'bg-amber-100 text-amber-700' :
                        'bg-gray-100 text-gray-600'
                      }`}>{insight.impact}</span>
                      {insight.confidence > 0 && (
                        <span className="text-[10px] text-[#8A938A]">{insight.confidence}% conf.</span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[#687268] line-clamp-2">{insight.message}</p>
                  {insight.actionable && (
                    <button className="mt-2 text-xs text-[#3F6B3F] font-medium flex items-center gap-1 hover:underline">
                      Take Action <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Best Time to Purchase */}
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5">
        <div className="flex items-center gap-2 mb-3">
          <Target className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-semibold text-[#18221C]">Best Time to Purchase</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {purchaseTiming.length === 0 && (
            <p className="text-xs text-[#687268]">No market readings available yet.</p>
          )}
          {purchaseTiming.map(item => (
            <div key={item.crop} className="p-3 rounded-lg bg-white border border-emerald-100">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-medium text-[#18221C]">{item.crop}</span>
                <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                  item.color === 'emerald' ? 'bg-emerald-100 text-emerald-700' :
                  item.color === 'amber' ? 'bg-amber-100 text-amber-700' :
                  'bg-red-100 text-red-700'
                }`}>{item.timing}</span>
              </div>
              <p className="text-xs text-[#687268] mb-1">{item.reason}</p>
              <span className="text-xs font-mono font-medium text-emerald-600">Save ~{item.savings}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Insight Detail Modal */}
      {selectedInsight && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedInsight(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-[rgba(30,50,30,0.08)]">
              <div className="flex items-center gap-2">
                <Brain className="w-5 h-5 text-violet-600" />
                <h3 className="text-base font-semibold text-[#18221C]">AI Insight Detail</h3>
              </div>
              <button onClick={() => setSelectedInsight(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${INSIGHT_COLORS[selectedInsight.type]?.bg} ${INSIGHT_COLORS[selectedInsight.type]?.border} border`}>
                  {selectedInsight.type.replace('_', ' ')}
                </span>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                  selectedInsight.impact === 'HIGH' ? 'bg-red-100 text-red-700' :
                  selectedInsight.impact === 'MEDIUM' ? 'bg-amber-100 text-amber-700' :
                  'bg-gray-100 text-gray-600'
                }`}>{selectedInsight.impact} Impact</span>
              </div>

              <h4 className="text-lg font-semibold text-[#18221C]">{selectedInsight.title}</h4>
              <p className="text-sm text-[#687268]">{selectedInsight.message}</p>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F5F6EF]">
                  <span className="text-xs text-[#687268] block">Confidence</span>
                  {selectedInsight.confidence > 0 ? (
                    <div className="flex items-center gap-2 mt-1">
                      <div className="flex-1 h-2 bg-[#E7ECE2] rounded-full overflow-hidden">
                        <div className="h-full bg-[#3F6B3F] rounded-full" style={{ width: `${selectedInsight.confidence}%` }} />
                      </div>
                      <span className="text-sm font-mono font-medium text-[#18221C]">{selectedInsight.confidence}%</span>
                    </div>
                  ) : (
                    <span className="text-sm text-[#687268] mt-1 block">Not published by the model</span>
                  )}
                </div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]">
                  <span className="text-xs text-[#687268] block">Generated</span>
                  <span className="text-sm font-mono text-[#18221C]">{selectedInsight.createdAt}</span>
                </div>
              </div>

              {selectedInsight.actionable && (
                <button onClick={() => { const target = INSIGHT_TARGET[selectedInsight.type] ?? '/buyer/ai-insights'; setSelectedInsight(null); navigate(target); }}
                  className="w-full h-10 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] flex items-center justify-center gap-2">
                  <Zap className="w-4 h-4" /> Take Action
                </button>
              )}

              <p className="text-[10px] text-[#8A938A] text-center">AI-generated insight. Please verify with market conditions before making decisions.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BuyerAiInsights;
