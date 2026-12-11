import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import {
  ShoppingBag, Package, Truck, IndianRupee, TrendingUp, TrendingDown,
  Users, Bell, ArrowUpRight, Sparkles, Activity, ShieldCheck,
  ClipboardList, Star, X, Wallet, Clock, CheckCircle2, Sprout,
} from 'lucide-react';
import { useBuyerData, statusMeta } from './buyerLive';

/* ============================ motion variants ============================ */

const EASE = [0.16, 1, 0.3, 1] as [number, number, number, number];

const container: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.06, delayChildren: 0.03 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
};

/** Card that lifts subtly on hover — used for every interactive surface. */
const lift = {
  rest: { y: 0, boxShadow: '0 4px 24px rgba(37, 56, 45, 0.05)' },
  hover: { y: -4, boxShadow: '0 24px 48px -12px rgba(37, 56, 45, 0.16)' },
};

/* ============================== formatting =============================== */

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

const inrShort = (n: number) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)}Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(2)}L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(1)}K`;
  return `₹${Math.round(n)}`;
};

const qty = (kg: number) => (kg >= 1000 ? `${(kg / 1000).toFixed(1)} T` : `${kg} kg`);

/* ============================== count-up hook ============================ */

function useCountUp(target: number, duration = 900) {
  const [value, setValue] = useState(0);
  const frame = useRef(0);

  useEffect(() => {
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3); // easeOutCubic
      setValue(target * eased);
      if (p < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [target, duration]);

  return value;
}

const Counter: React.FC<{ value: number; decimals?: number }> = ({ value, decimals = 0 }) => {
  const v = useCountUp(value);
  return <>{v.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</>;
};

/* ================================ shared UI ============================== */

const Section: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: { label: string; to?: string; onClick?: () => void };
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, icon, action, children, className = '' }) => {
  const navigate = useNavigate();
  return (
    <motion.div
      variants={item}
      initial="rest"
      whileHover="hover"
      animate="rest"
      className={`flex flex-col rounded-2xl border border-border bg-white p-5 shadow-card ${className}`}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-display text-[15px] font-bold text-foreground">
            {icon}
            <span className="truncate">{title}</span>
          </h3>
          {subtitle && <p className="mt-0.5 text-xs text-foreground-secondary">{subtitle}</p>}
        </div>
        {action && (
          <button
            onClick={() => (action.to ? navigate(action.to) : action.onClick?.())}
            className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-brand-primary transition-colors hover:bg-brand-subtle"
          >
            {action.label}
          </button>
        )}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </motion.div>
  );
};

const Empty: React.FC<{ text: string }> = ({ text }) => (
  <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-2 rounded-xl bg-background px-4 py-6 text-center">
    <Sprout className="h-5 w-5 text-foreground-muted" />
    <p className="text-xs text-foreground-secondary">{text}</p>
  </div>
);

const StatusChip: React.FC<{ status: string }> = ({ status }) => {
  const m = statusMeta(status);
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${m.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
      {m.label}
    </span>
  );
};

/* ============================== KPI card ================================= */

const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  hint: string;
  icon: React.ReactNode;
  tone: string;
  trend?: { value: string; up: boolean };
}> = ({ label, value, hint, icon, tone, trend }) => (
  <motion.div
    variants={item}
    initial="rest"
    whileHover="hover"
    animate="rest"
    className="group relative overflow-hidden rounded-2xl border border-border bg-white p-5"
  >
    {/* top accent bar animates in on hover */}
    <motion.span
      variants={{ rest: { scaleX: 0 }, hover: { scaleX: 1 } }}
      transition={{ duration: 0.45, ease: EASE }}
      className={`absolute inset-x-0 top-0 h-1 origin-left ${tone}`}
    />
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-foreground-secondary">{label}</p>
        <p className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-foreground">{value}</p>
        {trend && (
          <p className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold ${trend.up ? 'text-emerald-600' : 'text-rose-600'}`}>
            {trend.up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {trend.value}
          </p>
        )}
        <p className="mt-0.5 text-[11px] text-foreground-muted">{hint}</p>
      </div>
      <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tone} bg-opacity-10`}>{icon}</div>
    </div>
  </motion.div>
);

/* ============================== main component =========================== */

const BuyerDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [showNotifications, setShowNotifications] = useState(false);
  const data = useBuyerData();
  const { stats, trend, spendByCrop, orders, pipeline, suppliers, market, notifications, activity, trace } = data;

  const unread = notifications.filter((n) => !n.read).length;
  const hasTrend = trend.some((t) => t.amount > 0);

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-6">
      {/* ============================== header ============================== */}
      <motion.div variants={item} className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {greeting}, {data.buyerName}
          </h1>
          <p className="mt-1 text-sm text-foreground-secondary">
            Your sourcing, supplier and spend intelligence at a glance.
          </p>
          <div className="mt-2.5 flex items-center gap-1.5">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span className="text-xs font-medium text-foreground-secondary">Supply chain active</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* quick actions */}
          {[
            { label: 'Browse', icon: <ShoppingBag className="h-4 w-4" />, to: '/buyer/marketplace' },
            { label: 'Track', icon: <Truck className="h-4 w-4" />, to: '/buyer/orders' },
            { label: 'Insights', icon: <Sparkles className="h-4 w-4" />, to: '/buyer/ai-insights' },
          ].map((a) => (
            <motion.button
              key={a.label}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => navigate(a.to)}
              className="flex items-center gap-2 rounded-xl border border-border bg-white px-3.5 py-2.5 text-sm font-medium text-foreground shadow-card transition-colors hover:border-brand-primary/40 hover:text-brand-deep"
            >
              {a.icon}
              <span className="hidden sm:inline">{a.label}</span>
            </motion.button>
          ))}

          {/* notifications */}
          <div className="relative">
            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setShowNotifications((v) => !v)}
              className="relative grid h-10 w-10 place-items-center rounded-xl border border-border bg-white text-foreground-secondary shadow-card transition-colors hover:text-brand-deep"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-brand-fresh text-[9px] font-bold text-brand-deep">
                  {unread}
                </span>
              )}
            </motion.button>

            <AnimatePresence>
              {showNotifications && (
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.97 }}
                  transition={{ duration: 0.2, ease: EASE }}
                  className="absolute right-0 top-12 z-50 w-80 overflow-hidden rounded-2xl border border-border bg-white shadow-float"
                >
                  <div className="flex items-center justify-between border-b border-border bg-background px-4 py-3">
                    <span className="text-xs font-bold text-foreground">Notifications ({unread})</span>
                    <button onClick={() => setShowNotifications(false)} className="text-foreground-secondary hover:text-foreground">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="max-h-72 divide-y divide-border/50 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-foreground-secondary">You're all caught up.</p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div key={n.id} className={`px-4 py-3 text-xs transition-colors hover:bg-brand-subtle ${!n.read ? 'bg-brand-fresh/5' : ''}`}>
                          <div className="flex items-start justify-between gap-2">
                            <p className="leading-relaxed text-foreground">{n.message}</p>
                            {!n.read && <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-fresh" />}
                          </div>
                          <span className="mt-1 block text-[10px] text-foreground-muted">{n.createdAt}</span>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* ============================== KPIs ================================ */}
      <motion.div variants={item} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard
          label="Active Orders"
          value={<Counter value={stats.activeOrders} />}
          hint={`${stats.pendingOrders} awaiting confirmation`}
          icon={<Package className="h-5 w-5 text-blue-600" />}
          tone="bg-blue-500"
          trend={{ value: `${stats.inTransitOrders} in transit`, up: true }}
        />
        <KpiCard
          label="Total Spend"
          value={inrShort(stats.totalSpend)}
          hint={`${inrShort(stats.paidAmount)} settled`}
          icon={<IndianRupee className="h-5 w-5 text-emerald-600" />}
          tone="bg-emerald-500"
          trend={{ value: `${inrShort(stats.pendingAmount)} pending`, up: false }}
        />
        <KpiCard
          label="Trusted Suppliers"
          value={<Counter value={stats.supplierCount} />}
          hint="Farmers & FPOs you trade with"
          icon={<Users className="h-5 w-5 text-amber-600" />}
          tone="bg-amber-500"
        />
        <KpiCard
          label="Live Listings"
          value={<Counter value={stats.liveListings} />}
          hint="Available on the marketplace"
          icon={<ShoppingBag className="h-5 w-5 text-violet-600" />}
          tone="bg-violet-500"
          trend={{ value: 'Marketplace open', up: true }}
        />
      </motion.div>

      {/* ==================== trend + spend by crop ========================= */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Section
          title="Procurement Trend"
          subtitle="Spend across the last 6 months"
          icon={<TrendingUp className="h-4 w-4 text-brand-primary" />}
          className="lg:col-span-2"
        >
          {hasTrend ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="buyerSpendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3F6B3F" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#3F6B3F" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="month" stroke="#8A938A" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#8A938A" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => inrShort(Number(v))} />
                  <Tooltip
                    contentStyle={{ background: '#fff', border: '1px solid rgba(30,50,30,0.12)', borderRadius: 12, fontSize: 12 }}
                    formatter={(v: any) => [inr(Number(v)), 'Spend']}
                  />
                  <Area
                    type="monotone"
                    dataKey="amount"
                    stroke="#3F6B3F"
                    strokeWidth={2.5}
                    fill="url(#buyerSpendGrad)"
                    strokeLinecap="round"
                    animationDuration={1100}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty text="No spend recorded yet — place your first order." />
          )}
        </Section>

        <Section title="Spend by Crop" subtitle="Where your budget goes" icon={<Sprout className="h-4 w-4 text-brand-primary" />}>
          {spendByCrop.length === 0 ? (
            <Empty text="No crop spend recorded yet." />
          ) : (
            <ul className="space-y-3">
              {spendByCrop.map((c, i) => (
                <li key={c.crop}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-foreground">{c.crop}</span>
                    <span className="shrink-0 font-mono text-[11px] text-foreground-secondary">{inrShort(c.amount)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-background-secondary">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(c.share * 100, 4)}%` }}
                      transition={{ duration: 0.9, delay: 0.15 + i * 0.09, ease: EASE }}
                      className="h-full rounded-full bg-gradient-to-r from-brand-primary to-brand-fresh"
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-foreground-muted">{qty(c.qty)} procured</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {/* ====================== pipeline + suppliers ======================== */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Section
          title="Procurement Pipeline"
          subtitle="Orders currently in flight"
          icon={<ClipboardList className="h-4 w-4 text-brand-primary" />}
          action={{ label: 'View all', to: '/buyer/orders' }}
          className="lg:col-span-2"
        >
          {pipeline.length === 0 ? (
            <Empty text="No active orders — your pipeline is clear." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-border text-[10px] uppercase tracking-wider text-foreground-secondary">
                    <th className="pb-2.5 pr-3 font-medium">Order</th>
                    <th className="pb-2.5 pr-3 font-medium">Supplier</th>
                    <th className="pb-2.5 pr-3 font-medium">Qty</th>
                    <th className="pb-2.5 pr-3 font-medium">ETA</th>
                    <th className="pb-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {pipeline.map((o, i) => (
                    <motion.tr
                      key={o.id}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.4, delay: i * 0.05, ease: EASE }}
                      className="transition-colors hover:bg-background"
                    >
                      <td className="py-3 pr-3">
                        <p className="font-mono text-xs font-semibold text-foreground">{o.orderNumber || o.id}</p>
                        <p className="text-[11px] text-foreground-secondary">{o.crop}</p>
                      </td>
                      <td className="py-3 pr-3">
                        <p className="text-xs text-foreground">{o.sellerName}</p>
                        <p className="text-[11px] text-foreground-secondary">{o.sellerType === 'FPO' ? 'FPO' : 'Farmer'}</p>
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs text-foreground">{qty(o.quantity)}</td>
                      <td className="py-3 pr-3 text-xs text-foreground-secondary">{o.eta || '—'}</td>
                      <td className="py-3">
                        <StatusChip status={o.status} />
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section
          title="Top Suppliers"
          subtitle="Ranked by order volume"
          icon={<Users className="h-4 w-4 text-brand-primary" />}
          action={{ label: 'View all', to: '/buyer/suppliers' }}
        >
          {suppliers.length === 0 ? (
            <Empty text="No suppliers yet — start sourcing." />
          ) : (
            <ul className="space-y-2">
              {suppliers.map((s, i) => (
                <motion.li
                  key={s.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: i * 0.06, ease: EASE }}
                  className="flex items-center gap-3 rounded-xl bg-background px-3 py-2.5 transition-colors hover:bg-brand-subtle"
                >
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-subtle text-xs font-bold text-brand-deep">
                    {s.initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-foreground">{s.name}</p>
                    <p className="truncate text-[11px] text-foreground-secondary">{s.location}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-[11px] text-foreground">{s.orders} orders</p>
                    <p className="flex items-center justify-end gap-1 text-[10px] text-foreground-muted">
                      <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                      Grade {s.grade}
                    </p>
                  </div>
                </motion.li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {/* ==================== recent orders + market ======================== */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section
          title="Recent Orders"
          subtitle="Latest activity across your account"
          icon={<Package className="h-4 w-4 text-brand-primary" />}
          action={{ label: 'View all', to: '/buyer/orders' }}
        >
          {orders.length === 0 ? (
            <Empty text="No orders yet." />
          ) : (
            <ul className="space-y-2">
              {orders.slice(0, 5).map((o, i) => (
                <motion.li
                  key={o.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: i * 0.05, ease: EASE }}
                  className="flex items-center justify-between gap-3 rounded-xl bg-background px-3 py-2.5 transition-colors hover:bg-brand-subtle"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold text-foreground">{o.orderNumber || o.id}</p>
                    <p className="truncate text-[11px] text-foreground-secondary">
                      {o.crop} · {qty(o.quantity)} · {o.sellerName}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="font-mono text-xs font-medium text-foreground">{inrShort(o.totalAmount)}</span>
                    <StatusChip status={o.status} />
                  </div>
                </motion.li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          title="Market Snapshot"
          subtitle="Latest mandi rates"
          icon={<TrendingUp className="h-4 w-4 text-brand-primary" />}
          action={{ label: 'Live mandi', to: '/buyer/marketplace' }}
        >
          {market.length === 0 ? (
            <Empty text="No mandi prices available." />
          ) : (
            <ul className="space-y-2">
              {market.slice(0, 5).map((m, i) => (
                <motion.li
                  key={m.crop}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: i * 0.05, ease: EASE }}
                  className="flex items-center justify-between rounded-xl bg-background px-3 py-2.5"
                >
                  <span className="text-xs font-semibold text-foreground">{m.crop}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-medium text-foreground">
                      {inr(m.price)}/{m.unit}
                    </span>
                    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${m.change >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {m.change >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {m.change >= 0 ? '+' : ''}
                      {m.change}%
                    </span>
                  </div>
                </motion.li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {/* ==================== traceability + activity ======================= */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Section
          title="Traceability"
          subtitle="Batches linked to your orders"
          icon={<ShieldCheck className="h-4 w-4 text-brand-primary" />}
          action={{ label: 'Track', to: '/buyer/traceability' }}
        >
          {trace.length === 0 ? (
            <Empty text="No traceable batches yet." />
          ) : (
            <ul className="space-y-2">
              {trace.map((t, i) => (
                <motion.li
                  key={t.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.4, delay: i * 0.06, ease: EASE }}
                  className="flex items-center justify-between gap-3 rounded-xl bg-background px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[11px] font-semibold text-foreground">{t.batchCode}</p>
                    <p className="text-[11px] text-foreground-secondary">{t.crop}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-brand-subtle px-2 py-0.5 text-[10px] font-semibold text-brand-deep">
                    {t.events} events
                  </span>
                </motion.li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          title="Recent Activity"
          subtitle="Live feed from your supply chain"
          icon={<Activity className="h-4 w-4 text-brand-primary" />}
          className="lg:col-span-2"
        >
          {activity.length === 0 ? (
            <Empty text="No activity yet." />
          ) : (
            <ul className="relative space-y-1">
              {activity.map((a, i) => {
                const tone =
                  a.type === 'payment' ? 'bg-amber-50 text-amber-600'
                    : a.type === 'order' ? 'bg-blue-50 text-blue-600'
                      : a.type === 'quality' ? 'bg-emerald-50 text-emerald-600'
                        : a.type === 'offer' ? 'bg-violet-50 text-violet-600'
                          : 'bg-background-secondary text-foreground-secondary';
                const Icon =
                  a.type === 'payment' ? Wallet
                    : a.type === 'order' ? Truck
                      : a.type === 'quality' ? CheckCircle2
                        : a.type === 'offer' ? ClipboardList
                          : Activity;
                return (
                  <motion.li
                    key={a.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: i * 0.05, ease: EASE }}
                    className="flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-background"
                  >
                    <div className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${tone}`}>
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-foreground">
                        <strong className="font-semibold">{a.action}</strong> — <span className="text-foreground-secondary">{a.detail}</span>
                      </p>
                    </div>
                    <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] text-foreground-muted">
                      <Clock className="h-2.5 w-2.5" />
                      {a.time}
                    </span>
                  </motion.li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>

      {/* ============================ escrow strip =========================== */}
      <motion.div
        variants={item}
        initial="rest"
        whileHover="hover"
        animate="rest"
        className="flex flex-col gap-4 rounded-2xl border border-border bg-gradient-to-br from-brand-deep to-background-darkForest p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10">
            <ShieldCheck className="h-5 w-5 text-brand-fresh" />
          </div>
          <div>
            <p className="font-display text-sm font-bold text-white">Escrow-protected payments</p>
            <p className="mt-0.5 text-xs text-white/60">
              {inr(stats.pendingAmount)} held in escrow · {inr(stats.paidAmount)} released to sellers
            </p>
          </div>
        </div>
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => navigate('/buyer/payments')}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-fresh px-4 py-2.5 text-sm font-semibold text-brand-deep transition-colors hover:bg-lime-400"
        >
          Manage payments
          <ArrowUpRight className="h-3.5 w-3.5" />
        </motion.button>
      </motion.div>
    </motion.div>
  );
};

export default BuyerDashboard;
