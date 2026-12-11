import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Plus, X, Check, Clock, MapPin, Package, Calendar, RefreshCw,
  Sparkles, Inbox, AlertTriangle, Layers, ChevronRight, Truck,
} from 'lucide-react';
import { httpRequirements } from '../../system/http';
import { useSystem } from '../../system/SystemContext';
import { emit } from '../../system/store';
import { Loading } from '../ui/Loading';
import { ErrorState } from '../ui/ErrorState';
import { toast as toastBus } from './ui';
import { CheckAllPanel } from '../selection';

// ---------------------------------------------------------------------------
// Buyer procurement requirements + AI supplier matching + bulk procurement.
//
// Every value on this screen comes from the backend. Matching scores, the
// per-factor breakdowns and the aggregation proposals are computed by
// `server/src/services/matching.service.ts` and persisted in the database —
// nothing here is invented in the browser.
// ---------------------------------------------------------------------------

const EASE = [0.16, 1, 0.3, 1] as [number, number, number, number];

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.03 } },
};
const item = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
};

const CROPS = ['Tomato', 'Onion', 'Grapes', 'Pomegranate', 'Wheat', 'Chilli', 'Potato', 'Banana', 'Soybean', 'Cotton'];
const GRADES = ['A+', 'A', 'B', 'C'];
const LOCATIONS = [
  'Pune, Maharashtra', 'Mumbai, Maharashtra', 'Nashik, Maharashtra',
  'Ahmednagar, Maharashtra', 'Solapur, Maharashtra', 'Sangli, Maharashtra',
  'Kolhapur, Maharashtra', 'Nagpur, Maharashtra',
];

const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
const qty = (n: number) => Math.round(n || 0).toLocaleString('en-IN');

