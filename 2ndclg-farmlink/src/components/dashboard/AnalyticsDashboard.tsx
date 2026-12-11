import React, { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import {
  MapPin, CloudSun, ChevronRight, Calendar, ArrowUpRight, Upload,
  TrendingUp, CircleHelp, Plus, Brain, Droplets, IndianRupee, AlertCircle,
  Activity, ShieldCheck, ShoppingCart, BarChart3, CheckCircle,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from 'recharts';

export interface MarketSnapshot {
  crop: string;
  price: number;
  change: number;
  unit: string;
}

export interface AIInsight {
  message: string;
  type: 'info' | 'warning' | 'success';
  action?: string;
}

export interface QuickAction {
  label: string;
  icon: React.ReactNode;
  href: string;
}

export interface RecentOrder {
  id: string;
  buyer: string;
  amount: string;
  status: string;
  statusCls: string;
}

export interface CropHealth {
  crop: string;
  status: 'Healthy' | 'Attention' | 'Critical';
  progress: number;
}

export interface WeatherForecast {
  day: string;
  date: string;
  icon: string;
  high: number;
  low: number;
  condition: string;
}

export interface IrrigationTask {
  plot: string;
  crop: string;
  time: string;
  duration: string;
  status: 'Pending' | 'In Progress' | 'Done';
}

export interface PestAlert {
  crop: string;
  issue: string;
  severity: 'Low' | 'Medium' | 'High';
  action: string;
}

export interface FinancialSummary {
  revenue: number;
  expenses: number;
  profit: number;
  pendingPayments: number;
}

export interface ActivityItem {
  id: string;
  action: string;
  detail: string;
  time: string;
  type: 'order' | 'listing' | 'quality' | 'payment' | 'task' | 'system';
}

export interface AnalyticsKPI {
  label: string;
  value: string;
  delta?: string;
  up?: boolean;
  icon?: React.ReactNode;
  iconBg?: string;
  iconText?: string;
}

export interface AnalyticsHighlight {
  src: string;
  name: string;
  stats: { label: string; value: string }[];
}

export interface AnalyticsTableRow {
  id: string;
  assignee: string;
  due: string;
  badge: string;
  statusCls: string;
}

export interface AnalyticsConfig {
  role: 'farmer' | 'fpo' | 'buyer';
  greeting: string;
  subtitle: string;
  location: string;
  weather: {
    day: string; date: string; temp: string; unit: string; high: string; low: string;
    feels: string; cond: string; icon: React.ReactNode; iconCls: string;
  };
  gauge: {
    title: string; total: string; totalLabel: string; segments: { label: string; value: string; color: string }[];
  };
  chartTitle: string;
  chartSeries: { name: string; value: number }[];
  chartAggregate: string;
  chartUnit: string;
  kpis: AnalyticsKPI[];
  highlight: AnalyticsHighlight;
  tableTitle: string;
  tableColumns: string[];
  tableRows: AnalyticsTableRow[];
  summaryTitle: string;
  summaryItems: {
    icon: React.ReactNode; label: string; value: string; iconBg: string; iconText: string;
  }[];
  quickActions?: QuickAction[];
  marketSnapshot?: MarketSnapshot[];
  aiInsight?: AIInsight;
  recentOrders?: RecentOrder[];
  cropHealth?: CropHealth[];
  weatherForecast?: WeatherForecast[];
  irrigationSchedule?: IrrigationTask[];
  pestAlerts?: PestAlert[];
  financialSummary?: FinancialSummary;
  activityFeed?: ActivityItem[];
}

const AnalyticsDashboard: React.FC<{ config: AnalyticsConfig }> = ({ config }) => {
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

  return (
    <div ref={rootRef} className="[perspective:1000px]">
{/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-6 gap-4">
        <div className="an-fade">
          <h1 className="font-display font-bold text-3xl text-foreground mb-1">{config.greeting}</h1>
          <p className="text-foreground-secondary text-sm">{config.subtitle}</p>
        </div>
        <div className="flex items-center gap-3 an-fade">
          <button className="flex items-center gap-2 px-4 py-2.5 bg-white border border-border rounded-lg text-sm font-medium text-foreground hover:bg-background-secondary transition-colors shadow-sm">
            <Calendar className="w-4 h-4 text-foreground-muted" /> This Month <ChevronRight className="w-3.5 h-3.5 rotate-90" />
          </button>
          <button className="flex items-center gap-2 px-4 py-2.5 bg-brand-deep text-white rounded-lg text-sm font-medium hover:bg-brand-primary transition-colors shadow-sm">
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
                  <MapPin className="w-3 h-3" /> {config.location}
                </span>
                <div className="flex gap-1.5 text-foreground-secondary text-xs font-semibold">
                  <span className="px-2 py-1 rounded-full bg-brand-deep text-white">C</span>
                  <span className="px-2 py-1 rounded-full bg-background-secondary">F</span>
                </div>
              </div>
              <div className="flex justify-between items-end">
                <div>
                  <h3 className="text-xl font-bold text-foreground">{config.weather.day}</h3>
                  <p className="text-foreground-secondary text-sm mb-3">{config.weather.date}</p>
                  <div className="flex items-baseline gap-1">
                    <span className="text-5xl font-bold text-foreground">{config.weather.temp}</span>
                    <span className="text-2xl font-bold text-foreground">{config.weather.unit}</span>
                  </div>
                  <p className="text-foreground-secondary text-xs mt-1">High:{config.weather.high} Low:{config.weather.low}</p>
                </div>
                <div className="text-center">
                  <div className={`text-6xl mb-1 ${config.weather.iconCls}`}>{config.weather.icon}</div>
                  <p className="font-semibold text-foreground">{config.weather.cond}</p>
                  <p className="text-foreground-secondary text-xs">Feels Like {config.weather.feels}</p>
                </div>
              </div>
            </div>

            {/* Gauge / Overview */}
            <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-foreground">{config.gauge.title}</h3>
                <button className="text-xs font-medium text-foreground-secondary bg-background-secondary px-2 py-1 rounded border border-border flex items-center gap-1">
                  Yearly <ChevronRight className="w-3 h-3 rotate-90" />
                </button>
              </div>
              <div className="relative h-32 mb-3 overflow-hidden">
                {config.gauge.segments.map((s, i) => {
                  const rot = -90 + i * 45;
                  return (
                    <div key={s.label} className="gauge-band" style={{ borderTopColor: s.color, borderRightColor: s.color, transform: `rotate(${rot}deg)` }} />
                  );
                })}
                <div className="absolute bottom-1 left-1/2 -translate-x-1/2 w-16 h-16 rounded-full bg-white shadow-card grid place-items-center text-center z-10 border border-border">
                  <div>
                    <div className="text-sm font-bold text-foreground leading-none">{config.gauge.total}</div>
                    <div className="text-[9px] text-foreground-secondary font-medium text-center px-1">{config.gauge.totalLabel}</div>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-medium text-foreground-secondary">
                {config.gauge.segments.map((s) => (
                  <span key={s.label} className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: s.color }} /> {s.label} {s.value}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Chart */}
          <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-foreground">{config.chartTitle}</h3>
              <div className="flex gap-2">
                <button className="text-xs font-medium text-foreground-secondary bg-background-secondary px-3 py-1.5 rounded-lg border border-border flex items-center gap-2">
                  {config.chartAggregate} <ChevronRight className="w-3 h-3 opacity-70 rotate-90" />
                </button>
                <button className="text-xs font-medium text-foreground-secondary bg-background-secondary px-3 py-1.5 rounded-lg border border-border flex items-center gap-2">
                  2026 <ChevronRight className="w-3 h-3 opacity-70 rotate-90" />
                </button>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={config.chartSeries} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="anGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#9CCB45" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#9CCB45" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, fontSize: 12 }}
                    formatter={(v: any) => [`${v}${config.chartUnit}`, config.chartAggregate]} />
                  <Area type="monotone" dataKey="value" stroke="#3F6B3F" strokeWidth={2.5} fill="url(#anGrad)" strokeLinejoin="round" strokeLinecap="round" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          {config.kpis.slice(0, 2).map((k, i) => (
            <div key={k.label} className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card flex justify-between items-center">
              <div>
                <h4 className="text-foreground-secondary text-sm font-medium mb-1 flex items-center gap-1">
                  {k.label} <CircleHelp className="w-3.5 h-3.5 opacity-70" />
                </h4>
                <p className="text-2xl font-bold text-foreground mb-1">{k.value}</p>
                {k.delta && (
                  <p className={`text-xs font-medium ${k.up ? 'text-emerald-600' : 'text-rose-600'} inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50`}>
                    <TrendingUp className="w-3.5 h-3.5" /> {k.delta} <span className="text-foreground-muted font-normal">from last month</span>
                  </p>
                )}
              </div>
              <div className={`w-12 h-12 rounded-full grid place-items-center text-xl shrink-0 ${k.iconBg}`}>{k.icon}</div>
            </div>
          ))}

          {/* Animated highlight image card */}
          <div ref={imgCardRef} className="an-fade bg-white rounded-2xl overflow-hidden relative min-h-[320px] flex-1 border border-border/70 shadow-card" style={{ transformStyle: 'preserve-3d' }}>
            <img src={config.highlight.src} alt={config.highlight.name} className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            <div className="absolute inset-x-3 bottom-3 bg-white/95 backdrop-blur rounded-xl p-4 shadow-lg">
              <div className="flex justify-between items-center mb-3">
                <button className="font-bold text-foreground flex items-center gap-2 hover:underline">
                  {config.highlight.name} <ChevronRight className="w-4 h-4 opacity-70" />
                </button>
                <button className="text-xs font-medium text-brand-deep bg-background-secondary px-2.5 py-1 rounded-md hover:bg-brand-deep hover:text-white transition-colors">
                  More Details <ChevronRight className="w-3 h-3 inline ml-0.5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {config.highlight.stats.map((s) => (
                  <div key={s.label} className="bg-background-secondary p-2 rounded-lg border border-border/40">
                    <p className="text-[10px] text-foreground-secondary mb-0.5">{s.label}</p>
                    <p className="text-sm font-semibold text-foreground">{s.value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions + Market Snapshot + AI Insight */}
      {(config.quickActions?.length || config.marketSnapshot?.length || config.aiInsight) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          {/* Quick Actions */}
          {config.quickActions && config.quickActions.length > 0 && (
            <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
              <h3 className="font-bold text-foreground mb-3">Quick Actions</h3>
              <div className="grid grid-cols-2 gap-2">
                {config.quickActions.map((action) => (
                  <a key={action.label} href={action.href}
                    className="flex items-center gap-2.5 p-3 rounded-xl border border-border/60 hover:border-[#3F6B3F] hover:bg-[#EEF3E8] transition-colors">
                    <div className="w-9 h-9 rounded-lg bg-[#EEF3E8] flex items-center justify-center text-[#3F6B3F]">{action.icon}</div>
                    <span className="text-sm font-medium text-[#18221C]">{action.label}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Market Snapshot */}
          {config.marketSnapshot && config.marketSnapshot.length > 0 && (
            <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
              <h3 className="font-bold text-foreground mb-3">Market Snapshot</h3>
              <div className="space-y-2.5">
                {config.marketSnapshot.map((m) => (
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
          )}

          {/* AI Insight */}
          {config.aiInsight && (
            <div className="an-fade bg-gradient-to-br from-violet-50 to-white rounded-2xl p-5 border border-violet-200 shadow-card">
              <div className="flex items-center gap-2 mb-3">
                <Brain className="w-4 h-4 text-violet-600" />
                <h3 className="font-bold text-foreground">AI Insight</h3>
              </div>
              <p className="text-sm text-[#18221C] mb-3">{config.aiInsight.message}</p>
              {config.aiInsight.action && (
                <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
                  config.aiInsight.type === 'success' ? 'bg-emerald-50 text-emerald-700' :
                  config.aiInsight.type === 'warning' ? 'bg-amber-50 text-amber-700' :
                  'bg-blue-50 text-blue-700'
                }`}>{config.aiInsight.action}</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Recent Orders + Crop Health */}
      {(config.recentOrders?.length || config.cropHealth?.length) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Recent Orders */}
          {config.recentOrders && config.recentOrders.length > 0 && (
            <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-foreground">Recent Orders</h3>
                <a href="/farmer/orders" className="text-xs text-[#3F6B3F] font-medium hover:underline">View All</a>
              </div>
              <div className="space-y-2">
                {config.recentOrders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between p-2.5 rounded-lg bg-[#F5F6EF]">
                    <div><span className="text-sm font-medium text-[#18221C]">{o.id}</span><span className="text-xs text-[#687268] ml-2">{o.buyer}</span></div>
                    <div className="flex items-center gap-2"><span className="text-sm font-mono text-[#18221C]">{o.amount}</span><span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${o.statusCls}`}>{o.status}</span></div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Crop Health */}
          {config.cropHealth && config.cropHealth.length > 0 && (
            <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
              <h3 className="font-bold text-foreground mb-3">Crop Health</h3>
              <div className="space-y-3">
                {config.cropHealth.map((c) => (
                  <div key={c.crop}>
                    <div className="flex items-center justify-between mb-1"><span className="text-sm font-medium text-[#18221C]">{c.crop}</span><span className={`text-xs font-medium ${c.status === 'Healthy' ? 'text-emerald-600' : c.status === 'Attention' ? 'text-amber-600' : 'text-red-500'}`}>{c.status}</span></div>
                    <div className="h-2 bg-[#EEF3E8] rounded-full overflow-hidden"><div className={`h-full rounded-full ${c.status === 'Healthy' ? 'bg-emerald-500' : c.status === 'Attention' ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${c.progress}%` }} /></div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Tasks / operations table */}
        <div className="an-fade lg:col-span-2 bg-white rounded-2xl p-6 shadow-card border border-border/70 overflow-hidden">
          <div className="flex justify-between items-center mb-5 gap-3 flex-wrap">
            <h3 className="font-display font-bold text-lg text-foreground">{config.tableTitle}</h3>
            <div className="flex gap-2">
              <button className="bg-brand-deep text-white px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-background-darkForest transition-colors inline-flex items-center gap-1.5 shadow-sm">
                Add New <Plus className="w-3.5 h-3.5" />
              </button>
              <button className="text-sm font-medium text-foreground-secondary bg-background-secondary px-3 py-1.5 rounded-lg border border-border hover:border-brand-primary transition-colors inline-flex items-center gap-1.5">
                View All <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-background-secondary text-foreground-secondary text-xs uppercase tracking-wider border-b border-border/60">
                  {config.tableColumns.map((col) => (
                    <th key={col} className="p-4 font-medium whitespace-nowrap first:rounded-tl-lg last:rounded-tr-lg">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-foreground-secondary">
                {config.tableRows.map((row) => (
                  <tr key={row.id} className="hover:bg-background-secondary/50 transition-colors">
                    <td className="p-4 font-medium text-foreground whitespace-nowrap">{row.id}</td>
                    <td className="p-4 whitespace-nowrap">{row.assignee}</td>
                    <td className="p-4 whitespace-nowrap">{row.due}</td>
                    <td className="p-4">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${row.statusCls}`}>
                        {row.badge}
                      </span>
                    </td>
                  </tr>
                ))}
                {!config.tableRows.length && (
                  <tr><td colSpan={config.tableColumns.length} className="p-8 text-center text-sm">No records yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Summary list */}
        <div className="an-fade bg-white rounded-2xl p-6 shadow-card border border-border/70">
          <h3 className="font-display font-bold text-lg text-foreground mb-5">{config.summaryTitle}</h3>
          <ul className="space-y-3">
            {config.summaryItems.map((item) => (
              <li key={item.label} className="flex items-center justify-between p-3 rounded-xl border border-transparent hover:bg-background-secondary transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-10 h-10 rounded-full grid place-items-center shrink-0 ${item.iconBg}`}>
                    {item.icon}
                  </div>
                  <span className="font-semibold text-foreground text-sm truncate">{item.label}</span>
                </div>
                <span className="text-sm font-medium text-foreground-secondary shrink-0 ml-2">{item.value}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Weather Forecast Strip */}
      {config.weatherForecast && config.weatherForecast.length > 0 && (
        <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card mb-6">
          <h3 className="font-bold text-foreground mb-3 flex items-center gap-2"><CloudSun className="w-4 h-4 text-amber-500" /> 5-Day Weather Forecast</h3>
          <div className="grid grid-cols-5 gap-3">
            {config.weatherForecast.map((w) => (
              <div key={w.day} className="text-center p-3 rounded-xl bg-[#F5F6EF]">
                <span className="text-xs font-medium text-[#687268]">{w.day}</span>
                <div className="text-2xl my-1">{w.icon}</div>
                <span className="text-sm font-semibold text-[#18221C]">{w.high}°</span>
                <span className="text-xs text-[#8A938A] ml-1">{w.low}°</span>
                <p className="text-[10px] text-[#687268] mt-0.5">{w.condition}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Irrigation + Pest Alerts + Financial + Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Irrigation Schedule */}
        {config.irrigationSchedule && config.irrigationSchedule.length > 0 && (
          <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
            <h3 className="font-bold text-foreground mb-3 flex items-center gap-2"><Droplets className="w-4 h-4 text-blue-500" /> Irrigation Schedule</h3>
            <div className="space-y-2.5">
              {config.irrigationSchedule.map((task, i) => (
                <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-[#F5F6EF]">
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full ${task.status === 'Done' ? 'bg-emerald-500' : task.status === 'In Progress' ? 'bg-blue-500' : 'bg-amber-500'}`} />
                    <div><span className="text-sm font-medium text-[#18221C]">{task.plot}</span><span className="text-xs text-[#687268] ml-2">{task.crop}</span></div>
                  </div>
                  <div className="text-right"><span className="text-xs font-mono text-[#18221C]">{task.time}</span><span className="text-[10px] text-[#687268] ml-2">{task.duration}</span></div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pest & Disease Alerts */}
        {config.pestAlerts && config.pestAlerts.length > 0 && (
          <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
            <h3 className="font-bold text-foreground mb-3 flex items-center gap-2"><AlertCircle className="w-4 h-4 text-amber-500" /> Pest & Disease Alerts</h3>
            <div className="space-y-2.5">
              {config.pestAlerts.map((alert, i) => (
                <div key={i} className={`p-3 rounded-xl border ${alert.severity === 'High' ? 'bg-red-50 border-red-200' : alert.severity === 'Medium' ? 'bg-amber-50 border-amber-200' : 'bg-blue-50 border-blue-200'}`}>
                  <div className="flex items-center justify-between mb-1"><span className="text-sm font-medium text-[#18221C]">{alert.crop}</span><span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${alert.severity === 'High' ? 'bg-red-100 text-red-700' : alert.severity === 'Medium' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>{alert.severity}</span></div>
                  <p className="text-xs text-[#687268]">{alert.issue}</p>
                  <p className="text-xs text-[#3F6B3F] font-medium mt-1">→ {alert.action}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Financial Summary + Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Financial Summary */}
        {config.financialSummary && (
          <div className="an-fade bg-white rounded-2xl p-5 border border-border/70 shadow-card">
            <h3 className="font-bold text-foreground mb-3 flex items-center gap-2"><IndianRupee className="w-4 h-4 text-emerald-600" /> Financial Overview</h3>
            <div className="space-y-3">
              <div className="flex justify-between items-center"><span className="text-sm text-[#687268]">Revenue</span><span className="text-sm font-mono font-medium text-emerald-600">₹{(config.financialSummary.revenue / 100000).toFixed(2)}L</span></div>
              <div className="flex justify-between items-center"><span className="text-sm text-[#687268]">Expenses</span><span className="text-sm font-mono font-medium text-red-500">₹{(config.financialSummary.expenses / 100000).toFixed(2)}L</span></div>
              <div className="flex justify-between items-center pt-2 border-t border-[rgba(30,50,30,0.08)]"><span className="text-sm font-medium text-[#18221C]">Net Profit</span><span className="text-sm font-mono font-bold text-[#18221C]">₹{(config.financialSummary.profit / 100000).toFixed(2)}L</span></div>
              <div className="flex justify-between items-center"><span className="text-sm text-[#687268]">Pending</span><span className="text-sm font-mono font-medium text-amber-600">₹{(config.financialSummary.pendingPayments / 100000).toFixed(2)}L</span></div>
            </div>
          </div>
        )}

        {/* Activity Feed */}
        {config.activityFeed && config.activityFeed.length > 0 && (
          <div className="an-fade lg:col-span-2 bg-white rounded-2xl p-5 border border-border/70 shadow-card">
            <h3 className="font-bold text-foreground mb-3 flex items-center gap-2"><Activity className="w-4 h-4 text-[#3F6B3F]" /> Recent Activity</h3>
            <div className="space-y-2">
              {config.activityFeed.map((a) => (
                <div key={a.id} className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-[#F5F6EF]">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                    a.type === 'order' ? 'bg-blue-100 text-blue-600' :
                    a.type === 'payment' ? 'bg-emerald-100 text-emerald-600' :
                    a.type === 'quality' ? 'bg-violet-100 text-violet-600' :
                    a.type === 'listing' ? 'bg-amber-100 text-amber-600' :
                    'bg-gray-100 text-gray-600'
                  }`}>
                    {a.type === 'order' ? <ShoppingCart className="w-3.5 h-3.5" /> :
                     a.type === 'payment' ? <IndianRupee className="w-3.5 h-3.5" /> :
                     a.type === 'quality' ? <ShieldCheck className="w-3.5 h-3.5" /> :
                     a.type === 'listing' ? <BarChart3 className="w-3.5 h-3.5" /> :
                     <CheckCircle className="w-3.5 h-3.5" />}
                  </div>
                  <div className="flex-1 min-w-0"><p className="text-sm text-[#18221C]"><strong>{a.action}</strong> — {a.detail}</p></div>
                  <span className="text-[10px] text-[#8A938A] whitespace-nowrap">{a.time}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AnalyticsDashboard;