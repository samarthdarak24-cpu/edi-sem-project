import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Activity, ArrowDownRight, ArrowUpRight, BarChart3, Brain, Calculator,
  IndianRupee, MapPin, Minus, RefreshCw, Search, TrendingDown, TrendingUp,
} from 'lucide-react';
import { httpAI, httpMandi } from '../../system/http';
import { cropImage } from '../../system/cropImages';

interface MandiPriceRow {
  id?: string;
  state: string;
  district?: string;
  market: string;
  marketId?: string;
  commodity: string;
  cropId?: string;
  variety?: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  unit?: string;
  arrivalDate: string;
  change: number;
  demand: 'high' | 'medium' | 'low';
  forecast?: string;
}

interface MandiStats {
  total: number;
  trendingUp: number;
  trendingDown: number;
  highDemand: number;
  avgPrice: number;
  updatedAt?: string;
}

interface AiOutlook {
  currentPrice: number | null;
  predictedPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  priceTrend?: string;
  confidence?: number;
  samples?: number;
  priceHistory?: { date: string; price: number | null; projected?: number | null }[];
}

const INR = (n: number | null | undefined) =>
  '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN');

const dateLabel = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const timeLabel = (iso?: string) => {
  if (!iso) return 'just now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'just now';
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  });
};

const CHART_COLORS = ['#16A34A', '#F59E0B', '#3B82F6', '#8B5CF6', '#EF4444', '#0D9488'];

export const LiveMandiPage: React.FC = () => {
  const [prices, setPrices] = useState<MandiPriceRow[]>([]);
  const [stats, setStats] = useState<MandiStats | null>(null);
  const [commodities, setCommodities] = useState<string[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filter, setFilter] = useState({ commodity: '', state: '' });
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'trending' | 'high_demand'>('all');

  const [selectedCrop, setSelectedCrop] = useState('');
  const [calc, setCalc] = useState({
    crop: '',
    market: '',
    quantity: '10',
    cost: '1500',
    transport: '0',
  });

  const [ai, setAi] = useState<AiOutlook | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pricesRes, commoditiesRes, statesRes] = await Promise.all([
        httpMandi.getPrices(filter),
        httpMandi.getCommodities(),
        httpMandi.getStates(),
      ]);

      const priceRes: any = pricesRes;
      const commodityRes: any = commoditiesRes;
      const stateRes: any = statesRes;
      const priceList =
        priceRes?.data?.prices ?? priceRes?.prices ?? (Array.isArray(priceRes) ? priceRes : []);
      setPrices(Array.isArray(priceList) ? priceList : []);
      setStats(priceRes?.data?.stats ?? priceRes?.stats ?? null);

      const commodityList =
        commodityRes?.data?.commodities ?? commodityRes?.data ?? commodityRes?.commodities ?? [];
      const normalizedCommodities = (Array.isArray(commodityList) ? commodityList : [])
        .map((c: any) => (typeof c === 'string' ? c : c?.name))
        .filter(Boolean);
      setCommodities(normalizedCommodities);

      const stateList =
        stateRes?.data?.states ?? stateRes?.data ?? stateRes?.states ?? [];
      setStates((Array.isArray(stateList) ? stateList : []).map((s: any) =>
        typeof s === 'string' ? s : s?.name,
      ).filter(Boolean));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load mandi prices.');
    } finally {
      setLoading(false);
    }
  }, [filter.commodity, filter.state]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keep the crop selector valid as live rows and filters change.
  useEffect(() => {
    if (!prices.length) {
      setSelectedCrop('');
      return;
    }
    const available = new Set(prices.map((p) => p.commodity));
    setSelectedCrop((prev) => (prev && available.has(prev) ? prev : prices[0].commodity));
    setCalc((prev) => {
      const crop = prev.crop && available.has(prev.crop) ? prev.crop : prices[0].commodity;
      const marketStillValid = prev.market
        ? prices.some((p) => p.commodity === crop && p.market === prev.market)
        : false;
      return { ...prev, crop, market: marketStillValid ? prev.market : '' };
    });
  }, [prices]);

  // Real projection from POST /ai/price (computed from the same market rows).
  useEffect(() => {
    let cancelled = false;
    if (!selectedCrop) {
      setAi(null);
      return;
    }
    setAiLoading(true);
    httpAI.pricePrediction({ cropName: selectedCrop })
      .then((res: any) => {
        if (cancelled) return;
        const payload = res?.data ?? res;
        setAi(payload && typeof payload === 'object' ? (payload as AiOutlook) : null);
      })
      .catch(() => {
        if (!cancelled) setAi(null);
      })
      .finally(() => {
        if (!cancelled) setAiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCrop]);

  const cropOptions = useMemo(() => {
    const list = commodities.length
      ? commodities
      : [...new Set(prices.map((p) => p.commodity))].sort();
    return [...new Set(list)].filter(Boolean);
  }, [commodities, prices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prices.filter((p) => {
      if (activeFilter === 'trending' && (p.change || 0) <= 0) return false;
      if (activeFilter === 'high_demand' && p.demand !== 'high') return false;
      if (q && !`${p.commodity} ${p.market} ${p.state} ${p.district ?? ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [prices, activeFilter, search]);

  const selectedRows = useMemo(
    () =>
      prices
        .filter((p) => p.commodity === selectedCrop)
        .sort((a, b) => b.modalPrice - a.modalPrice),
    [prices, selectedCrop],
  );

  const chartRows = selectedRows.map((p) => ({
    market: p.market.replace(/\s*APMC$/i, ''),
    price: p.modalPrice,
    state: p.state,
  }));

  const calcCrop = calc.crop || selectedCrop;
  const calcRows = useMemo(
    () =>
      prices
        .filter((p) => p.commodity === calcCrop)
        .sort((a, b) => b.modalPrice - a.modalPrice),
    [prices, calcCrop],
  );
  const calcMarkets = useMemo(
    () => [...new Set(calcRows.map((p) => p.market))].sort(),
    [calcRows],
  );
  const calcPriceRow = useMemo(() => {
    if (!calcRows.length) return null;
    if (calc.market) {
      return calcRows.find((p) => p.market === calc.market) ?? calcRows[0];
    }
    return calcRows[0];
  }, [calcRows, calc.market]);

  const calcResult = useMemo(() => {
    const quantity = Number(calc.quantity);
    const costPerQtl = Number(calc.cost);
    const transport = Number(calc.transport) || 0;
    if (!calcPriceRow || !Number.isFinite(quantity) || quantity <= 0) return null;
    const gross = calcPriceRow.modalPrice * quantity;
    const totalCost = costPerQtl * quantity + transport;
    const net = gross - totalCost;
    const margin = gross > 0 ? (net / gross) * 100 : 0;
    const breakEven = quantity > 0 ? totalCost / quantity : 0;
    return { gross, totalCost, net, margin, breakEven };
  }, [calc, calcPriceRow]);

  const marketCount = useMemo(
    () => new Set(prices.map((p) => `${p.market}|${p.state}`)).size,
    [prices],
  );

  // Crop-level summary of the rows currently visible in the table.
  const cropSnapshot = useMemo(() => {
    const groups = new Map<string, {
      name: string;
      rows: number;
      avg: number;
      min: number;
      max: number;
    }>();
    filtered.forEach((p) => {
      const g = groups.get(p.commodity) ?? {
        name: p.commodity,
        rows: 0,
        avg: 0,
        min: Infinity,
        max: 0,
      };
      g.rows += 1;
      g.avg += p.modalPrice;
      g.min = Math.min(g.min, p.modalPrice);
      g.max = Math.max(g.max, p.modalPrice);
      groups.set(p.commodity, g);
    });
    return [...groups.values()]
      .map((g) => ({
        ...g,
        avg: Math.round(g.avg / g.rows),
        spreadPct: g.avg > 0 ? Math.round(((g.max - g.min) / g.avg) * 100) : 0,
      }))
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 6);
  }, [filtered]);

  // State-wise average from the same visible rows, for the geography comparison chart.
  const stateSnapshot = useMemo(() => {
    const groups = new Map<string, { state: string; total: number; rows: number }>();
    filtered.forEach((p) => {
      const g = groups.get(p.state) ?? { state: p.state, total: 0, rows: 0 };
      g.total += p.modalPrice;
      g.rows += 1;
      groups.set(p.state, g);
    });
    return [...groups.values()]
      .map((g) => ({ ...g, avg: Math.round(g.total / g.rows) }))
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 5);
  }, [filtered]);

  const trendColor = (c?: number) =>
    c && c > 0 ? 'text-emerald-600' : c && c < 0 ? 'text-red-600' : 'text-foreground-secondary';
  const demandStyle = (d?: string) =>
    d === 'high'
      ? 'bg-emerald-100 text-emerald-700'
      : d === 'low'
        ? 'bg-red-100 text-red-600'
        : 'bg-amber-100 text-amber-700';
  const outlookStyle = (trend?: string) => {
    const key = String(trend ?? '').toUpperCase();
    if (key === 'UP') return 'bg-emerald-50 text-emerald-700 border-emerald-100';
    if (key === 'DOWN') return 'bg-red-50 text-red-600 border-red-100';
    return 'bg-slate-50 text-slate-600 border-slate-200';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display font-bold text-2xl text-foreground">Live Mandi Prices</h1>
          <p className="text-foreground-secondary text-sm">
            Real APMC modal prices from the platform database
            {stats?.updatedAt ? ` · updated ${timeLabel(stats.updatedAt)}` : ''}
          </p>
        </div>
        <button
          onClick={loadData}
          disabled={loading}
          className="flex items-center gap-2 h-10 px-4 rounded-xl bg-white border border-border text-foreground-secondary text-sm font-semibold hover:bg-brand-sage/10 transition-all disabled:opacity-60"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex gap-2">
          {[
            { id: 'all' as const, label: 'All' },
            { id: 'trending' as const, label: 'Trending Up' },
            { id: 'high_demand' as const, label: 'High Demand' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setActiveFilter(f.id)}
              className={`px-4 py-2 rounded-xl font-semibold text-sm transition-all ${
                activeFilter === f.id
                  ? 'bg-brand-deep text-white'
                  : 'bg-white border border-border text-foreground-secondary hover:bg-brand-sage/10'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground-secondary" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search crop, market, state..."
              className="h-10 pl-9 pr-4 rounded-xl bg-white border border-border text-foreground text-sm focus:outline-none focus:border-brand-fresh w-60"
            />
          </div>
          <select
            value={filter.commodity}
            onChange={(e) => setFilter((f) => ({ ...f, commodity: e.target.value }))}
            className="h-10 px-3 rounded-xl bg-white border border-border text-foreground text-sm focus:outline-none focus:border-brand-fresh"
          >
            <option value="">All Crops</option>
            {cropOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select
            value={filter.state}
            onChange={(e) => setFilter((f) => ({ ...f, state: e.target.value }))}
            className="h-10 px-3 rounded-xl bg-white border border-border text-foreground text-sm focus:outline-none focus:border-brand-fresh"
          >
            <option value="">All States</option>
            {states.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}{' '}
          <button onClick={loadData} className="font-semibold underline">Retry</button>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Markets tracked', value: String(marketCount), icon: MapPin, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Trending up', value: String(stats?.trendingUp ?? 0), icon: TrendingUp, color: 'text-emerald-600', bg: 'bg-emerald-50' },
          { label: 'High demand', value: String(stats?.highDemand ?? 0), icon: Activity, color: 'text-amber-600', bg: 'bg-amber-50' },
          { label: 'Avg modal price', value: stats ? INR(stats.avgPrice) : '—', icon: BarChart3, color: 'text-brand-deep', bg: 'bg-brand-sage/10' },
        ].map((s, i) => (
          <div key={i} className={`${s.bg} rounded-2xl p-5 border border-transparent`}>
            <div className="flex items-center gap-3">
              <s.icon size={20} className={s.color} />
              <div>
                <p className="text-2xl font-black text-foreground">{s.value}</p>
                <p className="text-xs font-medium text-foreground-secondary">{s.label}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        {/* Left column: price table + crop snapshot */}
        <div className="xl:col-span-2 space-y-5">
        {/* Live price table */}
        <div className="bg-white rounded-2xl border border-border overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
            <h2 className="font-bold text-foreground flex items-center gap-2">
              <Activity size={17} className="text-brand-deep" /> Today's APMC Prices
            </h2>
            <span className="text-xs text-foreground-secondary">
              {filtered.length} row{filtered.length === 1 ? '' : 's'} · ₹/quintal
            </span>
          </div>

          <div className="grid grid-cols-12 gap-3 px-5 py-3 bg-surface border-b border-border text-[11px] font-bold text-foreground-secondary uppercase tracking-wide">
            <span className="col-span-3">Commodity</span>
            <span className="col-span-3">Market</span>
            <span className="col-span-2 text-right">Min — Max</span>
            <span className="col-span-2 text-right">Modal</span>
            <span className="col-span-1 text-center">Change</span>
            <span className="col-span-1 text-center">Demand</span>
          </div>

          {loading ? (
            <div className="p-5 space-y-3 animate-pulse">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-16 px-4">
              <BarChart3 size={40} className="mx-auto mb-3 text-foreground-secondary opacity-30" />
              <p className="text-foreground-secondary font-medium">No prices match these filters</p>
              <p className="text-xs text-foreground-secondary mt-1">
                Try clearing the crop/state filter or the search box.
              </p>
            </div>
          ) : (
            <div className="max-h-[560px] overflow-y-auto">
              {filtered.map((p, i) => (
                <button
                  key={`${p.commodity}-${p.market}-${p.id ?? i}`}
                  onClick={() => {
                    setSelectedCrop(p.commodity);
                    setCalc((c) => ({ ...c, crop: p.commodity, market: p.market }));
                  }}
                  className={`w-full text-left grid grid-cols-12 gap-3 px-5 py-3.5 border-b border-border/50 transition-colors items-center ${
                    selectedCrop === p.commodity ? 'bg-brand-sage/10' : 'hover:bg-surface/60'
                  }`}
                >
                  <span className="col-span-3 flex items-center gap-2 min-w-0">
                    <img
                      src={cropImage(p.commodity, 64)}
                      alt={p.commodity}
                      loading="lazy"
                      className="w-7 h-7 rounded-full object-cover bg-slate-50 shrink-0"
                    />
                    <span className="min-w-0">
                      <span className="block font-bold text-foreground text-sm truncate">{p.commodity}</span>
                      <span className="block text-[11px] text-foreground-secondary truncate">{p.variety || 'Standard'}</span>
                    </span>
                  </span>
                  <span className="col-span-3 min-w-0">
                    <span className="block font-semibold text-foreground text-sm truncate">{p.market}</span>
                    <span className="block text-[11px] text-foreground-secondary truncate">
                      {[p.district, p.state].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  <span className="col-span-2 text-right font-mono text-xs text-foreground-secondary">
                    {INR(p.minPrice)} — {INR(p.maxPrice)}
                  </span>
                  <span className="col-span-2 text-right font-mono font-bold text-foreground">
                    {INR(p.modalPrice)}
                  </span>
                  <span className={`col-span-1 flex items-center justify-center gap-0.5 text-xs font-bold ${trendColor(p.change)}`}>
                    {(p.change ?? 0) > 0 ? <TrendingUp size={12} /> : (p.change ?? 0) < 0 ? <TrendingDown size={12} /> : <Minus size={12} />}
                    {p.change ? `${p.change > 0 ? '+' : ''}${p.change}%` : '—'}
                  </span>
                  <span className="col-span-1 text-center">
                    <span className={`text-[10px] font-bold px-1.5 py-1 rounded-md uppercase ${demandStyle(p.demand)}`}>
                      {p.demand || '—'}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="px-5 py-3 text-[11px] text-foreground-secondary border-t border-border">
            Click a row to load its crop in the calculator and outlook. Data: state APMC mandis.
          </div>
        </div>

        {/* Crop snapshot derived from the visible rows */}
        <div className="bg-white rounded-2xl border border-border overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-bold text-foreground flex items-center gap-2">
                <BarChart3 size={17} className="text-brand-deep" /> Market Snapshot
              </h2>
              <p className="text-xs text-foreground-secondary mt-1">
                Average modal price by crop under the current filters
              </p>
            </div>
            {cropSnapshot.length > 0 && (
              <span className="text-[11px] font-semibold text-brand-deep bg-brand-sage/10 px-2.5 py-1 rounded-lg">
                {cropSnapshot.length} crop{cropSnapshot.length === 1 ? '' : 's'} · {filtered.length} rows
              </span>
            )}
          </div>
          <div className="p-5">
            {cropSnapshot.length === 0 ? (
              <div className="text-center py-10 px-4">
                <BarChart3 size={32} className="mx-auto mb-2 text-foreground-secondary opacity-30" />
                <p className="text-sm font-medium text-foreground">No crop data to summarise</p>
                <p className="text-xs text-foreground-secondary mt-1">
                  Clear the filters above to see the price comparison.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-4">
                  {cropSnapshot.map((c, i) => {
                    const maxAvg = Math.max(...cropSnapshot.map((x) => x.avg), 1);
                    const barWidth = Math.max(6, Math.round((c.avg / maxAvg) * 100));
                    return (
                      <button
                        key={c.name}
                        onClick={() => {
                          setFilter((f) => ({ ...f, commodity: c.name }));
                          setSelectedCrop(c.name);
                        }}
                        className="w-full text-left group"
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="flex items-center gap-2 min-w-0">
                            <img
                              src={cropImage(c.name, 48)}
                              alt=""
                              className="w-6 h-6 rounded-full object-cover bg-slate-50 shrink-0"
                            />
                            <span className="font-semibold text-sm text-foreground truncate group-hover:text-brand-deep">
                              {c.name}
                            </span>
                            <span className="text-[11px] text-foreground-secondary shrink-0">
                              {c.rows} row{c.rows === 1 ? '' : 's'}
                            </span>
                          </span>
                          <span className="font-mono font-bold text-sm text-foreground shrink-0">
                            {INR(c.avg)}<span className="text-[11px] font-normal text-foreground-secondary">/qtl</span>
                          </span>
                        </div>
                        <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${barWidth}%`,
                              backgroundColor: CHART_COLORS[i % CHART_COLORS.length],
                            }}
                          />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px] text-foreground-secondary">
                          <span>
                            {c.min === c.max
                              ? 'Single observed price'
                              : `${INR(c.min)} – ${INR(c.max)} across markets`}
                          </span>
                          {c.spreadPct > 0 && (
                            <span className="font-semibold text-amber-700 shrink-0">{c.spreadPct}% spread</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-5 pt-4 border-t border-border text-[11px] text-foreground-secondary">
                  Computed from {filtered.length} live APMC rows. Click a crop to filter the table;
                  its best-paying market appears on the right.
                </div>
              </>
            )}
          </div>
        </div>

        {/* Selected crop detail */}
        {selectedRows.length > 0 && (
          <div className="bg-white rounded-2xl border border-border overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <img src={cropImage(selectedCrop, 80)} alt={selectedCrop} loading="lazy" className="w-10 h-10 rounded-xl object-cover bg-slate-50" />
                <div>
                  <h2 className="font-bold text-foreground">{selectedCrop} — live market detail</h2>
                  <p className="text-xs text-foreground-secondary">
                    {selectedRows.length} market{selectedRows.length === 1 ? '' : 's'} · best price {INR(selectedRows[0].modalPrice)}/qtl at {selectedRows[0].market}
                  </p>
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-foreground-secondary border-b border-border bg-surface">
                    <th className="py-2.5 px-5 font-bold">Market</th>
                    <th className="py-2.5 px-4 font-bold">State</th>
                    <th className="py-2.5 px-4 font-bold text-right">Min</th>
                    <th className="py-2.5 px-4 font-bold text-right">Modal</th>
                    <th className="py-2.5 px-4 font-bold text-right">Max</th>
                    <th className="py-2.5 px-4 font-bold text-center">Demand</th>
                    <th className="py-2.5 px-5 font-bold text-right">Arrival date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {selectedRows.map((p, i) => (
                    <tr key={`${p.market}-${p.id ?? i}`} className="hover:bg-surface/50">
                      <td className="py-3 px-5 font-semibold text-foreground">
                        {p.market}
                        {i === 0 && <span className="ml-2 text-[9px] font-bold uppercase bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded">Best</span>}
                      </td>
                      <td className="py-3 px-4 text-foreground-secondary">{[p.district, p.state].filter(Boolean).join(', ') || p.state}</td>
                      <td className="py-3 px-4 text-right font-mono text-foreground-secondary">{INR(p.minPrice)}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-foreground">{INR(p.modalPrice)}</td>
                      <td className="py-3 px-4 text-right font-mono text-foreground-secondary">{INR(p.maxPrice)}</td>
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] font-bold px-2 py-1 rounded-md uppercase ${demandStyle(p.demand)}`}>{p.demand || '—'}</span>
                      </td>
                      <td className="py-3 px-5 text-right text-xs text-foreground-secondary">{dateLabel(p.arrivalDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* State-wise comparison from the visible rows */}
        <div className="bg-white rounded-2xl border border-border p-5">
          <h2 className="font-bold text-foreground flex items-center gap-2">
            <MapPin size={17} className="text-brand-deep" /> State-wise Price Comparison
          </h2>
          <p className="text-xs text-foreground-secondary mt-1">
            Average modal price across the rows currently shown
          </p>
          {stateSnapshot.length === 0 ? (
            <p className="text-xs text-foreground-secondary py-8 text-center">
              No state-level data under the current filters.
            </p>
          ) : (
            <div className="h-56 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stateSnapshot} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="state" tick={{ fontSize: 10, fill: '#7B8579' }} axisLine={false} tickLine={false} interval={0} />
                  <YAxis tick={{ fontSize: 10, fill: '#7B8579' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`} />
                  <Tooltip
                    cursor={{ fill: 'rgba(0,0,0,0.03)' }}
                    formatter={(v: any) => [INR(Number(v)), 'Avg modal']}
                    contentStyle={{ borderRadius: 12, border: '1px solid #e5e7eb', fontSize: 12 }}
                  />
                  <Bar dataKey="avg" radius={[6, 6, 0, 0]}>
                    {stateSnapshot.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="text-[11px] text-foreground-secondary mt-2">
            Based on {filtered.length} live APMC rows across {stateSnapshot.length} state{stateSnapshot.length === 1 ? '' : 's'}.
          </p>
        </div>
        </div>

        {/* Right rail */}
        <div className="space-y-5">
          {/* Profit calculator */}
          <div className="bg-white rounded-2xl border border-border p-5">
            <h2 className="font-bold text-foreground flex items-center gap-2">
              <Calculator size={18} className="text-brand-deep" /> Profit Calculator
            </h2>
            <p className="text-xs text-foreground-secondary mt-1 mb-4">
              Sale price comes from the live row you select — no estimate is substituted.
            </p>

            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-semibold text-foreground-secondary">Crop</span>
                <select
                  value={calcCrop}
                  onChange={(e) => setCalc((c) => ({ ...c, crop: e.target.value, market: '' }))}
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                >
                  {cropOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-foreground-secondary">Sell at market</span>
                <select
                  value={calc.market}
                  onChange={(e) => setCalc((c) => ({ ...c, market: e.target.value }))}
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                >
                  <option value="">Best live price{calcRows[0] ? ` — ${calcRows[0].market}` : ''}</option>
                  {calcMarkets.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-foreground-secondary">Quantity (qtl)</span>
                  <input
                    type="number" min="0.1" step="0.1" value={calc.quantity}
                    onChange={(e) => setCalc((c) => ({ ...c, quantity: e.target.value }))}
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-foreground-secondary">Cost (₹/qtl)</span>
                  <input
                    type="number" min="0" step="10" value={calc.cost}
                    onChange={(e) => setCalc((c) => ({ ...c, cost: e.target.value }))}
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-semibold text-foreground-secondary">Transport (₹ total)</span>
                <input
                  type="number" min="0" step="10" value={calc.transport}
                  onChange={(e) => setCalc((c) => ({ ...c, transport: e.target.value }))}
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
                />
              </label>
            </div>

            {calcPriceRow && calcResult ? (
              <>
                <div className="mt-4 rounded-xl bg-surface px-3 py-2 text-xs text-foreground-secondary flex items-center justify-between gap-2">
                  <span className="truncate">{calcPriceRow.market}</span>
                  <span className="font-mono font-bold text-foreground">{INR(calcPriceRow.modalPrice)}/qtl</span>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <div className="rounded-xl bg-surface p-3">
                    <p className="text-[10.5px] text-foreground-secondary">Gross</p>
                    <p className="font-mono font-bold text-foreground text-sm">{INR(calcResult.gross)}</p>
                  </div>
                  <div className="rounded-xl bg-surface p-3">
                    <p className="text-[10.5px] text-foreground-secondary">Total cost</p>
                    <p className="font-mono font-bold text-foreground text-sm">{INR(calcResult.totalCost)}</p>
                  </div>
                  <div className={`rounded-xl p-3 ${calcResult.net >= 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
                    <p className="text-[10.5px] text-foreground-secondary">Net profit</p>
                    <p className={`font-mono font-bold text-sm ${calcResult.net >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {INR(calcResult.net)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface p-3">
                    <p className="text-[10.5px] text-foreground-secondary">Margin</p>
                    <p className={`font-mono font-bold text-sm ${calcResult.margin >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {calcResult.margin.toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface p-3 col-span-2">
                    <p className="text-[10.5px] text-foreground-secondary">Break-even price</p>
                    <p className="font-mono font-bold text-foreground text-sm">{INR(calcResult.breakEven)}/qtl</p>
                  </div>
                </div>
              </>
            ) : (
              <p className="mt-4 text-xs text-foreground-secondary flex items-center gap-1.5">
                <IndianRupee size={13} /> Pick a crop with live prices to calculate a margin.
              </p>
            )}
          </div>

          {/* Market comparison */}
          <div className="bg-white rounded-2xl border border-border p-5">
            <div className="flex items-center justify-between gap-2 mb-1">
              <h2 className="font-bold text-foreground flex items-center gap-2">
                <BarChart3 size={17} className="text-brand-deep" /> Where Should You Sell?
              </h2>
              <span className="text-[10px] font-bold uppercase tracking-wide text-foreground-secondary">
                {selectedCrop || '—'}
              </span>
            </div>
            <p className="text-xs text-foreground-secondary mb-3">
              Every live market row for the selected crop, ranked by modal price.
            </p>

            {chartRows.length > 0 ? (
              <>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartRows} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EEF1E8" vertical={false} />
                      <XAxis dataKey="market" tick={{ fontSize: 9, fill: '#7B8579' }} axisLine={false} tickLine={false} interval={0} />
                      <YAxis tick={{ fontSize: 9, fill: '#7B8579' }} axisLine={false} tickLine={false} width={46} tickFormatter={(v: number) => `₹${Math.round(v / 100) / 10}k`} />
                      <Tooltip
                        formatter={(v: any) => [INR(Number(v)), 'Modal price']}
                        labelFormatter={(l) => String(l)}
                        cursor={{ fill: 'rgba(22,163,74,0.06)' }}
                      />
                      <Bar dataKey="price" radius={[6, 6, 0, 0]} maxBarSize={54}>
                        {chartRows.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 space-y-1.5">
                  {selectedRows.slice(0, 5).map((p, i) => (
                    <div key={`${p.market}-${i}`} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5 min-w-0">
                        {i === 0 && <span className="text-[9px] font-bold uppercase bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded">Best</span>}
                        <span className="truncate text-foreground-secondary">{p.market}</span>
                      </span>
                      <span className="font-mono font-bold text-foreground shrink-0">{INR(p.modalPrice)}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-foreground-secondary py-8 text-center">
                No live market rows for this crop.
              </p>
            )}
          </div>

          {/* AI outlook */}
          <div className="bg-white rounded-2xl border border-border p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="font-bold text-foreground flex items-center gap-2">
                <Brain size={17} className="text-violet-600" /> Price Outlook
              </h2>
              {ai?.priceTrend && (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${outlookStyle(ai.priceTrend)}`}>
                  {ai.priceTrend === 'UP' ? <ArrowUpRight className="w-3 h-3 inline" /> : ai.priceTrend === 'DOWN' ? <ArrowDownRight className="w-3 h-3 inline" /> : null}
                  {' '}{ai.priceTrend}
                </span>
              )}
            </div>

            {aiLoading ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-8 w-32 rounded bg-slate-100" />
                <div className="h-3 w-full rounded bg-slate-100" />
                <div className="h-3 w-4/5 rounded bg-slate-100" />
              </div>
            ) : ai?.predictedPrice != null ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black font-mono text-foreground">{INR(ai.predictedPrice)}</span>
                  <span className="text-[11px] text-foreground-secondary">/qtl projected</span>
                </div>
                <p className="text-xs text-foreground-secondary mt-1">
                  Current {INR(ai.currentPrice)} · range {INR(ai.minPrice)}–{INR(ai.maxPrice)}
                </p>
                <p className="text-xs text-foreground-secondary mt-2">
                  Based on {ai.samples ?? 0} live market observation{(ai.samples ?? 0) === 1 ? '' : 's'} ·{' '}
                  {Math.round(Number(ai.confidence ?? 0) * 100)}% confidence
                </p>
                {Array.isArray(ai.priceHistory) && ai.priceHistory.length > 1 && (
                  <div className="h-24 mt-3">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={ai.priceHistory} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                        <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#7B8579' }} axisLine={false} tickLine={false} />
                        <YAxis hide domain={['dataMin', 'dataMax']} />
                        <Tooltip formatter={(v: any) => [INR(Number(v)), 'Projected']} />
                        <Line type="monotone" dataKey="projected" stroke="#7C3AED" strokeWidth={2} dot={false} connectNulls />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <p className="text-[10.5px] text-foreground-secondary mt-2">
                  Statistical projection from stored APMC rows. Not a guaranteed future price.
                </p>
              </>
            ) : (
              <p className="text-xs text-foreground-secondary py-4">
                {selectedCrop
                  ? `No market data is available to project ${selectedCrop}.`
                  : 'Select a crop to see its outlook.'}
              </p>
            )}
          </div>
        </div>
      </div>

    </div>
  );
};

export default LiveMandiPage;
