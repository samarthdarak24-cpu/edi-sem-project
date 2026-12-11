import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  ArrowRight, BarChart3, Brain, Calendar, ClipboardList, CloudRain,
  Droplet, Hourglass, IndianRupee, MapPin, Plus, RefreshCw, Scale, ShieldCheck,
  ShoppingCart, Thermometer, TrendingDown, TrendingUp, Truck, Wind,
} from 'lucide-react';
import { DashboardLayout } from './DashboardLayout';
import { db } from '../../system/store';
import { getActorIds } from '../../system/session';
import { useSystem } from '../../system/SystemContext';
import { cropImage, imagesFor } from '../../system/cropImages';
import { httpAI, httpMandi } from '../../system/http';

const INR = (n: number) => '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN');
const qtl = (n: number) => {
  const v = Number(n || 0);
  const fixed = v % 1 === 0 ? v.toString() : v.toFixed(1);
  return `${fixed} Quintal`;
};

// Smoothly count up a numeric value to its target.
function useCountUp(target: number, duration = 700) {
  const [val, setVal] = useState<number>(target);
  useEffect(() => {
    let raf = 0;
    let done = false;
    const start = performance.now();
    const from = 0;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(from + (target - from) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else done = true;
    };
    raf = requestAnimationFrame(tick);
    // Background tabs and occluded windows throttle requestAnimationFrame, so
    // the KPI could stay at 0 forever. Land on the real number regardless.
    const fallback = window.setTimeout(() => {
      if (!done) setVal(target);
    }, duration + 250);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(fallback);
    };
  }, [target, duration]);
  return val;
}

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] as const },
});

const fmtDate = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

// Weather glyphs (the backend returns icon names, not image URLs).
const WEATHER_EMOJI: Record<string, string> = {
  sun: '☀️',
  'cloud-sun': '⛅',
  cloud: '☁️',
  'cloud-fog': '🌫️',
  'cloud-drizzle': '🌦️',
  'cloud-rain': '🌧️',
  'cloud-rain-wind': '🌧️',
  'cloud-snow': '🌨️',
  'cloud-lightning': '⛈️',
};
const weatherEmoji = (icon?: string) => WEATHER_EMOJI[icon ?? ''] ?? '⛅';

interface ForecastDay {
  day: string;
  high: number;
  low: number;
  condition: string;
  icon: string;
  rainChance: number;
}

interface WeatherData {
  temp: number;
  feelsLike: number;
  humidity: number;
  wind: number;
  condition: string;
  icon: string;
  high: number;
  low: number;
  rainChance: number;
  forecast: ForecastDay[];
  cached: boolean;
  fetchedAt: string;
}

interface MandiPrice {
  id?: string;
  state: string;
  market: string;
  commodity: string;
  variety: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  unit: string;
  arrivalDate: string;
  district: string;
  change: number;
  demand: 'high' | 'medium' | 'low';
  forecast?: string;
}

interface AiInsightCard {
  title: string;
  message: string;
  recommendation: string;
  confidence: number;
  type: string;
}

const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const key = String(status || '').toUpperCase();
  const styles: Record<string, string> = {
    ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    ACCEPTED: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    RELEASED: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    PENDING: 'bg-amber-50 text-amber-700 border-amber-100',
    PROCESSING: 'bg-amber-50 text-amber-700 border-amber-100',
    HELD: 'bg-blue-50 text-blue-700 border-blue-100',
    SHIPPED: 'bg-blue-50 text-blue-700 border-blue-100',
    DELIVERED: 'bg-blue-50 text-blue-700 border-blue-100',
    DISPUTED: 'bg-red-50 text-red-700 border-red-100',
    CANCELLED: 'bg-red-50 text-red-700 border-red-100',
    SOLD_OUT: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  const label =
    key === 'SOLD_OUT'
      ? 'Sold'
      : key
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <span
      className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border whitespace-nowrap ${
        styles[key] || 'bg-slate-100 text-slate-600 border-slate-200'
      }`}
    >
      {label || 'Unknown'}
    </span>
  );
};

const OrderIcon: React.FC<{ status: string }> = ({ status }) => {
  const key = String(status || '').toUpperCase();
  const isDone = ['DELIVERED', 'COMPLETED', 'CONFIRMED', 'ACCEPTED', 'SHIPPED'].includes(key);
  const wrap = isDone ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600';
  return (
    <div className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 ${wrap}`}>
      <ClipboardList className="w-4 h-4" />
    </div>
  );
};

