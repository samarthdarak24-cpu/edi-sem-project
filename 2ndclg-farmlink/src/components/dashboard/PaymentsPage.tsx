import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import {
  Search, Filter, Download, CreditCard, Banknote, Wallet, TrendingUp,
  TrendingDown, ChevronRight, CheckCircle, Clock, AlertCircle, XCircle,
  RefreshCw, ArrowUpRight, ArrowDownRight, ShoppingCart, Shield, Lock,
  Truck, Eye, X, Calendar, ArrowRight,
} from 'lucide-react';
import { GlassCard } from '../ui/GlassCard';
import { Loading } from '../ui/Loading';
import { ErrorState } from '../ui/ErrorState';
import { db } from '../../system/store';
import { useSystem } from '../../system/SystemContext';
import { getActorIds } from '../../system/session';
import { resolveCropName, resolveUserName } from '../../system/relations';
import { CheckAllBar, CheckAllCheckbox, CheckAllStatus, Checkbox } from '../selection/CheckboxUI';
import { useSelection } from '../selection/useSelection';

import {
  type Payment, type PaymentStatus,
} from './paymentsData';

type ChartPeriod = '7d' | '30d' | '3m' | '1y';
type StatusFilter = 'ALL' | PaymentStatus;
type DateFilter = 'today' | '7d' | '30d' | 'all';

