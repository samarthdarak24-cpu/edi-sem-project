import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from './ui';
import { useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import {
  MapPin, CloudSun, Sun, Cloud, CloudRain, CloudDrizzle, CloudLightning, CloudFog, Snowflake,
  ChevronRight, ArrowUpRight, Upload,
  TrendingUp, CircleHelp, Plus, Brain, Users, IndianRupee, Layers,
  Truck, ShoppingCart, BarChart3, Wheat, Apple, Activity, Package,
  ClipboardList, ShieldCheck, Leaf, Loader2,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from 'recharts';
import {
  useFpoFarmers, useFpoProfile, useFpoAggregation,
  useFpoNotifications, useFpoInsights, isOwnFpoListing, MONTH_ABBR,
} from './fpoLive';
import { useSystem } from '../../system/SystemContext';
import { db } from '../../system/store';
import { getActorIds } from '../../system/session';
import { resolveUserName, fpoOrderScope } from '../../system/relations';
import { downloadCsv } from '../../system/csv';

/** Maps a raw order status onto the wording this card's chips expect. */
const fpoStatusLabel = (s: string) =>
  (s === 'ACCEPTED' || s === 'CONFIRMED') ? 'Confirmed'
    : s === 'PROCESSING' ? 'Processing'
      : s === 'READY_FOR_PICKUP' ? 'Ready'
        : s === 'SHIPPED' ? 'In Transit'
          : s === 'DELIVERED' ? 'Delivered'
            : s === 'CANCELLED' ? 'Cancelled'
              : 'Pending';

const ST = {
  pending: 'bg-amber-100 text-amber-800',
  progress: 'bg-blue-100 text-blue-800',
  done: 'bg-emerald-100 text-emerald-700',
  shipped: 'bg-violet-100 text-violet-700',
  confirmed: 'bg-sky-100 text-sky-700',
};

/** Reading returned by /api/weather (Open-Meteo behind our own route). */
interface LiveWeather {
  temp: number;
  feelsLike: number;
  condition: string;
  icon: string;
  high: number;
  low: number;
  humidity: number;
  wind: number;
  rainChance: number;
}

/** Map the backend's icon key onto a lucide glyph. */
function WeatherGlyph({ icon, className }: { icon: string; className?: string }) {
  const key = String(icon || '').toLowerCase();
  if (key.includes('thunder') || key.includes('storm')) return <CloudLightning className={className} />;
  if (key.includes('snow') || key.includes('sleet')) return <Snowflake className={className} />;
  if (key.includes('fog') || key.includes('mist')) return <CloudFog className={className} />;
  if (key.includes('drizzle')) return <CloudDrizzle className={className} />;
  if (key.includes('rain')) return <CloudRain className={className} />;
  if (key.includes('sun') && !key.includes('cloud')) return <Sun className={className} />;
  if (key.includes('cloud')) return <CloudSun className={className} />;
  return <CloudSun className={className} />;
}

/**
 * Live weather for the FPO's district.
 *
 * The card used to print a fixed "27° / Light Showers / Thursday 27 Aug 2026"
 * block that never changed. It now reads the same /api/weather route the
 * farmer header uses and refreshes every 10 minutes.
 */
function useFpoWeather(city?: string, state?: string): { weather: LiveWeather | null; failed: boolean } {
  const [weather, setWeather] = useState<LiveWeather | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!city) return;
    let alive = true;

    const load = async () => {
      try {
        const qs = new URLSearchParams({ city });
        if (state) qs.set('state', state);
        const res = await fetch(`/api/weather?${qs.toString()}`);
        if (!res.ok) { if (alive) setFailed(true); return; }
        const payload = await res.json();
        const d = payload?.data;
        if (!alive) return;
        if (!d || !Number.isFinite(Number(d.temp))) { setFailed(true); return; }
        setFailed(false);
        setWeather({
          temp: Number(d.temp),
          feelsLike: Number(d.feelsLike ?? d.temp),
          condition: String(d.condition ?? 'Clear'),
          icon: String(d.icon ?? ''),
          high: Number(d.high ?? d.temp),
          low: Number(d.low ?? d.temp),
          humidity: Number(d.humidity ?? 0),
          wind: Number(d.wind ?? 0),
          rainChance: Number(d.rainChance ?? 0),
        });
      } catch {
        // Keep the previous reading rather than showing a fake one, but tell
        // the card the fetch failed instead of spinning forever.
        if (alive) setFailed(true);
      }
    };

    load();
    const timer = setInterval(load, 10 * 60 * 1000);
    return () => { alive = false; clearInterval(timer); };
  }, [city, state]);

  return { weather, failed };
}

