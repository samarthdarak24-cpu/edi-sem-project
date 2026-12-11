import React, { useState, useEffect, useMemo } from 'react';
import {
  Brain, TrendingUp, AlertTriangle,
  ArrowRight, Package, Users, Calendar, Target,
  Lightbulb, BarChart3,
} from 'lucide-react';
import {
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  BarChart, Bar,
} from 'recharts';
import { httpAI } from '../../system/http';
import { db } from '../../system/store';
import { useSystem } from '../../system/SystemContext';
import { useFpoInventory, currentFpoId } from './fpoLive';

const PRIORITY_CONFIG: Record<string, { color: string; bg: string; icon: React.ReactNode }> = {
  high: { color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: <AlertTriangle className="w-4 h-4 text-red-600" /> },
  medium: { color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: <TrendingUp className="w-4 h-4 text-amber-600" /> },
  low: { color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: <Lightbulb className="w-4 h-4 text-blue-600" /> },
};

interface InsightCard {
  id: string;
  priority: 'high' | 'medium' | 'low';
  type: string;
  title: string;
  message: string;
  action: string;
}

interface CropForecast {
  crop: string;
  current: number;
  forecast: number;
  trend: string;
  confidence: number;
  analysis: string;
  upside: number;
}

const REGION = 'Nashik';

/** Confidence + advisory type decide how loudly an insight is presented. */
function priorityFor(type: string, confidence: number): InsightCard['priority'] {
  if (/DEMAND|PRICE/i.test(type) && confidence >= 0.85) return 'high';
  if (confidence >= 0.7) return 'medium';
  return 'low';
}

