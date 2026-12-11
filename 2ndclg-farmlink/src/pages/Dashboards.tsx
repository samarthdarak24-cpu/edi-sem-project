import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sprout, ShoppingBag, TrendingUp, Receipt, Users, Boxes, Layers, DollarSign,
  Activity, Plus, Trash2, Check, X, Truck, QrCode, Image as ImageIcon,
  Search, Filter, MapPin, ArrowUpRight, ArrowRight, Bell, Package, CreditCard, ShieldCheck,
  TrendingDown,   Sun, Cloud, CloudRain, Wind, Droplets, Leaf, Calendar,
  CheckCircle, Clock, AlertTriangle, Sparkles, ChevronRight, BarChart3, Eye,
  Thermometer, Droplet, ArrowUp, ArrowDown, Star, Heart, Tractor, Scissors,
  Landmark, PieChart as PieChartIcon, Target, Award, GitMerge,
  Warehouse, UserPlus, FileSpreadsheet, Truck as TruckIcon, Users as UsersIcon,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar, Cell,
  PieChart, Pie, Legend,
} from 'recharts';
import { DashboardLayout } from '../components/dashboard/DashboardLayout';
import { MetricCard, Panel, Recommendation } from '../components/dashboard/parts';
import { Loading } from '../components/ui/Loading';
import { ErrorState } from '../components/ui/ErrorState';
import { useSystem } from '../system/SystemContext';

// Crop options for the Add-Produce form (kept in sync with marketplace listings).
const CROPS = ['Tomato', 'Onion', 'Wheat', 'Pomegranate', 'Potato', 'Chili', 'Cotton', 'Sugarcane', 'Gram', 'Turmeric'] as const;
import { db } from '../system/store';
import * as api from '../system/api';
import { httpAdmin, httpContact } from '../system/http';
import type { ProduceListing, Order, OrderStatus, Inventory, AggregationBatch } from '../system/types';

const tooltipStyle = { background: '#fff', border: '1px solid rgba(30,50,30,0.12)', borderRadius: 12, fontSize: 12 } as const;

function useRefresh() {
  const { version } = useSystem();
  return version;
}

// The farmer / FPO / buyer dashboards that used to live here were a second,
// fixture-driven copy of the real screens in DashboardPages.tsx. They were
// unreachable (no route pointed at them) and still carried hardcoded actor
// ids, so they were removed. Only AdminDashboard is routed from here.

const Row: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex justify-between text-sm"><span className="text-white/60">{label}</span><span className="font-mono font-bold text-brand-fresh">{value}</span></div>
);

const OrderTable: React.FC<{ orders: Order[]; role: 'FARMER' | 'FPO' | 'BUYER'; onAction: (id: string, s: OrderStatus) => void }> = ({ orders, role, onAction }) => (
  <div className="mt-3 overflow-x-auto rounded-2xl border border-border">
    <table className="w-full text-sm">
      <thead><tr className="text-left text-[11px] uppercase tracking-wider text-foreground-muted border-b border-border">
        <th className="py-2.5 px-4 font-semibold">Order</th><th className="py-2.5 px-4 font-semibold">Items</th>
        <th className="py-2.5 px-4 font-semibold">Amount</th><th className="py-2.5 px-4 font-semibold">Status</th>
        {role !== 'BUYER' && <th className="py-2.5 px-4 font-semibold">Action</th>}
      </tr></thead>
      <tbody className="divide-y divide-border/60">
        {orders.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-foreground-secondary">No orders yet.</td></tr>}
        {orders.map((o) => (
          <tr key={o.id}>
            <td className="py-3 px-4 font-mono font-semibold text-brand-deep">{o.id}</td>
            <td className="py-3 px-4 text-foreground">{o.items.map((i) => `${i.quantity} KG`).join(', ')}</td>
            <td className="py-3 px-4 font-mono text-foreground">₹{o.totalAmount.toLocaleString()}</td>
            <td className="py-3 px-4"><span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-border bg-background-secondary/60">{o.status}</span></td>
            {role !== 'BUYER' && (
              <td className="py-3 px-4">
                {o.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <button onClick={() => onAction(o.id, 'ACCEPTED')} className="px-3 py-1 rounded-full bg-brand-fresh/20 text-brand-deep text-[11px] font-bold">Accept</button>
                    <button onClick={() => onAction(o.id, 'CANCELLED')} className="px-3 py-1 rounded-full bg-red-50 text-red-600 text-[11px] font-bold">Reject</button>
                  </div>
                )}
                {o.status === 'ACCEPTED' && <button onClick={() => onAction(o.id, 'SHIPPED')} className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold">Ship</button>}
                {o.status === 'SHIPPED' && <button onClick={() => onAction(o.id, 'DELIVERED')} className="px-3 py-1 rounded-full bg-green-50 text-green-700 text-[11px] font-bold">Deliver</button>}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const AdminDashboard: React.FC = () => {
  useRefresh();
  const [overview, setOverview] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [verification, setVerification] = useState<any[]>([]);
  const [fraud, setFraud] = useState<any[]>([]);
  const [grievances, setGrievances] = useState<any[]>([]);
  const [contactMessages, setContactMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [acting, setActing] = useState('');

  const loadGovernance = React.useCallback(() => {
    Promise.all([
      httpAdmin.getVerificationQueue(),
      httpAdmin.getFraudQueue(),
      httpAdmin.getGrievances(),
      httpContact.list({ limit: 20 }),
    ]).then(([ver, fr, gr, cm]) => {
      if (ver.success) setVerification(ver.data ?? []);
      if (fr.success) setFraud(fr.data ?? []);
      if (gr.success) setGrievances(gr.data ?? []);
      if (cm.success) setContactMessages(cm.data?.messages ?? []);
    }).catch(() => { /* the KPI panel still renders */ });
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Platform KPIs must come from the backend aggregation, not the client-side
    // store: the store only hydrates once a role dashboard is entered and holds
    // no platform-wide rollups, so reading db.* here rendered an empty shell.
    Promise.all([httpAdmin.getOverview(), httpAdmin.getOrders({ limit: 500 })]).then(
      ([ov, ord]) => {
        if (cancelled) return;
        setLoading(false);
        if (ov.success) setOverview(ov.data);
        else setError(ov.message || 'Unable to load platform overview.');
        if (ord.success) setOrders(ord.data.orders || []);
      }
    ).catch(() => {
      if (!cancelled) {
        setLoading(false);
        setError('Unable to load platform overview.');
      }
    });
    loadGovernance();
    return () => { cancelled = true; };
  }, [loadGovernance]);

  const runAction = async (key: string, action: () => Promise<any>) => {
    setActing(key);
    try {
      await action();
      loadGovernance();
    } finally {
      setActing('');
    }
  };

  const inr = (n: number) => `₹${(n ?? 0).toLocaleString('en-IN')}`;

  return (
    <DashboardLayout role="admin">
      <h1 className="font-display font-bold text-2xl text-foreground">Platform Overview</h1>
      <p className="text-foreground-secondary text-sm">Real-time operational health across the network.</p>

      {loading && <Loading />}
      {error && <ErrorState message={error} />}

      {!loading && !error && overview && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
            <MetricCard label="Users" value={String(overview.totalUsers ?? 0)} icon={<Users className="w-4 h-4" />} />
            <MetricCard label="Active Listings" value={String(overview.activeListings ?? 0)} icon={<Package className="w-4 h-4" />} />
            <MetricCard label="Orders" value={String(overview.totalOrders ?? 0)} icon={<ShoppingBag className="w-4 h-4" />} />
            <MetricCard label="GMV" value={inr(overview.totalGMV)} icon={<DollarSign className="w-4 h-4" />} accent />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
            <MetricCard label="Farmers" value={String(overview.totalFarmers ?? 0)} icon={<Tractor className="w-4 h-4" />} />
            <MetricCard label="FPOs" value={String(overview.totalFpos ?? 0)} icon={<Warehouse className="w-4 h-4" />} />
            <MetricCard label="Buyers" value={String(overview.totalBuyers ?? 0)} icon={<ShoppingBag className="w-4 h-4" />} />
            <MetricCard label="Completed Orders" value={String(overview.completedOrders ?? 0)} icon={<CheckCircle className="w-4 h-4" />} />
          </div>

          <div className="grid lg:grid-cols-2 gap-4 mt-5">
            <Panel title="Orders by Status" subtitle="Live distribution across the order lifecycle">
              {Object.keys(overview.ordersByStatus ?? {}).length === 0 ? (
                <p className="text-sm text-foreground-secondary">No orders recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {Object.entries(overview.ordersByStatus as Record<string, number>)
                    .sort((a, b) => b[1] - a[1])
                    .map(([status, count]) => (
                      <div key={status} className="flex items-center gap-3">
                        <span className="text-xs font-semibold text-foreground w-36 shrink-0">{status.replace(/_/g, ' ')}</span>
                        <div className="flex-1 h-2 rounded-full bg-background-secondary overflow-hidden">
                          <div
                            className="h-full rounded-full bg-brand-primary"
                            style={{ width: `${Math.min(100, (count / Math.max(1, overview.totalOrders)) * 100)}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-bold text-foreground w-8 text-right">{count}</span>
                      </div>
                    ))}
                </div>
              )}
            </Panel>

            <Panel title="Supply Snapshot" subtitle="Quantity available on the platform">
              <div className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-foreground-secondary">Total quantity listed</span>
                  <span className="font-mono font-bold text-foreground">{(overview.totalQuantityKg ?? 0).toLocaleString('en-IN')} kg</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-foreground-secondary">Total listings</span>
                  <span className="font-mono font-bold text-foreground">{overview.totalListings ?? 0}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-foreground-secondary">Sold out</span>
                  <span className="font-mono font-bold text-foreground">{overview.soldOut ?? 0}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-foreground-secondary">Pending payments</span>
                  <span className="font-mono font-bold text-amber-600">{overview.pendingPayments ?? 0}</span>
                </div>
              </div>
            </Panel>
          </div>

          <div className="mt-5">
            <Panel title="Recent Orders" subtitle={`${orders.length} order${orders.length === 1 ? '' : 's'} on the platform`}>
              {orders.length === 0 ? (
                <p className="text-sm text-foreground-secondary">No orders on the platform yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wider text-foreground-muted border-b border-border">
                        <th className="py-2.5 px-4 font-semibold">Order</th>
                        <th className="py-2.5 px-4 font-semibold">Crop</th>
                        <th className="py-2.5 px-4 font-semibold">Amount</th>
                        <th className="py-2.5 px-4 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {orders.slice(0, 8).map((o: any) => (
                        <tr key={o.id}>
                          <td className="py-3 px-4 font-mono font-semibold text-brand-deep">{o.orderNumber ?? o.id?.slice(0, 8)}</td>
                          <td className="py-3 px-4 text-foreground">
                            {(o.items ?? []).map((i: any) => i.crop?.name ?? i.cropName ?? 'Crop').join(', ') || '—'}
                          </td>
                          <td className="py-3 px-4 font-mono text-foreground">{inr(o.totalAmount)}</td>
                          <td className="py-3 px-4">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-border bg-background-secondary/60">
                              {o.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          {/* U-06: verification, fraud review and grievance queues. These call
              the FastAPI admin/grievance routes and act on real rows. */}
          <div className="grid lg:grid-cols-2 gap-4 mt-5">
            <Panel title="Verification queue" subtitle={`${verification.length} account${verification.length === 1 ? '' : 's'} awaiting review`}>
              {verification.length === 0 ? (
                <p className="text-sm text-foreground-secondary">No pending verifications.</p>
              ) : (
                <ul className="space-y-2">
                  {verification.slice(0, 8).map((u: any) => (
                    <li key={u.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{u.name}</p>
                        <p className="text-[11px] text-foreground-secondary">{u.role}</p>
                      </div>
                      <button
                        type="button"
                        disabled={acting === `verify-${u.id}`}
                        onClick={() => runAction(`verify-${u.id}`, () => httpAdmin.verifyUser(u.id))}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-brand-primary text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" /> Verify
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Fraud review" subtitle={`${fraud.length} order${fraud.length === 1 ? '' : 's'} held for review`}>
              {fraud.length === 0 ? (
                <p className="text-sm text-foreground-secondary">No orders under fraud review.</p>
              ) : (
                <ul className="space-y-2">
                  {fraud.slice(0, 8).map((o: any) => (
                    <li key={o.id} className="rounded-xl border border-border px-3 py-2">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-mono font-semibold text-foreground">{o.id.slice(0, 8)}</p>
                          <p className="text-[11px] text-foreground-secondary">fraud score {Number(o.fraud_score ?? 0).toFixed(2)}</p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={acting === `fraud-${o.id}`}
                            onClick={() => runAction(`fraud-${o.id}`, () => httpAdmin.reviewOrder(o.id, 'APPROVE'))}
                            className="inline-flex items-center gap-1 rounded-lg bg-brand-primary text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={acting === `fraud-${o.id}`}
                            onClick={() => runAction(`fraud-${o.id}`, () => httpAdmin.reviewOrder(o.id, 'REJECT', 'Admin fraud review'))}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-300 text-red-700 text-xs font-semibold px-3 py-1.5 disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <div className="mt-5">
            <Panel title="Grievances" subtitle={`${grievances.filter((g: any) => g.status === 'OPEN' || g.status === 'UNDER_REVIEW').length} open · 72-hour dispute window`}>
              {grievances.length === 0 ? (
                <p className="text-sm text-foreground-secondary">No grievances raised.</p>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wider text-foreground-muted border-b border-border">
                        <th className="py-2.5 px-4 font-semibold">Grievance</th>
                        <th className="py-2.5 px-4 font-semibold">Order</th>
                        <th className="py-2.5 px-4 font-semibold">Reason</th>
                        <th className="py-2.5 px-4 font-semibold">Status</th>
                        <th className="py-2.5 px-4 font-semibold" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {grievances.slice(0, 10).map((g: any) => (
                        <tr key={g.id}>
                          <td className="py-3 px-4 font-mono font-semibold text-brand-deep">{g.id.slice(0, 8)}</td>
                          <td className="py-3 px-4 font-mono text-foreground-secondary">{String(g.order_id).slice(0, 8)}</td>
                          <td className="py-3 px-4 text-foreground max-w-xs truncate">{g.reason}</td>
                          <td className="py-3 px-4">
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${g.status === 'OPEN' || g.status === 'UNDER_REVIEW' ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-emerald-300 bg-emerald-50 text-emerald-700'}`}>
                              {g.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {(g.status === 'OPEN' || g.status === 'UNDER_REVIEW') && (
                              <button
                                type="button"
                                disabled={acting === `grievance-${g.id}`}
                                onClick={() => runAction(`grievance-${g.id}`, () => httpAdmin.resolveGrievance(g.id))}
                                className="inline-flex items-center gap-1 rounded-lg bg-brand-primary text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" /> Resolve
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          <div className="mt-5">
            <Panel title="Contact inbox" subtitle={`${contactMessages.length} enquiry${contactMessages.length === 1 ? '' : 'ies'} received through the website`}>
              {contactMessages.length === 0 ? (
                <p className="text-sm text-foreground-secondary">No contact messages yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wider text-foreground-muted border-b border-border">
                        <th className="py-2.5 px-4 font-semibold">From</th>
                        <th className="py-2.5 px-4 font-semibold">Message</th>
                        <th className="py-2.5 px-4 font-semibold">Received</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {contactMessages.map((m: any) => (
                        <tr key={m.id}>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-foreground">{m.name}</div>
                            <div className="text-[11px] text-foreground-secondary">{m.email}{m.organization ? ` · ${m.organization}` : ''}</div>
                          </td>
                          <td className="py-3 px-4 max-w-md whitespace-pre-wrap text-foreground">{m.message}</td>
                          <td className="py-3 px-4 font-mono text-xs text-foreground-secondary">{new Date(m.createdAt).toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </DashboardLayout>
  );
};