const PriceTooltip: React.FC<any> = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as { market: string; price: number; commodity: string };
  return (
    <div className="bg-white border border-border rounded-xl shadow-lg p-3 min-w-[160px]">
      <div className="text-xs font-bold text-foreground">{row.market}</div>
      <div className="text-[11px] text-foreground-secondary mt-0.5">{row.commodity}</div>
      <div className="font-mono font-bold text-emerald-700 mt-1">
        ₹{Number(row.price).toLocaleString('en-IN')}
        <span className="text-[10px] font-sans font-normal text-foreground-muted"> /Qtl</span>
      </div>
    </div>
  );
};

const CHART_COLORS = ['#16A34A', '#F59E0B', '#3B82F6', '#8B5CF6', '#EF4444'];

// ================== Main component ==================
export const LiveFarmerDashboard: React.FC = () => {
  const { version } = useSystem();
  const actor = getActorIds('FARMER');
  const farmerId = actor.farmerId;
  const farmer = db.farmers.find((f) => f.id === farmerId);
  const locationLabel =
    [farmer?.village, farmer?.district].filter(Boolean).join(', ') ||
    farmer?.state ||
    'Pune, Maharashtra';
  const weatherCity = farmer?.district || farmer?.state || 'Pune';

  // ---------------- store-backed farm data ----------------
  // `version` bumps on every store change (including backend sync), so the
  // dashboard recomputes once live rows land instead of holding seed data.
  const data = useMemo(() => {
    const myProduce = db.produce.filter((p) => p.sellerType !== 'FPO' && p.farmerId === farmerId);
    const activeListings = myProduce.filter((p) => p.status === 'ACTIVE');
    const myOrders = db.orders.filter((o) => o.sellerType === 'FARMER' && o.sellerId === farmerId);
    const activeOrders = myOrders.filter(
      (o) => !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(o.status),
    );
    const pendingOrders = activeOrders.filter((o) => o.status === 'PENDING');
    const confirmedOrders = activeOrders.filter(
      (o) => o.status === 'CONFIRMED' || o.status === 'ACCEPTED',
    );
    const delivered = myOrders.filter(
      (o) => o.status === 'DELIVERED' || o.status === 'COMPLETED',
    );
    const totalEarnings = delivered.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const myPayments = db.payments.filter((p) => myOrders.some((o) => o.id === p.orderId));
    const pendingPayments = myPayments
      .filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING')
      .reduce((s, p) => s + (p.amount || 0), 0);

    // Escrow is the source of truth for money that has been paid but not yet
    // released to the farmer.
    const myEscrows = db.escrows.filter((e) => myOrders.some((o) => o.id === e.orderId));
    const activeEscrows = myEscrows.filter((e) =>
      ['INITIATED', 'HELD', 'DELIVERY_VERIFIED'].includes(e.status),
    );
    const heldEscrow = activeEscrows.reduce((s, e) => s + (e.amount || 0), 0);

    const totalQty = activeListings.reduce((s, p) => s + (p.quantity || 0), 0);
    return {
      myProduce,
      activeListings,
      myOrders,
      activeOrders,
      pendingOrders,
      confirmedOrders,
      totalEarnings,
      pendingPayments,
      heldEscrow,
      activeEscrows,
      totalQty,
    };
  }, [farmerId, version]);

  const vProduce = useCountUp(data.totalQty);
  const vOrders = useCountUp(data.activeOrders.length);
  const vEarnings = useCountUp(data.totalEarnings);
  const vPending = useCountUp(data.pendingPayments || data.heldEscrow);

  const subProduce = `${data.activeListings.length} Active Listing${
    data.activeListings.length === 1 ? '' : 's'
  }`;
  const subOrders = `${data.pendingOrders.length} Pending · ${data.confirmedOrders.length} Confirmed`;
  const subPending = data.activeEscrows.length
    ? `${data.activeEscrows.length} in escrow · ${INR(data.heldEscrow)} held`
    : 'No funds in escrow';

  const listings = data.myProduce;

  const recentOrders = data.myOrders.slice(0, 5).map((o) => {
    const first = o.items[0];
    const escrow = db.escrows.find((e) => e.orderId === o.id);
    return {
      id: o.id,
      orderNumber: o.orderNumber,
      cropName: first?.cropName ?? 'Produce',
      quantity: o.items.reduce((s, i) => s + (i.quantity || 0), 0),
      unit: first?.unit ?? 'qtl',
      status: o.status,
      totalAmount: o.totalAmount,
      deliveredAt: o.deliveredAt ?? o.createdAt,
      buyerName:
        o.buyerName ?? db.users.find((u) => u.id === o.buyerId)?.name ?? 'Buyer',
      escrowStatus: escrow?.status ?? '',
    };
  });

  // ---------------- live weather ----------------
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState('');
  const [weatherUpdatedAt, setWeatherUpdatedAt] = useState<Date | null>(null);

  const loadWeather = async (city: string, force = false) => {
    setWeatherLoading(true);
    setWeatherError('');
    try {
      const token = localStorage.getItem('kn_token') || localStorage.getItem('kisanexus_token');
      const params = new URLSearchParams({ city });
      if (farmer?.state) params.set('state', farmer.state);
      if (force) params.set('refresh', '1');
      const res = await fetch(`/api/weather?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json();
      if (json?.success && json.data) {
        setWeather(json.data as WeatherData);
        setWeatherUpdatedAt(new Date());
      } else {
        setWeatherError(json?.message || 'Weather service unavailable');
      }
    } catch {
      setWeatherError('Weather service unavailable');
    } finally {
      setWeatherLoading(false);
    }
  };

  useEffect(() => {
    loadWeather(weatherCity);
    // Keep the reading current without a manual click. The backend cache is
    // only 5 minutes, so a 10-minute poll always sees fresh upstream data.
    const timer = window.setInterval(() => loadWeather(weatherCity, true), 10 * 60 * 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weatherCity]);

  // ---------------- live mandi prices ----------------
  const [mandiPrices, setMandiPrices] = useState<MandiPrice[]>([]);
  const [mandiLoading, setMandiLoading] = useState(true);
  const [trendCrop, setTrendCrop] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res: any = await httpMandi.getPrices();
        const list =
          res?.data?.prices ?? res?.prices ?? (Array.isArray(res) ? res : []);
        if (!cancelled) setMandiPrices(Array.isArray(list) ? list : []);
      } catch {
        if (!cancelled) setMandiPrices([]);
      } finally {
        if (!cancelled) setMandiLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [version]);

  // Best-paying market per commodity (honest: the highest modal price in the
  // live rows, not an invented trend).
  const bestMandi = useMemo(() => {
    const byCommodity = new Map<string, MandiPrice>();
    for (const row of mandiPrices) {
      const existing = byCommodity.get(row.commodity);
      if (!existing || row.modalPrice > existing.modalPrice) {
        byCommodity.set(row.commodity, row);
      }
    }
    return [...byCommodity.values()].sort((a, b) => b.modalPrice - a.modalPrice);
  }, [mandiPrices]);

  const chartCrops = useMemo(
    () => [...new Set(mandiPrices.map((p) => p.commodity))].sort(),
    [mandiPrices],
  );
  const selectedCrop = trendCrop || chartCrops[0] || '';
  const chartRows = useMemo(
    () =>
      mandiPrices
        .filter((p) => p.commodity === selectedCrop)
        .map((p) => ({
          market: p.market.replace(/\s*APMC$/i, ''),
          price: p.modalPrice,
          commodity: p.commodity,
        }))
        .sort((a, b) => b.price - a.price),
    [mandiPrices, selectedCrop],
  );

  // ---------------- live AI recommendation ----------------
  // Built from live backend predictions and live mandi rows. Stale seeded
  // insight rows are ignored so the card always reflects current markets.
  const [aiInsight, setAiInsight] = useState<AiInsightCard | null>(null);
  const [aiLoading, setAiLoading] = useState(true);
  const [aiVersion, setAiVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;

    // Real model prediction for the farmer's most relevant crop.
    const fromPrice = async (crop: string): Promise<AiInsightCard | null> => {
      if (!crop) return null;
      const res: any = await httpAI.pricePrediction({
        cropName: crop,
        region: farmer?.district,
      });
      const p = res?.data ?? res ?? {};
      const current = Number(p.currentPrice ?? 0);
      const predicted = Number(p.predictedPrice ?? 0);
      if (!current || !predicted) return null;
      const change = ((predicted - current) / current) * 100;
      const up = change >= 0;
      return {
        title: `${crop}: ${up ? '+' : ''}${change.toFixed(1)}% price outlook`,
        message: `The model projects ${crop} at ${INR(predicted)}/Qtl against the latest mandi modal price of ${INR(current)}/Qtl.`,
        recommendation: up
          ? 'Prices are firming. Consider listing now or holding for up to a week if storage allows.'
          : 'Prices are easing. Selling sooner reduces exposure to a further dip.',
        confidence: Math.round(Number(p.confidence ?? 0.6) * 100),
        type: 'PRICE',
      } as AiInsightCard;
    };

    // Honest fallback derived from the live mandi rows already on screen.
    const fromMandi = (): AiInsightCard | null => {
      const top = bestMandi[0];
      if (!top) return null;
      return {
        title: `${top.commodity}: best live mandi price`,
        message: `${top.market} is quoting ${INR(top.modalPrice)}/Qtl — the highest among ${mandiPrices.filter((p) => p.commodity === top.commodity).length} live markets for ${top.commodity}.`,
        recommendation: 'Compare this with your listing price before committing a new lot.',
        confidence: 100,
        type: 'MANDI',
      } as AiInsightCard;
    };

    (async () => {
      setAiLoading(true);
      const crops = [
        data.activeListings[0]?.cropName,
        data.myProduce[0]?.cropName,
        bestMandi[0]?.commodity,
      ].filter(Boolean) as string[];

      for (const crop of crops) {
        try {
          const insight = await fromPrice(crop);
          if (cancelled) return;
          if (insight) {
            setAiInsight(insight);
            return;
          }
        } catch { /* try the next crop */ }
      }

      if (cancelled) return;
      // Only use a stored advisory if it was written in the last 30 days.
      try {
        const res: any = await httpAI.insights({ limit: 5 });
        const list: any[] = Array.isArray(res) ? res : res?.data ?? res?.insights ?? [];
        const fresh = list.find((x) => {
          if (!x?.createdAt) return false;
          return Date.now() - new Date(x.createdAt).getTime() < 30 * 24 * 60 * 60 * 1000;
        });
        if (fresh) {
          setAiInsight({
            title: fresh.title ?? 'AI advisory',
            message: fresh.description ?? fresh.message ?? '',
            recommendation: fresh.recommendation ?? '',
            confidence: Math.round(
              Number(fresh.confidence ?? 0.8) <= 1
                ? Number(fresh.confidence ?? 0.8) * 100
                : Number(fresh.confidence ?? 0.8),
            ),
            type: String(fresh.type ?? 'GENERAL'),
          });
          return;
        }
      } catch { /* fall through to live mandi */ }

      if (!cancelled) setAiInsight(fromMandi());
    })().finally(() => { if (!cancelled) setAiLoading(false); });

    return () => { cancelled = true; };
    // Re-run after backend sync replaces listings/prices, or on manual refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, farmerId, aiVersion, bestMandi]);

  return (
    <DashboardLayout role="farmer">
      <div className="px-5 sm:px-7 lg:px-10 py-6 space-y-5 max-w-[1400px] mx-auto w-full">
        {/* ============================== WELCOME BAR ============================== */}
        <motion.div {...fadeUp(0)}>
          <h1 className="text-2xl sm:text-[28px] font-display font-extrabold text-foreground leading-tight">
            Namaste, {actor.name || 'Farmer'}! <span className="inline-block">👋</span>
          </h1>
          <p className="text-foreground-secondary text-sm mt-1">
            Here's what's happening on your farm today.
          </p>
        </motion.div>

        {/* ================================ KPI ROW ================================ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            delay={0.05}
            icon={<Scale className="w-5 h-5" />}
            iconWrap="bg-emerald-50 text-emerald-700"
            label="Total Produce Listed"
            value={qtl(vProduce)}
            sub={subProduce}
            onClick={() => (window.location.href = '/farmer/produce')}
          />
          <KpiCard
            delay={0.1}
            icon={<ClipboardList className="w-5 h-5" />}
            iconWrap="bg-blue-50 text-blue-600"
            label="Active Orders"
            value={String(Math.round(vOrders))}
            sub={subOrders}
            onClick={() => (window.location.href = '/farmer/orders')}
          />
          <KpiCard
            delay={0.15}
            icon={<IndianRupee className="w-5 h-5" />}
            iconWrap="bg-violet-50 text-violet-600"
            label="Total Earnings"
            value={INR(vEarnings)}
            sub="From delivered orders"
            onClick={() => (window.location.href = '/farmer/payments')}
          />
          <KpiCard
            delay={0.2}
            icon={<Hourglass className="w-5 h-5" />}
            iconWrap="bg-amber-50 text-amber-600"
            label="Pending Payments"
            value={INR(vPending)}
            sub={subPending}
            onClick={() => (window.location.href = '/farmer/payments')}
          />
        </div>

        {/* ================== MARKET CHART (2 col) + MANDI PRICES (1 col) ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <motion.div
            {...fadeUp(0.25)}
            className="lg:col-span-2 rounded-2xl bg-white border border-border/60 shadow-sm p-5"
          >
            <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
              <div>
                <h3 className="font-display font-bold text-foreground">Market Price Comparison</h3>
                <p className="text-[11px] text-foreground-secondary mt-0.5">
                  Live modal price per mandi for the selected crop
                </p>
              </div>
              {chartCrops.length > 0 && (
                <select
                  value={selectedCrop}
                  onChange={(e) => setTrendCrop(e.target.value)}
                  className="text-[11px] font-semibold border border-border/60 rounded-lg px-3 py-1.5 bg-white text-foreground-secondary focus:outline-none focus:border-emerald-500"
                >
                  {chartCrops.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="h-64 w-full">
              {chartRows.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartRows} margin={{ top: 10, right: 14, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EEF1E8" vertical={false} />
                    <XAxis
                      dataKey="market"
                      tick={{ fontSize: 11, fill: '#7B8579' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#7B8579' }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v: number) => `₹${Math.round(v / 100) / 10}k`}
                    />
                    <Tooltip content={<PriceTooltip />} cursor={{ fill: 'rgba(22,163,74,0.06)' }} />
                    <Bar dataKey="price" radius={[8, 8, 0, 0]} maxBarSize={72}>
                      {chartRows.map((row, i) => (
                        <Cell key={`${row.market}-${i}`} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full grid place-items-center text-center">
                  <div>
                    <BarChart3 className="w-8 h-8 mx-auto text-foreground-muted/40" />
                    <p className="text-xs text-foreground-secondary mt-2">
                      {mandiLoading ? 'Loading live mandi prices…' : 'No market prices available yet.'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </motion.div>

          {/* Today's Mandi Prices */}
          <motion.div
            {...fadeUp(0.3)}
            className="rounded-2xl bg-white border border-border/60 shadow-sm p-5"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display font-bold text-foreground">Today's Mandi Prices</h3>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-md px-2 py-0.5">
                Live
              </span>
            </div>
            <div className="space-y-3">
              {mandiLoading ? (
                <div className="space-y-3 animate-pulse">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-slate-100" />
                      <div className="flex-1 space-y-1.5">
                        <div className="h-3 w-20 rounded bg-slate-100" />
                        <div className="h-2.5 w-28 rounded bg-slate-100" />
                      </div>
                      <div className="h-4 w-14 rounded bg-slate-100" />
                    </div>
                  ))}
                </div>
              ) : bestMandi.length === 0 ? (
                <p className="text-xs text-foreground-secondary py-6 text-center">
                  Mandi prices are unavailable right now.
                </p>
              ) : (
                bestMandi.slice(0, 4).map((m, i) => (
                  <motion.div
                    key={m.commodity}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.35 + i * 0.07 }}
                    className="flex items-center gap-3"
                  >
                    <img
                      src={cropImage(m.commodity, 80)}
                      alt={m.commodity}
                      loading="lazy"
                      className="w-10 h-10 rounded-full object-cover shrink-0 bg-slate-50"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-display font-bold text-foreground text-sm">
                        {m.commodity}
                      </div>
                      <div className="text-[11px] text-foreground-secondary truncate">
                        {m.market}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-foreground text-[13px]">
                        ₹{m.modalPrice.toLocaleString('en-IN')}
                        <span className="text-[10px] text-foreground-muted font-sans font-normal">
                          {' '}
                          /Qtl
                        </span>
                      </div>
                      <div
                        className={`text-[11px] font-bold flex items-center gap-0.5 justify-end ${
                          m.change > 0
                            ? 'text-emerald-600'
                            : m.change < 0
                              ? 'text-red-500'
                              : 'text-foreground-secondary'
                        }`}
                      >
                        {m.change > 0 ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : m.change < 0 ? (
                          <TrendingDown className="w-3 h-3" />
                        ) : null}
                        {m.change > 0 ? '+' : ''}
                        {Number(m.change || 0).toFixed(1)}%
                      </div>
                    </div>
                  </motion.div>
                ))
              )}
            </div>
            <button
              onClick={() => (window.location.href = '/farmer/price')}
              className="mt-4 w-full text-center text-[11px] font-bold text-emerald-700 hover:text-emerald-800 transition-colors"
            >
              View All Prices & Profit Calculator →
            </button>
          </motion.div>
        </div>

        {/* =================== WEATHER (2) + AI RECOMMENDATION (1) ============== */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <motion.div
            {...fadeUp(0.35)}
            className="lg:col-span-2 rounded-2xl bg-white border border-border/60 shadow-sm p-5"
          >
            <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
              <div>
                <h3 className="font-display font-bold text-foreground">Weather Update</h3>
                <p className="text-[11px] text-foreground-secondary mt-0.5 flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> {locationLabel}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => loadWeather(weatherCity, true)}
                  disabled={weatherLoading}
                  title="Refresh weather"
                  className="w-8 h-8 rounded-full border border-border/60 grid place-items-center text-foreground-secondary hover:text-emerald-700 hover:border-emerald-300 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {weather ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 items-center">
                  <div className="flex items-center gap-3 col-span-2 sm:col-span-1">
                    <div className="w-14 h-14 rounded-2xl bg-amber-50 grid place-items-center shrink-0 text-3xl leading-none">
                      {weatherEmoji(weather.icon)}
                    </div>
                    <div>
                      <div className="text-3xl font-display font-extrabold text-foreground leading-none">
                        {weather.temp}°C
                      </div>
                      <div className="text-xs text-foreground-secondary mt-1">
                        {weather.condition}
                      </div>
                      <div className="text-[10.5px] text-foreground-muted mt-0.5">
                        H {weather.high}° · L {weather.low}°
                      </div>
                    </div>
                  </div>
                  <WeatherStat
                    label="Humidity"
                    value={`${weather.humidity}%`}
                    icon={<Droplet className="w-5 h-5 text-sky-500" />}
                  />
                  <WeatherStat
                    label="Rain Chance"
                    value={`${weather.rainChance}%`}
                    icon={<CloudRain className="w-5 h-5 text-slate-500" />}
                  />
                  <WeatherStat
                    label="Wind"
                    value={`${weather.wind} km/h`}
                    icon={<Wind className="w-5 h-5 text-emerald-500" />}
                  />
                  <WeatherStat
                    label="Feels Like"
                    value={`${weather.feelsLike}°C`}
                    icon={<Thermometer className="w-5 h-5 text-amber-500" />}
                  />
                </div>
                <div className="mt-3 text-[10.5px] text-foreground-muted flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {weatherUpdatedAt
                    ? `Updated ${weatherUpdatedAt.toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : 'Just now'}
                  {weather.cached ? ' · cached reading' : ' · live from Open-Meteo'}
                </div>
              </>
            ) : weatherLoading ? (
              <div className="h-[92px] grid place-items-center text-xs text-foreground-secondary animate-pulse">
                Loading live weather for {locationLabel}…
              </div>
            ) : (
              <div className="h-[92px] grid place-items-center text-center">
                <div>
                  <p className="text-xs text-foreground-secondary">
                    {weatherError || 'Weather data is unavailable right now.'}
                  </p>
                  <button
                    onClick={() => loadWeather(weatherCity)}
                    className="mt-2 text-[11px] font-bold text-emerald-700 hover:text-emerald-800"
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}
          </motion.div>

          {/* AI Recommendation */}
          <motion.div
            {...fadeUp(0.4)}
            className="rounded-2xl bg-white border border-border/60 shadow-sm p-5 flex flex-col"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-foreground">AI Recommendation</h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setAiVersion((v) => v + 1)}
                  disabled={aiLoading}
                  title="Refresh AI recommendation"
                  className="w-7 h-7 rounded-full border border-border/60 grid place-items-center text-foreground-secondary hover:text-emerald-700 hover:border-emerald-300 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${aiLoading ? 'animate-spin' : ''}`} />
                </button>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-extrabold uppercase tracking-wider border border-emerald-100">
                  LIVE
                </span>
              </div>
            </div>

            {aiLoading ? (
              <div className="flex-1 space-y-2 animate-pulse">
                <div className="h-3.5 w-3/4 rounded bg-slate-100" />
                <div className="h-3 w-full rounded bg-slate-100" />
                <div className="h-3 w-5/6 rounded bg-slate-100" />
                <div className="h-8 w-32 rounded-full bg-slate-100 mt-4" />
              </div>
            ) : aiInsight ? (
              <div className="flex-1 flex flex-col">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-100 to-violet-100 grid place-items-center shrink-0 text-emerald-700">
                    <Brain className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground leading-snug">
                      {aiInsight.title}
                    </p>
                    {aiInsight.message && (
                      <p className="text-[11.5px] text-foreground-secondary mt-1.5">
                        {aiInsight.message}
                      </p>
                    )}
                    {aiInsight.recommendation && (
                      <p className="text-[11.5px] font-medium text-emerald-700 mt-2">
                        {aiInsight.recommendation}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-auto pt-4 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-foreground-muted uppercase tracking-wide">
                    {aiInsight.type} · {aiInsight.confidence}% confidence
                  </span>
                  <button
                    onClick={() => (window.location.href = '/farmer/ai-insights')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 transition-colors shadow-sm shadow-emerald-600/20"
                  >
                    View Full Insight <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 grid place-items-center text-center">
                <div>
                  <Brain className="w-8 h-8 mx-auto text-foreground-muted/40" />
                  <p className="text-xs text-foreground-secondary mt-2">
                    No AI advisory yet. Add a listing so the model has market data to work with.
                  </p>
                  <button
                    onClick={() => (window.location.href = '/farmer/ai-insights')}
                    className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800"
                  >
                    Open AI Insights <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>

        {/* =========== BOTTOM ROW: PRODUCE LISTINGS (2) + ORDERS + ACTIONS ====== */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <motion.div
            {...fadeUp(0.45)}
            className="lg:col-span-2 rounded-2xl bg-white border border-border/60 shadow-sm p-5"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-foreground">My Produce Listings</h3>
              <button
                onClick={() => (window.location.href = '/farmer/produce')}
                className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 transition-colors flex items-center gap-1"
              >
                View All <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-sm min-w-[560px]">
                <thead>
                  <tr className="text-left text-[10.5px] uppercase tracking-wider text-foreground-muted border-b border-border/60">
                    <th className="py-2.5 px-3 font-semibold">Produce</th>
                    <th className="py-2.5 px-3 font-semibold">Quantity</th>
                    <th className="py-2.5 px-3 font-semibold">Quality</th>
                    <th className="py-2.5 px-3 font-semibold">Price</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Listed On</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {listings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center">
                        <p className="text-xs text-foreground-secondary">
                          You have no produce listings yet.
                        </p>
                        <button
                          onClick={() => (window.location.href = '/farmer/produce')}
                          className="mt-2 text-[11px] font-bold text-emerald-700 hover:text-emerald-800"
                        >
                          Add your first listing →
                        </button>
                      </td>
                    </tr>
                  ) : (
                    listings.map((p, i) => (
                      <motion.tr
                        key={p.id || `${p.cropName}-${i}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 0.5 + i * 0.06 }}
                        className="hover:bg-slate-50/60 transition-colors"
                      >
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={imagesFor(p, 80)[0]}
                              alt={p.cropName}
                              loading="lazy"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = cropImage(p.cropName, 80);
                              }}
                              className="w-8 h-8 rounded-full object-cover shrink-0 bg-slate-50"
                            />
                            <span className="font-medium text-foreground">{p.cropName}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-foreground">
                          {Number(p.quantity || 0).toFixed(1)} Quintal
                        </td>
                        <td className="py-3 px-3 text-foreground-secondary">
                          Grade {p.qualityGrade ?? 'A'}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-foreground">
                          ₹{Number(p.expectedPrice || 0).toLocaleString('en-IN')}/Qtl
                        </td>
                        <td className="py-3 px-3">
                          <StatusBadge status={p.status} />
                        </td>
                        <td className="py-3 px-3 text-foreground-secondary text-xs">
                          {fmtDate(p.createdAt)}
                        </td>
                      </motion.tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </motion.div>

          {/* Recent Orders */}
          <motion.div
            {...fadeUp(0.5)}
            className="rounded-2xl bg-white border border-border/60 shadow-sm p-5"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-foreground">Recent Orders</h3>
              <button
                onClick={() => (window.location.href = '/farmer/orders')}
                className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 transition-colors flex items-center gap-1"
              >
                View All <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-3">
              {recentOrders.length === 0 ? (
                <p className="text-xs text-foreground-secondary py-8 text-center">
                  No orders yet. Your first order will appear here.
                </p>
              ) : (
                recentOrders.map((o, i) => (
                  <motion.div
                    key={o.id || i}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.55 + i * 0.07 }}
                    className="flex items-start gap-3"
                  >
                    <OrderIcon status={o.status} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-extrabold text-emerald-700">
                          {o.orderNumber || o.id || `ORD-${10000 + i}`}
                        </span>
                        <StatusBadge status={o.status} />
                        {o.escrowStatus && <StatusBadge status={o.escrowStatus} />}
                      </div>
                      <div className="text-[13px] text-foreground mt-1">
                        {o.cropName} <span className="text-foreground-muted">·</span>{' '}
                        <span className="font-mono">
                          {o.quantity} {o.unit}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-foreground-muted mt-1 flex items-center gap-1">
                        <Truck className="w-3 h-3" /> {o.buyerName} · {fmtDate(o.deliveredAt)}
                      </div>
                    </div>
                    <div className="font-mono font-bold text-foreground text-[13px] shrink-0 pt-0.5">
                      {INR(o.totalAmount)}
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          </motion.div>

          {/* Quick Actions */}
          <motion.div
            {...fadeUp(0.55)}
            className="rounded-2xl bg-white border border-border/60 shadow-sm p-5"
          >
            <h3 className="font-display font-bold text-foreground mb-4">Quick Actions</h3>
            <div className="grid grid-cols-2 gap-3">
              <ActionTile
                color="emerald"
                icon={<Plus className="w-6 h-6" />}
                label="Add Produce"
                onClick={() => (window.location.href = '/farmer/produce')}
              />
              <ActionTile
                color="amber"
                icon={<ShieldCheck className="w-6 h-6" />}
                label="Quality Verify"
                onClick={() => (window.location.href = '/farmer/quality-verify')}
              />
              <ActionTile
                color="blue"
                icon={<ShoppingCart className="w-6 h-6" />}
                label="View Orders"
                onClick={() => (window.location.href = '/farmer/orders')}
              />
              <ActionTile
                color="violet"
                icon={<BarChart3 className="w-6 h-6" />}
                label="Live Mandi"
                onClick={() => (window.location.href = '/farmer/price')}
              />
            </div>
            <button
              onClick={() => (window.location.href = '/farmer/payments')}
              className="mt-4 w-full flex items-center justify-center gap-2 rounded-xl border border-border/60 py-2 text-[11px] font-bold text-foreground-secondary hover:text-emerald-700 hover:border-emerald-300 transition-colors"
            >
              <IndianRupee className="w-3.5 h-3.5" /> Payments & Escrow
            </button>
          </motion.div>
        </div>
      </div>

    </DashboardLayout>
  );
};

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

const KpiCard: React.FC<{
  delay: number;
  icon: React.ReactNode;
  iconWrap: string;
  label: string;
  value: string;
  sub: string;
  delta?: string;
  deltaUp?: boolean;
  onClick?: () => void;
}> = ({ delay, icon, iconWrap, label, value, sub, delta, deltaUp, onClick }) => (
  <motion.button
    onClick={onClick}
    initial={{ opacity: 0, y: 14 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
    whileHover={{ y: -3, boxShadow: '0 12px 32px -12px rgba(37,56,45,0.18)' }}
    className="text-left rounded-2xl bg-white border border-border/60 shadow-sm p-5 transition-colors hover:border-emerald-300"
  >
    <div className="flex items-start justify-between gap-3">
      <div className="text-[12.5px] font-medium text-foreground-secondary leading-tight">
        {label}
      </div>
      <span className={`w-10 h-10 rounded-full grid place-items-center shrink-0 ${iconWrap}`}>
        {icon}
      </span>
    </div>
    <div className="mt-3 text-2xl font-display font-extrabold text-foreground leading-none">
      {value}
    </div>
    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11.5px]">
      <span className="text-foreground-secondary truncate">{sub}</span>
      {delta && (
        <span
          className={`inline-flex items-center gap-0.5 font-bold shrink-0 ${
            deltaUp ? 'text-emerald-600' : 'text-red-500'
          }`}
        >
          <TrendingUp className="w-3 h-3" />
          {delta}
        </span>
      )}
    </div>
  </motion.button>
);

const WeatherStat: React.FC<{ label: string; value: string; icon: React.ReactNode }> = ({
  label,
  value,
  icon,
}) => (
  <div className="text-center flex flex-col items-center gap-1">
    {icon}
    <div className="text-base font-display font-extrabold text-foreground leading-none">{value}</div>
    <div className="text-[11px] text-foreground-secondary">{label}</div>
  </div>
);

const ActionTile: React.FC<{
  color: 'emerald' | 'amber' | 'blue' | 'violet';
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
}> = ({ color, icon, label, onClick }) => {
  const bg = {
    emerald: 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100',
    amber: 'bg-amber-50 text-amber-600 hover:bg-amber-100',
    blue: 'bg-blue-50 text-blue-600 hover:bg-blue-100',
    violet: 'bg-violet-50 text-violet-600 hover:bg-violet-100',
  }[color];
  return (
    <motion.button
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-border/60 bg-white p-4 hover:shadow-md transition-shadow"
    >
      <span className={`w-12 h-12 rounded-2xl grid place-items-center transition-colors ${bg}`}>
        {icon}
      </span>
      <span className="text-xs font-semibold text-foreground text-center leading-tight">
        {label}
      </span>
    </motion.button>
  );
};

export default LiveFarmerDashboard;