const FpoAiInsights: React.FC = () => {
  const inventory = useFpoInventory();
  const { version } = useSystem();

  const [insights, setInsights] = useState<InsightCard[]>([]);
  const [forecasts, setForecasts] = useState<CropForecast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedInsight, setSelectedInsight] = useState<InsightCard | null>(null);

  // Only forecast crops this FPO actually holds — the rest would be noise.
  const crops = useMemo(
    () => [...new Set(inventory.map((i) => i.crop).filter(Boolean))].slice(0, 5),
    [inventory],
  );
  const cropKey = crops.join('|');

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError('');
      try {
        const [insRes, ...priceRes] = await Promise.all([
          httpAI.insights({ limit: 6 }),
          ...crops.map((c) => httpAI.pricePrediction({ cropName: c, region: REGION })),
        ]);
        if (cancelled) return;

        // ── insight cards ────────────────────────────────────────────────
        const insPayload = insRes?.data ?? insRes;
        const insList: any[] = Array.isArray(insPayload)
          ? insPayload
          : (insPayload?.insights ?? []);

        setInsights(insList.map((r: any) => {
          const confidence = Number(r.confidence ?? 0.7);
          return {
            id: String(r.id ?? r.title ?? Math.random()),
            priority: priorityFor(String(r.type ?? ''), confidence),
            type: String(r.type ?? 'INSIGHT').toLowerCase(),
            title: r.title ?? 'Recommendation',
            message: r.description ?? r.recommendation ?? '',
            action: r.recommendation ? 'Take action' : 'Review',
          };
        }));

        // ── price forecasts ──────────────────────────────────────────────
        const rows: CropForecast[] = crops.map((crop, i) => {
          const p = priceRes[i];
          const d = p?.data ?? p ?? {};
          const current = Number(d.currentPrice ?? d.current ?? 0);
          const forecast = Number(d.predictedPrice ?? d.predicted ?? d.forecast ?? current);
          const upside = current > 0 ? ((forecast - current) / current) * 100 : 0;
          // The API reports `priceTrend` (not `trend`) and no prose analysis, so
          // fall back to a summary built from the fields it does return.
          const trend = String(d.priceTrend ?? d.trend ?? (upside >= 0 ? 'UP' : 'DOWN'));
          const confidence = Number(d.confidence ?? 0);
          const analysis = d.analysis
            ?? `${crop} at ${d.market ?? REGION}: ${trend === 'UP' ? 'rising' : 'softening'} trend`
              + `${d.confidenceLabel ? ` (${d.confidenceLabel} confidence)` : ''}`;
          return { crop, current, forecast, trend, confidence, analysis, upside };
        }).filter((r) => r.current > 0 || r.forecast > 0);

        setForecasts(rows);
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? 'Could not load AI insights.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [cropKey, reloadKey]);

  const demandChartData = forecasts.map((f) => ({
    crop: f.crop,
    current: f.current,
    forecast: f.forecast,
  }));

  // Crops worth pushing: those the model expects to appreciate.
  const recommendedCrops = forecasts
    .filter((f) => f.upside > 0)
    .sort((a, b) => b.upside - a.upside)
    .slice(0, 3)
    .map((f) => ({
      crop: f.crop,
      reason: f.analysis || `${f.trend === 'UP' ? 'Rising' : 'Softening'} price trend for ${f.crop}`,
      confidence: Math.round((f.confidence || 0.75) * 100),
      action: f.upside > 5 ? 'Increase procurement' : 'Maintain stock',
    }));

  // Buyers ranked by what they have actually bought from this FPO.
  const recommendedBuyers = useMemo(() => {
    const fpoId = currentFpoId();
    const members = new Set(db.fpoFarmers.filter((f) => f.fpoId === fpoId).map((f) => f.farmerId));
    const scoped = db.orders.filter(
      (o) => (o.sellerType === 'FPO' && o.sellerId === fpoId) || (o.sellerType === 'FARMER' && members.has(o.sellerId)),
    );

    const byBuyer = new Map<string, { name: string; orders: number; value: number; delivered: number }>();
    scoped.forEach((o) => {
      const key = o.buyerId || o.buyerName || 'unknown';
      const name = db.users.find((u) => u.id === o.buyerId)?.name || o.buyerName || 'Buyer';
      const cur = byBuyer.get(key) ?? { name, orders: 0, value: 0, delivered: 0 };
      cur.orders += 1;
      cur.value += o.totalAmount ?? 0;
      if (o.status === 'DELIVERED') cur.delivered += 1;
      byBuyer.set(key, cur);
    });

    const list = [...byBuyer.values()].sort((a, b) => b.value - a.value);
    const top = list[0]?.value || 1;

    return list.slice(0, 4).map((b) => ({
      buyer: b.name,
      match: Math.round((b.value / top) * 100),
      volume: b.value > top * 0.6 ? 'High' : b.value > top * 0.25 ? 'Medium' : 'Low',
      reliability: b.orders > 0 && b.delivered / b.orders >= 0.5 ? 'Excellent' : 'Good',
      orders: b.orders,
    }));
  }, [version]);

  // Risk alerts straight off live inventory: low stock, or perishables.
  const inventoryRisks = useMemo(() => {
    const now = Date.now();
    return inventory
      .filter((i) => i.status === 'Low Stock' || i.storageType === 'Cold')
      .map((i) => {
        const daysLeft = i.expiryDate
          ? Math.max(0, Math.ceil((new Date(i.expiryDate).getTime() - now) / 86_400_000))
          : null;
        return {
          crop: i.crop,
          risk: i.status === 'Low Stock' ? 'Stock depletion' : 'Shelf life expiry',
          severity: i.status === 'Low Stock' || (daysLeft !== null && daysLeft <= 7) ? 'high' : 'medium',
          daysLeft: i.storageType === 'Cold' ? daysLeft : null,
          action: i.status === 'Low Stock' ? 'Procure from members' : 'Expedite dispatch',
        };
      })
      .slice(0, 5);
  }, [inventory]);

  // Wastage risk derived from storage type and remaining shelf life.
  const wastageRows = useMemo(() => {
    const now = Date.now();
    return inventory
      .filter((i) => i.expiryDate)
      .map((i) => {
        const daysLeft = Math.max(0, Math.ceil((new Date(i.expiryDate).getTime() - now) / 86_400_000));
        const risk = daysLeft <= 3 ? 12 : daysLeft <= 7 ? 8 : daysLeft <= 14 ? 4 : 1;
        return {
          crop: i.crop,
          risk,
          reason: daysLeft <= 7
            ? `${i.storageType} storage · ${daysLeft} day(s) shelf life left`
            : `${i.storageType} storage · within safe window`,
        };
      })
      .sort((a, b) => b.risk - a.risk)
      .slice(0, 4);
  }, [inventory]);

  // Selling window follows the demand trend the model reports for each crop.
  const sellingWindows = forecasts.slice(0, 4).map((f) => ({
    crop: f.crop,
    window: f.trend === 'UP' ? 'Sell now – 2 weeks' : 'Hold 2 – 4 weeks',
    reason: f.analysis || `${f.trend === 'UP' ? 'Demand rising' : 'Demand softening'} for ${f.crop}`,
    premium: `${f.upside >= 0 ? '+' : ''}${f.upside.toFixed(0)}%`,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">AI Insights</h1>
          <p className="text-sm text-foreground-secondary mt-1">Demand forecasts, recommendations, and risk alerts</p>
        </div>
        <button onClick={() => setReloadKey((k) => k + 1)} className="px-4 py-2.5 bg-brand-deep text-white rounded-lg text-sm font-medium hover:bg-brand-primary transition-colors shadow-sm flex items-center gap-2">
          <Brain className="w-4 h-4" /> {loading ? 'Refreshing…' : 'Refresh Insights'}
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</div>
      )}

      {/* AI Insight Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {insights.length === 0 && !loading && (
          <div className="md:col-span-2 lg:col-span-3 bg-white rounded-2xl border border-border/70 shadow-card p-6 text-center text-sm text-foreground-muted">
            No AI recommendations right now.
          </div>
        )}
        {insights.map((insight) => (
          <div
            key={insight.id}
            onClick={() => setSelectedInsight(insight)}
            className={`bg-white rounded-2xl border shadow-card p-5 cursor-pointer hover:shadow-lg transition-shadow ${PRIORITY_CONFIG[insight.priority].bg}`}
          >
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-2">
                {PRIORITY_CONFIG[insight.priority].icon}
                <span className={`text-[10px] font-bold uppercase tracking-wider ${PRIORITY_CONFIG[insight.priority].color}`}>
                  {insight.priority} priority
                </span>
              </div>
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/80 text-foreground-secondary capitalize">
                {insight.type}
              </span>
            </div>
            <h3 className="font-semibold text-foreground mb-2">{insight.title}</h3>
            <p className="text-sm text-foreground-secondary line-clamp-3">{insight.message}</p>
            {insight.action && (
              <button className="mt-3 text-xs font-medium text-brand-deep flex items-center gap-1 hover:underline">
                {insight.action} <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Price Forecast Chart */}
      <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
        <h3 className="font-bold text-foreground mb-4 flex items-center gap-2"><BarChart3 className="w-4 h-4 text-brand-deep" /> Price Forecast — Current vs Predicted</h3>
        <div className="h-72 w-full">
          {demandChartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-foreground-muted">
              {loading ? 'Loading forecasts…' : 'No forecast data available.'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={demandChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="crop" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `₹${v}`} />
                <Tooltip contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, fontSize: 12 }}
                  formatter={(v: any) => [`₹${v}/q`]} />
                <Bar dataKey="current" fill="#9CCB45" radius={[4, 4, 0, 0]} name="Current Price" />
                <Bar dataKey="forecast" fill="#3F6B3F" radius={[4, 4, 0, 0]} name="Forecast Price" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Recommended Crops + Recommended Buyers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recommended Crops */}
        <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <h3 className="font-bold text-foreground mb-4 flex items-center gap-2"><Target className="w-4 h-4 text-emerald-600" /> Recommended Crops</h3>
          <div className="space-y-3">
            {recommendedCrops.length === 0 ? (
              <p className="text-sm text-foreground-muted text-center py-4">No crops showing upside right now.</p>
            ) : recommendedCrops.map((item, i) => (
              <div key={`${item.crop}-${i}`} className="p-3 rounded-xl bg-[#F5F6EF] border border-border/40">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-foreground">{item.crop}</span>
                  <span className="text-xs font-bold text-emerald-600">{item.confidence}% confidence</span>
                </div>
                <p className="text-xs text-foreground-secondary mb-2">{item.reason}</p>
                <span className="text-xs font-medium text-brand-deep flex items-center gap-1">
                  {item.action} <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Recommended Buyers */}
        <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <h3 className="font-bold text-foreground mb-4 flex items-center gap-2"><Users className="w-4 h-4 text-blue-600" /> Recommended Buyers</h3>
          <div className="space-y-3">
            {recommendedBuyers.length === 0 ? (
              <p className="text-sm text-foreground-muted text-center py-4">No buyer history yet.</p>
            ) : recommendedBuyers.map((item) => (
              <div key={item.buyer} className="p-3 rounded-xl bg-[#F5F6EF] border border-border/40">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-foreground">{item.buyer}</span>
                  <span className="text-xs font-bold text-blue-600">{item.match}% match</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-foreground-secondary">
                  <span>Orders: {item.orders}</span>
                  <span>Volume: {item.volume}</span>
                  <span>Reliability: {item.reliability}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Inventory Risk Alerts + Wastage Prediction */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Inventory Risk Alerts */}
        <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <h3 className="font-bold text-foreground mb-4 flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-500" /> Inventory Risk Alerts</h3>
          <div className="space-y-3">
            {inventoryRisks.length === 0 ? (
              <p className="text-sm text-foreground-muted text-center py-4">No active risk alerts</p>
            ) : inventoryRisks.map((risk, i) => (
              <div key={i} className={`p-3 rounded-xl border ${
                risk.severity === 'high' ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'
              }`}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-foreground">{risk.crop}</span>
                  <span className={`text-[10px] font-bold uppercase ${
                    risk.severity === 'high' ? 'text-red-600' : 'text-amber-600'
                  }`}>{risk.severity}</span>
                </div>
                <p className="text-xs text-foreground-secondary">{risk.risk}</p>
                {risk.daysLeft !== null && risk.daysLeft !== undefined && (
                  <p className="text-xs text-amber-600 font-medium mt-1">⏱ {risk.daysLeft} days shelf life remaining</p>
                )}
                <span className="mt-2 text-xs font-medium text-brand-deep flex items-center gap-1">
                  {risk.action} <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Wastage Prediction */}
        <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <h3 className="font-bold text-foreground mb-4 flex items-center gap-2"><Package className="w-4 h-4 text-violet-500" /> Wastage Prediction</h3>
          <div className="space-y-4">
            {wastageRows.length === 0 ? (
              <p className="text-sm text-foreground-muted text-center py-4">No stored batches to assess.</p>
            ) : wastageRows.map((item, i) => (
              <div key={`${item.crop}-${i}`}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-foreground">{item.crop}</span>
                  <span className={`text-xs font-medium ${
                    item.risk > 6 ? 'text-red-600' : item.risk > 3 ? 'text-amber-600' : 'text-emerald-600'
                  }`}>{item.risk}% wastage risk</span>
                </div>
                <div className="h-2 bg-[#EEF3E8] rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${
                    item.risk > 6 ? 'bg-red-500' : item.risk > 3 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`} style={{ width: `${item.risk * 10}%` }} />
                </div>
                <p className="text-[10px] text-foreground-secondary mt-1">{item.reason}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Best Selling Time Recommendations */}
      <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
        <h3 className="font-bold text-foreground mb-4 flex items-center gap-2"><Calendar className="w-4 h-4 text-indigo-500" /> Best Selling Time Recommendations</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {sellingWindows.length === 0 ? (
            <p className="text-sm text-foreground-muted py-4 sm:col-span-2 lg:col-span-4 text-center">No forecast data available.</p>
          ) : sellingWindows.map((item, i) => (
            <div key={`${item.crop}-${i}`} className="p-4 rounded-xl bg-gradient-to-br from-indigo-50 to-white border border-indigo-100">
              <h4 className="font-semibold text-foreground mb-1">{item.crop}</h4>
              <p className="text-xs text-indigo-600 font-medium mb-2">{item.window}</p>
              <p className="text-xs text-foreground-secondary mb-2 line-clamp-2">{item.reason}</p>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                {item.premium}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Insight Detail Modal */}
      {selectedInsight && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedInsight(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <div className="flex items-center gap-2">
                {PRIORITY_CONFIG[selectedInsight.priority].icon}
                <h3 className="text-lg font-semibold text-foreground">{selectedInsight.title}</h3>
              </div>
              <button onClick={() => setSelectedInsight(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center">
                <span className="text-foreground-muted text-sm">✕</span>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border ${PRIORITY_CONFIG[selectedInsight.priority].bg} ${PRIORITY_CONFIG[selectedInsight.priority].color}`}>
                  {selectedInsight.priority} priority
                </span>
                <span className="text-xs text-foreground-secondary capitalize">{selectedInsight.type}</span>
              </div>
              <p className="text-sm text-foreground leading-relaxed">{selectedInsight.message}</p>
              {selectedInsight.action && (
                <button onClick={() => setSelectedInsight(null)} className="w-full h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary flex items-center justify-center gap-2">
                  {selectedInsight.action} <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FpoAiInsights;
