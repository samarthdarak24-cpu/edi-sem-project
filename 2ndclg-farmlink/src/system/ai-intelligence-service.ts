// AI-Powered Intelligence Service
//
// Every function here hits a real backend AI endpoint and reshapes the response
// into the view models the AI screens render. There is no mock array and no
// `Math.random()`: the forecasts come from `/api/ai/demand`, prices from
// `/api/ai/price`, advisories from `/api/ai/insights`, quality from
// `/api/quality/analyze`, and route savings from `/api/logistics/*`.

import { ApiResponse } from './api';
import { httpAI, httpQuality, httpLogistics, httpMandi, httpCrops, httpMarketplace } from './http';

export interface DemandForecast {
  cropName: string;
  region: string;
  currentDemand: number; // kg/day
  predictedDemand: number; // kg/day
  change: number; // percentage
  trend: 'UP' | 'DOWN' | 'STABLE';
  confidence: number; // 0-100
  insights: string;
  historicalData: Array<{ day: string; demand: number }>;
  period: '7d' | '14d' | '30d';
  /** How many order rows the model actually used. 0 means "no history". */
  samplesUsed: number;
  /** Which model/basis produced the direction: order volume or stored outlook. */
  modelVersion?: string;
  momentumBasis?: string;
  windowDays?: number;
}

export interface PricePrediction {
  cropName: string;
  market: string;
  currentPrice: number;
  predictedPrice: number;
  change: number; // percentage
  trend: 'UP' | 'DOWN' | 'STABLE';
  minPrice: number;
  maxPrice: number;
  confidence: number;
  recommendation: string;
  priceHistory: Array<{ date: string; price: number | null; projected?: number | null }>;
  samples: number;
  /** Provenance of the outlook, so the UI can show what the number is based on. */
  basis?: string;
  modelVersion?: string;
}

export interface AIRecommendation {
  id: string;
  type: 'SELLING' | 'LOGISTICS' | 'QUALITY' | 'MARKET';
  title: string;
  description: string;
  impact: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  actionLabel: string;
  actionRoute: string;
  createdAt: string;
}

export interface QualityIntelligence {
  produceId: string;
  cropName: string;
  qualityScore: number; // 0-100
  grade: 'A' | 'B' | 'C';
  metrics: {
    freshness: number;
    colorTexture: number;
    spoilage: number;
  };
  issues: string[];
  certificateUrl?: string;
}

export interface MarketInsight {
  cropName: string;
  market: string;
  currentPrice: number;
  priceChange: number;
  demand: 'HIGH' | 'MEDIUM' | 'LOW';
  trend: 'UP' | 'DOWN' | 'STABLE';
}

export interface AIInsightFeed {
  id: string;
  type: 'DEMAND' | 'PRICE' | 'LOGISTICS' | 'QUALITY';
  title: string;
  message: string;
  timestamp: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface AIIntelligenceStats {
  demandForecast: {
    crop: string;
    trend: 'UP' | 'DOWN' | 'STABLE';
    change: number;
    period: string;
  };
  pricePrediction: {
    crop: string;
    expectedPrice: number;
    change: number;
    period: string;
  };
  qualityGrade: {
    grade: 'A' | 'B' | 'C';
    score: number;
  };
  logisticsSavings: {
    amount: number;
    percentage: number;
  };
}

/* ------------------------------------------------------------------ *
 * Envelope helpers
 * ------------------------------------------------------------------ */

const ok = <T,>(data: T, message?: string): ApiResponse<T> => ({
  success: true,
  data,
  message,
  timestamp: new Date().toISOString(),
});

const fail = <T,>(message: string, errorCode = 'AI_ERROR'): ApiResponse<T> => ({
  success: false,
  message,
  errorCode,
  timestamp: new Date().toISOString(),
});

function unwrap<T = any>(res: any): { ok: boolean; data: T | null; message?: string } {
  if (res == null) return { ok: false, data: null };
  if (typeof res === 'object' && 'success' in res) {
    return res.success
      ? { ok: true, data: (res.data ?? null) as T }
      : { ok: false, data: null, message: res.message };
  }
  // Some AI routes (e.g. /ai/insights) return a bare array.
  return { ok: true, data: res as T };
}

const trendOf = (change: number, threshold = 3): 'UP' | 'DOWN' | 'STABLE' =>
  change > threshold ? 'UP' : change < -threshold ? 'DOWN' : 'STABLE';

/* ------------------------------------------------------------------ *
 * Demand forecast
 * ------------------------------------------------------------------ */

export async function getDemandForecast(
  cropName: string,
  region: string,
  period: '7d' | '14d' | '30d' = '7d',
): Promise<ApiResponse<DemandForecast>> {
  const days = period === '7d' ? 7 : period === '14d' ? 14 : 30;
  const r = unwrap<any>(await httpAI.demandForecast({ cropName, region, period, horizonDays: days } as any));
  if (!r.ok || !r.data) return fail<DemandForecast>(r.message || 'Demand forecast unavailable');

  const d = r.data;
  const current = Number(d.currentDemand ?? 0);
  const predicted = Number(d.predictedDemand ?? current);
  const change = Number(d.percentageChange ?? 0);
  // Backend returns confidence as a 0–1 fraction.
  const confidence = Math.round((Number(d.confidence ?? 0) || 0) * 100);

  const historicalData = (d.history ?? []).map((p: any) => ({
    day: p.day ?? '',
    demand: Number(p.predicted ?? 0),
  }));

  const samples = Number(d.samplesUsed ?? 0);
  const windowDays = Number(d.windowDays ?? 90);
  const modelNote = String(d.momentumBasis ?? '') === 'seasonal-outlook'
    ? ' Direction is taken from the stored seasonal outlook because there are too few orders for a reliable volume trend.'
    : '';
  const insights = samples === 0
    ? `No orders for ${cropName} in ${region} in the last ${windowDays} days, so this is a low-confidence placeholder rather than a projection. Record some orders to activate the model.`
    : `${cropName} demand averages ${current.toFixed(1)} kg/day over the last ${windowDays} days (${samples} order record${samples === 1 ? '' : 's'}). The model expects a ${change > 0 ? '+' : ''}${change.toFixed(1)}% change over the next ${days} days.${modelNote}`;

  return ok<DemandForecast>({
    cropName,
    region,
    currentDemand: current,
    predictedDemand: predicted,
    change,
    trend: trendOf(change),
    confidence,
    insights,
    historicalData,
    period,
    samplesUsed: samples,
    modelVersion: d.modelVersion,
    momentumBasis: d.momentumBasis,
    windowDays,
  });
}

/* ------------------------------------------------------------------ *
 * Price prediction
 * ------------------------------------------------------------------ */

export async function getPricePrediction(
  cropName: string,
  market: string,
): Promise<ApiResponse<PricePrediction>> {
  const r = unwrap<any>(await httpAI.pricePrediction({ cropName, region: market, market }));
  if (!r.ok || !r.data) return fail<PricePrediction>(r.message || 'Price prediction unavailable');

  const d = r.data;
  const currentPrice = Number(d.currentPrice ?? 0);
  const predictedPrice = Number(d.predictedPrice ?? currentPrice);
  const change = currentPrice > 0
    ? Math.round(((predictedPrice - currentPrice) / currentPrice) * 1000) / 10
    : 0;
  const samples = Number(d.samples ?? (d.priceHistory?.length ?? 0));
  const trend = String(d.priceTrend ?? '').toUpperCase();

  const priceHistory = (d.priceHistory ?? []).map((p: any) => ({
    date: p.date ?? '',
    price: p.price == null ? null : Number(p.price),
    projected: p.projected == null ? null : Number(p.projected),
  }));

  // The recommendation is assembled from the model's own outputs, not a canned
  // string: direction comes from `priceTrend`, magnitude from `change`.
  const action = trend === 'UP' ? 'hold and sell into the rise' : trend === 'DOWN' ? 'sell sooner rather than later' : 'sell steadily';
  const recommendation = samples === 0
    ? `No recorded mandi prices for ${cropName} in ${d.market ?? market} yet — treat this as unmodelled.`
    : `${cropName} at ${d.market ?? market} is trending ${trend || 'STABLE'} (₹${currentPrice.toFixed(0)} → ₹${predictedPrice.toFixed(0)}/qtl, ${change > 0 ? '+' : ''}${change}% over ${samples} recorded price${samples === 1 ? '' : 's'}). Suggested action: ${action}.`;

  return ok<PricePrediction>({
    cropName,
    market: d.market ?? market,
    currentPrice,
    predictedPrice,
    change,
    trend: (['UP', 'DOWN', 'STABLE'].includes(trend) ? trend : trendOf(change)) as PricePrediction['trend'],
    minPrice: Number(d.minPrice ?? predictedPrice),
    maxPrice: Number(d.maxPrice ?? predictedPrice),
    confidence: Math.round((Number(d.confidence ?? 0) || 0) * 100),
    recommendation,
    priceHistory,
    samples,
    basis: d.basis,
    modelVersion: d.modelVersion,
  });
}

/* ------------------------------------------------------------------ *
 * Recommendations — from the AIInsight table
 * ------------------------------------------------------------------ */

const INSIGHT_ROUTE: Record<string, { type: AIRecommendation['type']; label: string; route: string }> = {
  DEMAND: { type: 'SELLING', label: 'List Produce', route: '/farmer/produce' },
  PRICE: { type: 'MARKET', label: 'View Market Trends', route: '/farmer/price' },
  QUALITY: { type: 'QUALITY', label: 'Verify Quality', route: '/farmer/quality-verify' },
  LOGISTICS: { type: 'LOGISTICS', label: 'Optimise Route', route: '/farmer/logistics' },
};

export async function getAIRecommendations(): Promise<ApiResponse<AIRecommendation[]>> {
  const r = unwrap<any[]>(await httpAI.insights({ limit: 12 }));
  if (!r.ok) return fail<AIRecommendation[]>(r.message || 'AI insights unavailable');
  const rows = Array.isArray(r.data) ? r.data : [];

  return ok<AIRecommendation[]>(
    rows.map((i: any) => {
      const meta = INSIGHT_ROUTE[String(i.type ?? '').toUpperCase()]
        ?? { type: 'MARKET' as const, label: 'Review', route: '/farmer/ai-insights' };
      const conf = Number(i.confidence ?? 0);
      return {
        id: i.id,
        type: meta.type,
        title: i.title ?? 'AI advisory',
        description: i.recommendation ?? i.description ?? '',
        // Impact is the model's own confidence, stated as such rather than
        // invented as a rupee figure.
        impact: conf > 0 ? `${Math.round(conf * 100)}% model confidence` : 'Advisory',
        priority: conf >= 0.85 ? 'HIGH' : conf >= 0.6 ? 'MEDIUM' : 'LOW',
        actionLabel: meta.label,
        actionRoute: meta.route,
        createdAt: i.createdAt ?? new Date().toISOString(),
      } satisfies AIRecommendation;
    }),
  );
}

/* ------------------------------------------------------------------ *
 * Quality analysis
 * ------------------------------------------------------------------ */

export async function analyzeQuality(imageUrl: string, cropName: string): Promise<ApiResponse<QualityIntelligence>> {
  const r = unwrap<any>(await httpQuality.scan({ crop: cropName, imageUrl } as any));
  if (!r.ok || !r.data) return fail<QualityIntelligence>(r.message || 'Quality analysis unavailable');

  const d = r.data;
  const score = Number(d.overallScore ?? d.qualityScore ?? 0);
  return ok<QualityIntelligence>({
    produceId: d.id ?? d.produceId ?? '',
    cropName: d.cropName ?? cropName,
    qualityScore: score,
    grade: (d.grade ?? (score >= 90 ? 'A' : score >= 75 ? 'B' : 'C')) as QualityIntelligence['grade'],
    metrics: {
      freshness: Number(d.freshness ?? 0),
      colorTexture: Number(d.colorTexture ?? d.colorScore ?? 0),
      spoilage: Number(d.spoilage ?? d.defects ?? 0),
    },
    issues: Array.isArray(d.issues) ? d.issues : [],
    certificateUrl: d.certificate?.certificateNumber
      ? `/api/quality/certificates/${d.certificate.certificateNumber}`
      : undefined,
  });
}

/* ------------------------------------------------------------------ *
 * Market insights — derived from real mandi prices + demand forecasts
 * ------------------------------------------------------------------ */

export async function getMarketInsights(cropFilter?: string): Promise<ApiResponse<MarketInsight[]>> {
  const [mandiRes, demandRes, priceRes] = await Promise.all([
    httpMandi.getPrices({ commodity: cropFilter, limit: 200 } as any),
    httpAI.demandHistory({ crop: cropFilter, limit: 200 } as any),
    httpAI.priceHistory({ crop: cropFilter, limit: 200 } as any),
  ]);

  const prices = unwrap<any>(mandiRes);
  if (!prices.ok) return fail<MarketInsight[]>(prices.message || 'Market insights unavailable');

  const priceRows = Array.isArray(prices.data)
    ? prices.data
    : ((prices.data as any)?.prices ?? []);
  const demandRows = (unwrap<any>(demandRes).data as any)?.forecasts ?? [];
  const predictionRows = (unwrap<any>(priceRes).data as any)?.predictions ?? [];

  // /mandi/prices returns `commodity`, not `crop.name`; the previous mapping
  // looked only for `crop?.name` and dropped every row, leaving the panel
  // blank. Support both shapes here.
  const cropNameOf = (row: any): string =>
    row?.commodity ?? row?.crop?.name ?? row?.cropName ?? '';

  const latestFor = (rows: any[], cropId?: string) => {
    if (!cropId) return null;
    return (
      [...rows]
        .filter((row: any) => row.cropId === cropId)
        .sort(
          (a: any, b: any) =>
            new Date(b.forecastDate ?? 0).getTime() - new Date(a.forecastDate ?? 0).getTime(),
        )[0] ?? null
    );
  };

  interface MarketAgg {
    cropId?: string;
    cropName: string;
    markets: Map<string, { price: number; date: number; demand?: string; change?: number }>;
  }

  const byCrop = new Map<string, MarketAgg>();
  for (const p of priceRows) {
    const cropName = cropNameOf(p);
    if (!cropName) continue;

    const key = cropName.toLowerCase();
    if (!byCrop.has(key)) {
      byCrop.set(key, { cropId: p.cropId, cropName, markets: new Map() });
    }
    const agg = byCrop.get(key)!;
    if (!agg.cropId && p.cropId) agg.cropId = p.cropId;

    const marketName = p.market?.name ?? p.marketName ?? p.market ?? 'APMC';
    const date = new Date(p.arrivalDate ?? p.date ?? 0).getTime();
    const price = Number(p.modalPrice ?? p.price ?? 0);
    if (!Number.isFinite(price) || price <= 0) continue;

    const current = agg.markets.get(marketName);
    if (!current || date >= current.date) {
      agg.markets.set(marketName, {
        price,
        date,
        demand: p.demand,
        change: Number(p.change ?? 0),
      });
    }
  }

  const insights: MarketInsight[] = [];
  for (const agg of byCrop.values()) {
    const marketRows = [...agg.markets.values()];
    if (!marketRows.length) continue;

    const currentPrice = Math.round(
      marketRows.reduce((s, m) => s + m.price, 0) / marketRows.length,
    );

    const prediction = latestFor(predictionRows, agg.cropId);
    const demandRow = latestFor(demandRows, agg.cropId) as any;

    // Prefer the platform's forward price outlook. Fall back to the mandi
    // row's own day-on-day change when no stored outlook exists.
    const priceChange = prediction && currentPrice > 0
      ? Math.round(
          ((Number(prediction.predictedPrice) - currentPrice) / currentPrice) * 1000,
        ) / 10
      : Math.round(
          (marketRows.reduce((s, m) => s + Number(m.change ?? 0), 0) / marketRows.length) *
            10,
        ) / 10;

    const demandLabel = String(demandRow?.predictedDemand ?? '').toUpperCase();
    const mandiDemand = String(marketRows[0]?.demand ?? '').toUpperCase();
    let demand: MarketInsight['demand'] = 'MEDIUM';
    if (demandLabel.includes('VERY HIGH') || demandLabel === 'HIGH') demand = 'HIGH';
    else if (demandLabel.includes('MODERATE') || demandLabel.includes('MEDIUM')) demand = 'MEDIUM';
    else if (demandLabel === 'LOW') demand = 'LOW';
    else if (mandiDemand === 'HIGH') demand = 'HIGH';
    else if (mandiDemand === 'LOW') demand = 'LOW';

    insights.push({
      cropName: agg.cropName,
      market:
        marketRows.length > 1
          ? `${marketRows.length} mandis (avg)`
          : [...agg.markets.keys()][0],
      currentPrice,
      priceChange,
      demand,
      trend: trendOf(priceChange, 1.5),
    });
  }

  // Strongest price signals first so the five visible rows are the useful ones.
  insights.sort((a, b) => Math.abs(b.priceChange) - Math.abs(a.priceChange));

  return ok(insights);
}

/* ------------------------------------------------------------------ *
 * Insight feed
 * ------------------------------------------------------------------ */

export async function getAIInsightsFeed(limit = 10): Promise<ApiResponse<AIInsightFeed[]>> {
  const r = unwrap<any[]>(await httpAI.insights({ limit }));
  if (!r.ok) return fail<AIInsightFeed[]>(r.message || 'Insight feed unavailable');
  const rows = Array.isArray(r.data) ? r.data : [];

  return ok<AIInsightFeed[]>(
    rows.map((i: any) => {
      const conf = Number(i.confidence ?? 0);
      return {
        id: i.id,
        type: (['DEMAND', 'PRICE', 'LOGISTICS', 'QUALITY'].includes(String(i.type).toUpperCase())
          ? String(i.type).toUpperCase()
          : 'DEMAND') as AIInsightFeed['type'],
        title: i.title ?? 'Advisory',
        message: i.description ?? i.recommendation ?? '',
        timestamp: i.createdAt ?? new Date().toISOString(),
        priority: conf >= 0.85 ? 'HIGH' : conf >= 0.6 ? 'MEDIUM' : 'LOW',
      } satisfies AIInsightFeed;
    }),
  );
}

/* ------------------------------------------------------------------ *
 * Stat strip — composed from the sections above plus live logistics
 * ------------------------------------------------------------------ */

export async function getAIIntelligenceStats(): Promise<ApiResponse<AIIntelligenceStats>> {
  const [demandRes, priceRes, feedRes, logiRes] = await Promise.all([
    getDemandForecast('Tomato', 'Pune', '7d'),
    getPricePrediction('Tomato', 'Pune'),
    getAIInsightsFeed(5),
    httpLogistics.dashboard(),
  ]);

  // Quality: the most recent recorded scan for this account.
  let grade: 'A' | 'B' | 'C' = 'B';
  let score = 0;
  const scans = unwrap<any[]>(await httpQuality.getScans().catch(() => null));
  const scanRows = Array.isArray(scans.data) ? scans.data : ((scans.data as any)?.scans ?? []);
  if (scanRows.length) {
    const latest = scanRows[0];
    grade = (latest.grade ?? 'B') as 'A' | 'B' | 'C';
    score = Math.round(Number(latest.overallScore ?? 0));
  }

  // Logistics savings: measured from the backend's naive-vs-optimised route.
  let savingsAmount = 0;
  let savingsPct = 0;
  const logi = unwrap<any>(logiRes);
  if (logi.ok && logi.data) {
    const ships = logi.data.shipments ?? [];
    const candidates = ships.filter((s: any) => s.status !== 'DELIVERED').slice(0, 5);
    for (const s of candidates) {
      const o = unwrap<any>(await httpLogistics.optimizeShipment(s.id).catch(() => null));
      const plan = o?.data?.plan ?? o?.data;
      if (o.ok && plan) {
        savingsPct = Number(plan.savingsPct ?? savingsPct);
        const perKm = 18.4;
        savingsAmount += Math.round(
          (Number(plan.naiveDistanceKm ?? 0) - Number(plan.totalDistanceKm ?? 0)) * perKm,
        );
      }
      break; // one measured route is enough to characterise the fleet
    }
  }

  void feedRes;

  return ok<AIIntelligenceStats>({
    demandForecast: {
      crop: demandRes.data?.cropName ?? 'Tomato',
      trend: demandRes.data?.trend ?? 'STABLE',
      change: demandRes.data?.change ?? 0,
      period: 'Next 7 days',
    },
    pricePrediction: {
      crop: priceRes.data?.cropName ?? 'Onion',
      expectedPrice: priceRes.data?.predictedPrice ?? 0,
      change: priceRes.data?.change ?? 0,
      period: 'Next 30 days',
    },
    qualityGrade: { grade, score },
    logisticsSavings: { amount: savingsAmount, percentage: Math.round(savingsPct) },
  });
}

/* ------------------------------------------------------------------ *
 * Assistant
 * ------------------------------------------------------------------ */

export async function askFarmLinkAI(message: string, context?: any): Promise<ApiResponse<{ response: string }>> {
  const history: Array<{ role: string; text: string }> = Array.isArray(context?.history) ? context.history : [];
  const r = unwrap<any>(await httpAI.assistant(message, context?.lang ?? 'en', history));
  if (!r.ok) return fail<{ response: string }>(r.message || 'The assistant is unavailable');
  const reply = r.data?.reply ?? r.data?.response ?? '';
  if (!reply) return fail<{ response: string }>('The assistant returned an empty reply');
  return ok({ response: reply });
}

/* ------------------------------------------------------------------ *
 * Crop picker — real crop rows rather than a hardcoded list
 * ------------------------------------------------------------------ */

export async function getKnownCrops(): Promise<string[]> {
  const [cropsRes, listingsRes] = await Promise.all([
    httpCrops.getAll().catch(() => null),
    httpMarketplace.getListings({ limit: 200 }).catch(() => null),
  ]);
  const names = new Set<string>();
  const crops = unwrap<any>(cropsRes);
  for (const c of (Array.isArray(crops.data) ? crops.data : ((crops.data as any)?.crops ?? []))) {
    const n = c.name ?? c.cropName;
    if (n) names.add(n);
  }
  const l = unwrap<any>(listingsRes);
  for (const p of (Array.isArray(l.data) ? l.data : ((l.data as any)?.listings ?? []))) {
    const n = p.cropName ?? p.crop?.name;
    if (n) names.add(n);
  }
  return Array.from(names).sort();
}