const STATUS_CONFIG: Record<PaymentStatus, { label: string; color: string; bg: string }> = {
  PAID: { label: 'Paid', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  PENDING: { label: 'Pending', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  ESCROW: { label: 'In Escrow', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  PROCESSING: { label: 'Processing', color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200' },
  FAILED: { label: 'Failed', color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
  REFUNDED: { label: 'Refunded', color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200' },
};

const formatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const compactFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

const container: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08, delayChildren: 0.05 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] } },
};

const FlowIcon: React.FC<{ icon: string; active: boolean }> = ({ icon, active }) => {
  const icons: Record<string, React.ReactNode> = {
    ShoppingCart: <ShoppingCart className="w-4 h-4" />,
    Shield: <Shield className="w-4 h-4" />,
    Lock: <Lock className="w-4 h-4" />,
    Truck: <Truck className="w-4 h-4" />,
    CheckCircle: <CheckCircle className="w-4 h-4" />,
    Banknote: <Banknote className="w-4 h-4" />,
    Wallet: <Wallet className="w-4 h-4" />,
  };
  return (
    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${active ? 'bg-[#3F6B3F] text-white' : 'bg-[#E7ECE2] text-[#687268]'}`}>
      {icons[icon] || <CheckCircle className="w-4 h-4" />}
    </div>
  );
};

const SkeletonCard: React.FC = () => (
  <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5 animate-pulse">
    <div className="h-3 w-20 bg-[#E7ECE2] rounded mb-3" />
    <div className="h-7 w-32 bg-[#E7ECE2] rounded mb-2" />
    <div className="h-3 w-16 bg-[#E7ECE2] rounded" />
  </div>
);

/** Map a store Payment record to the Payment view-model shape this page expects. */
function dbPaymentToView(
  p: typeof db.payments[number],
  orders: typeof db.orders[number][],
  escrows: typeof db.escrows[number][] = [],
): Payment {
  const order = orders.find((o) => o.id === p.orderId);
  const crop = order?.items?.[0] ? resolveCropName(order.items[0]) : 'Produce';
  const buyerUser = db.users.find((u) => u.id === p.buyerId);
  const sellerProfile = db.farmers.find((f) => f.id === p.sellerId);
  const quantity = order?.items?.reduce((s, i) => s + i.quantity, 0) ?? 0;
  // A buyer's PAID row is not the seller's money: while escrow holds the
  // funds the farmer must see "In Escrow", not "Paid".
  const escrow = escrows.find((e) => e.orderId === p.orderId);
  const held = escrow && ['INITIATED', 'HELD', 'DELIVERY_VERIFIED', 'DISPUTED'].includes(String(escrow.status));
  const status: PaymentStatus = held ? 'ESCROW' : (p.status as PaymentStatus);
  return {
    id: p.id,
    transactionId: p.transactionId,
    orderId: p.orderId,
    buyer: resolveUserName(p.buyerId),
    buyerLocation: buyerUser ? [sellerProfile?.village, sellerProfile?.district].filter(Boolean).join(', ') : '',
    crop,
    quantity,
    amount: p.amount,
    status,
    method: p.method,
    platformFee: Math.round(p.amount * 0.02),
    netAmount: Math.round(p.amount * 0.98),
    expectedReleaseDate: p.paidAt ?? '',
    createdAt: p.createdAt ?? p.paidAt ?? '',
  } as Payment;
}

export const PaymentsPage: React.FC = () => {
  const { version } = useSystem();
  const [error, setError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [chartPeriod, setChartPeriod] = useState<ChartPeriod>('30d');
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  // Load payments from the store, scoped to the current farmer (seller).
  const payments = useMemo(() => {
    const actor = getActorIds('FARMER');
    if (!actor.farmerId) return [];
    return db.payments
      .filter((p) => p.sellerId === actor.farmerId)
      .map((p) => dbPaymentToView(p, db.orders, db.escrows));
  }, [version]);

  const loading = false;

  const stats = useMemo(() => {
    const totalReceived = payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0);
    const pending = payments.filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING');
    const pendingAmount = pending.reduce((s, p) => s + p.amount, 0);
    const escrow = payments.filter((p) => p.status === 'ESCROW').reduce((s, p) => s + p.amount, 0);
    const refunded = payments.filter((p) => p.status === 'REFUNDED').reduce((s, p) => s + p.amount, 0);
    const totalEarnings = totalReceived + pendingAmount + escrow;
    const prevMonthEarnings = 158000;
    const changePercent = prevMonthEarnings > 0 ? ((totalEarnings - prevMonthEarnings) / prevMonthEarnings) * 100 : 0;
    return { totalReceived, pendingAmount, escrow, refunded, totalEarnings, changePercent, pendingCount: pending.length };
  }, [payments]);

  const filteredPayments = useMemo(() => {
    let result = payments;

    if (statusFilter !== 'ALL') {
      result = result.filter((p) => p.status === statusFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((p) =>
        p.transactionId.toLowerCase().includes(q) ||
        p.orderId.toLowerCase().includes(q) ||
        p.buyer.toLowerCase().includes(q) ||
        p.crop.toLowerCase().includes(q)
      );
    }

    if (dateFilter !== 'all') {
      const now = new Date();
      result = result.filter((p) => {
        const d = new Date(p.createdAt);
        const diff = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
        if (dateFilter === 'today') return diff < 1;
        if (dateFilter === '7d') return diff <= 7;
        if (dateFilter === '30d') return diff <= 30;
        return true;
      });
    }

    return result;
  }, [payments, statusFilter, searchQuery, dateFilter]);

  // Check-all over the transactions table. `filteredPayments` is the rendered
  // set, so select-all matches the visible ledger; `payments` is the known set
  // so picks survive a status/date/search change.
  const paymentIds = useMemo(() => filteredPayments.map((p) => p.id), [filteredPayments]);
  const allPaymentIds = useMemo(() => payments.map((p) => p.id), [payments]);
  const selection = useSelection({ ids: paymentIds, allIds: allPaymentIds });

  const selectedPayments = useMemo(
    () => payments.filter((p) => selection.selectedSet.has(p.id)),
    [payments, selection.selectedSet],
  );

  const [bulkNotice, setBulkNotice] = useState('');

  const bulkStatement = () => {
    const total = selectedPayments.reduce((s, p) => s + p.amount, 0);
    setBulkNotice(`Statement prepared for ${selectedPayments.length} transaction${selectedPayments.length === 1 ? '' : 's'} · ₹${formatter.format(total)}`);
    selection.clear();
  };

  // Build chart data from real payments.
  const chartData = useMemo(() => {
    const buckets: { date: string; earnings: number; pending: number }[] = [];
    const now = new Date();
    const days = chartPeriod === '7d' ? 7 : chartPeriod === '30d' ? 30 : chartPeriod === '3m' ? 90 : 365;
    for (let i = days; i >= 0; i -= Math.max(1, Math.floor(days / 12))) {
      const d = new Date(now.getTime() - i * 864e5);
      const label = `${d.getDate()}/${d.getMonth() + 1}`;
      const dayEarnings = payments
        .filter((p) => p.status === 'PAID' && new Date(p.createdAt) <= d)
        .reduce((s, p) => s + p.netAmount, 0);
      const dayPending = payments
        .filter((p) => (p.status === 'PENDING' || p.status === 'ESCROW') && new Date(p.createdAt) <= d)
        .reduce((s, p) => s + p.amount, 0);
      buckets.push({ date: label, earnings: dayEarnings, pending: dayPending });
    }
    return buckets;
  }, [payments, chartPeriod]);

  // Derive payment flow steps from the data.
  const PAYMENT_FLOW_STEPS = [
    { icon: 'ShoppingCart', label: 'Order Placed' },
    { icon: 'Shield', label: 'Escrow Secured' },
    { icon: 'Truck', label: 'In Transit' },
    { icon: 'CheckCircle', label: 'Delivered' },
    { icon: 'Banknote', label: 'Payment Released' },
  ];

  // Derive alerts from the store data.
  const paymentAlerts = useMemo(() => {
    const alerts: { id: string; type: 'success' | 'warning' | 'info'; message: string }[] = [];
    const pendingPayments = payments.filter((p) => p.status === 'PENDING' || p.status === 'ESCROW');
    if (pendingPayments.length > 0) {
      alerts.push({ id: 'pending', type: 'warning', message: `${pendingPayments.length} payment${pendingPayments.length !== 1 ? 's' : ''} pending in escrow.` });
    }
    const recentlyPaid = payments.filter((p) => p.status === 'PAID').slice(0, 1);
    recentlyPaid.forEach((p) => {
      alerts.push({ id: `paid-${p.id}`, type: 'success', message: `Payment of ₹${p.amount.toLocaleString('en-IN')} received for ${p.orderId}.` });
    });
    return alerts;
  }, [payments]);

  // Derive earnings breakdown from the store.
  const earningsBreakdown = useMemo(() => {
    const gross = payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0);
    const fees = payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.platformFee, 0);
    return {
      grossSales: gross,
      platformFees: fees,
      otherCharges: 0,
      netEarnings: gross - fees,
    };
  }, [payments]);

  // Derive monthly earnings from the store.
  const monthlyEarnings = useMemo(() => {
    const months: { month: string; earnings: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthName = d.toLocaleString('en', { month: 'short' });
      const earnings = payments
        .filter((p) => p.status === 'PAID' && p.createdAt && new Date(p.createdAt) >= d && new Date(p.createdAt) < new Date(d.getFullYear(), d.getMonth() + 1, 1))
        .reduce((s, p) => s + p.netAmount, 0);
      months.push({ month: monthName, earnings });
    }
    return months;
  }, [payments]);

  // Static payment methods (demo defaults).
  const paymentMethods = [
    { type: 'BANK_ACCOUNT', identifier: 'HDFC Bank ****4521', primary: true, verified: true },
    { type: 'UPI', identifier: 'farmer@upi', primary: false, verified: true },
  ];

  const openDetail = (payment: Payment) => {
    setSelectedPayment(payment);
    setShowDetail(true);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1,2,3,4].map((i) => <SkeletonCard key={i} />)}
        </div>
        <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5 animate-pulse h-64" />
        <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5 animate-pulse h-48" />
      </div>
    );
  }

  if (error) {
    return <ErrorState message="Payment information is temporarily unavailable." onRetry={() => setError(false)} />;
  }

  if (payments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3">
        <CreditCard className="w-10 h-10 text-[#8A938A] opacity-30" />
        <p className="text-[#687268] text-sm font-medium">No payments yet</p>
        <p className="text-[#8A938A] text-xs text-center max-w-xs">Your completed orders and payments will appear here.</p>
        <button onClick={() => (window.location.href = '/farmer/marketplace')} className="mt-2 h-9 px-4 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d]">
          Go to Marketplace
        </button>
      </div>
    );
  }

  return (
    <motion.div
      className="space-y-6"
      initial="hidden"
      animate="show"
      variants={container}
    >
      <h1 className="sr-only">Payments</h1>
      <p className="text-[11px] text-amber-700 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2">Simulated payments in this demo — escrow is ledger-tracked in the database; no real money moves until a payment provider is connected.</p>
      {/* 1. Payment Overview */}
      <motion.div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" variants={container}>
        <motion.div variants={item}>
          <GlassCard className="p-5 interactive-glass">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[#687268] uppercase tracking-wide">Total Earnings</span>
              <motion.div whileHover={{ scale: 1.15, rotate: 5 }} transition={{ duration: 0.2 }}>
                <TrendingUp className="w-4 h-4 text-[#3F6B3F]" />
              </motion.div>
            </div>
            <div className="text-2xl font-bold text-[#18221C] font-mono">{compactFormatter.format(stats.totalEarnings)}</div>
            <div className="flex items-center gap-1 mt-1">
              {stats.changePercent >= 0 ? <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600" /> : <ArrowDownRight className="w-3.5 h-3.5 text-red-500" />}
              <span className={`text-xs font-medium ${stats.changePercent >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                {Math.abs(stats.changePercent).toFixed(1)}% this month
              </span>
            </div>
          </GlassCard>
        </motion.div>

        <motion.div variants={item}>
          <GlassCard className="p-5 interactive-glass">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[#687268] uppercase tracking-wide">Received</span>
              <motion.div whileHover={{ scale: 1.15 }} transition={{ duration: 0.2 }}>
                <Wallet className="w-4 h-4 text-emerald-600" />
              </motion.div>
            </div>
            <div className="text-2xl font-bold text-[#18221C] font-mono">{compactFormatter.format(stats.totalReceived)}</div>
            <span className="text-xs text-[#687268] mt-1">From {payments.filter((p) => p.status === 'PAID').length} payments</span>
          </GlassCard>
        </motion.div>

        <motion.div variants={item}>
          <GlassCard className="p-5 interactive-glass">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[#687268] uppercase tracking-wide">Pending</span>
              <motion.div whileHover={{ scale: 1.15 }} transition={{ duration: 0.2 }}>
                <Clock className="w-4 h-4 text-amber-500" />
              </motion.div>
            </div>
            <div className="text-2xl font-bold text-[#18221C] font-mono">{compactFormatter.format(stats.pendingAmount)}</div>
            <span className="text-xs text-[#687268] mt-1">{stats.pendingCount} payment{stats.pendingCount !== 1 ? 's' : ''}</span>
          </GlassCard>
        </motion.div>

        <motion.div variants={item}>
          <GlassCard className="p-5 interactive-glass">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[#687268] uppercase tracking-wide">In Escrow</span>
              <motion.div whileHover={{ scale: 1.15 }} transition={{ duration: 0.2 }}>
                <Shield className="w-4 h-4 text-blue-500" />
              </motion.div>
            </div>
            <div className="text-2xl font-bold text-[#18221C] font-mono">{compactFormatter.format(stats.escrow)}</div>
            <span className="text-xs text-[#687268] mt-1">{payments.filter((p) => p.status === 'ESCROW').length} order(s)</span>
          </GlassCard>
        </motion.div>
      </motion.div>

      {/* 2. Earnings Analytics */}
      <motion.div variants={item}>
        <GlassCard className="p-5 interactive-glass">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#18221C]">Earnings Analytics</h3>
              <p className="text-xs text-[#687268]">Payment trends over time</p>
            </div>
            <motion.div className="flex gap-1 bg-[#EEF3E8] rounded-xl p-1">
              {(['7d', '30d', '3m', '1y'] as ChartPeriod[]).map((p) => (
                <motion.button key={p} onClick={() => setChartPeriod(p)}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${chartPeriod === p ? 'bg-brand-deep text-white shadow-sm' : 'text-[#687268] hover:text-[#18221C]'}`}>
                  {p === '7d' ? '7 Days' : p === '30d' ? '30 Days' : p === '3m' ? '3 Months' : '1 Year'}
                </motion.button>
              ))}
            </motion.div>
          </div>
          <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="colorEarnings" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3F6B3F" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3F6B3F" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorPending" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#d97706" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#d97706" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(30,50,30,0.08)" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#8A938A' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#8A938A' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
              <Tooltip formatter={(value: number) => formatter.format(value)} />
              <Area type="monotone" dataKey="earnings" stroke="#3F6B3F" strokeWidth={2} fill="url(#colorEarnings)" />
              <Area type="monotone" dataKey="pending" stroke="#d97706" strokeWidth={1.5} fill="url(#colorPending)" strokeDasharray="4 4" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </GlassCard>
      </motion.div>

      {/* 3. Payment Flow */}
      <motion.div variants={item}>
        <GlassCard className="p-5">
          <h3 className="text-base font-semibold text-[#18221C] mb-3">Payment Lifecycle</h3>
          <motion.div className="flex items-center gap-2 overflow-x-auto pb-2"
            initial="hide"
            animate="show"
            variants={{
              hide: { opacity: 0 },
              show: { opacity: 1, transition: { staggerChildren: 0.12, delayChildren: 0.2 } }
            }}>
            {PAYMENT_FLOW_STEPS.map((step, i) => (
              <React.Fragment key={i}>
                <motion.div
                  variants={{ hide: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center gap-1 min-w-[70px]"
                >
                  <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.3, delay: 0.15 + i * 0.08 }}
                  >
                    <FlowIcon icon={step.icon} active={i < 4} />
                  </motion.div>
                  <span className="text-[10px] text-[#687268] text-center leading-tight">{step.label}</span>
                </motion.div>
                {i < PAYMENT_FLOW_STEPS.length - 1 && (
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.4, delay: 0.2 + i * 0.08 }}
                  >
                    <ArrowRight className="w-3.5 h-3.5 text-[#8A938A] shrink-0" />
                  </motion.div>
                )}
              </React.Fragment>
            ))}
          </motion.div>
        </GlassCard>
      </motion.div>

      {/* 11. Payment Alerts */}
      {paymentAlerts.length > 0 && (
        <motion.div
          className="space-y-2"
          initial="hide"
          animate="show"
          variants={{
            hide: { opacity: 0 },
            show: { opacity: 1, transition: { staggerChildren: 0.08, delayChildren: 0.1 } }
          }}
        >
          {paymentAlerts.map((alert) => (
            <motion.div
              key={alert.id}
              variants={{ hide: { opacity: 0, x: -10 }, show: { opacity: 1, x: 0 } }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${
                alert.type === 'success' ? 'bg-emerald-50 border-emerald-200' :
                alert.type === 'warning' ? 'bg-amber-50 border-amber-200' :
                'bg-blue-50 border-blue-200'
              }`}
            >
              {alert.type === 'success' ? <CheckCircle className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" /> :
               alert.type === 'warning' ? <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" /> :
               <Clock className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />}
              <span className="text-sm text-[#18221C]">{alert.message}</span>
            </motion.div>
          ))}
        </motion.div>
      )}

      {/* 7. Earnings Breakdown + 8. Payment Methods + 9. Monthly Earnings */}
      <motion.div className="grid grid-cols-1 lg:grid-cols-3 gap-4" variants={container} initial="hidden" animate="show">
        <motion.div variants={item}>
          <GlassCard className="p-5 interactive-glass">
            <h3 className="text-sm font-semibold text-[#18221C] mb-3">Earnings Breakdown</h3>
            <motion.div
              className="space-y-2.5"
              initial="hide" animate="show"
              variants={{ hide: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.08, delayChildren: 0.15 } } }}
            >
              <motion.div variants={{ hide: { opacity: 0, x: -8 }, show: { opacity: 1, x: 0 } }} className="flex justify-between text-sm"><span className="text-[#687268]">Gross Sales</span><motion.span whileHover={{ color: '#3F6B3F' }} className="font-mono text-[#18221C]">{formatter.format(earningsBreakdown.grossSales)}</motion.span></motion.div>
              <motion.div variants={{ hide: { opacity: 0, x: -8 }, show: { opacity: 1, x: 0 } }} className="flex justify-between text-sm"><span className="text-[#687268]">Platform Fees</span><span className="font-mono text-red-600">-{formatter.format(earningsBreakdown.platformFees)}</span></motion.div>
              <motion.div variants={{ hide: { opacity: 0, x: -8 }, show: { opacity: 1, x: 0 } }} className="flex justify-between text-sm"><span className="text-[#687268]">Other Charges</span><span className="font-mono text-red-600">-{formatter.format(earningsBreakdown.otherCharges)}</span></motion.div>
              <motion.div variants={{ hide: { opacity: 0, x: -8 }, show: { opacity: 1, x: 0 } }} className="border-t border-[rgba(30,50,30,0.1)] pt-2 flex justify-between text-sm font-semibold"><span className="text-[#18221C]">Net Earnings</span><motion.span whileHover={{ scale: 1.05, color: '#16a34a' }} className="font-mono text-emerald-700">{formatter.format(earningsBreakdown.netEarnings)}</motion.span></motion.div>
            </motion.div>
          </GlassCard>
        </motion.div>

        <motion.div variants={item}>
          <GlassCard className="p-5 interactive-glass">
            <h3 className="text-sm font-semibold text-[#18221C] mb-3">Payment Methods</h3>
            <motion.div
              className="space-y-2.5"
              initial="hide" animate="show"
              variants={{ hide: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.06, delayChildren: 0.1 } } }}
            >
              {paymentMethods.map((pm, i) => (
                <motion.div
                  key={i}
                  variants={{ hide: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0 } }}
                  transition={{ duration: 0.3 }}
                  whileHover={{ scale: 1.02, x: 4 }}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-[#F5F6EF] transition-colors cursor-pointer"
                >
                  <motion.div
                    animate={{ rotate: pm.verified ? 360 : 0 }}
                    transition={{ duration: 0.4 }}
                    className="w-9 h-9 rounded-lg bg-white flex items-center justify-center border border-[rgba(30,50,30,0.08)]"
                  >
                    {pm.type === 'BANK_ACCOUNT' ? <Banknote className="w-4 h-4 text-[#3F6B3F]" /> : <Wallet className="w-4 h-4 text-[#3F6B3F]" />}
                  </motion.div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <motion.span className="text-sm font-medium text-[#18221C] truncate" whileHover={{ color: '#3F6B3F' }}>{pm.identifier}</motion.span>
                      {pm.primary && <span className="text-[9px] px-1.5 py-0.5 bg-[#9CCB45]/20 text-[#3F6B3F] rounded-full font-medium">Primary</span>}
                    </div>
                    <span className="text-xs text-[#687268]">{pm.type === 'BANK_ACCOUNT' ? 'Bank Account' : 'UPI'}</span>
                  </div>
                  {pm.verified && <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.2 + i * 0.1, duration: 0.3 }}><CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" /></motion.div>}
                </motion.div>
              ))}
            </motion.div>
          </GlassCard>
        </motion.div>

        <motion.div variants={item}>
          <GlassCard className="p-5 interactive-glass">
            <h3 className="text-sm font-semibold text-[#18221C] mb-3">Monthly Earnings</h3>
            <div className="space-y-2">
              {monthlyEarnings.slice(-4).map((m) => (
                <div key={m.month} className="flex items-center gap-3">
                  <span className="text-xs text-[#687268] w-10">{m.month}</span>
                  <div className="flex-1 h-2 bg-[#EEF3E8] rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-[#3F6B3F] rounded-full"
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, (m.earnings / Math.max(1, Math.max(...monthlyEarnings.map((x) => x.earnings)))) * 100)}%` }}
                      transition={{ duration: 0.8, delay: 0.1 + monthlyEarnings.slice(-4).indexOf(m) * 0.1, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }}
                    />
                  </div>
                  <motion.span
                    className="text-xs font-mono text-[#18221C] w-14 text-right"
                    whileHover={{ scale: 1.05, color: '#3F6B3F' }}
                  >
                    ₹{(m.earnings / 100000).toFixed(1)}L
                  </motion.span>
                </div>
              ))}
            </div>
          </GlassCard>
        </motion.div>
      </motion.div>

      {/* 10. Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A938A]" />
          <input
            type="text"
            placeholder="Search by transaction, order, buyer, crop..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]">
            <option value="ALL">All Status</option>
            <option value="PAID">Paid</option>
            <option value="PENDING">Pending</option>
            <option value="ESCROW">In Escrow</option>
            <option value="PROCESSING">Processing</option>
            <option value="REFUNDED">Refunded</option>
          </select>
          <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value as DateFilter)}
            className="h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]">
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
          {(searchQuery || statusFilter !== 'ALL' || dateFilter !== 'all') && (
            <button onClick={() => { setSearchQuery(''); setStatusFilter('ALL'); setDateFilter('all'); }}
              className="h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm text-[#687268] hover:text-[#18221C] flex items-center gap-1">
              <X className="w-3.5 h-3.5" /> Clear
            </button>
          )}
        </div>
      </div>

      {/* 4. Pending Payments */}
      {filteredPayments.filter((p) => p.status === 'ESCROW' || p.status === 'PENDING' || p.status === 'PROCESSING').length > 0 && (
        <motion.div
          className="mb-6"
          initial="hide"
          animate="show"
          variants={{
            hide: { opacity: 0, y: 10 },
            show: { opacity: 1, y: 0, transition: { staggerChildren: 0.08, delayChildren: 0.1 } }
          }}
        >
          <motion.h3 variants={{ hide: { opacity: 0, x: -10 }, show: { opacity: 1, x: 0 } }} className="text-base font-semibold text-[#18221C] mb-3">Needs Attention</motion.h3>
          <motion.div className="grid grid-cols-1 md:grid-cols-2 gap-4" variants={{ show: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } } }}>
            {filteredPayments.filter((p) => p.status === 'ESCROW' || p.status === 'PENDING' || p.status === 'PROCESSING').map((p) => (
              <motion.div
                key={p.id}
                variants={{ show: { opacity: 1, y: 0 }, hide: { opacity: 0, y: 10 } }}
                transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                whileHover={{ y: -3, boxShadow: '0 12px 30px rgba(37,56,45,0.1)' }}
                className={`rounded-2xl border p-4 ${STATUS_CONFIG[p.status].bg} cursor-pointer transition-all`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-mono text-[#687268]">{p.orderId}</span>
                  <motion.span
                    whileHover={{ scale: 1.05 }}
                    className={`text-xs font-medium px-2 py-0.5 rounded-full border ${STATUS_CONFIG[p.status].bg} ${STATUS_CONFIG[p.status].color}`}
                  >
                    {STATUS_CONFIG[p.status].label}
                  </motion.span>
                </div>
                <div className="text-sm font-medium text-[#18221C]">{p.buyer} · {p.buyerLocation}</div>
                <div className="text-xs text-[#687268] mt-0.5">{p.crop} · {p.quantity} kg</div>
                <div className="flex items-center justify-between mt-3">
                  <span className="text-lg font-bold font-mono text-[#18221C]">{formatter.format(p.amount)}</span>
                  <motion.button
                    onClick={() => openDetail(p)}
                    whileHover={{ x: 3 }}
                    whileTap={{ scale: 0.95 }}
                    transition={{ duration: 0.2 }}
                    className="text-xs text-[#3F6B3F] font-medium flex items-center gap-1 hover:underline"
                  >
                    View Details <ChevronRight className="w-3.5 h-3.5" />
                  </motion.button>
                </div>
                <motion.div
                  className="text-xs text-[#687268] mt-1.5"
                  initial={{ opacity: 0.6 }}
                  whileHover={{ opacity: 1 }}
                >
                  {p.status === 'ESCROW' ? `Expected release: ${p.expectedReleaseDate}` :
                   p.status === 'PROCESSING' ? 'Delivery in progress' :
                   'Awaiting order confirmation'}
                </motion.div>
              </motion.div>
            ))}
          </motion.div>
        </motion.div>
      )}

      {/* 5. Recent Transactions */}
      <motion.div variants={item}>
        <GlassCard className="p-0 overflow-hidden interactive-glass">
          <div className="p-5 border-b border-[rgba(30,50,30,0.08)]">
            <div className="flex items-center justify-between">
              <motion.h3
                className="text-base font-semibold text-[#18221C]"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: 0.1 }}
              >
                Recent Transactions
              </motion.h3>
              <motion.button
                whileHover={{ scale: 1.05, x: 2 }}
                whileTap={{ scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="text-xs text-[#3F6B3F] font-medium flex items-center gap-1 hover:underline"
              >
                <Download className="w-3.5 h-3.5" /> Statement
              </motion.button>
            </div>

            {/* Check-all toolbar */}
            <div className="flex flex-wrap items-center gap-3 mt-3">
              <CheckAllCheckbox
                summary={selection.summary}
                onToggleAll={selection.toggleAll}
                noun="transactions"
                testId="transactions-check-all"
              />
              <span className="text-xs text-[#8A938A] font-mono" data-testid="transactions-rowcount">
                {filteredPayments.length} of {payments.length} transactions shown
              </span>
            </div>
          </div>

          <div className="px-5 pt-4 space-y-3">
            <CheckAllStatus
              summary={selection.summary}
              selectedIds={selection.selected}
              idPrefix="transactions-check-all"
            />

            <CheckAllBar
              summary={selection.summary}
              noun="transaction"
              onClear={selection.clear}
              onInvert={selection.invert}
              idPrefix="transactions-check-all"
              actions={
                <button
                  onClick={bulkStatement}
                  className="h-8 px-3 rounded-lg bg-[#3F6B3F] text-white text-xs font-medium hover:bg-[#2d5a3d]"
                  data-testid="transactions-bulk-statement"
                >
                  Download statement
                </button>
              }
            />

            {bulkNotice && (
              <div
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
                data-testid="transactions-bulk-notice"
              >
                {bulkNotice}
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[rgba(30,50,30,0.08)] bg-[#FAFAF5]">
                  <th className="px-5 py-3 w-10">
                    <Checkbox
                      checked={selection.summary.all}
                      indeterminate={selection.summary.some}
                      onChange={selection.toggleAll}
                      label={selection.summary.all ? 'Deselect all transactions' : 'Select all transactions'}
                      size="md"
                      testId="transactions-head-checkbox"
                    />
                  </th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-[#687268]">Transaction</th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-[#687268]">Order</th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-[#687268] hidden md:table-cell">Buyer</th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-[#687268] hidden lg:table-cell">Crop</th>
                  <th className="text-right px-5 py-3 text-xs font-medium text-[#687268]">Amount</th>
                  <th className="text-center px-5 py-3 text-xs font-medium text-[#687268]">Status</th>
                  <th className="text-center px-5 py-3 text-xs font-medium text-[#687268] hidden sm:table-cell">Method</th>
                  <th className="text-right px-5 py-3 text-xs font-medium text-[#687268] hidden lg:table-cell">Date</th>
                  <th className="text-center px-5 py-3 text-xs font-medium text-[#687268]"></th>
                </tr>
              </thead>
              <tbody>
                {filteredPayments.length === 0 ? (
                  <tr><td colSpan={10} className="px-5 py-8 text-center text-sm text-[#8A938A]">No transactions match your filters.</td></tr>
                ) : filteredPayments.map((p, idx) => (
                  <motion.tr
                    key={p.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                    whileHover={{ backgroundColor: 'rgba(231, 236, 226, 0.4)' }}
                    className={`border-b border-[rgba(30,50,30,0.05)] table-row-interactive ${
                      selection.selectedSet.has(p.id) ? 'bg-[#EEF3E8]' : ''
                    }`}
                    data-testid="transaction-row"
                    data-row-id={p.id}
                    data-checked={selection.selectedSet.has(p.id) ? 'true' : 'false'}
                  >
                    <td className="px-5 py-3">
                      <Checkbox
                        checked={selection.selectedSet.has(p.id)}
                        onChange={() => selection.toggle(p.id)}
                        label={`Select transaction ${p.transactionId}`}
                        testId={`transaction-check-${p.id}`}
                      />
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-[#18221C]">{p.transactionId}</td>
                    <td className="px-5 py-3 text-[#18221C]">{p.orderId}</td>
                    <td className="px-5 py-3 text-[#18221C] hidden md:table-cell">{p.buyer}</td>
                    <td className="px-5 py-3 text-[#687268] hidden lg:table-cell">{p.crop}</td>
                    <td className="px-5 py-3 text-right font-mono font-medium text-[#18221C]">{formatter.format(p.amount)}</td>
                    <td className="px-5 py-3 text-center">
                      <motion.span
                        whileHover={{ scale: 1.05 }}
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${STATUS_CONFIG[p.status].bg} ${STATUS_CONFIG[p.status].color}`}
                      >
                        {STATUS_CONFIG[p.status].label}
                      </motion.span>
                    </td>
                    <td className="px-5 py-3 text-center text-[#687268] hidden sm:table-cell">{p.method === 'BANK_TRANSFER' ? 'Bank' : p.method}</td>
                    <td className="px-5 py-3 text-right text-[#687268] hidden lg:table-cell">{p.createdAt}</td>
                    <td className="px-5 py-3 text-center">
                      <motion.button
                        onClick={() => openDetail(p)}
                        whileHover={{ scale: 1.1, backgroundColor: '#3F6B3F', color: '#FFFFFF' }}
                        whileTap={{ scale: 0.9 }}
                        transition={{ duration: 0.2 }}
                        className="w-7 h-7 rounded-lg bg-[#EEF3E8] text-[#687268] flex items-center justify-center transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </motion.button>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      </motion.div>

      {/* 12. Quick Actions */}
      <motion.div className="flex flex-wrap gap-3" variants={container} initial="hidden" animate="show">
        <motion.button
          variants={item}
          onClick={() => (window.location.href = '/farmer/orders')}
          whileHover={{ y: -2, borderColor: '#3F6B3F' }}
          whileTap={{ scale: 0.97 }}
          className="h-10 px-4 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] flex items-center gap-2 interactive-btn"
        >
          <ShoppingCart className="w-4 h-4 text-brand-primary" /> View Orders
        </motion.button>
        <motion.button
          variants={item}
          whileHover={{ y: -2, borderColor: '#3F6B3F' }}
          whileTap={{ scale: 0.97 }}
          className="h-10 px-4 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] flex items-center gap-2 interactive-btn"
        >
          <Download className="w-4 h-4 text-brand-primary" /> Download Statement
        </motion.button>
        <motion.button
          variants={item}
          whileHover={{ y: -2, borderColor: '#3F6B3F' }}
          whileTap={{ scale: 0.97 }}
          className="h-10 px-4 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] flex items-center gap-2 interactive-btn"
        >
          <CreditCard className="w-4 h-4 text-brand-primary" /> Manage Methods
        </motion.button>
        <motion.button
          variants={item}
          onClick={() => { setStatusFilter('PENDING'); }}
          whileHover={{ y: -2, borderColor: '#F59E0B' }}
          whileTap={{ scale: 0.97 }}
          className="h-10 px-4 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] flex items-center gap-2 interactive-btn"
        >
          <Clock className="w-4 h-4 text-amber-500" /> Pending Payments
        </motion.button>
      </motion.div>

      {/* 6. Payment Detail Modal */}
      <AnimatePresence>
        {showDetail && selectedPayment && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowDetail(false)}
          >
            <motion.div
              className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto"
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
            >
              <motion.div
                className="flex items-center justify-between p-5 border-b border-[rgba(30,50,30,0.08)]"
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
              >
                <h3 className="text-base font-semibold text-[#18221C]">Payment Details</h3>
                <motion.button
                  onClick={() => setShowDetail(false)}
                  whileHover={{ rotate: 90, scale: 1.1 }}
                  whileTap={{ scale: 0.9 }}
                  className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center hover:bg-[#E7ECE2]"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </motion.div>
              <motion.div
                className="p-5 space-y-4"
                initial="hidden"
                animate="show"
                variants={container}
              >
                <motion.div className="flex items-center justify-between" variants={item}>
                  <motion.span
                    whileHover={{ scale: 1.05 }}
                    className={`text-xs font-medium px-2.5 py-1 rounded-full border ${STATUS_CONFIG[selectedPayment.status].bg} ${STATUS_CONFIG[selectedPayment.status].color}`}
                  >
                    {STATUS_CONFIG[selectedPayment.status].label}
                  </motion.span>
                  <motion.span
                    className="text-2xl font-bold font-mono text-[#18221C]"
                    whileHover={{ scale: 1.05, color: '#3F6B3F' }}
                  >
                    {formatter.format(selectedPayment.amount)}
                  </motion.span>
                </motion.div>
                <motion.div variants={item} className="grid grid-cols-2 gap-3 text-sm">
                  <motion.div whileHover={{ x: 2 }}><span className="text-xs text-[#687268] block">Transaction ID</span><motion.span className="font-mono text-[#18221C]" whileHover={{ color: '#3F6B3F' }}>{selectedPayment.transactionId}</motion.span></motion.div>
                  <motion.div whileHover={{ x: 2 }}><span className="text-xs text-[#687268] block">Order ID</span><span className="text-[#18221C]">{selectedPayment.orderId}</span></motion.div>
                  <motion.div whileHover={{ x: 2 }}><span className="text-xs text-[#687268] block">Buyer</span><span className="text-[#18221C]">{selectedPayment.buyer} · {selectedPayment.buyerLocation}</span></motion.div>
                  <motion.div whileHover={{ x: 2 }}><span className="text-xs text-[#687268] block">Crop</span><span className="text-[#18221C]">{selectedPayment.crop} · {selectedPayment.quantity}kg</span></motion.div>
                  <motion.div whileHover={{ x: 2 }}><span className="text-xs text-[#687268] block">Method</span><span className="text-[#18221C]">{selectedPayment.method === 'BANK_TRANSFER' ? 'Bank Transfer' : selectedPayment.method}</span></motion.div>
                  <motion.div whileHover={{ x: 2 }}><span className="text-xs text-[#687268] block">Date</span><motion.span className="text-[#18221C]" whileHover={{ color: '#3F6B3F' }}>{selectedPayment.createdAt}</motion.span></motion.div>
                </motion.div>
                <motion.div variants={item}>
                  <motion.div
                    className="rounded-xl bg-[#F5F6EF] p-3 space-y-1.5 text-sm"
                    whileHover={{ backgroundColor: 'rgba(63,107,63,0.08)' }}
                  >
                    <div className="flex justify-between"><span className="text-[#687268]">Gross Amount</span><span className="font-mono text-[#18221C]">{formatter.format(selectedPayment.amount)}</span></div>
                    <div className="flex justify-between"><span className="text-[#687268]">Platform Fee</span><span className="font-mono text-red-600">-{formatter.format(selectedPayment.platformFee)}</span></div>
                    <div className="border-t border-[rgba(30,50,30,0.1)] pt-1.5 flex justify-between font-semibold"><span className="text-[#18221C]">Net Received</span><motion.span className="font-mono text-emerald-700" whileHover={{ scale: 1.05 }}>{formatter.format(selectedPayment.netAmount)}</motion.span></div>
                  </motion.div>
                </motion.div>
                <motion.div variants={item}>
                  <span className="text-xs font-medium text-[#687268] uppercase tracking-wide block mb-2">Payment Timeline</span>
                  <motion.div
                    className="space-y-2"
                    initial="hide" animate="show"
                    variants={{
                      hide: { opacity: 0 },
                      show: { opacity: 1, transition: { staggerChildren: 0.08, delayChildren: 0.1 } }
                    }}
                  >
                    {['Payment Initiated', 'Secured', 'In Escrow', 'Delivery Confirmed', 'Released'].map((step, i) => {
                      const completed = i <= 3;
                      return (
                        <motion.div
                          key={step}
                          variants={{ hide: { opacity: 0, x: -6 }, show: { opacity: 1, x: 0 } }}
                          transition={{ duration: 0.3, delay: i * 0.08 }}
                          className="flex items-center gap-2.5"
                        >
                          <motion.div
                            className={`w-5 h-5 rounded-full flex items-center justify-center ${completed ? 'bg-emerald-500' : 'bg-[#E7ECE2]'}`}
                            animate={{ scale: completed ? 1.1 : 1 }}
                            transition={{ duration: 0.4, delay: 0.2 + i * 0.08 }}
                          >
                            {completed ? <CheckCircle className="w-3 h-3 text-white" /> : <div className="w-2 h-2 rounded-full bg-[#8A938A]" />}
                          </motion.div>
                          <motion.span
                            className={`text-sm ${completed ? 'text-[#18221C]' : 'text-[#8A938A]'}`}
                            whileHover={{ color: completed ? '#3F6B3F' : '#8A938A' }}
                          >
                            {step}
                          </motion.span>
                        </motion.div>
                      );
                    })}
                  </motion.div>
                </motion.div>
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default PaymentsPage;
