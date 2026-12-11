import React, { useState, useMemo, useCallback } from 'react';
import { toast } from './ui';
import {
  Search, Filter, Download, IndianRupee, TrendingUp, TrendingDown,
  ArrowUpRight, ArrowDownRight, CheckCircle, Clock, AlertCircle,
  ChevronRight, X, CreditCard, Users, Building2, Shield, Lock, Unlock,
  AlertTriangle, Copy, ExternalLink,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { useFpoPayments, useFpoRevenueTrend, useFpoProfile, type FpoPaymentRow } from './fpoLive';
import { httpEscrow } from '../../system/http';
import { syncNow } from '../../system/backend-sync';
import { downloadDocument } from '../../system/api-client';
import { downloadCsv } from '../../system/csv';
import { CheckAllBar, CheckAllStatus, Checkbox, useSelection } from '../selection';

type PaymentTab = 'All' | 'Receivable' | 'Received' | 'Farmer Settlements' | 'Platform Fees';

const FpoPayments: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PaymentTab>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showSettings, setShowSettings] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<FpoPaymentRow | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<FpoPaymentRow | null>(null);
  const [disputeReason, setDisputeReason] = useState('');

  // Receivables, settlements and fees all derive from the shared store, so this
  // ledger is the buyer's payment list seen from the seller's side.
  const payments = useFpoPayments();
  const revenueTrend = useFpoRevenueTrend();
  const profile = useFpoProfile();

  const filteredPayments = useMemo(() => {
    let result = payments;
    if (activeTab === 'Receivable') result = result.filter(p => p.type === 'receivable');
    if (activeTab === 'Received') result = result.filter(p => p.type === 'received');
    if (activeTab === 'Farmer Settlements') result = result.filter(p => p.type === 'farmer_settlement');
    if (activeTab === 'Platform Fees') result = result.filter(p => p.type === 'platform_fee');
    if (statusFilter !== 'All') result = result.filter(p => p.status === statusFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(p =>
        p.id.toLowerCase().includes(q) ||
        p.orderId.toLowerCase().includes(q) ||
        (p.orderNumber && p.orderNumber.toLowerCase().includes(q)) ||
        (p.buyer && p.buyer.toLowerCase().includes(q)) ||
        (p.farmer && p.farmer.toLowerCase().includes(q))
      );
    }
    return result;
  }, [payments, activeTab, searchQuery, statusFilter]);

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

  // `useSelection` is owned by this screen, so clearing it also resets the
  // header checkbox and counter in one step.
  const clearAfterBulk = useCallback(() => clearSelection(), [clearSelection]);

  const handleRowCheck = useCallback(
    (id: string, next: boolean) => {
      if (next !== selectedSet.has(id)) toggleOne(id);
    },
    [selectedSet, toggleOne],
  );

  const stats = useMemo(() => ({
    totalReceivable: payments.filter(p => p.type === 'receivable').reduce((s, p) => s + p.amount, 0),
    totalReceived: payments.filter(p => p.type === 'received').reduce((s, p) => s + p.amount, 0),
    pendingSettlements: payments.filter(p => p.type === 'farmer_settlement' && p.status === 'Processing').reduce((s, p) => s + p.amount, 0),
    platformFees: payments.filter(p => p.type === 'platform_fee').reduce((s, p) => s + p.amount, 0),
  }), [payments]);

  const tabs: { key: PaymentTab; label: string }[] = [
    { key: 'All', label: 'All' },
    { key: 'Receivable', label: 'Receivable' },
    { key: 'Received', label: 'Received' },
    { key: 'Farmer Settlements', label: 'Farmer Settlements' },
    { key: 'Platform Fees', label: 'Platform Fees' },
  ];

  const handleReleaseEscrow = async (payment: FpoPaymentRow) => {
    setActionLoading(payment.id);
    try {
      const res = await httpEscrow.releaseFunds(payment.orderId);
      if (!res.success) {
        toast.error(res.message || 'Failed to release escrow');
        return;
      }
      await syncNow();
      setSelectedPayment(null);
      toast.success(res.message || 'Escrow released to the member farmer.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to release escrow');
    } finally {
      setActionLoading(null);
    }
  };

  const submitDispute = async (payment: FpoPaymentRow, reason: string) => {
    if (!reason.trim()) {
      toast.error('Please enter a dispute reason');
      return;
    }
    setActionLoading(payment.id);
    try {
      const res = await httpEscrow.raiseDispute(payment.orderId, reason);
      if (!res.success) {
        toast.error(res.message || 'Failed to raise dispute');
        return;
      }
      await syncNow();
      setSelectedPayment(null);
      toast.success(res.message || 'Dispute raised successfully');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to raise dispute');
    } finally {
      setActionLoading(null);
      setDisputeTarget(null);
      setDisputeReason('');
    }
  };

  const openDispute = (payment: FpoPaymentRow) => setDisputeTarget(payment);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const ESCROW_BADGE: Record<string, { label: string; color: string; bg: string }> = {
    NONE: { label: 'None', color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200' },
    INITIATED: { label: 'Initiated', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
    HELD: { label: 'Held', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
    DELIVERY_VERIFIED: { label: 'Delivery verified', color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200' },
    RELEASED: { label: 'Released', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
    REFUNDED: { label: 'Refunded', color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200' },
    DISPUTED: { label: 'Disputed', color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
  };

  const DELIVERY_BADGE: Record<string, { label: string; color: string; bg: string }> = {
    PENDING: { label: 'Pending', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
    SHIPPED: { label: 'Shipped', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
    DELIVERED: { label: 'Delivered', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
    CONFIRMED: { label: 'Confirmed', color: 'text-green-700', bg: 'bg-green-50 border-green-200' },
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Payments</h1>
          <p className="text-sm text-foreground-secondary mt-1">Track receivables, settlements, and platform fees</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={async () => {
              // Page-level action: save one invoice per listed order. Previously
              // this only showed a toast and produced no file.
              const orderIds = Array.from(new Set(payments.map((p) => p.orderId).filter(Boolean)));
              if (!orderIds.length) {
                toast.error('No invoices to download yet.');
                return;
              }
              let saved = 0;
              for (const orderId of orderIds) {
                try {
                  await downloadDocument(`/orders/${orderId}/invoice.pdf`, `invoice-${orderId}.pdf`);
                  saved += 1;
                } catch {
                  // One failed order must not abandon the rest.
                }
              }
              if (saved) toast.success(`Saved ${saved} invoice PDF${saved === 1 ? '' : 's'}.`);
              else toast.error('Invoice download failed.');
            }}
            className="px-4 py-2.5 bg-white border border-border rounded-lg text-sm font-medium text-foreground hover:bg-background-secondary transition-colors shadow-sm flex items-center gap-2"
          >
            <Download className="w-4 h-4" /> Download Invoice
          </button>
          <button onClick={() => setShowSettings(true)} className="px-4 py-2.5 bg-brand-deep text-white rounded-lg text-sm font-medium hover:bg-brand-primary transition-colors shadow-sm">
            Payment Settings
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl p-4 border border-amber-200 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-amber-600">Receivable</span>
            <TrendingUp className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-amber-700">₹{(stats.totalReceivable / 100000).toFixed(2)}L</div>
          <p className="text-[10px] text-foreground-secondary mt-1">From {payments.filter(p => p.type === 'receivable').length} orders</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-emerald-200 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-emerald-600">Received</span>
            <CheckCircle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-emerald-700">₹{(stats.totalReceived / 100000).toFixed(2)}L</div>
          <p className="text-[10px] text-foreground-secondary mt-1">{payments.filter(p => p.type === 'received').length} payments</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-blue-200 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-blue-600">Pending Settlements</span>
            <Clock className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-bold text-blue-700">₹{(stats.pendingSettlements / 1000).toFixed(1)}K</div>
          <p className="text-[10px] text-foreground-secondary mt-1">To farmers</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-border/70 shadow-card">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-foreground-secondary">Platform Fees</span>
            <Building2 className="w-4 h-4 text-foreground-muted" />
          </div>
          <div className="text-xl font-bold text-foreground">₹{stats.platformFees.toLocaleString()}</div>
          <p className="text-[10px] text-foreground-secondary mt-1">Total paid</p>
        </div>
      </div>

      {/* Revenue Chart */}
      <div className="bg-white rounded-2xl p-5 border border-border/70 shadow-card">
        <h3 className="font-bold text-foreground mb-4">Revenue Trend</h3>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={revenueTrend} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3F6B3F" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#3F6B3F" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#9CCB45" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#9CCB45" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} />
              <Tooltip contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, fontSize: 12 }}
                formatter={(v: any) => [`₹${(v / 1000).toFixed(1)}K`]} />
              <Area type="monotone" dataKey="revenue" stroke="#3F6B3F" strokeWidth={2} fill="url(#revGrad)" name="Revenue" />
              <Area type="monotone" dataKey="profit" stroke="#9CCB45" strokeWidth={2} fill="url(#profitGrad)" name="Profit" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground-muted" />
          <input
            type="text"
            placeholder="Search by payment ID, order, buyer, or farmer..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by payment status"
          className="h-10 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
        >
          <option value="All">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Processing">Processing</option>
          <option value="Completed">Completed</option>
          <option value="Overdue">Overdue</option>
        </select>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap border transition-colors ${
              activeTab === tab.key
                ? 'bg-brand-deep text-white border-brand-deep'
                : 'bg-white text-foreground-secondary border-border hover:border-brand-fresh'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Check-all selection state. The readout prints the raw tri-state, the
          counts and the actual ids so the behaviour can be verified on screen. */}
      <CheckAllStatus
        summary={summary}
        selectedIds={selectedIds}
        idPrefix="fpo-payments-check-all"
        testId="fpo-payments-check-all-status"
      />

      <CheckAllBar
        summary={summary}
        noun="payment"
        onClear={clearAfterBulk}
        onInvert={invertSelection}
        idPrefix="fpo-payments-check-all"
        testId="fpo-payments-check-all-bar"
        actions={
          <>
            <button
              onClick={() => {
                const picked = filteredPayments.filter((p) => selectedSet.has(p.id));
                if (!picked.length) {
                  toast.error('Select at least one payment to export.');
                  return;
                }
                const saved = downloadCsv(
                  picked,
                  [
                    { header: 'Payment', value: (p) => p.id },
                    { header: 'Type', value: (p) => p.type },
                    { header: 'Order', value: (p) => p.orderId },
                    { header: 'Party', value: (p) => p.buyer || p.farmer || '' },
                    { header: 'Amount (INR)', value: (p) => p.amount },
                    { header: 'Status', value: (p) => p.status },
                    { header: 'Delivery', value: (p) => p.deliveryStatus },
                    { header: 'Escrow', value: (p) => p.escrowStatus },
                    { header: 'Date', value: (p) => p.date },
                  ],
                  'fpo-payments-selection.csv',
                );
                toast.success(`Exported ${saved} payment${saved === 1 ? '' : 's'}.`);
                clearAfterBulk();
              }}
              className="h-8 rounded-lg border border-border bg-white px-3 text-xs font-medium text-foreground hover:border-brand-primary"
              data-testid="fpo-payments-bulk-export"
            >
              Export
            </button>
            <button
              onClick={() => {
                // Reconcile = compare each selected payment against its order's
                // escrow row and flag the ones that disagree.
                const picked = filteredPayments.filter((p) => selectedSet.has(p.id));
                if (!picked.length) {
                  toast.error('Select at least one payment to reconcile.');
                  return;
                }
                const mismatched = picked.filter(
                  (p) => p.status === 'Completed' && p.escrowStatus === 'HELD',
                );
                if (mismatched.length) {
                  toast.error(
                    `${mismatched.length} payment(s) settled while escrow is still held — review before closing.`,
                  );
                } else {
                  toast.success(`Reconciled ${picked.length} payment(s) — no mismatches.`);
                }
                clearAfterBulk();
              }}
              className="h-8 rounded-lg bg-brand-deep px-3 text-xs font-medium text-white hover:bg-brand-primary"
              data-testid="fpo-payments-bulk-reconcile"
            >
              Reconcile
            </button>
          </>
        }
      />

      {/* Payments Table */}
      <div className="bg-white rounded-2xl border border-border/70 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-background-secondary text-foreground-secondary text-xs uppercase tracking-wider border-b border-border/60">
                <th className="p-4 font-medium whitespace-nowrap w-10">
                  <Checkbox
                    checked={summary.all}
                    indeterminate={summary.some}
                    onChange={toggleAll}
                    label={`Select all ${filteredPayments.length} payments`}
                    testId="fpo-payments-head-checkbox"
                  />
                </th>
                <th className="p-4 font-medium whitespace-nowrap">Payment ID</th>
                <th className="p-4 font-medium whitespace-nowrap">Type</th>
                <th className="p-4 font-medium whitespace-nowrap">Order</th>
                <th className="p-4 font-medium whitespace-nowrap">Party</th>
                <th className="p-4 font-medium whitespace-nowrap">Amount</th>
                <th className="p-4 font-medium whitespace-nowrap">Status</th>
                <th className="p-4 font-medium whitespace-nowrap">Delivery</th>
                <th className="p-4 font-medium whitespace-nowrap">Escrow</th>
                <th className="p-4 font-medium whitespace-nowrap">Date</th>
                <th className="p-4 font-medium whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 text-foreground-secondary">
              {filteredPayments.length === 0 ? (
                <tr><td colSpan={11} className="p-8 text-center text-sm">No payments found.</td></tr>
              ) : filteredPayments.map((payment) => {
                const checked = selectedSet.has(payment.id);
                return (
                <tr
                  key={payment.id}
                  className={`transition-colors ${checked ? 'bg-brand-subtle/70' : 'hover:bg-background-secondary/50'}`}
                  data-testid="fpo-payment-row"
                  data-row-id={payment.id}
                  data-checked={checked ? 'true' : 'false'}
                >
                  <td className="p-4 w-10">
                    <Checkbox
                      checked={checked}
                      onChange={(next) => handleRowCheck(payment.id, next)}
                      label={`Select payment ${payment.id}`}
                      testId={`fpo-payment-check-${payment.id}`}
                    />
                  </td>
                  <td className="p-4 font-medium text-foreground whitespace-nowrap">{payment.id}</td>
                  <td className="p-4 whitespace-nowrap">
                    <span className={`inline-flex items-center gap-1 text-xs font-medium ${
                      payment.type === 'received' ? 'text-emerald-600' :
                      payment.type === 'receivable' ? 'text-amber-600' :
                      payment.type === 'farmer_settlement' ? 'text-blue-600' :
                      'text-foreground-muted'
                    }`}>
                      {payment.type === 'received' ? <ArrowDownRight className="w-3 h-3" /> :
                       payment.type === 'receivable' ? <ArrowUpRight className="w-3 h-3" /> :
                       payment.type === 'farmer_settlement' ? <Users className="w-3 h-3" /> :
                       <Building2 className="w-3 h-3" />}
                      {payment.type === 'farmer_settlement' ? 'Settlement' : payment.type === 'platform_fee' ? 'Platform Fee' : payment.type.charAt(0).toUpperCase() + payment.type.slice(1)}
                    </span>
                  </td>
                  <td className="p-4 whitespace-nowrap text-sm">{payment.orderNumber ?? payment.orderId}</td>
                  <td className="p-4 whitespace-nowrap text-sm">{payment.buyer || payment.farmer || '—'}</td>
                  <td className="p-4 whitespace-nowrap text-sm font-mono font-medium">₹{payment.amount.toLocaleString()}</td>
                  <td className="p-4">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                      payment.status === 'Completed' ? 'bg-emerald-50 text-emerald-700' :
                      payment.status === 'Processing' ? 'bg-blue-50 text-blue-700' :
                      payment.status === 'Overdue' ? 'bg-red-50 text-red-700' :
                      'bg-amber-50 text-amber-700'
                    }`}>
                      {payment.status}
                    </span>
                  </td>
                  <td className="p-4">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${DELIVERY_BADGE[payment.deliveryStatus]?.bg || ''} ${DELIVERY_BADGE[payment.deliveryStatus]?.color || ''}`}>
                      {DELIVERY_BADGE[payment.deliveryStatus]?.label || payment.deliveryStatus}
                    </span>
                  </td>
                  <td className="p-4">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${ESCROW_BADGE[payment.escrowStatus]?.bg || ''} ${ESCROW_BADGE[payment.escrowStatus]?.color || ''}`}>
                      {ESCROW_BADGE[payment.escrowStatus]?.label || payment.escrowStatus}
                    </span>
                  </td>
                  <td className="p-4 whitespace-nowrap text-sm">{payment.date}</td>
                  <td className="p-4">
                    <div className="flex items-center gap-1">
                      <button onClick={() => setSelectedPayment(payment)} className="w-8 h-8 rounded-lg border border-border flex items-center justify-center hover:border-brand-fresh">
                        <ChevronRight className="w-3.5 h-3.5 text-foreground-secondary" />
                      </button>
                      {payment.escrowStatus === 'DELIVERY_VERIFIED' && (
                        <button
                          onClick={() => handleReleaseEscrow(payment)}
                          disabled={actionLoading === payment.id}
                          className="w-8 h-8 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center justify-center transition-colors disabled:opacity-50"
                          title="Release Escrow">
                          <Unlock className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {payment.escrowStatus === 'HELD' && (
                        <button
                          onClick={() => openDispute(payment)}
                          disabled={actionLoading === payment.id}
                          className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center transition-colors disabled:opacity-50"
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

      {/* Payment Settings Modal — the settlement details the FPO is paid on. */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setShowSettings(false)}>
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-foreground">Payment Settings</h3>
              <button onClick={() => setShowSettings(false)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[#F5F6EF]">
                <span className="text-xs text-foreground-secondary block">Beneficiary</span>
                <span className="font-medium text-foreground">{profile.name}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F6EF]">
                <span className="text-xs text-foreground-secondary block">Registration No.</span>
                <span className="font-mono text-sm text-foreground">{profile.registrationNo}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F6EF]">
                <span className="text-xs text-foreground-secondary block">Settlement contact</span>
                <span className="text-sm text-foreground">{profile.email} · {profile.phone}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F6EF]">
                <span className="text-xs text-foreground-secondary block">Platform commission</span>
                <span className="text-sm text-foreground">2% of settled order value</span>
              </div>
              <p className="text-xs text-foreground-secondary">
                Settlement details are managed on your FPO profile. Update the registered contact
                there and payouts follow automatically.
              </p>
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setShowSettings(false)} className="flex-1 h-10 rounded-xl border border-border bg-white text-sm font-medium text-foreground hover:border-brand-fresh">Close</button>
              <a
                href="/fpo/settings"
                className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary flex items-center justify-center"
              >
                Edit Profile
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Payment Detail Modal */}
      {selectedPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedPayment(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <div>
                <h3 className="text-lg font-semibold text-foreground">{selectedPayment.id}</h3>
                <p className="text-sm text-foreground-secondary">{selectedPayment.description}</p>
              </div>
              <button onClick={() => setSelectedPayment(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
                  selectedPayment.status === 'Completed' ? 'bg-emerald-50 text-emerald-700' :
                  selectedPayment.status === 'Processing' ? 'bg-blue-50 text-blue-700' :
                  'bg-amber-50 text-amber-700'
                }`}>
                  {selectedPayment.status}
                </span>
                <span className="text-xs text-foreground-secondary">Order: {selectedPayment.orderNumber ?? selectedPayment.orderId}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Amount</span><span className="font-medium text-foreground">₹{selectedPayment.amount.toLocaleString()}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Date</span><span className="font-medium text-foreground">{selectedPayment.date}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Type</span><span className="font-medium text-foreground">{selectedPayment.type === 'farmer_settlement' ? 'Farmer Settlement' : selectedPayment.type.charAt(0).toUpperCase() + selectedPayment.type.slice(1)}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Party</span><span className="font-medium text-foreground">{selectedPayment.buyer || selectedPayment.farmer || '—'}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Delivery Status</span><span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${DELIVERY_BADGE[selectedPayment.deliveryStatus]?.bg || ''} ${DELIVERY_BADGE[selectedPayment.deliveryStatus]?.color || ''}`}>{DELIVERY_BADGE[selectedPayment.deliveryStatus]?.label || selectedPayment.deliveryStatus}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Escrow Status</span><span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${ESCROW_BADGE[selectedPayment.escrowStatus]?.bg || ''} ${ESCROW_BADGE[selectedPayment.escrowStatus]?.color || ''}`}>{ESCROW_BADGE[selectedPayment.escrowStatus]?.label || selectedPayment.escrowStatus}</span></div>
              </div>
              {selectedPayment.blockchainHash && (
                <div className="p-3 rounded-xl bg-[#F5F6EF] flex items-center justify-between">
                  <div>
                    <span className="text-xs text-foreground-secondary block">Blockchain Hash</span>
                    <span className="font-mono text-xs text-foreground">{selectedPayment.blockchainHash.slice(0, 32)}...</span>
                  </div>
                  <button onClick={() => copyToClipboard(selectedPayment.blockchainHash)} className="w-8 h-8 rounded-lg bg-white border border-border flex items-center justify-center hover:border-brand-fresh transition-colors">
                    <Copy className="w-3.5 h-3.5 text-foreground-secondary" />
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                {selectedPayment.escrowStatus === 'DELIVERY_VERIFIED' && (
                  <button onClick={() => handleReleaseEscrow(selectedPayment)} disabled={actionLoading === selectedPayment.id} className="flex-1 h-10 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 flex items-center justify-center gap-2 disabled:opacity-50">
                    <Unlock className="w-4 h-4" /> Release Escrow
                  </button>
                )}
                {(selectedPayment.escrowStatus === 'HELD' || selectedPayment.escrowStatus === 'DELIVERY_VERIFIED') && (
                  <button onClick={() => openDispute(selectedPayment)} disabled={actionLoading === selectedPayment.id} className="flex-1 h-10 rounded-xl bg-red-50 text-red-600 text-sm font-medium border border-red-200 hover:bg-red-100 flex items-center justify-center gap-2 disabled:opacity-50">
                    <AlertTriangle className="w-4 h-4" /> Initiate Dispute
                  </button>
                )}
                <button
                  onClick={async () => {
                    if (!selectedPayment) return;
                    try {
                      const name = await downloadDocument(
                        `/payments/${encodeURIComponent(selectedPayment.id)}/receipt.pdf`,
                        `receipt-${selectedPayment.orderId}.pdf`,
                      );
                      toast.success(`${name} downloaded.`);
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : 'Receipt download failed');
                    }
                  }}
                  className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground hover:border-brand-fresh flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" /> Download Receipt
                </button>
                <button onClick={() => setSelectedPayment(null)} className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary">Close</button>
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
              <h3 className="text-base font-semibold text-foreground">Initiate Dispute</h3>
              <button onClick={() => { setDisputeTarget(null); setDisputeReason(''); }} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-sm text-foreground-secondary mb-3">Order <span className="font-mono text-foreground">{disputeTarget.orderNumber ?? disputeTarget.orderId}</span></p>
            <textarea
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Describe the reason for this dispute..."
              rows={4}
              className="w-full rounded-xl border border-[rgba(30,50,30,0.15)] px-3 py-2 text-sm text-foreground focus:outline-none focus:border-brand-fresh resize-none"
            />
            <div className="flex gap-2 mt-4">
              <button onClick={() => { setDisputeTarget(null); setDisputeReason(''); }} className="flex-1 h-10 rounded-xl border border-border bg-white text-sm font-medium text-foreground hover:border-brand-fresh">Cancel</button>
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

export default FpoPayments;