// Status → chip styling. Covers the full backend enum.
const STATUS_META: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: 'Draft', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  OPEN: { label: 'Open', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  MATCHING: { label: 'Matching', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  PROPOSALS_AVAILABLE: { label: 'Proposals Ready', cls: 'bg-lime-50 text-lime-800 border-lime-200' },
  ACCEPTED: { label: 'Accepted', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PARTIALLY_FULFILLED: { label: 'Partly Fulfilled', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
  FULFILLED: { label: 'Fulfilled', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  EXPIRED: { label: 'Expired', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const statusOf = (s: string) => STATUS_META[s] ?? { label: s, cls: 'bg-slate-100 text-slate-700 border-slate-200' };

const scoreTone = (score: number) =>
  score >= 85 ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
    : score >= 65 ? 'text-amber-700 bg-amber-50 border-amber-200'
      : 'text-slate-600 bg-slate-50 border-slate-200';

const inputCls = 'h-11 w-full rounded-xl border border-border bg-white px-3 text-sm focus:outline-none focus:border-brand-fresh';

const EMPTY_FORM = {
  cropName: '',
  variety: '',
  quantity: '',
  unit: 'kg',
  qualityRequired: 'A',
  minPrice: '',
  maxPrice: '',
  deliveryLocation: 'Pune, Maharashtra',
  deliveryWindow: '09:00-18:00',
  deadline: '',
  packaging: '',
  minShelfLifeDays: '',
  requirements: '',
};

type View = 'requirements' | 'matches' | 'proposals';

const BuyerRequirements: React.FC = () => {
  const { version } = useSystem();

  const [requirements, setRequirements] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [view, setView] = useState<View>('requirements');
  const [active, setActive] = useState<any | null>(null);
  const [matches, setMatches] = useState<any[]>([]);
  const [plan, setPlan] = useState<any>(null);
  const [proposals, setProposals] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  // Bulk selection over the RFQ list, mirrored from CheckAllPanel.
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clearSignal, setClearSignal] = useState(0);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // -------------------------------------------------------------- data load
  const loadList = useCallback(async () => {
    const res: any = await httpRequirements.list();
    if (res?.success) {
      setRequirements(res.data?.requirements ?? []);
      setError(null);
    } else {
      setError(res?.message ?? 'Unable to load your requirements.');
    }
  }, []);

  const loadHub = useCallback(async () => {
    const res: any = await httpRequirements.procurement();
    if (res?.success) setStats(res.data?.stats ?? null);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    (async () => {
      await Promise.all([loadList(), loadHub()]);
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [loadList, loadHub, version]);

  // ------------------------------------------------------------- create RFQ
  const submit = async () => {
    setFormError('');
    if (!form.cropName) return setFormError('Select a crop.');
    const quantity = Number(form.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) return setFormError('Enter a quantity greater than zero.');
    if (!form.deliveryLocation) return setFormError('Enter a delivery location.');

    const minPrice = form.minPrice === '' ? null : Number(form.minPrice);
    const maxPrice = form.maxPrice === '' ? null : Number(form.maxPrice);
    if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
      return setFormError('Minimum price cannot exceed the maximum price.');
    }

    setSubmitting(true);
    const res: any = await httpRequirements.create({
      cropName: form.cropName,
      variety: form.variety || undefined,
      quantity,
      unit: form.unit,
      qualityRequired: form.qualityRequired,
      minPrice,
      maxPrice,
      deliveryLocation: form.deliveryLocation,
      deliveryDistrict: form.deliveryLocation.split(',')[0]?.trim(),
      deliveryWindow: form.deliveryWindow || undefined,
      deadline: form.deadline || null,
      packaging: form.packaging || undefined,
      minShelfLifeDays: form.minShelfLifeDays === '' ? null : Number(form.minShelfLifeDays),
      requirements: form.requirements || undefined,
      status: 'OPEN',
    });

    if (!res?.success) {
      setSubmitting(false);
      setFormError(res?.message ?? 'Could not publish the requirement.');
      return;
    }

    // Publish then immediately run matching, so the buyer lands on real
    // proposals instead of a dead "open" row.
    const created = res.data;
    await httpRequirements.match(created.id);
    await Promise.all([loadList(), loadHub()]);
    emit();
    setSubmitting(false);
    setShowForm(false);
    setForm(EMPTY_FORM);
    setView('requirements');
    toastBus.success(`Requirement ${created.requirementCode} published — suppliers matched.`);
  };

  // ------------------------------------------------------------- open detail
  const openRequirement = useCallback(async (r: any) => {
    setActive(r);
    setView('matches');
    setBusy('detail');
    const [m, p] = await Promise.all([
      httpRequirements.getMatches(r.id),
      httpRequirements.getProposals(r.id),
    ]);
    if (m?.success) {
      setMatches(m.data?.matches ?? []);
      setPlan(m.data?.plan ?? null);
    } else {
      setMatches([]);
      setPlan(null);
    }
    setProposals(p?.success ? (p.data?.proposals ?? []) : []);
    setBusy(null);
  }, []);

  const refreshMatches = async () => {
    if (!active) return;
    setBusy('match');
    const res: any = await httpRequirements.match(active.id);
    if (res?.success) {
      setMatches(res.data?.matches ?? []);
      setPlan(res.data?.plan ?? null);
      toastBus.success(`${res.data?.matches?.length ?? 0} supplier(s) matched.`);
      await loadList();
    } else {
      toastBus.error(res?.message ?? 'Matching failed.');
    }
    setBusy(null);
  };

  const buildProposal = async () => {
    if (!active) return;
    setBusy('proposal');
    const res: any = await httpRequirements.createProposal(active.id, {
      notes: 'Auto-aggregated from the highest-scoring verified suppliers.',
    });
    if (res?.success) {
      setProposals((prev) => [res.data, ...prev]);
      setView('proposals');
      toastBus.success(
        res.data.supplierCount > 1
          ? `Aggregated proposal built across ${res.data.supplierCount} suppliers.`
          : `Proposal built from ${res.data.allocations?.[0]?.supplierName ?? 'supplier'}.`,
      );
      await loadList();
    } else {
      toastBus.error(res?.message ?? 'Could not build a proposal.');
    }
    setBusy(null);
  };

  const acceptProposal = async (proposalId: string) => {
    setBusy('accept:' + proposalId);
    const res: any = await httpRequirements.acceptProposal(proposalId);
    setBusy(null);
    if (!res?.success) {
      toastBus.error(res?.message ?? 'Could not accept the proposal.');
      return;
    }
    const n = res.data?.allocations?.length ?? 0;
    toastBus.success(
      `Order ${res.data.order.orderNumber} created — ${n} supplier allocation${n === 1 ? '' : 's'}, ${inr(res.data.summary.total)} total.`,
    );
    await Promise.all([loadList(), loadHub()]);
    if (active) await openRequirement(active);
    emit();
  };

  const cancelRequirement = async (r: any) => {
    setBusy('cancel:' + r.id);
    const res: any = await httpRequirements.cancel(r.id);
    setBusy(null);
    if (res?.success) {
      toastBus.success('Requirement cancelled.');
      await Promise.all([loadList(), loadHub()]);
      emit();
    } else {
      toastBus.error(res?.message ?? 'Could not cancel.');
    }
  };

  // Bulk close: cancel every selected RFQ in one pass, then drop the panel's
  // selection so the checkboxes do not stay checked over rows that are gone.
  const closeSelected = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBusy('bulk');
    let closed = 0;
    for (const id of ids) {
      // One failed RFQ must not abandon the rest, and must never leave the
      // panel's checkboxes stuck on rows the user has already acted on.
      try {
        const res: any = await httpRequirements.cancel(id);
        if (res?.success) closed += 1;
      } catch {
        // Reported in the summary below.
      }
    }
    setBusy(null);
    setClearSignal((n) => n + 1);
    setSelectedIds([]);
    toastBus[closed === ids.length ? 'success' : 'error'](
      closed === ids.length
        ? `Closed ${closed} requirement${closed === 1 ? '' : 's'}.`
        : `Closed ${closed} of ${ids.length} requirements.`,
    );
    await Promise.all([loadList(), loadHub()]);
    emit();
  };

  const summary = useMemo(() => ({
    open: requirements.filter((r) => r.status === 'OPEN').length,
    proposalsReady: requirements.filter((r) => r.status === 'PROPOSALS_AVAILABLE').length,
    accepted: requirements.filter((r) => ['ACCEPTED', 'PARTIALLY_FULFILLED', 'FULFILLED'].includes(r.status)).length,
    total: requirements.length,
  }), [requirements]);

  // ------------------------------------------------------------------ render
  if (loading) {
    return (
      <div className="p-6">
        <Loading text="Loading your procurement requirements…" />
      </div>
    );
  }

  if (error && !requirements.length) {
    return (
      <div className="p-6">
        <ErrorState
          message={`Unable to load requirements — ${error}`}
          onRetry={() => { setLoading(true); loadList().finally(() => setLoading(false)); }}
        />
      </div>
    );
  }

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-5">
      {/* ------------------------------------------------------------ header */}
      <motion.div variants={item} className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-brand-primary">
            <Layers className="h-4 w-4" /> Bulk procurement
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold text-foreground">Procurement Requirements</h1>
          <p className="mt-1 text-sm text-foreground-secondary">
            Post demand and let AI supplier matching find the best supply — from one supplier or aggregated across many.
          </p>
        </div>
        <button
          onClick={() => { setShowForm(true); setFormError(''); }}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-deep px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1c2e24]"
        >
          <Plus className="h-4 w-4" /> New Requirement
        </button>
      </motion.div>

      {/* ------------------------------------------------------------- stats */}
      <motion.div variants={item} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Open requirements" value={summary.open} icon={<Clock className="h-4 w-4" />} />
        <StatCard label="Proposals ready" value={summary.proposalsReady} icon={<Sparkles className="h-4 w-4" />} accent />
        <StatCard label="Accepted" value={summary.accepted} icon={<Check className="h-4 w-4" />} />
        <StatCard label="Total procured" value={`${qty(stats?.totalProcured ?? 0)} kg`} icon={<Package className="h-4 w-4" />} />
      </motion.div>

      {/* --------------------------------------------------------- tab switch */}
      <motion.div variants={item} className="flex w-fit gap-1 rounded-2xl border border-border bg-white p-1">
        {([
          ['requirements', 'Requirements', requirements.length],
          ['matches', 'AI Matching', matches.length],
          ['proposals', 'Proposals', proposals.length],
        ] as const).map(([key, label, count]) => (
          <button
            key={key}
            onClick={() => { if (key !== 'requirements' && !active) return; setView(key as View); }}
            disabled={key !== 'requirements' && !active}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              view === key ? 'bg-brand-deep text-white' : 'text-foreground-secondary hover:bg-background-secondary'
            }`}
          >
            {label} {count > 0 && <span className="ml-1 opacity-70">{count}</span>}
          </button>
        ))}
      </motion.div>

      <AnimatePresence mode="wait">
        {/* ================================================== REQUIREMENTS */}
        {view === 'requirements' && (
          <motion.div key="reqs" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
            {requirements.length === 0 ? (
              <EmptyBlock
                text="No procurement requirements yet"
                hint="Post your first requirement and AI matching will find suppliers immediately."
                actionLabel="Create Requirement"
                onAction={() => setShowForm(true)}
              />
            ) : (
              <CheckAllPanel<any>
                title="Procurement requirements"
                subtitle="Select RFQs to close them in bulk"
                noun="requirement"
                plural="requirements"
                testIdPrefix="requirements-check-all"
                items={requirements}
                allIds={requirements.map((r) => r.id)}
                getId={(r) => r.id}
                searchText={(r) => `${r.cropName} ${r.variety ?? ''} ${r.requirementCode} ${r.deliveryLocation} ${r.status}`}
                clearSignal={clearSignal}
                onSelectionChange={(ids) => setSelectedIds(ids)}
                bulkActions={(
                  <button
                    onClick={closeSelected}
                    disabled={selectedIds.length === 0 || busy === 'bulk'}
                    className="h-8 rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    data-testid="requirements-bulk-close"
                  >
                    {busy === 'bulk' ? 'Closing…' : `Close ${selectedIds.length} selected`}
                  </button>
                )}
                renderCells={(r) => {
                  const meta = statusOf(r.status);
                  const live = ['OPEN', 'MATCHING', 'PROPOSALS_AVAILABLE'].includes(r.status);
                  return (
                    <motion.div
                      variants={item}
                      className="rounded-2xl border border-border bg-white p-4 transition-shadow hover:shadow-md"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.cls}`}>{meta.label}</span>
                            <span className="font-mono text-[11px] text-foreground-muted">{r.requirementCode}</span>
                          </div>
                          <h3 className="mt-2 font-display text-lg font-bold text-foreground">
                            {qty(r.quantity)} {r.unit} {r.cropName}
                            {r.variety ? <span className="text-sm font-normal text-foreground-secondary"> · {r.variety}</span> : null}
                          </h3>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground-secondary">
                            <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{r.deliveryLocation}</span>
                            <span className="inline-flex items-center gap-1"><Check className="h-3 w-3" />Grade {r.qualityRequired}</span>
                            {r.minPrice != null && r.maxPrice != null && (
                              <span className="font-semibold text-foreground">{inr(r.minPrice)}–{inr(r.maxPrice)}/{r.unit}</span>
                            )}
                            {r.deadline && (
                              <span className="inline-flex items-center gap-1"><Calendar className="h-3 w-3" />by {r.deadline}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {live && (
                            <button
                              onClick={() => cancelRequirement(r)}
                              disabled={busy === 'cancel:' + r.id}
                              className="h-9 rounded-lg border border-border px-3 text-xs font-semibold text-foreground-secondary hover:bg-background-secondary disabled:opacity-50"
                            >
                              {busy === 'cancel:' + r.id ? 'Cancelling…' : 'Cancel'}
                            </button>
                          )}
                          <button
                            onClick={() => openRequirement(r)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-deep px-3.5 text-xs font-semibold text-white hover:bg-[#1c2e24]"
                          >
                            View matches <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  );
                }}
              />
            )}
          </motion.div>
        )}

        {/* ======================================================= MATCHING */}
        {view === 'matches' && (
          <motion.div key="matches" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
            {active && (
              <div className="rounded-2xl border border-brand-fresh/30 bg-brand-fresh/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-primary">Matching against</p>
                    <p className="mt-1 font-display text-base font-bold text-foreground">
                      {qty(active.quantity)} {active.unit} {active.cropName} · Grade {active.qualityRequired} · {active.deliveryLocation}
                    </p>
                  </div>
                  <button
                    onClick={refreshMatches}
                    disabled={busy === 'match'}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-white px-3.5 text-xs font-semibold hover:bg-background-secondary disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busy === 'match' ? 'animate-spin' : ''}`} /> Re-run matching
                  </button>
                </div>

                {plan && (
                  <div className="mt-3 grid grid-cols-2 gap-3 border-t border-brand-fresh/20 pt-3 sm:grid-cols-4">
                    <MiniStat label="Suppliers found" value={matches.length} />
                    <MiniStat label="Plan type" value={plan.kind === 'MULTI_SUPPLIER' ? 'Multi-supplier' : 'Single supplier'} />
                    <MiniStat label="Coverage" value={`${plan.coveragePct}%`} />
                    <MiniStat label="Shortfall" value={plan.shortfall > 0 ? `${qty(plan.shortfall)} ${active.unit}` : 'None'} />
                  </div>
                )}
              </div>
            )}

            {busy === 'detail' ? (
              <Loading text="Scoring suppliers…" />
            ) : matches.length === 0 ? (
              <EmptyBlock
                text="No eligible suppliers matched"
                hint="No active listing can serve this requirement right now. Widen the price band or the delivery window and re-run matching."
                actionLabel="Re-run matching"
                onAction={refreshMatches}
              />
            ) : (
              <div className="space-y-3">
                {matches.map((m) => <MatchCard key={m.id} match={m} />)}
              </div>
            )}

            {matches.length > 0 && (
              <div className="flex justify-end">
                <button
                  onClick={buildProposal}
                  disabled={busy === 'proposal'}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-deep px-5 text-sm font-semibold text-white hover:bg-[#1c2e24] disabled:opacity-60"
                >
                  <Layers className={`h-4 w-4 ${busy === 'proposal' ? 'animate-pulse' : ''}`} />
                  {busy === 'proposal' ? 'Building proposal…' : 'Build procurement proposal'}
                </button>
              </div>
            )}
          </motion.div>
        )}

        {/* ====================================================== PROPOSALS */}
        {view === 'proposals' && (
          <motion.div key="props" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
            {proposals.length === 0 ? (
              <EmptyBlock
                text="No proposals yet"
                hint="Build a proposal from the AI Matching tab — it will aggregate the best suppliers automatically."
              />
            ) : (
              proposals.map((p) => <ProposalCard key={p.id} proposal={p} busy={busy} onAccept={acceptProposal} />)
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ------------------------------------------------------------- modal */}
      <AnimatePresence>
        {showForm && (
          <motion.div
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-10"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowForm(false)}
          >
            <motion.div
              className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl"
              initial={{ scale: 0.96, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-display text-xl font-bold text-foreground">New Procurement Requirement</h2>
                  <p className="mt-1 text-sm text-foreground-secondary">
                    Describe what you need — AI matching finds suppliers the moment you publish.
                  </p>
                </div>
                <button onClick={() => setShowForm(false)} className="rounded-lg p-1.5 hover:bg-background-secondary">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Crop *">
                  <select value={form.cropName} onChange={(e) => setForm({ ...form, cropName: e.target.value })} className={inputCls}>
                    <option value="">Select crop…</option>
                    {CROPS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="Variety">
                  <input value={form.variety} onChange={(e) => setForm({ ...form, variety: e.target.value })} placeholder="e.g. Nashik Red" className={inputCls} />
                </Field>
                <Field label="Quantity *">
                  <input type="number" min="1" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} placeholder="10000" className={inputCls} />
                </Field>
                <Field label="Unit">
                  <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={inputCls}>
                    <option value="kg">kg</option>
                    <option value="qtl">quintal</option>
                    <option value="ton">tonne</option>
                  </select>
                </Field>
                <Field label="Required grade">
                  <select value={form.qualityRequired} onChange={(e) => setForm({ ...form, qualityRequired: e.target.value })} className={inputCls}>
                    {GRADES.map((g) => <option key={g} value={g}>Grade {g}</option>)}
                  </select>
                </Field>
                <Field label="Minimum shelf life (days)">
                  <input type="number" min="0" value={form.minShelfLifeDays} onChange={(e) => setForm({ ...form, minShelfLifeDays: e.target.value })} placeholder="5" className={inputCls} />
                </Field>
                <Field label="Budget from (₹ per unit)">
                  <input type="number" min="0" value={form.minPrice} onChange={(e) => setForm({ ...form, minPrice: e.target.value })} placeholder="32" className={inputCls} />
                </Field>
                <Field label="Budget to (₹ per unit)">
                  <input type="number" min="0" value={form.maxPrice} onChange={(e) => setForm({ ...form, maxPrice: e.target.value })} placeholder="38" className={inputCls} />
                </Field>
                <Field label="Delivery location *">
                  <select value={form.deliveryLocation} onChange={(e) => setForm({ ...form, deliveryLocation: e.target.value })} className={inputCls}>
                    {LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </Field>
                <Field label="Delivery window">
                  <input value={form.deliveryWindow} onChange={(e) => setForm({ ...form, deliveryWindow: e.target.value })} placeholder="09:00-18:00" className={inputCls} />
                </Field>
                <Field label="Required by">
                  <input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className={inputCls} />
                </Field>
                <Field label="Packaging">
                  <input value={form.packaging} onChange={(e) => setForm({ ...form, packaging: e.target.value })} placeholder="10kg crates" className={inputCls} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Additional requirements">
                    <textarea rows={3} value={form.requirements} onChange={(e) => setForm({ ...form, requirements: e.target.value })} placeholder="Verified quality, firm fruit, cold chain required…" className={inputCls} />
                  </Field>
                </div>
              </div>

              {formError && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {formError}
                </div>
              )}

              <div className="mt-6 flex justify-end gap-3">
                <button onClick={() => setShowForm(false)} className="h-11 rounded-xl border border-border px-5 text-sm font-semibold hover:bg-background-secondary">
                  Cancel
                </button>
                <button
                  onClick={submit}
                  disabled={submitting}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-deep px-5 text-sm font-semibold text-white hover:bg-[#1c2e24] disabled:opacity-60"
                >
                  {submitting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {submitting ? 'Publishing & matching…' : 'Publish & Find Suppliers'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-semibold text-foreground-secondary">{label}</span>
    {children}
  </label>
);

const StatCard: React.FC<{ label: string; value: React.ReactNode; icon: React.ReactNode; accent?: boolean }> = ({ label, value, icon, accent }) => (
  <div className={`rounded-2xl border p-4 ${accent ? 'border-brand-fresh/40 bg-brand-fresh/5' : 'border-border bg-white'}`}>
    <div className="flex items-center justify-between">
      <span className="text-xs font-semibold text-foreground-secondary">{label}</span>
      <span className="text-brand-primary">{icon}</span>
    </div>
    <p className="mt-2 font-display text-2xl font-bold text-foreground">{value}</p>
  </div>
);

const MiniStat: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div>
    <p className="text-[11px] font-semibold uppercase tracking-wide text-foreground-muted">{label}</p>
    <p className="mt-0.5 text-sm font-bold text-foreground">{value}</p>
  </div>
);

/** One scored supplier, with the full why-matched explanation. */
const MatchCard: React.FC<{ match: any }> = ({ match }) => {
  const [open, setOpen] = useState(false);
  const breakdown = match.scoreBreakdown ?? {};
  const reasons: string[] = Array.isArray(match.reasons) ? match.reasons : [];

  const factors: Array<[string, number]> = [
    ['Quantity', breakdown.quantity ?? 0],
    ['Quality', breakdown.quality ?? 0],
    ['Price', breakdown.price ?? 0],
    ['Distance', breakdown.distance ?? 0],
    ['Delivery', breakdown.delivery ?? 0],
    ['Reliability', breakdown.reliability ?? 0],
  ];

  return (
    <div className="rounded-2xl border border-border bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border bg-background-secondary px-2.5 py-0.5 text-[11px] font-bold text-foreground-secondary">
              {match.supplierType}
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${scoreTone(match.matchScore)}`}>
              {Math.round(match.matchScore)}% match
            </span>
            <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] font-semibold text-foreground-secondary">
              Grade {match.qualityGrade}
            </span>
          </div>
          <h4 className="mt-2 font-display text-base font-bold text-foreground">{match.supplierName}</h4>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground-secondary">
            <span className="inline-flex items-center gap-1"><Package className="h-3 w-3" />{qty(match.availableQuantity)} kg available</span>
            <span className="font-semibold text-foreground">₹{match.pricePerUnit}/kg</span>
            <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{Math.round(match.distanceKm)} km</span>
            <span className="inline-flex items-center gap-1"><Truck className="h-3 w-3" />~{match.deliveryEstimateDays} day(s)</span>
          </div>
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
          className="h-9 shrink-0 rounded-lg border border-border px-3 text-xs font-semibold hover:bg-background-secondary"
        >
          {open ? 'Hide' : 'Why matched?'}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-foreground-muted">Score breakdown</p>
                <div className="mt-2 space-y-1.5">
                  {factors.map(([label, value]) => (
                    <div key={label} className="flex items-center gap-2">
                      <span className="w-20 shrink-0 text-[11px] text-foreground-secondary">{label}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-background-secondary">
                        <div
                          className="h-full rounded-full bg-brand-fresh"
                          style={{ width: `${Math.round((value as number) * 100)}%` }}
                        />
                      </div>
                      <span className="w-9 shrink-0 text-right text-[11px] font-semibold text-foreground-secondary">
                        {Math.round((value as number) * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-foreground-muted">Why this supplier</p>
                <ul className="mt-2 space-y-1.5">
                  {reasons.map((r, i) => (
                    <li key={i} className="flex items-start gap-1.5 text-xs text-foreground-secondary">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" /> {r}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

/** A procurement proposal — single-supplier or a multi-supplier aggregation. */
const ProposalCard: React.FC<{ proposal: any; busy: string | null; onAccept: (id: string) => void }> = ({ proposal, busy, onAccept }) => {
  const isMulti = proposal.kind === 'MULTI_SUPPLIER';
  const allocations: any[] = proposal.allocations ?? [];
  const accepted = proposal.status !== 'PROPOSED';

  return (
    <div className="rounded-2xl border border-border bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
              isMulti ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-blue-200 bg-blue-50 text-blue-700'
            }`}>
              {isMulti ? `Multi-supplier x${proposal.supplierCount}` : 'Single supplier'}
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
              accepted ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}>
              {proposal.status}
            </span>
            <span className="font-mono text-[11px] text-foreground-muted">{proposal.proposalCode}</span>
          </div>
          <h4 className="mt-2 font-display text-base font-bold text-foreground">
            {qty(proposal.totalQuantity)} kg across {proposal.supplierCount} supplier{proposal.supplierCount === 1 ? '' : 's'}
          </h4>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground-secondary">
            <span className="font-semibold text-foreground">{inr(proposal.totalValue)}</span>
            <span>Coverage {proposal.coveragePct}%</span>
          </div>
        </div>
        <button
          onClick={() => onAccept(proposal.id)}
          disabled={accepted || busy === 'accept:' + proposal.id}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-brand-deep px-4 text-sm font-semibold text-white hover:bg-[#1c2e24] disabled:opacity-50"
        >
          {busy === 'accept:' + proposal.id ? 'Reserving…' : accepted ? 'Accepted' : 'Accept & Reserve'}
        </button>
      </div>

      {allocations.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="bg-background-secondary text-foreground-secondary">
              <tr>
                <th className="px-3 py-2 font-semibold">Supplier</th>
                <th className="px-3 py-2 font-semibold">Quantity</th>
                <th className="px-3 py-2 font-semibold">Price</th>
                <th className="px-3 py-2 font-semibold">Grade</th>
                <th className="px-3 py-2 font-semibold">Pickup</th>
                <th className="px-3 py-2 font-semibold">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {allocations.map((a) => (
                <tr key={a.id} className="text-foreground">
                  <td className="px-3 py-2 font-medium">{a.supplierName}</td>
                  <td className="px-3 py-2">{qty(a.quantity)} kg</td>
                  <td className="px-3 py-2">₹{a.pricePerUnit}/kg</td>
                  <td className="px-3 py-2">{a.qualityGrade}</td>
                  <td className="px-3 py-2 text-foreground-secondary">{a.pickupLocation}</td>
                  <td className="px-3 py-2 font-semibold">{Math.round(a.matchScore)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const EmptyBlock: React.FC<{ text: string; hint?: string; actionLabel?: string; onAction?: () => void }> = ({ text, hint, actionLabel, onAction }) => (
  <div className="rounded-2xl border border-dashed border-border bg-white/60 p-10 text-center">
    <Inbox className="mx-auto h-9 w-9 text-foreground-muted" />
    <p className="mt-3 font-semibold text-foreground">{text}</p>
    {hint && <p className="mx-auto mt-1 max-w-md text-sm text-foreground-secondary">{hint}</p>}
    {actionLabel && onAction && (
      <button
        onClick={onAction}
        className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-brand-deep px-4 text-sm font-semibold text-white hover:bg-[#1c2e24]"
      >
        <Plus className="h-4 w-4" /> {actionLabel}
      </button>
    )}
  </div>
);

export default BuyerRequirements;
