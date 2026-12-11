import React, { useState, useMemo, useCallback } from 'react';
import { toast } from './ui';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import {
  Search, Download, CreditCard, Wallet, Clock, CheckCircle,
  AlertCircle, Eye, X, IndianRupee, ChevronRight, ArrowUpRight,
  ArrowDownRight, RefreshCw, FileText, Shield, Copy, ExternalLink,
  AlertTriangle, Lock, Unlock,
} from 'lucide-react';
import { useBuyerPayments, type PaymentRow } from './buyerLive';
import { httpEscrow, httpPayments } from '../../system/http';
import { downloadDocument } from '../../system/api-client';
import { syncNow } from '../../system/backend-sync';
import { db, emit } from '../../system/store';
import { CheckAllBar, CheckAllStatus, Checkbox, useSelection } from '../selection';

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  COMPLETED: { label: 'Completed', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  PENDING: { label: 'Pending', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  ESCROW: { label: 'In Escrow', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  REFUNDED: { label: 'Refunded', color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200' },
  FAILED: { label: 'Failed', color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
};

const DELIVERY_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  PENDING: { label: 'Pending', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  SHIPPED: { label: 'Shipped', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  DELIVERED: { label: 'Delivered', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  CONFIRMED: { label: 'Confirmed', color: 'text-green-700', bg: 'bg-green-50 border-green-200' },
};

const ESCROW_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  NONE: { label: 'None', color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200' },
  HELD: { label: 'Held', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  RELEASED: { label: 'Released', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  REFUNDED: { label: 'Refunded', color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200' },
};

const compactFormatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const formatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/**
 * Optimistically mirrors a payment state change into the shared store.
 *
 * The backend remains the source of truth: callers always run `syncNow()`
 * afterwards, which replaces this row (and the real blockchain hash) with the
 * server's version. This helper deliberately does NOT invent a blockchain
 * record - the old version pushed a random hash, which made the ledger look
 * written when nothing had been persisted.
 */
function applyPaymentState(paymentId: string, status: 'PAID' | 'REFUNDED') {
  const p = db.payments.find((x) => x.id === paymentId);
  if (!p) return false;
  p.status = status;
  if (status === 'PAID') p.paidAt = new Date().toISOString().slice(0, 10);
  emit();
  return true;
}

/** Download a CSV built from the real payment rows currently on screen. */
function downloadPaymentsCsv(rows: PaymentRow[], filename: string) {
  const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const header = ['Order', 'Supplier', 'Crop', 'Quantity', 'Amount', 'Status', 'Method', 'Escrow', 'Date'];
  const body = rows.map((p) => [
    p.orderNumber ?? p.orderId, p.sellerName, p.crop, p.quantity, p.amount, p.status, p.method, p.escrowStatus, p.paidAt || p.date,
  ]);
  const csv = [header, ...body].map((line) => line.map(escape).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const BuyerPayments: React.FC = () => {
  const payments = useBuyerPayments();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedPayment, setSelectedPayment] = useState<PaymentRow | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<PaymentRow | null>(null);
  const [disputeReason, setDisputeReason] = useState('');

  const stats = useMemo(() => {
    const completed = payments.filter(p => p.status === 'COMPLETED');
    const pending = payments.filter(p => p.status === 'PENDING');
    const escrow = payments.filter(p => p.status === 'ESCROW');
    const totalSpend = payments.reduce((s, p) => s + p.amount, 0);
    const completedAmount = completed.reduce((s, p) => s + p.amount, 0);
    const pendingAmount = pending.reduce((s, p) => s + p.amount, 0);
    const escrowAmount = escrow.reduce((s, p) => s + p.amount, 0);
    return { totalSpend, completedAmount, pendingAmount, escrowAmount, completedCount: completed.length, pendingCount: pending.length };
  }, [payments]);

  const filteredPayments = useMemo(() => {
    let result = payments;
    if (statusFilter !== 'ALL') result = result.filter(p => p.status === statusFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(p =>
        p.orderId.toLowerCase().includes(q) ||
        p.sellerName.toLowerCase().includes(q) ||
        p.crop.toLowerCase().includes(q) ||
        p.transactionId.toLowerCase().includes(q)
      );
    }
    return result;
  }, [payments, statusFilter, searchQuery]);

  // Check-all selection over the filtered payment history. `allIds` is the full
  // ledger so picks survive a status-filter change and the readout can report
  // how many sit outside the current view.
  const filteredIds = useMemo(() => filteredPayments.map((p) => p.id), [filteredPayments]);
  const allPaymentIds = useMemo(() => payments.map((p) => p.id), [payments]);
  const {
    selected: selectedIds,
    selectedSet,
    summary,
    toggle: toggleOne,
    toggleAll,
    clear: clearSelection,
    invert: invertSelection,
  } = useSelection({ ids: filteredIds, allIds: allPaymentIds });

  const handleRowCheck = useCallback(
    (id: string, next: boolean) => {
      if (next !== selectedSet.has(id)) toggleOne(id);
    },
    [selectedSet, toggleOne],
  );

  // Monthly spend is derived from the shared store so the chart always agrees
  // with the payment table below it.
  const chartData = useMemo(() => {
    const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const buckets = new Map<string, { spend: number; orders: number }>();
    payments.forEach((p) => {
      const key = (p.date || '').slice(0, 7);
      if (!key) return;
      const cur = buckets.get(key) ?? { spend: 0, orders: 0 };
      cur.spend += p.amount;
      cur.orders += 1;
      buckets.set(key, cur);
    });
    const keys = [...buckets.keys()].sort().slice(-8);
    return keys.map((k) => ({
      month: MONTH_ABBR[Number(k.slice(5, 7)) - 1] ?? k,
      spend: buckets.get(k)!.spend,
      orders: buckets.get(k)!.orders,
    }));
  }, [payments]);

  /**
   * Pay for an order.
   *
   * Calls the real backend route POST /orders/:orderId/pay, which records the
   * payment and locks the funds in escrow. A failed request is surfaced to the
   * buyer instead of being papered over with a fake "PAID" row.
   */
  const handlePayNow = async (payment: PaymentRow) => {
    setActionLoading(payment.id);
    try {
      const res: any = await httpPayments.initiatePayment(payment.orderId, payment.method || 'UPI');
      if (res?.success === false) throw new Error(res?.message || res?.error || 'Payment failed');
      applyPaymentState(payment.id, 'PAID');
      await syncNow();
      toast.success('Payment secured in escrow.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReleaseEscrow = async (payment: PaymentRow) => {
    setActionLoading(payment.id);
    try {
      // The state machine is HELD → DELIVERY_VERIFIED → RELEASED. Calling
      // release directly on a HELD escrow returned an error, which made the
      // "Release" button look broken even though the order was valid.
      const escrow: any = await httpEscrow.getEscrow(payment.orderId);
      const status = escrow?.status ?? escrow?.data?.status;
      if (status === 'HELD') {
        const verified: any = await httpEscrow.verifyDelivery(payment.orderId);
        if (verified?.success === false) throw new Error(verified?.message || 'Delivery verification failed');
      }
      const res: any = await httpEscrow.releaseFunds(payment.orderId);
      if (res?.success === false) throw new Error(res?.message || res?.error || 'Release failed');
      applyPaymentState(payment.id, 'PAID');
      await syncNow();
      setSelectedPayment(null);
      toast.success('Escrow released to the seller.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Escrow release failed');
    } finally {
      setActionLoading(null);
    }
  };

  const submitDispute = async (payment: PaymentRow, reason: string) => {
    if (!reason.trim()) {
      toast.error('Please enter a dispute reason');
      return;
    }
    setActionLoading(payment.id);
    try {
      const res: any = await httpEscrow.raiseDispute(payment.orderId, reason);
      if (res?.success === false) throw new Error(res?.message || res?.error || 'Dispute failed');
      applyPaymentState(payment.id, 'REFUNDED');
      await syncNow();
      setSelectedPayment(null);
      setDisputeTarget(null);
      setDisputeReason('');
      toast.success('Dispute raised. Funds remain frozen until review.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Dispute failed');
    } finally {
      setActionLoading(null);
    }
  };

  const downloadReceipt = async (payment: PaymentRow) => {
    try {
      const filename = await downloadDocument(
        `/payments/${payment.id}/receipt.pdf`,
        `receipt-${payment.orderId}.pdf`,
      );
      toast.success(`${filename} saved.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Receipt download failed');
    }
  };

  const downloadInvoice = async (payment: PaymentRow) => {
    try {
      const filename = await downloadDocument(
        `/orders/${payment.orderId}/invoice.pdf`,
        `invoice-${payment.orderId}.pdf`,
      );
      toast.success(`${filename} saved.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invoice download failed');
    }
  };

  const downloadSelectedReceipts = async () => {
    const rows = payments.filter((p) => selectedIds.includes(p.id));
    if (!rows.length) return;
    let saved = 0;
    for (const payment of rows) {
      try {
        await downloadDocument(`/payments/${payment.id}/receipt.pdf`, `receipt-${payment.orderId}.pdf`);
        saved += 1;
      } catch {
        // Keep going: one bad row must not block the rest of the batch.
      }
    }
    clearSelection();
    if (saved) toast.success(`${saved} receipt${saved === 1 ? '' : 's'} saved.`);
    if (saved < rows.length) toast.error(`${rows.length - saved} receipt(s) could not be downloaded.`);
  };

  const openDispute = (payment: PaymentRow) => setDisputeTarget(payment);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[#18221C]">Payments</h1>
          <p className="text-xs text-[#687268]">Manage procurement payments and track spending</p>
          <p className="text-[11px] text-amber-700 mt-0.5">Simulated payments in this demo — escrow is ledger-tracked in the database; no real money moves until a payment provider is connected.</p>
        </div>
        <button onClick={() => { downloadPaymentsCsv(payments, 'kisannexus-payment-statement.csv'); toast.success('Payment statement downloaded.'); }} className="h-10 px-4 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] hover:border-[#3F6B3F] flex items-center gap-2">
          <Download className="w-4 h-4" /> Statement
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#687268] uppercase tracking-wide">Total Procurement Spend</span>
            <IndianRupee className="w-4 h-4 text-[#3F6B3F]" />
          </div>
          <div className="text-2xl font-bold text-[#18221C] font-mono">{compactFormatter.format(stats.totalSpend)}</div>
          <span className="text-xs text-[#687268] mt-1">All time</span>
        </div>
        <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#687268] uppercase tracking-wide">Completed</span>
            <CheckCircle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-[#18221C] font-mono">{compactFormatter.format(stats.completedAmount)}</div>
          <span className="text-xs text-[#687268] mt-1">{stats.completedCount} payments</span>
        </div>
        <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#687268] uppercase tracking-wide">In Escrow</span>
            <Shield className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-[#18221C] font-mono">{compactFormatter.format(stats.escrowAmount)}</div>
          <span className="text-xs text-[#687268] mt-1">Secured payments</span>
        </div>
        <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#687268] uppercase tracking-wide">Pending</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-[#18221C] font-mono">{compactFormatter.format(stats.pendingAmount)}</div>
          <span className="text-xs text-[#687268] mt-1">{stats.pendingCount} awaiting</span>
        </div>
      </div>

      {/* Monthly Spending Chart */}
      <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5">
        <h3 className="text-base font-semibold text-[#18221C] mb-4">Monthly Spending</h3>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="spendGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3F6B3F" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3F6B3F" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(30,50,30,0.08)" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#8A938A' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#8A938A' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} />
              <Tooltip formatter={(value: number) => formatter.format(value)} />
              <Area type="monotone" dataKey="spend" stroke="#3F6B3F" strokeWidth={2} fill="url(#spendGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A938A]" />
          <input type="text" placeholder="Search by order, FPO, crop, transaction..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]">
          <option value="ALL">All Status</option>
          <option value="COMPLETED">Completed</option>
          <option value="PENDING">Pending</option>
          <option value="ESCROW">In Escrow</option>
          <option value="REFUNDED">Refunded</option>
        </select>
      </div>

      {/* Pending Payments */}
      {filteredPayments.filter(p => p.status === 'PENDING').length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-[#18221C] mb-3 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-500" /> Pending Payments
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredPayments.filter(p => p.status === 'PENDING').map(p => (
              <div key={p.id} className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-mono text-[#687268]">{p.orderNumber ?? p.orderId}</span>
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">Pending</span>
                </div>
                <div className="text-sm font-medium text-[#18221C]">{p.sellerName}</div>
                <div className="text-xs text-[#687268]">{p.crop} · {p.quantity.toLocaleString()} kg</div>
                <div className="flex items-center justify-between mt-3">
                  <span className="text-lg font-bold font-mono text-[#18221C]">{formatter.format(p.amount)}</span>
                  <button
                    onClick={() => handlePayNow(p)}
                    disabled={actionLoading === p.id}
                    className="text-xs text-[#3F6B3F] font-medium flex items-center gap-1 hover:underline disabled:opacity-50"
                  >
                    {actionLoading === p.id ? 'Processing…' : 'Pay Now'} <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Check-all selection state: raw tri-state, counts and live ids, so the
          behaviour is verifiable on screen without opening devtools. */}
      <CheckAllStatus
        summary={summary}
        selectedIds={selectedIds}
        idPrefix="buyer-payments-check-all"
        testId="buyer-payments-check-all-status"
      />

      <CheckAllBar
        summary={summary}
        noun="payment"
        onClear={clearSelection}
        onInvert={invertSelection}
        idPrefix="buyer-payments-check-all"
        testId="buyer-payments-check-all-bar"
        actions={
          <>
            <button
              onClick={downloadSelectedReceipts}
              disabled={summary.count === 0}
              className="h-8 rounded-lg border border-border bg-white px-3 text-xs font-medium text-foreground hover:border-brand-primary disabled:opacity-50"
              data-testid="buyer-payments-bulk-download"
            >
              <span className="inline-flex items-center gap-1"><Download className="w-3 h-3" /> Receipts</span>
            </button>
            <button
              onClick={() => {
                const rows = payments.filter((p) => selectedIds.includes(p.id));
                downloadPaymentsCsv(rows.length ? rows : payments, 'kisannexus-payments-export.csv');
                toast.success(`Exported ${rows.length || payments.length} payment(s).`);
                clearSelection();
              }}
              className="h-8 rounded-lg bg-brand-deep px-3 text-xs font-medium text-white hover:bg-brand-primary"
              data-testid="buyer-payments-bulk-export"
            >
              Export
            </button>
          </>
        }
      />

      {/* Payment History Table */}
      <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white overflow-hidden">
        <div className="p-5 border-b border-[rgba(30,50,30,0.08)]">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#18221C]">Payment History</h3>
            <span className="text-xs text-[#687268]">{filteredPayments.length} transactions</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[rgba(30,50,30,0.08)] bg-[#FAFAF5]">
                <th className="px-5 py-3 w-10">
                  <Checkbox
                    checked={summary.all}
                    indeterminate={summary.some}
                    onChange={toggleAll}
                    label={`Select all ${filteredPayments.length} payments`}
                    testId="buyer-payments-head-checkbox"
                  />
                </th>
                <th className="text-left px-5 py-3 text-xs font-medium text-[#687268]">Order</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-[#687268]">FPO</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-[#687268] hidden md:table-cell">Crop</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-[#687268]">Amount</th>
                <th className="text-center px-5 py-3 text-xs font-medium text-[#687268]">Status</th>
                <th className="text-center px-5 py-3 text-xs font-medium text-[#687268] hidden sm:table-cell">Method</th>
                <th className="text-center px-5 py-3 text-xs font-medium text-[#687268] hidden lg:table-cell">Delivery</th>
                <th className="text-center px-5 py-3 text-xs font-medium text-[#687268] hidden lg:table-cell">Escrow</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-[#687268] hidden lg:table-cell">Date</th>
                <th className="text-center px-5 py-3 text-xs font-medium text-[#687268]"></th>
              </tr>
            </thead>
            <tbody>
              {filteredPayments.length === 0 ? (
                <tr><td colSpan={11} className="px-5 py-8 text-center text-sm text-[#8A938A]">No payments found.</td></tr>
              ) : filteredPayments.map(p => {
                const checked = selectedSet.has(p.id);
                return (
                <tr
                  key={p.id}
                  className={`border-b border-[rgba(30,50,30,0.05)] transition-colors ${checked ? 'bg-brand-subtle/70' : 'hover:bg-[#FAFAF5]'}`}
                  data-testid="buyer-payment-row"
                  data-row-id={p.id}
                  data-checked={checked ? 'true' : 'false'}
                >
                  <td className="px-5 py-3 w-10">
                    <Checkbox
                      checked={checked}
                      onChange={(next) => handleRowCheck(p.id, next)}
                      label={`Select payment ${p.orderId}`}
                      testId={`buyer-payment-check-${p.id}`}
                    />
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-[#18221C]">{p.orderNumber ?? p.orderId}</td>
                  <td className="px-5 py-3 text-[#18221C]">{p.sellerName}</td>
                  <td className="px-5 py-3 text-[#687268] hidden md:table-cell">{p.crop}</td>
                  <td className="px-5 py-3 text-right font-mono font-medium text-[#18221C]">{formatter.format(p.amount)}</td>
                  <td className="px-5 py-3 text-center">
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${STATUS_CONFIG[p.status]?.bg || ''} ${STATUS_CONFIG[p.status]?.color || ''}`}>
                      {STATUS_CONFIG[p.status]?.label || p.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-center text-[#687268] hidden sm:table-cell">{p.method}</td>
                  <td className="px-5 py-3 text-center hidden lg:table-cell">
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${DELIVERY_CONFIG[p.deliveryStatus]?.bg || ''} ${DELIVERY_CONFIG[p.deliveryStatus]?.color || ''}`}>
                      {DELIVERY_CONFIG[p.deliveryStatus]?.label || p.deliveryStatus}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-center hidden lg:table-cell">
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${ESCROW_CONFIG[p.escrowStatus]?.bg || ''} ${ESCROW_CONFIG[p.escrowStatus]?.color || ''}`}>
                      {ESCROW_CONFIG[p.escrowStatus]?.label || p.escrowStatus}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right text-[#687268] hidden lg:table-cell">{p.paidAt || p.date || '—'}</td>
                  <td className="px-5 py-3 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <button onClick={() => setSelectedPayment(p)} className="w-7 h-7 rounded-lg bg-[#EEF3E8] hover:bg-[#3F6B3F] hover:text-white flex items-center justify-center transition-colors">
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {p.status === 'ESCROW' && p.deliveryStatus === 'DELIVERED' && (
                        <button
                          onClick={() => handleReleaseEscrow(p)}
                          disabled={actionLoading === p.id}
                          className="w-7 h-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center justify-center transition-colors disabled:opacity-50"
                          title="Release Escrow">
                          <Unlock className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {p.status === 'ESCROW' && (
                        <button
                          onClick={() => openDispute(p)}
                          disabled={actionLoading === p.id}
                          className="w-7 h-7 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center transition-colors disabled:opacity-50"
                          title="Initiate Dispute">
                          <AlertTriangle className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap gap-3">
        <button onClick={downloadSelectedReceipts} className="h-10 px-4 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] hover:border-[#3F6B3F] flex items-center gap-2">
          <Download className="w-4 h-4" /> Download Receipts
        </button>
        <button onClick={() => { window.location.href = '/buyer/escrow'; }} className="h-10 px-4 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] hover:border-[#3F6B3F] flex items-center gap-2">
          <Shield className="w-4 h-4" /> Escrow Management
        </button>
        <button onClick={() => { window.location.href = '/buyer/orders'; }} className="h-10 px-4 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] hover:border-[#3F6B3F] flex items-center gap-2">
          <FileText className="w-4 h-4" /> View Invoices
        </button>
      </div>

      {/* Payment Detail Modal */}
      {selectedPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedPayment(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-[rgba(30,50,30,0.08)]">
              <h3 className="text-base font-semibold text-[#18221C]">Payment Details</h3>
              <button onClick={() => setSelectedPayment(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${STATUS_CONFIG[selectedPayment.status]?.bg || ''} ${STATUS_CONFIG[selectedPayment.status]?.color || ''}`}>
                  {STATUS_CONFIG[selectedPayment.status]?.label || selectedPayment.status}
                </span>
                <span className="text-2xl font-bold font-mono text-[#18221C]">{formatter.format(selectedPayment.amount)}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Order ID</span><span className="font-mono text-[#18221C]">{selectedPayment.orderNumber ?? selectedPayment.orderId}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Transaction ID</span><span className="font-mono text-[#18221C]">{selectedPayment.transactionId || '—'}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Supplier</span><span className="text-[#18221C]">{selectedPayment.sellerName}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Crop</span><span className="text-[#18221C]">{selectedPayment.crop} · {selectedPayment.quantity.toLocaleString()}kg</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Method</span><span className="text-[#18221C]">{selectedPayment.method}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Date</span><span className="font-mono text-[#18221C]">{selectedPayment.paidAt || selectedPayment.date || 'Pending'}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Delivery Status</span><span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${DELIVERY_CONFIG[selectedPayment.deliveryStatus]?.bg || ''} ${DELIVERY_CONFIG[selectedPayment.deliveryStatus]?.color || ''}`}>{DELIVERY_CONFIG[selectedPayment.deliveryStatus]?.label || selectedPayment.deliveryStatus}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Escrow Status</span><span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${ESCROW_CONFIG[selectedPayment.escrowStatus]?.bg || ''} ${ESCROW_CONFIG[selectedPayment.escrowStatus]?.color || ''}`}>{ESCROW_CONFIG[selectedPayment.escrowStatus]?.label || selectedPayment.escrowStatus}</span></div>
              </div>
              {selectedPayment.blockchainHash && (
                <div className="p-3 rounded-xl bg-[#F5F6EF] flex items-center justify-between">
                  <div>
                    <span className="text-xs text-[#687268] block">Blockchain Hash</span>
                    <span className="font-mono text-xs text-[#18221C]">{selectedPayment.blockchainHash.slice(0, 32)}...</span>
                  </div>
                  <button onClick={() => copyToClipboard(selectedPayment.blockchainHash)} className="w-8 h-8 rounded-lg bg-white border border-[rgba(30,50,30,0.12)] flex items-center justify-center hover:border-[#3F6B3F] transition-colors">
                    <Copy className="w-3.5 h-3.5 text-[#687268]" />
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                {selectedPayment.status === 'ESCROW' && selectedPayment.deliveryStatus === 'DELIVERED' && (
                  <button onClick={() => handleReleaseEscrow(selectedPayment)} disabled={actionLoading === selectedPayment.id} className="flex-1 h-10 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 flex items-center justify-center gap-2 disabled:opacity-50">
                    <Unlock className="w-4 h-4" /> Release Escrow
                  </button>
                )}
                {selectedPayment.status === 'ESCROW' && (
                  <button onClick={() => openDispute(selectedPayment)} disabled={actionLoading === selectedPayment.id} className="flex-1 h-10 rounded-xl bg-red-50 text-red-600 text-sm font-medium border border-red-200 hover:bg-red-100 flex items-center justify-center gap-2 disabled:opacity-50">
                    <AlertTriangle className="w-4 h-4" /> Initiate Dispute
                  </button>
                )}
                {selectedPayment.invoiceAvailable && (
                  <>
                    <button
                      onClick={() => downloadInvoice(selectedPayment)}
                      className="flex-1 h-10 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] flex items-center justify-center gap-2"
                    >
                      <FileText className="w-4 h-4" /> Invoice
                    </button>
                    <button
                      onClick={() => downloadReceipt(selectedPayment)}
                      className="flex-1 h-10 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4" /> Receipt
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dispute Reason Modal */}
      {disputeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => { setDisputeTarget(null); setDisputeReason(''); }}>
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#18221C]">Initiate Dispute</h3>
              <button onClick={() => { setDisputeTarget(null); setDisputeReason(''); }} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-sm text-[#687268] mb-3">Order <span className="font-mono text-[#18221C]">{disputeTarget.orderNumber ?? disputeTarget.orderId}</span></p>
            <textarea
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Describe the reason for this dispute..."
              rows={4}
              className="w-full rounded-xl border border-[rgba(30,50,30,0.15)] px-3 py-2 text-sm text-[#18221C] focus:outline-none focus:border-[#3F6B3F] resize-none"
            />
            <div className="flex gap-2 mt-4">
              <button onClick={() => { setDisputeTarget(null); setDisputeReason(''); }} className="flex-1 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] hover:border-[#3F6B3F]">Cancel</button>
              <button
                onClick={() => submitDispute(disputeTarget, disputeReason)}
                disabled={actionLoading === disputeTarget.id}
                className="flex-1 h-10 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50">
                Submit Dispute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BuyerPayments;