type Period = 'month' | 'quarter' | 'all';
const PERIOD_LABEL: Record<Period, string> = {
  month: 'This Month',
  quarter: 'Last 90 Days',
  all: 'All Time',
};

const FpoDashboard: React.FC = () => {
  const rootRef = useRef<HTMLDivElement>(null);
  const imgCardRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const ctx = rootRef.current;
    if (!ctx) return;
    const tween = gsap.context(() => {
      gsap.fromTo('.an-fade',
        { opacity: 0, y: 24 },
        { opacity: 1, y: 0, duration: 0.7, stagger: 0.08, ease: 'power2.out' }
      );
      const img = imgCardRef.current;
      if (img) {
        const imgEl = img.querySelector('img');
        if (imgEl) {
          gsap.fromTo(imgEl, { scale: 1.18 }, { scale: 1, duration: 1.6, ease: 'power3.out' });
          gsap.to(imgEl, { scale: 1.06, duration: 7, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        }
        const onMove = (e: MouseEvent) => {
          const r = img.getBoundingClientRect();
          const rx = (e.clientX - r.left) / r.width - 0.5;
          const ry = (e.clientY - r.top) / r.height - 0.5;
          gsap.to(img, { rotateY: rx * 6, rotateX: -ry * 6, transformPerspective: 700, duration: 0.5 });
        };
        const onLeave = () => gsap.to(img, { rotateX: 0, rotateY: 0, duration: 0.6 });
        img.addEventListener('mousemove', onMove);
        img.addEventListener('mouseleave', onLeave);
        return () => {
          img.removeEventListener('mousemove', onMove);
          img.removeEventListener('mouseleave', onLeave);
        };
      }
    }, ctx);
    return () => tween.revert();
  }, []);

  // Profile, roster, aggregation totals, notifications and AI advice all come
  // from the shared store so this dashboard moves with the rest of the app.
  const profile = useFpoProfile();
  const memberFarmers = useFpoFarmers();
  const aggregation = useFpoAggregation();
  const notifications = useFpoNotifications();
  const insights = useFpoInsights();
  const navigate = useNavigate();

  const [period, setPeriod] = useState<Period>('month');
  const [trendMode, setTrendMode] = useState<'collected' | 'dispatched'>('collected');
  // The chart has its own period (default All Time = trailing 12 months).
  // Sharing the header period — which defaults to "This Month" and filters
  // the order cards — would leave the harvest trend with a single near-zero
  // month most of the year.
  const [trendPeriod, setTrendPeriod] = useState<Period>('all');

  // Weather is keyed off the FPO's own district, not a fixed city string.
  const noDistrict = !profile.district || profile.district === '—';
  const { weather, failed: weatherFailed } = useFpoWeather(noDistrict ? undefined : profile.district, profile.state);

  const topFarmers = [...memberFarmers].sort((a, b) => b.totalQuantity - a.totalQuantity).slice(0, 5);
  // Buyer orders are read from the shared store, so an order placed on the
  // buyer marketplace appears on this dashboard immediately.
  const { version } = useSystem();
  const sessionFpoId = getActorIds('FPO').fpoId;
  const recentOrders = useMemo(
    () =>
      fpoOrderScope(sessionFpoId)
        .slice(-4)
        .reverse()
        .map((o) => ({
          id: o.orderNumber || o.id,
          buyer: resolveUserName(o.buyerId),
          amount: o.totalAmount,
          status: fpoStatusLabel(o.status),
        })),
    [version, sessionFpoId]
  );

  // Orders inside the selected reporting window. The period picker used to be a
  // toast; it now really changes every figure on this page.
  const periodOrders = useMemo(() => {
    const scoped = fpoOrderScope(sessionFpoId);
    if (period === 'all') return scoped;
    const days = period === 'month' ? 30 : 90;
    const cutoff = Date.now() - days * 86400000;
    return scoped.filter((o) => {
      const t = new Date(o.createdAt ?? '').getTime();
      // Undated rows stay visible rather than vanishing from the totals.
      return Number.isNaN(t) || t >= cutoff;
    });
  }, [version, sessionFpoId, period]);

  // Procurement value: realised value of this FPO's delivered / accepted orders.
  // Previously this card was the literal string "₹18.6L", so it never moved with
  // the data. Derive it from the same scoped order set the rest of the page uses.
  const procurementValue = useMemo(() => {
    const realised = periodOrders.filter((o) =>
      ['DELIVERED', 'ACCEPTED', 'COMPLETED', 'PAYMENT_RELEASED'].includes(String(o.status)),
    );
    const total = realised.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const inProgress = periodOrders
      .filter((o) => !['DELIVERED', 'ACCEPTED', 'COMPLETED', 'PAYMENT_RELEASED', 'CANCELLED', 'DISPUTED'].includes(String(o.status)))
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    return { total, inProgress, count: periodOrders.length, deliveredCount: realised.length };
  }, [periodOrders]);

  // KPI strip — every number was a literal before, so it could never disagree
  // with the tables further down the page.
  const kpis = useMemo(() => {
    // Every aggregation batch the FPO owns is "active" until it is consumed;
    // counting only status OPEN reported zero while the batch table was full.
    const fpoBatches = db.aggregationBatches.filter((b) => isOwnFpoListing(b.fpoId));
    const traceBatches = db.traceBatches.filter((b) => isOwnFpoListing(b.fpoId)).length;
    const dispatched = periodOrders.filter((o) => o.status === 'SHIPPED').length;
    const delivered = periodOrders.filter((o) => o.status === 'DELIVERED').length;
    const pendingOrders = periodOrders.filter((o) =>
      ['PENDING', 'ACCEPTED', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP'].includes(String(o.status)),
    ).length;

    // Average quality score over the FPO's own and member produce.
    const members = new Set(db.fpoFarmers.filter((f) => f.fpoId === profile.id).map((f) => f.farmerId));
    const scopedScans = db.quality.filter((q) => {
      const p = db.produce.find((x) => x.id === q.produceId);
      return !!p && (isOwnFpoListing(p.fpoId) || (!!p.farmerId && members.has(p.farmerId)));
    });
    const scores = scopedScans
      .map((q) => Number(q.qualityScore ?? q.score ?? 0))
      .filter((n) => n > 0);
    const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

    return {
      openBatches: fpoBatches.length,
      traceBatches,
      dispatched,
      delivered,
      pendingOrders,
      avgScore,
      scanCount: scores.length,
    };
  }, [version, periodOrders, profile.id]);

  // New members in the last 30 days, used for the "from last month" hint.
  const newMembers = useMemo(() => {
    const cutoff = Date.now() - 30 * 86400000;
    return memberFarmers.filter((m) => {
      const t = new Date(m.joinDate || '').getTime();
      return !Number.isNaN(t) && t >= cutoff;
    }).length;
  }, [memberFarmers]);

  // Chart data: collected tonnes by harvest month (from fpoLive) vs
  // dispatched tonnes by month from this FPO's shipped/delivered orders.
  // Previously the default "Collected" series read a `collected` key that
  // was never produced (only `dispatched` existed, as a copy of collected),
  // so the chart rendered axes and month labels with no line at all.
  const trendData = useMemo(() => {
    const collected = new Map(aggregation.monthlyTrend.map((m) => [m.monthKey, m.quantity]));
    const dispatched = new Map<string, number>();
    for (const o of fpoOrderScope(sessionFpoId)) {
      if (!['SHIPPED', 'DELIVERED'].includes(String(o.status))) continue;
      const key = String(o.deliveredAt || o.createdAt || '').slice(0, 7);
      if (!key) continue;
      const tonnes =
        o.items.reduce((s, i) => {
          const u = String(i.unit ?? 'qtl').toLowerCase();
          const factor = u.includes('qtl') || u.includes('quintal') ? 100 : u.includes('ton') ? 1000 : 1;
          return s + (i.quantity ?? 0) * factor;
        }, 0) / 1000;
      dispatched.set(key, Number(((dispatched.get(key) ?? 0) + tonnes).toFixed(1)));
    }
    const keys = [...new Set([...collected.keys(), ...dispatched.keys()])].sort();
    if (!keys.length) return [];
    const rows: { month: string; monthKey: string; collected: number; dispatched: number }[] = [];
    let [y, m] = keys[0].split('-').map(Number);
    const [endY, endM] = keys[keys.length - 1].split('-').map(Number);
    while (y < endY || (y === endY && m <= endM)) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      rows.push({
        month: `${MONTH_ABBR[m - 1] ?? key} ${String(y).slice(2)}`,
        monthKey: key,
        collected: collected.get(key) ?? 0,
        dispatched: dispatched.get(key) ?? 0,
      });
      m += 1;
      if (m > 12) { m = 1; y += 1; }
      if (rows.length > 36) break;
    }
    const now = new Date();
    const monthKeyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (trendPeriod === 'month') return rows.filter((r) => r.monthKey >= monthKeyOf(now));
    if (trendPeriod === 'quarter') {
      return rows.filter((r) => r.monthKey >= monthKeyOf(new Date(now.getFullYear(), now.getMonth() - 2, 1)));
    }
    return rows.slice(-12);
  }, [aggregation.monthlyTrend, version, sessionFpoId, trendPeriod]);

  // Warehouse occupancy and today's intake, derived from real stock rows.
  const warehouse = useMemo(() => {
    const rows = db.inventory.filter((i) => isOwnFpoListing(i.fpoId));
    const stored = rows.reduce((s, i) => s + i.available + i.reserved + i.sold, 0);
    const free = rows.reduce((s, i) => s + i.available, 0);
    // Capacity is not stored, so treat "stored + free" as the working ceiling:
    // occupancy is the share of stock that is not currently free to sell.
    const capacity = stored + free;
    const today = new Date().toISOString().slice(0, 10);
    const intake = db.produce
      .filter((p) => isOwnFpoListing(p.fpoId) && String(p.harvestDate ?? '').slice(0, 10) === today)
      .reduce((s, p) => s + p.quantity, 0);
    return {
      capacityPct: capacity > 0 ? Math.round((stored / capacity) * 100) : 0,
      intakeToday: (intake / 1000).toFixed(1),
    };
  }, [version]);
  const { capacityPct, intakeToday } = warehouse;

  const greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening';
  })();

  const todayLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'long', day: 'numeric', month: 'short', year: 'numeric',
  });

  const exportDashboard = () => {
    const rows = periodOrders.map((o) => ({
      order: o.orderNumber ?? o.id,
      buyer: resolveUserName(o.buyerId),
      status: o.status,
      amount: o.totalAmount,
      createdAt: o.createdAt ?? '',
    }));
    if (!rows.length) {
      toast.error('No orders in this period to export.');
      return;
    }
    const saved = downloadCsv(
      rows,
      [
        { header: 'Order', value: (r) => r.order },
        { header: 'Buyer', value: (r) => r.buyer },
        { header: 'Status', value: (r) => r.status },
        { header: 'Amount (INR)', value: (r) => r.amount },
        { header: 'Created', value: (r) => r.createdAt },
      ],
      `fpo-dashboard-${period}.csv`,
    );
    toast.success(`Exported ${saved} order row${saved === 1 ? '' : 's'}.`);
  };

  // Live mandi snapshot: newest price per crop, with the change measured
  // against that crop's previous quote. This used to be a hardcoded four-row
  // array, so the panel never moved no matter what the market did.
  const marketSnapshot = useMemo(() => {
    const byCrop = new Map<string, { price: number; date: string; prev?: number }>();
    for (const m of db.marketPrices) {
      if (!m.crop || !m.price) continue;
      const cur = byCrop.get(m.crop);
      const d = String(m.date ?? '');
      if (!cur) { byCrop.set(m.crop, { price: m.price, date: d }); continue; }
      if (d > cur.date) byCrop.set(m.crop, { price: m.price, date: d, prev: cur.price });
      else if (cur.prev === undefined && d < cur.date) cur.prev = m.price;
    }
    return [...byCrop.entries()].slice(0, 4).map(([crop, v]) => ({
      crop,
      price: v.price,
      change: v.prev ? ((v.price - v.prev) / v.prev) * 100 : 0,
      unit: 'q',
    }));
  }, [version]);

  return (
    <div ref={rootRef} className="[perspective:1000px]">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-6 gap-4">
        <div className="an-fade">
          <h1 className="font-display font-bold text-3xl text-foreground mb-1">{greeting}, {profile.name}</h1>
          <p className="text-foreground-secondary text-sm">Aggregate member produce, track batches and move stock efficiently.</p>
        </div>
        <div className="flex items-center gap-3 an-fade">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
            aria-label="Reporting period"
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-border rounded-lg text-sm font-medium text-foreground hover:bg-background-secondary transition-colors shadow-sm outline-none focus:border-brand-fresh"
          >
            {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
              <option key={p} value={p}>{PERIOD_LABEL[p]}</option>
            ))}
          </select>
          <button onClick={exportDashboard} className="flex items-center gap-2 px-4 py-2.5 bg-brand-deep text-white rounded-lg text-sm font-medium hover:bg-brand-primary transition-colors shadow-sm">
            <Upload className="w-4 h-4" /> Export <ArrowUpRight className="w-3 h-3 opacity-80" />
          </button>
        </div>
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 flex flex-col gap-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Weather */}
            <div className="an-fade bg-white rounded-2xl p-5 border border-border/40 shadow-card flex flex-col justify-between">
              <div className="flex justify-between items-start mb-5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-brand-deep text-white rounded-full text-xs font-medium">
                  <MapPin className="w-3 h-3" /> {profile.location}
                </span>
                <div className="flex gap-1.5 text-foreground-secondary text-xs font-semibold">
                  <span className="px-2 py-1 rounded-full bg-brand-deep text-white">C</span>
                  <span className="px-2 py-1 rounded-full bg-background-secondary">F</span>
                </div>
              </div>
              <div className="flex justify-between items-end">
                <div>
                  <h3 className="text-xl font-bold text-foreground">{todayLabel.split(',')[0]}</h3>
                  <p className="text-foreground-secondary text-sm mb-3">{todayLabel.split(', ').slice(1).join(', ')}</p>
                  <div className="flex items-baseline gap-1">
                    {weather ? (
                      <>
                        <span className="text-5xl font-bold text-foreground">{weather.temp}°</span>
                        <span className="text-2xl font-bold text-foreground">C</span>
                      </>
                    ) : noDistrict || weatherFailed ? (
                      <span className="text-5xl font-bold text-foreground-muted">—</span>
                    ) : (
                      <Loader2 className="w-8 h-8 animate-spin text-foreground-muted" />
                    )}
                  </div>
                  <p className="text-foreground-secondary text-xs mt-1">
                    {weather
                      ? `High: ${weather.high}°  Low: ${weather.low}°`
                      : noDistrict
                        ? 'Location not set for this FPO'
                        : weatherFailed
                          ? 'Weather unavailable right now'
                          : 'Fetching live reading…'}
                  </p>
                </div>
                <div className="text-center">
                  <div className="text-6xl mb-1 text-sky-400">
                    <WeatherGlyph icon={weather?.icon ?? 'cloud-sun'} className="w-14 h-14" />
                  </div>
                  <p className="font-semibold text-foreground">{weather?.condition ?? '—'}</p>
                  <p className="text-foreground-secondary text-xs">
                    {weather ? `Feels Like ${weather.feelsLike}° · ${weather.humidity}% RH` : 'Live weather'}
                  </p>
                </div>
              </div>
            </div>

            {/* Gauge / Aggregation Overview */}
            <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-foreground">Aggregation Overview</h3>
                <button
                  onClick={() => navigate('/fpo/aggregation')}
                  className="text-xs font-medium text-foreground-secondary bg-background-secondary px-2 py-1 rounded border border-border flex items-center gap-1 hover:border-brand-fresh"
                >
                  Details <ChevronRight className="w-3 h-3" />
                </button>
              </div>
              <div className="relative h-32 mb-3 overflow-hidden">
                {aggregation.cropBreakdown.slice(0, 3).map((s, i) => {
                  const rot = -90 + i * 45;
                  return (
                    <div key={s.crop} className="gauge-band" style={{ borderTopColor: s.color, borderRightColor: s.color, transform: `rotate(${rot}deg)` }} />
                  );
                })}
                <div className="absolute bottom-1 left-1/2 -translate-x-1/2 w-16 h-16 rounded-full bg-white shadow-card grid place-items-center text-center z-10 border border-border">
                  <div>
                    <div className="text-sm font-bold text-foreground leading-none">{aggregation.totalCollected} T</div>
                    <div className="text-[9px] text-foreground-secondary font-medium text-center px-1">Total Collected</div>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-medium text-foreground-secondary">
                {aggregation.cropBreakdown.slice(0, 3).map((s) => (
                  <span key={s.crop} className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: s.color }} /> {s.crop} {s.percentage}%
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Chart */}
          <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-foreground">Monthly Aggregation Trend</h3>
              <div className="flex gap-2">
                <select
                  value={trendMode}
                  onChange={(e) => setTrendMode(e.target.value as 'collected' | 'dispatched')}
                  aria-label="Trend metric"
                  className="text-xs font-medium text-foreground-secondary bg-background-secondary px-3 py-1.5 rounded-lg border border-border outline-none focus:border-brand-fresh"
                >
                  <option value="collected">Collected</option>
                  <option value="dispatched">Dispatched</option>
                </select>
                <select
                  value={trendPeriod}
                  onChange={(e) => setTrendPeriod(e.target.value as Period)}
                  aria-label="Trend period"
                  className="text-xs font-medium text-foreground-secondary bg-background-secondary px-3 py-1.5 rounded-lg border border-border outline-none focus:border-brand-fresh"
                >
                  {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
                    <option key={p} value={p}>{PERIOD_LABEL[p]}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="h-64 w-full">
              {trendData.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="fpoAnGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#9CCB45" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="#9CCB45" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis domain={[0, 'auto']} tickFormatter={(v: number) => `${v}T`} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, fontSize: 12 }}
                      formatter={(v: any) => [`${v} T`, trendMode === 'collected' ? 'Collected' : 'Dispatched']} />
                    <Area type="monotone" dataKey={trendMode} stroke="#3F6B3F" strokeWidth={2.5} fill="url(#fpoAnGrad)" strokeLinejoin="round" strokeLinecap="round" dot={{ r: 3 }} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full grid place-items-center text-center px-6">
                  <p className="text-sm text-foreground-secondary">
                    No collections or dispatches recorded in this period yet.<br />
                    Harvests from member farmers will appear here by month.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card flex justify-between items-center">
            <div>
              <h4 className="text-foreground-secondary text-sm font-medium mb-1 flex items-center gap-1">
                Member Farmers <CircleHelp className="w-3.5 h-3.5 opacity-70" />
              </h4>
              <p className="text-2xl font-bold text-foreground mb-1">{profile.memberCount}</p>
              <p className="text-xs font-medium text-emerald-600 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50">
                <TrendingUp className="w-3.5 h-3.5" /> +{newMembers}{' '}
                <span className="text-foreground-muted font-normal">joined in 30 days</span>
              </p>
            </div>
            <div className="w-12 h-12 rounded-full grid place-items-center text-xl shrink-0 bg-sky-100 text-sky-600"><Users className="w-5 h-5" /></div>
          </div>

          <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card flex justify-between items-center">
            <div>
              <h4 className="text-foreground-secondary text-sm font-medium mb-1 flex items-center gap-1">
                Procurement Value <CircleHelp className="w-3.5 h-3.5 opacity-70" />
              </h4>
              <p className="text-2xl font-bold text-foreground mb-1">
                ₹{(procurementValue.total / 100000).toFixed(2)}L
              </p>
              <p className="text-xs font-medium text-emerald-600 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50">
                <TrendingUp className="w-3.5 h-3.5" /> {procurementValue.deliveredCount} delivered{' '}
                <span className="text-foreground-muted font-normal">
                  of {procurementValue.count} orders
                </span>
              </p>
            </div>
            <div className="w-12 h-12 rounded-full grid place-items-center text-xl shrink-0 bg-purple-100 text-purple-600"><IndianRupee className="w-5 h-5" /></div>
          </div>

          {/* Animated highlight image card */}
          <div ref={imgCardRef} className="an-fade bg-white rounded-2xl overflow-hidden relative min-h-[320px] flex-1 border border-border/70 shadow-card" style={{ transformStyle: 'preserve-3d' }}>
            <img src={profile.image} alt="FPO Center" className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            <div className="absolute inset-x-3 bottom-3 bg-white/95 backdrop-blur rounded-xl p-4 shadow-lg">
              <div className="flex justify-between items-center mb-3">
                <button onClick={() => navigate('/fpo/inventory')} className="font-bold text-foreground flex items-center gap-2 hover:underline">
                  {profile.district} Collection Center <ChevronRight className="w-4 h-4 opacity-70" />
                </button>
                <button onClick={() => navigate('/fpo/aggregation')} className="text-xs font-medium text-brand-deep bg-background-secondary px-2.5 py-1 rounded-md hover:bg-brand-deep hover:text-white transition-colors">
                  More Details <ChevronRight className="w-3 h-3 inline ml-0.5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-background-secondary p-2 rounded-lg border border-border/40">
                  <p className="text-[10px] text-foreground-secondary mb-0.5">Capacity Used</p>
                  <p className="text-sm font-semibold text-foreground">{capacityPct}%</p>
                </div>
                <div className="bg-background-secondary p-2 rounded-lg border border-border/40">
                  <p className="text-[10px] text-foreground-secondary mb-0.5">Intake Today</p>
                  <p className="text-sm font-semibold text-foreground">{intakeToday} T</p>
                </div>
                <div className="bg-background-secondary p-2 rounded-lg border border-border/40">
                  <p className="text-[10px] text-foreground-secondary mb-0.5">Active Batches</p>
                  <p className="text-sm font-semibold text-foreground">{kpis.openBatches + kpis.traceBatches}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* KPIs Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
        <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-foreground-secondary">Active Batches</span>
            <div className="w-8 h-8 rounded-full bg-amber-100 grid place-items-center"><Layers className="w-4 h-4 text-amber-600" /></div>
          </div>
          <p className="text-2xl font-bold text-foreground">{kpis.openBatches}</p>
          <p className="text-xs text-emerald-600 font-medium mt-1">{kpis.traceBatches} traced batches</p>
        </div>
        <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-foreground-secondary">Dispatched</span>
            <div className="w-8 h-8 rounded-full bg-emerald-100 grid place-items-center"><Truck className="w-4 h-4 text-emerald-600" /></div>
          </div>
          <p className="text-2xl font-bold text-foreground">{kpis.dispatched}</p>
          <p className="text-xs text-emerald-600 font-medium mt-1">{kpis.delivered} delivered</p>
        </div>
        <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-foreground-secondary">Quality Score</span>
            <div className="w-8 h-8 rounded-full bg-violet-100 grid place-items-center"><ShieldCheck className="w-4 h-4 text-violet-600" /></div>
          </div>
          <p className="text-2xl font-bold text-foreground">{kpis.avgScore || '—'}</p>
          <p className="text-xs text-emerald-600 font-medium mt-1">Avg of {kpis.scanCount} scans</p>
        </div>
        <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-foreground-secondary">Pending Orders</span>
            <div className="w-8 h-8 rounded-full bg-orange-100 grid place-items-center"><ClipboardList className="w-4 h-4 text-orange-600" /></div>
          </div>
          <p className="text-2xl font-bold text-foreground">{kpis.pendingOrders}</p>
          <p className="text-xs text-amber-600 font-medium mt-1">Action required</p>
        </div>
      </div>

      {/* Quick Actions + Market Snapshot + AI Insight */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
        {/* Quick Actions */}
        <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <h3 className="font-bold text-foreground mb-3">Quick Actions</h3>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => navigate('/fpo/aggregation')} className="flex items-center gap-2.5 p-3 rounded-xl border border-border/60 hover:border-[#3F6B3F] hover:bg-[#EEF3E8] transition-colors">
              <div className="w-9 h-9 rounded-lg bg-[#EEF3E8] flex items-center justify-center text-[#3F6B3F]"><Plus className="w-4 h-4" /></div>
              <span className="text-sm font-medium text-[#18221C]">Add Collection</span>
            </button>
            <button onClick={() => navigate('/fpo/marketplace')} className="flex items-center gap-2.5 p-3 rounded-xl border border-border/60 hover:border-[#3F6B3F] hover:bg-[#EEF3E8] transition-colors">
              <div className="w-9 h-9 rounded-lg bg-[#EEF3E8] flex items-center justify-center text-[#3F6B3F]"><ShoppingCart className="w-4 h-4" /></div>
              <span className="text-sm font-medium text-[#18221C]">Create Listing</span>
            </button>
            <button onClick={() => navigate('/fpo/orders')} className="flex items-center gap-2.5 p-3 rounded-xl border border-border/60 hover:border-[#3F6B3F] hover:bg-[#EEF3E8] transition-colors">
              <div className="w-9 h-9 rounded-lg bg-[#EEF3E8] flex items-center justify-center text-[#3F6B3F]"><ClipboardList className="w-4 h-4" /></div>
              <span className="text-sm font-medium text-[#18221C]">View Orders</span>
            </button>
            <button onClick={() => navigate('/fpo/buyers')} className="flex items-center gap-2.5 p-3 rounded-xl border border-border/60 hover:border-[#3F6B3F] hover:bg-[#EEF3E8] transition-colors">
              <div className="w-9 h-9 rounded-lg bg-[#EEF3E8] flex items-center justify-center text-[#3F6B3F]"><Users className="w-4 h-4" /></div>
              <span className="text-sm font-medium text-[#18221C]">Contact Buyer</span>
            </button>
          </div>
        </div>

        {/* Market Snapshot */}
        <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <h3 className="font-bold text-foreground mb-3">Market Snapshot</h3>
          <div className="space-y-2.5">
            {marketSnapshot.map((m) => (
              <div key={m.crop} className="flex items-center justify-between p-2.5 rounded-lg bg-[#F5F6EF]">
                <span className="text-sm font-medium text-[#18221C]">{m.crop}</span>
                <div className="text-right">
                  <span className="text-sm font-mono font-medium text-[#18221C]">₹{m.price.toLocaleString()}/{m.unit}</span>
                  <span className={`ml-2 text-xs font-medium ${m.change >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                    {m.change >= 0 ? '+' : ''}{m.change}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* AI Insight */}
        <div className="an-fade bg-gradient-to-br from-violet-50 to-white rounded-2xl p-5 border border-violet-200 shadow-card">
          <div className="flex items-center gap-2 mb-3">
            <Brain className="w-4 h-4 text-violet-600" />
            <h3 className="font-bold text-foreground">AI Insight</h3>
          </div>
          <p className="text-sm text-[#18221C] mb-3">{insights[0]?.message ?? 'No AI insight available right now.'}</p>
          <button onClick={() => navigate('/fpo/ai-insights')} className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100">
            {insights[0]?.action ?? 'Review lot'}
          </button>
        </div>
      </div>

      {/* Recent Orders + Top Farmers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {/* Recent Buyer Orders */}
        <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-foreground">Recent Buyer Orders</h3>
            <button onClick={() => navigate('/fpo/orders')} className="text-xs text-[#3F6B3F] font-medium hover:underline">View All</button>
          </div>
          <div className="space-y-2">
            {recentOrders.map((o) => (
              <div key={o.id} className="flex items-center justify-between p-2.5 rounded-lg bg-[#F5F6EF]">
                <div>
                  <span className="text-sm font-medium text-[#18221C]">{o.id}</span>
                  <span className="text-xs text-[#687268] ml-2">{o.buyer}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-mono text-[#18221C]">₹{(o.amount / 1000).toFixed(1)}K</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                    o.status === 'Confirmed' ? ST.confirmed :
                    o.status === 'Processing' ? ST.progress :
                    o.status === 'Ready' ? ST.shipped :
                    o.status === 'In Transit' ? ST.shipped :
                    o.status === 'Delivered' ? ST.done : ST.pending
                  }`}>{o.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Top Contributing Farmers */}
        <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <h3 className="font-bold text-foreground mb-3">Top Contributing Farmers</h3>
          <div className="space-y-3">
            {topFarmers.map((f, i) => (
              <div key={f.id} className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-[#EEF3E8] grid place-items-center text-xs font-bold text-[#3F6B3F]">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-[#18221C] truncate">{f.name}</span>
                    <span className="text-xs font-mono text-[#3F6B3F]">{(f.totalQuantity / 1000).toFixed(1)}T</span>
                  </div>
                  <div className="h-1.5 bg-[#EEF3E8] rounded-full overflow-hidden mt-1">
                    <div className="h-full bg-[#3F6B3F] rounded-full" style={{ width: `${(f.totalQuantity / topFarmers[0].totalQuantity) * 100}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Crop-wise Contribution + Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
        {/* Crop-wise Contribution */}
        <div className="an-fade bg-white rounded-2xl p-6 shadow-card border border-border/70">
          <h3 className="font-display font-bold text-lg text-foreground mb-5">Crop-wise Contribution</h3>
          <ul className="space-y-3">
            {aggregation.cropBreakdown.map((item) => (
              <li key={item.crop} className="flex items-center justify-between p-3 rounded-xl border border-transparent hover:bg-background-secondary transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full grid place-items-center shrink-0" style={{ background: `${item.color}20` }}>
                    {item.crop === 'Wheat' ? <Wheat className="w-5 h-5" style={{ color: item.color }} /> :
                     item.crop === 'Tomato' || item.crop === 'Pomegranate' ? <Apple className="w-5 h-5" style={{ color: item.color }} /> :
                     <Leaf className="w-5 h-5" style={{ color: item.color }} />}
                  </div>
                  <span className="font-semibold text-foreground text-sm truncate">{item.crop}</span>
                </div>
                <span className="text-sm font-medium text-foreground-secondary shrink-0 ml-2">{item.quantity} T</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Activity Feed */}
        <div className="an-fade lg:col-span-2 bg-white rounded-2xl p-5 border border-border/70 shadow-card">
          <h3 className="font-bold text-foreground mb-3 flex items-center gap-2"><Activity className="w-4 h-4 text-[#3F6B3F]" /> Recent Activity</h3>
          <div className="space-y-2">
            {notifications.slice(0, 5).map((n) => (
              <div key={n.id} onClick={() => { if (n.linkTo) navigate(n.linkTo); }} className={`flex items-start gap-3 p-2.5 rounded-lg hover:bg-[#F5F6EF]${n.linkTo ? ' cursor-pointer' : ''}`}>
                <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                  n.type === 'order' ? 'bg-blue-100 text-blue-600' :
                  n.type === 'payment' ? 'bg-emerald-100 text-emerald-600' :
                  n.type === 'quality' ? 'bg-violet-100 text-violet-600' :
                  n.type === 'alert' ? 'bg-amber-100 text-amber-600' :
                  'bg-gray-100 text-gray-600'
                }`}>
                  {n.type === 'order' ? <ShoppingCart className="w-3.5 h-3.5" /> :
                   n.type === 'payment' ? <IndianRupee className="w-3.5 h-3.5" /> :
                   n.type === 'quality' ? <ShieldCheck className="w-3.5 h-3.5" /> :
                   n.type === 'alert' ? <Package className="w-3.5 h-3.5" /> :
                   <BarChart3 className="w-3.5 h-3.5" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-[#18221C]">{n.message}</p>
                </div>
                <span className="text-[10px] text-[#8A938A] whitespace-nowrap">{n.time}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default FpoDashboard;
