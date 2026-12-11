// ---------------------------------------------------------------------------
// Pages for the routes in the Phase-18 route contract that had no component.
//
// Every screen here reads through `strictGet` / `strictPost`, which talk to the
// Express API and never fall back to the in-memory mock dispatcher. A row is
// either a real database row or the page shows an error state, so nothing on
// these screens can be a hardcoded number dressed up as data.
//
// Layout, tokens and iconography reuse the existing dashboard primitives
// (DashboardLayout / Panel / MetricCard) so these pages sit inside the same
// design system as the rest of the console.
// ---------------------------------------------------------------------------

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Layers, Award, ClipboardList, QrCode, BarChart3, GitMerge, Gavel,
  Truck, ShieldCheck, Search, RefreshCw, AlertCircle, Loader2, MapPin,
  IndianRupee, Package, CheckCircle2, Clock, ArrowRight, Boxes, Sprout,
  FileCheck, Users, TrendingUp, Wallet, Link2, X as XIcon, CreditCard,
  Bell, CheckCheck, Mail,
} from 'lucide-react';
import { DashboardLayout } from '../components/dashboard/DashboardLayout';
import { Panel, MetricCard, Recommendation } from '../components/dashboard/parts';
import { strictGet, strictPost, strictPut, ApiError } from '../system/http';

// Quantity in batch/traceability rows may be stored in kg or quintals (qtl).
// 1 qtl = 100 kg. These helpers normalise so the UI always shows the right unit.
function quantityFactor(unit: string | undefined): number {
  const u = String(unit ?? '').toLowerCase();
  if (u.includes('qtl') || u.includes('quintal')) return 100;
  if (u.includes('kg')) return 1;
  if (u.includes('ton') || u.includes('tonne')) return 1000;
  return 1;
}

function quantityKg(qty: number, unit?: string): number {
  return qty * quantityFactor(unit);
}

function formatQuantity(qty: number, unit?: string): string {
  const kg = quantityKg(qty, unit);
  if (unit && (unit.toLowerCase().includes('qtl') || unit.toLowerCase().includes('quintal'))) {
    return `${qty} qtl (${kg.toLocaleString('en-IN')} kg)`;
  }
  if (unit && (unit.toLowerCase().includes('ton') || unit.toLowerCase().includes('tonne'))) {
    return `${qty} T (${kg.toLocaleString('en-IN')} kg)`;
  }
  return kg >= 1000 ? `${(kg / 1000).toFixed(1)} T` : `${kg.toLocaleString('en-IN')} kg`;
}

// ---------------------------------------------------------------------------
// Shared loading / error / empty plumbing (Phase 19).
// ---------------------------------------------------------------------------

const Loading: React.FC<{ text?: string }> = ({ text = 'Loading…' }) => (
  <div className="flex items-center justify-center gap-3 py-16 text-foreground-secondary" data-testid="page-loading">
    <Loader2 className="h-5 w-5 animate-spin" />
    <span className="text-sm">{text}</span>
  </div>
);

const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="flex flex-col items-center justify-center gap-3 py-16 text-center" data-testid="page-error">
    <AlertCircle className="h-6 w-6 text-red-500" />
    <p className="text-sm font-medium text-red-600">Unable to load this page</p>
    <p className="max-w-md text-xs text-foreground-secondary">{message}</p>
    {onRetry && (
      <button
        onClick={onRetry}
        className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-4 py-2 text-xs font-semibold text-foreground hover:bg-background-secondary"
      >
        <RefreshCw className="h-3.5 w-3.5" /> Retry
      </button>
    )}
  </div>
);

const Empty: React.FC<{ text: string; hint?: React.ReactNode }> = ({ text, hint }) => (
  <div className="rounded-2xl border border-dashed border-border bg-background-secondary/40 px-6 py-10 text-center" data-testid="page-empty">
    <p className="text-sm text-foreground-secondary">{text}</p>
    {hint && <div className="mt-3">{hint}</div>}
  </div>
);

const DemoBadge: React.FC<{ label: string }> = ({ label }) => (
  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700">
    {label}
  </span>
);

const money = (n: number | null | undefined) =>
  `₹${Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const num = (n: number | null | undefined) => Number(n ?? 0).toLocaleString('en-IN');

/** Reads JSON that may arrive as a JSON string (Prisma `Json` columns). */
function parseMaybeJson<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === 'string') {
    try { return JSON.parse(value) as T; } catch { return fallback; }
  }
  return value as T;
}

/** Load-on-mount + retry, with strict error surfacing. */
function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fn());
    } catch (e) {
      setData(null);
      setError(e instanceof ApiError ? `${e.message} (HTTP ${e.status})` : String((e as Error)?.message ?? e));
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => { run(); }, [run]);
  return { data, loading, error, reload: run, setData };
}

const PageHead: React.FC<{ icon: React.ReactNode; title: string; subtitle: string; right?: React.ReactNode }> = ({ icon, title, subtitle, right }) => (
  <div className="flex flex-wrap items-end justify-between gap-4">
    <div>
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-brand-primary">{icon}</div>
      <h1 className="mt-2 font-display text-2xl font-bold text-foreground">{title}</h1>
      <p className="mt-1 text-sm text-foreground-secondary">{subtitle}</p>
    </div>
    {right}
  </div>
);

const Card: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`rounded-2xl border border-border bg-white p-5 ${className}`}>{children}</div>
);

const Pill: React.FC<{ tone?: string; children: React.ReactNode }> = ({ tone = 'bg-background-secondary text-foreground-secondary border-border', children }) => (
  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${tone}`}>{children}</span>
);

const STATUS_TONE: Record<string, string> = {
  OPEN: 'bg-blue-50 text-blue-700 border-blue-200',
  MATCHING: 'bg-violet-50 text-violet-700 border-violet-200',
  PROPOSALS_AVAILABLE: 'bg-violet-50 text-violet-700 border-violet-200',
  ACCEPTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PARTIALLY_FULFILLED: 'bg-amber-50 text-amber-700 border-amber-200',
  FULFILLED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PROPOSED: 'bg-violet-50 text-violet-700 border-violet-200',
  ALLOCATED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  RESERVED: 'bg-amber-50 text-amber-700 border-amber-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DELIVERED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  IN_TRANSIT: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  PLANNED: 'bg-slate-50 text-slate-700 border-slate-200',
  CANCELLED: 'bg-red-50 text-red-600 border-red-200',
  EXPIRED: 'bg-red-50 text-red-600 border-red-200',
  REJECTED: 'bg-red-50 text-red-600 border-red-200',
  DISPUTED: 'bg-red-50 text-red-600 border-red-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UNDER_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  RELEASED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  HELD: 'bg-amber-50 text-amber-700 border-amber-200',
  INITIATED: 'bg-blue-50 text-blue-700 border-blue-200',
  DELIVERY_VERIFIED: 'bg-blue-50 text-blue-700 border-blue-200',
  REFUNDED: 'bg-slate-50 text-slate-700 border-slate-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PROCESSING: 'bg-amber-50 text-amber-700 border-amber-200',
};
const tone = (s?: string | null) => STATUS_TONE[(s ?? '').toUpperCase()] ?? 'bg-background-secondary text-foreground-secondary border-border';

const gradeTone = (g?: string | null) =>
  !g ? 'bg-background-secondary text-foreground-secondary border-border'
    : g.startsWith('A') ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : g.startsWith('B') ? 'bg-blue-50 text-blue-700 border-blue-200'
        : 'bg-amber-50 text-amber-700 border-amber-200';

// ===========================================================================
// FPO — /fpo/lots (aggregation batches)
// ===========================================================================
export const FpoLotsPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(() => strictGet<any>('/fpo/aggregation'));

  const batches: any[] = data?.batches ?? [];
  // Batches carry mixed units (kg / qtl / T). Normalise before summing, then
  // render the total as plain kg — `formatQuantity()` returns a display string
  // such as "1,000 T (1,000,000 kg)", which `num()` turns into NaN.
  const totalQtyKg = batches.reduce(
    (s, b) => s + quantityKg(Number(b.totalQuantity) || 0, b.unit), 0,
  );
  const totalValue = batches.reduce((s, b) => s + Number(b.value ?? 0), 0);
  const supplyingFarmers = new Set(
    batches.flatMap((b) => [
      ...(b.supplier?.id ? [b.supplier.id] : []),
      ...(b.items ?? []).map((i: any) => i.farmerId ?? i.farmer?.id).filter(Boolean),
    ]),
  ).size;

  return (
    <DashboardLayout role="fpo">
      <PageHead icon={<Layers className="h-4 w-4" />} title="Aggregated Lots"
        subtitle="Every batch this FPO has pooled from member farmers, with its source trace intact." />

      {loading && <Loading text="Loading aggregated lots…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Aggregated lots" value={num(batches.length)} icon={<Layers className="h-4 w-4" />} />
            <MetricCard label="Pooled quantity" value={formatQuantity(totalQtyKg, 'kg')} icon={<Boxes className="h-4 w-4" />} accent />
            <MetricCard label="Pool value" value={money(totalValue)} icon={<IndianRupee className="h-4 w-4" />} />
            <MetricCard label="Supplying farmers" value={num(supplyingFarmers)} icon={<Users className="h-4 w-4" />} />
          </div>

          {batches.length === 0 ? (
            <div className="mt-5"><Empty text="No aggregation batches yet." hint={
              <Link to="/fpo/stock-hub" className="text-xs font-semibold text-brand-deep hover:underline">Create your first batch in Stock Hub →</Link>
            } /></div>
          ) : (
            <div className="mt-5 space-y-4">
              {batches.map((b) => {
                const items: any[] = b.items ?? [];
                return (
                  <Card key={b.id}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-brand-deep">{b.batchCode}</span>
                          <Pill tone={tone(b.status)}>{b.status}</Pill>
                          {b.qualityGrade && <Pill tone={gradeTone(b.qualityGrade)}>Grade {b.qualityGrade}</Pill>}
                        </div>
                        <p className="mt-1.5 text-xs text-foreground-secondary">
                          {new Date(b.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                          {b.supplier?.name ? ` · pooled by ${b.supplier.name}` : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="font-display text-lg font-bold text-foreground">{formatQuantity(b.totalQuantity, b.unit)}</div>
                        <div className="text-xs text-brand-deep">{money(b.value)}</div>
                      </div>
                    </div>

                    {items.length > 0 ? (
                      <div className="mt-4 overflow-x-auto rounded-xl border border-border">
                        <table className="w-full text-xs">
                          <thead className="bg-background-secondary/60 text-left text-[11px] uppercase tracking-wider text-foreground-muted">
                            <tr>
                              <th className="px-3 py-2 font-semibold">Source farmer</th>
                              <th className="px-3 py-2 font-semibold">Quantity</th>
                              <th className="px-3 py-2 font-semibold">Grade</th>
                              <th className="px-3 py-2 font-semibold">Rate</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {items.map((i: any, idx: number) => (
                              <tr key={i.id ?? `${b.id}-${idx}`}>
                                <td className="px-3 py-2 text-foreground">{i.farmer?.name ?? i.farmerName ?? '—'}</td>
                                <td className="px-3 py-2 font-mono text-foreground">{formatQuantity(i.quantity, i.unit)}</td>
                                <td className="px-3 py-2">{i.qualityGrade ? <Pill tone={gradeTone(i.qualityGrade)}>{i.qualityGrade}</Pill> : '—'}</td>
                                <td className="px-3 py-2 font-mono text-foreground-secondary">{i.pricePerKg ? `${money(i.pricePerKg)}/kg` : '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-foreground-muted">No member lots recorded against this batch yet.</p>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};

// ===========================================================================
// FPO — /fpo/certificates
// ===========================================================================
export const FpoCertificatesPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(() => strictGet<any[]>('/quality/scans'));
  const [selected, setSelected] = useState<any | null>(null);

  const scans = useMemo(
    () => (Array.isArray(data) ? data : []).filter((s: any) => s.status === 'COMPLETED'),
    [data],
  );
  const certified = scans.filter((s) => s.certificate);

  return (
    <DashboardLayout role="fpo">
      <PageHead icon={<Award className="h-4 w-4" />} title="Quality Certificates"
        subtitle="AI-issued grades and verification hashes for produce pooled by this FPO." />

      {loading && <Loading text="Loading certificates…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Verified scans" value={num(scans.length)} icon={<FileCheck className="h-4 w-4" />} />
            <MetricCard label="Certificates issued" value={num(certified.length)} icon={<Award className="h-4 w-4" />} accent />
            <MetricCard label="Average score" value={scans.length ? `${Math.round(scans.reduce((s, x) => s + Number(x.overallScore ?? 0), 0) / scans.length)}` : '—'} icon={<TrendingUp className="h-4 w-4" />} />
            <MetricCard label="Grade A or better" value={num(scans.filter((s) => String(s.grade ?? '').startsWith('A')).length)} icon={<ShieldCheck className="h-4 w-4" />} />
          </div>

          {scans.length === 0 ? (
            <div className="mt-5"><Empty text="No completed quality scans yet." hint={
              <Link to="/fpo/quality" className="text-xs font-semibold text-brand-deep hover:underline">Run a quality verification →</Link>
            } /></div>
          ) : (
            <div className="mt-5 overflow-x-auto rounded-2xl border border-border bg-white">
              <table className="w-full text-sm">
                <thead className="bg-background-secondary/60 text-left text-[11px] uppercase tracking-wider text-foreground-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Scan</th>
                    <th className="px-4 py-3 font-semibold">Grade</th>
                    <th className="px-4 py-3 font-semibold">Score</th>
                    <th className="px-4 py-3 font-semibold">Confidence</th>
                    <th className="px-4 py-3 font-semibold">Certificate</th>
                    <th className="px-4 py-3 font-semibold">Verified</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {scans.map((s) => (
                    <tr key={s.id} className="cursor-pointer hover:bg-background-secondary/40" onClick={() => setSelected(s)}>
                      <td className="px-4 py-3 font-mono text-xs text-brand-deep">{s.id.slice(-8)}</td>
                      <td className="px-4 py-3"><Pill tone={gradeTone(s.grade)}>{s.grade ?? '—'}</Pill></td>
                      <td className="px-4 py-3 font-mono">{s.overallScore ?? '—'}</td>
                      <td className="px-4 py-3 font-mono text-foreground-secondary">
                        {s.confidence != null ? `${Math.round(Number(s.confidence) * 100)}%` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {s.certificate ? <span className="text-foreground">{s.certificate.certificateNumber}</span> : <span className="text-foreground-muted">Not issued</span>}
                      </td>
                      <td className="px-4 py-3">
                        {s.certificate?.verificationHash
                          ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /> On ledger</span>
                          : <span className="text-xs text-foreground-muted">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selected?.certificate && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={() => setSelected(null)}>
              <div className="w-full max-w-lg rounded-3xl bg-white p-6" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-display text-lg font-bold text-foreground">Quality Certificate</h3>
                    <p className="font-mono text-xs text-foreground-secondary">{selected.certificate.certificateNumber}</p>
                  </div>
                  <button onClick={() => setSelected(null)} className="text-foreground-muted"><XIcon className="h-5 w-5" /></button>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-background-secondary/60 p-3"><span className="block text-xs text-foreground-secondary">Grade</span><span className="font-bold">{selected.grade ?? '—'}</span></div>
                  <div className="rounded-xl bg-background-secondary/60 p-3"><span className="block text-xs text-foreground-secondary">Overall score</span><span className="font-mono font-bold">{selected.overallScore ?? '—'}</span></div>
                  <div className="rounded-xl bg-background-secondary/60 p-3"><span className="block text-xs text-foreground-secondary">Issued</span><span className="font-mono text-xs">{new Date(selected.certificate.createdAt).toLocaleString('en-IN')}</span></div>
                  <div className="rounded-xl bg-background-secondary/60 p-3"><span className="block text-xs text-foreground-secondary">Model confidence</span><span className="font-mono">{selected.confidence != null ? `${Math.round(Number(selected.confidence) * 100)}%` : '—'}</span></div>
                </div>
                <div className="mt-3 rounded-xl border border-border bg-background-secondary/40 p-3">
                  <span className="text-xs text-foreground-secondary">Verification hash</span>
                  <p className="mt-1 break-all font-mono text-[11px] text-foreground">{selected.certificate.verificationHash}</p>
                </div>
                {selected.result && (
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    {[['Appearance', selected.result.appearance], ['Colour', selected.result.color], ['Size', selected.result.size], ['Damage', selected.result.damage]].map(([label, v]) => (
                      <div key={String(label)} className="rounded-lg bg-background-secondary/60 p-2 text-center">
                        <div className="text-foreground-muted">{label}</div>
                        <div className="font-mono font-bold text-foreground">{String(v ?? '—')}</div>
                      </div>
                    ))}
                  </div>
                )}
                <p className="mt-4 text-[11px] text-foreground-muted">
                  Scores are produced by the backend quality service from the submitted image; the client never supplies a score.
                </p>
              </div>
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};

// ===========================================================================
// FPO — /fpo/requirements (open buyer demand board)
// ===========================================================================
export const FpoRequirementsPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(() => strictGet<any>('/requirements/open'));
  const [q, setQ] = useState('');
  const [crop, setCrop] = useState('All');

  const requirements: any[] = data?.requirements ?? [];
  const crops = useMemo(() => ['All', ...Array.from(new Set(requirements.map((r) => r.cropName)))], [requirements]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return requirements.filter((r) =>
      (crop === 'All' || r.cropName === crop) &&
      (!needle || [r.cropName, r.deliveryLocation, r.requirementCode, r.qualityRequired].some((v) => String(v ?? '').toLowerCase().includes(needle))),
    );
  }, [requirements, q, crop]);

  const demandQty = requirements.reduce((s, r) => s + Number(r.quantity ?? 0), 0);

  return (
    <DashboardLayout role="fpo">
      <PageHead icon={<ClipboardList className="h-4 w-4" />} title="Buyer Requirements"
        subtitle="Open procurement demand from verified buyers. Match your pooled stock against it." />

      {loading && <Loading text="Loading open requirements…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Open requirements" value={num(requirements.length)} icon={<ClipboardList className="h-4 w-4" />} accent />
            <MetricCard label="Total demand" value={`${num(demandQty)} kg`} icon={<Boxes className="h-4 w-4" />} />
            <MetricCard label="Crops in demand" value={num(new Set(requirements.map((r) => r.cropName)).size)} icon={<Sprout className="h-4 w-4" />} />
            <MetricCard label="Districts" value={num(new Set(requirements.map((r) => r.deliveryDistrict || r.deliveryLocation)).size)} icon={<MapPin className="h-4 w-4" />} />
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[240px] flex-1">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search crop, buyer code, location…"
                className="h-10 w-full rounded-xl border border-border bg-white pl-10 pr-4 text-sm focus:border-brand-fresh focus:outline-none" />
            </div>
            <select value={crop} onChange={(e) => setCrop(e.target.value)} className="h-10 rounded-xl border border-border bg-white px-3 text-sm">
              {crops.map((c) => <option key={c}>{c}</option>)}
            </select>
            <span className="text-xs text-foreground-muted">{rows.length} of {requirements.length}</span>
          </div>

          {rows.length === 0 ? (
            <div className="mt-5"><Empty text={requirements.length === 0 ? 'No buyer requirements are open right now.' : 'Nothing matches those filters.'} /></div>
          ) : (
            <div className="mt-5 space-y-3">
              {rows.map((r) => (
                <Card key={r.id}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-[220px]">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-bold text-foreground">{r.cropName}</span>
                        {r.variety && <span className="text-xs text-foreground-secondary">{r.variety}</span>}
                        <Pill tone={tone(r.status)}>{r.status}</Pill>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-foreground-muted">{r.requirementCode}</p>
                      <p className="mt-1.5 flex items-center gap-1 text-xs text-foreground-secondary">
                        <MapPin className="h-3 w-3" /> {r.deliveryLocation}{r.deliveryDistrict ? `, ${r.deliveryDistrict}` : ''}
                      </p>
                    </div>

                    <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
                      <div><div className="text-foreground-muted">Quantity</div><div className="font-mono font-semibold text-foreground">{num(r.quantity)} {r.unit}</div></div>
                      <div><div className="text-foreground-muted">Price band</div><div className="font-mono font-semibold text-foreground">{r.minPrice || r.maxPrice ? `${money(r.minPrice)}–${money(r.maxPrice)}` : 'Open'}</div></div>
                      <div><div className="text-foreground-muted">Grade needed</div><div className="font-semibold text-foreground">{r.qualityRequired || 'Any'}</div></div>
                      <div><div className="text-foreground-muted">Deadline</div><div className="font-semibold text-foreground">{r.deadline ? new Date(r.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'}</div></div>
                    </div>

                    <Link to="/fpo/marketplace" className="inline-flex items-center gap-1.5 rounded-full bg-brand-deep px-4 py-2 text-xs font-semibold text-white hover:bg-[#1c2e24]">
                      Supply this <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  {(r.requirements || r.packaging || r.minShelfLifeDays) && (
                    <p className="mt-3 border-t border-border/60 pt-3 text-[11px] text-foreground-secondary">
                      {r.packaging ? `Packaging: ${r.packaging}. ` : ''}
                      {r.minShelfLifeDays ? `Min shelf life ${r.minShelfLifeDays} days. ` : ''}
                      {r.requirements ?? ''}
                    </p>
                  )}
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};

// ===========================================================================
// FPO — /fpo/traceability
// ===========================================================================
export const FpoTraceabilityPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(() => strictGet<any[]>('/traceability'));
  const [openId, setOpenId] = useState<string | null>(null);

  const batches = Array.isArray(data) ? data : [];
  const events = batches.reduce((s, b) => s + (b.events?.length ?? 0), 0);

  return (
    <DashboardLayout role="fpo">
      <PageHead icon={<QrCode className="h-4 w-4" />} title="Traceability"
        subtitle="Farm-to-buyer event history for every pooled batch, each event hash-linked." />

      {loading && <Loading text="Loading traceability batches…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Batches" value={num(batches.length)} icon={<QrCode className="h-4 w-4" />} accent />
            <MetricCard label="Trace events" value={num(events)} icon={<Link2 className="h-4 w-4" />} />
            <MetricCard label="Ledger-verified" value={num(batches.filter((b) => b.verified).length)} icon={<ShieldCheck className="h-4 w-4" />} />
            <MetricCard label="Total quantity" value={`${num(batches.reduce((s, b) => s + Number(b.quantity ?? 0), 0))} qtl`} icon={<Boxes className="h-4 w-4" />} />
          </div>

          {batches.length === 0 ? (
            <div className="mt-5"><Empty text="No traceability batches recorded yet." /></div>
          ) : (
            <div className="mt-5 space-y-3">
              {batches.map((b) => {
                const open = openId === b.id;
                const evs: any[] = (b.events ?? []).slice().sort((x, y) => String(x.timestamp).localeCompare(String(y.timestamp)));
                return (
                  <Card key={b.id}>
                    <button className="flex w-full flex-wrap items-center justify-between gap-3 text-left" onClick={() => setOpenId(open ? null : b.id)}>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-brand-deep">{b.batchCode}</span>
                          {b.qualityGrade && <Pill tone={gradeTone(b.qualityGrade)}>Grade {b.qualityGrade}</Pill>}
                          {b.verified && <Pill tone={STATUS_TONE.COMPLETED}>Verified</Pill>}
                        </div>
                        <p className="mt-1 text-xs text-foreground-secondary">{b.origin} · harvested {b.harvestDate ? new Date(b.harvestDate).toLocaleDateString('en-IN') : '—'}</p>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <div className="font-mono text-sm font-bold text-foreground">{num(b.quantity)} {b.unit}</div>
                          <div className="text-[11px] text-foreground-muted">{evs.length} events</div>
                        </div>
                        <ArrowRight className={`h-4 w-4 text-foreground-muted transition-transform ${open ? 'rotate-90' : ''}`} />
                      </div>
                    </button>

                    {open && (
                      <ol className="mt-4 space-y-3 border-t border-border/60 pt-4">
                        {evs.length === 0 && <li className="text-xs text-foreground-muted">No events recorded for this batch.</li>}
                        {evs.map((e) => (
                          <li key={e.id} className="flex gap-3">
                            <div className="mt-1 flex flex-col items-center">
                              <span className="h-2.5 w-2.5 rounded-full bg-brand-fresh" />
                              <span className="w-px flex-1 bg-border" />
                            </div>
                            <div className="flex-1 pb-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Pill tone="bg-brand-subtle text-brand-deep border-brand-fresh/30">{e.eventType}</Pill>
                                <span className="text-[11px] text-foreground-muted">
                                  {new Date(e.timestamp).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-foreground">{e.description}</p>
                              <p className="mt-0.5 text-[11px] text-foreground-muted">
                                {e.location ? `${e.location}` : ''}{e.actor ? ` · ${e.actor}` : ''}
                              </p>
                              {e.blockchainHash && (
                                <p className="mt-1 break-all font-mono text-[10px] text-foreground-muted">hash {e.blockchainHash.slice(0, 40)}…</p>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};

// ===========================================================================
// FPO — /fpo/reports
// ===========================================================================
export const FpoReportsPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(async () => {
    const [analytics, settlements] = await Promise.all([
      strictGet<any>('/fpo/analytics/summary'),
      strictGet<any>('/fpo/settlements'),
    ]);
    return { analytics, settlements };
  });

  const a = data?.analytics ?? {};
  const s = data?.settlements ?? {};
  const byCrop: any[] = a.inventoryByCrop ?? [];
  const settlementRows: any[] = s.settlements ?? [];
  const maxCrop = Math.max(1, ...byCrop.map((c) => Number(c.available ?? 0) + Number(c.sold ?? 0)));

  return (
    <DashboardLayout role="fpo">
      <PageHead icon={<BarChart3 className="h-4 w-4" />} title="FPO Reports"
        subtitle="Membership, stock movement, realised revenue and farmer settlement position." />

      {loading && <Loading text="Building report…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Member farmers" value={num(a.totalFarmers)} icon={<Users className="h-4 w-4" />} />
            <MetricCard label="Realised revenue" value={money(a.totalRevenue)} icon={<IndianRupee className="h-4 w-4" />} accent />
            <MetricCard label="Stock on hand" value={`${num(a.totalInventory)} qtl`} icon={<Boxes className="h-4 w-4" />} />
            <MetricCard label="Aggregation batches" value={num(a.aggregationBatches)} icon={<Layers className="h-4 w-4" />} />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            <Panel title="Stock movement by crop" subtitle="Available vs sold, in quintals" className="lg:col-span-2">
              {byCrop.length === 0 ? <Empty text="No inventory movement recorded yet." /> : (
                <div className="space-y-3">
                  {byCrop.map((c) => {
                    const total = Number(c.available ?? 0) + Number(c.sold ?? 0);
                    const soldPct = total ? Math.round((Number(c.sold ?? 0) / total) * 100) : 0;
                    return (
                      <div key={c.cropName}>
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-foreground">{c.cropName}</span>
                          <span className="font-mono text-foreground-secondary">{num(c.available)} avail · {num(c.sold)} sold</span>
                        </div>
                        <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-background-secondary">
                          <div className="h-full bg-brand-fresh" style={{ width: `${Math.round((total / maxCrop) * 100)}%` }}>
                            <div className="h-full rounded-full bg-brand-deep" style={{ width: `${soldPct}%` }} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>

            <Panel title="Order book" subtitle="Live order status split">
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between"><span className="text-foreground-secondary">Total orders</span><span className="font-mono font-bold text-foreground">{num(a.totalOrders)}</span></div>
                <div className="flex items-center justify-between"><span className="text-foreground-secondary">Active</span><span className="font-mono font-bold text-amber-600">{num(a.activeOrders)}</span></div>
                <div className="flex items-center justify-between"><span className="text-foreground-secondary">Delivered</span><span className="font-mono font-bold text-emerald-600">{num(a.deliveredOrders)}</span></div>
                <div className="flex items-center justify-between border-t border-border/60 pt-3"><span className="text-foreground-secondary">Outstanding to farmers</span><span className="font-mono font-bold text-red-600">{money(s.totalOutstanding)}</span></div>
              </div>
              <div className="mt-5">
                <Recommendation text={`${a.fpoName ?? 'This FPO'} has ${num(a.totalFarmers)} member farmers and ${num(a.totalInventory)} qtl in stock. ${s.totalOutstanding ? `${money(s.totalOutstanding)} of farmer settlements is still outstanding.` : 'All farmer settlements are up to date.'}`} />
              </div>
            </Panel>
          </div>

          <div className="mt-5">
            <Panel title="Farmer settlements" subtitle="Earned, paid and outstanding per member">
              {settlementRows.length === 0 ? <Empty text="No settlements recorded yet." /> : (
                <div className="overflow-x-auto rounded-2xl border border-border">
                  <table className="w-full text-sm">
                    <thead className="bg-background-secondary/60 text-left text-[11px] uppercase tracking-wider text-foreground-muted">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Farmer</th>
                        <th className="px-4 py-3 font-semibold">Village</th>
                        <th className="px-4 py-3 font-semibold">Earned</th>
                        <th className="px-4 py-3 font-semibold">Paid</th>
                        <th className="px-4 py-3 font-semibold">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {settlementRows.map((r) => (
                        <tr key={r.farmerId ?? r.name}>
                          <td className="px-4 py-3 font-medium text-foreground">{r.name}</td>
                          <td className="px-4 py-3 text-foreground-secondary">{r.village ?? '—'}</td>
                          <td className="px-4 py-3 font-mono">{money(r.earned)}</td>
                          <td className="px-4 py-3 font-mono text-emerald-600">{money(r.paid)}</td>
                          <td className="px-4 py-3 font-mono">
                            <span className={Number(r.outstanding) > 0 ? 'font-bold text-red-600' : 'text-foreground-muted'}>{money(r.outstanding)}</span>
                          </td>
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

// ===========================================================================
// FPO — /fpo/notifications  (the signed-in FPO account's notification feed)
// ===========================================================================
export const FpoNotificationsPage: React.FC = () => {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [busyId, setBusyId] = useState('');
  const [busyAll, setBusyAll] = useState(false);
  const [actionError, setActionError] = useState('');

  const { data, loading, error, reload } = useAsync(async () => {
    const feed = await strictGet<any>('/fpo/notifications?limit=100');
    return feed as { notifications: any[]; unread: number };
  });

  const notifications: any[] = data?.notifications ?? [];
  const unread = data?.unread ?? notifications.filter((n) => !n.read).length;
  const visible = filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  const markRead = async (id: string) => {
    setBusyId(id);
    setActionError('');
    try {
      await strictPut(`/fpo/notifications/${id}/read`);
      reload();
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : 'Could not mark this notification as read.');
    } finally {
      setBusyId('');
    }
  };

  const markAllRead = async () => {
    setBusyAll(true);
    setActionError('');
    try {
      await strictPut('/fpo/notifications/read-all');
      reload();
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : 'Could not mark all notifications as read.');
    } finally {
      setBusyAll(false);
    }
  };

  const typeLabel = (t: string) =>
    ({ ORDER: 'Order', PAYMENT: 'Payment', QUALITY: 'Quality', SYSTEM: 'System', MESSAGE: 'Message' } as Record<string, string>)[String(t ?? '').toUpperCase()] ?? String(t ?? 'Notification');

  return (
    <DashboardLayout role="fpo">
      <PageHead icon={<Bell className="h-4 w-4" />} title="Notifications"
        subtitle="Order, payment and system alerts for this FPO account."
        right={unread > 0 ? (
          <button
            type="button"
            onClick={markAllRead}
            disabled={busyAll}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-deep px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep/90 disabled:opacity-50"
          >
            {busyAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCheck className="h-3.5 w-3.5" />}
            Mark all read
          </button>
        ) : undefined} />

      {actionError && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {actionError}
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <MetricCard label="Total notifications" value={num(notifications.length)} icon={<Bell className="h-4 w-4" />} />
        <MetricCard label="Unread" value={num(unread)} icon={<Mail className="h-4 w-4" />} />
        <MetricCard label="Read" value={num(notifications.length - unread)} icon={<CheckCheck className="h-4 w-4" />} />
      </div>

      <div className="mt-5 flex gap-2" role="tablist" aria-label="Notification filter">
        {(['all', 'unread'] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${filter === f ? 'bg-brand-deep text-white' : 'border border-border bg-white text-foreground-secondary hover:border-brand-fresh'}`}
          >
            {f === 'all' ? `All (${notifications.length})` : `Unread (${unread})`}
          </button>
        ))}
      </div>

      {loading && <Loading text="Loading notifications…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <div className="mt-4">
          <Panel title={filter === 'unread' ? 'Unread notifications' : 'All notifications'} subtitle="Newest first. Marking a notification read is stored on the server.">
            {visible.length === 0 ? (
              <Empty text={filter === 'unread' ? 'No unread notifications. You are all caught up.' : 'No notifications yet. Order and payment alerts for this FPO will appear here.'} />
            ) : (
              <ul className="divide-y divide-border/60" data-testid="fpo-notifications-list">
                {visible.map((n) => (
                  <li key={n.id} onClick={() => { if (!n.read) void markRead(n.id); if (n.linkTo) navigate(n.linkTo); }} className={`flex items-start gap-3 px-2 py-3 ${n.read ? '' : 'bg-brand-fresh/5'}${n.linkTo ? ' cursor-pointer hover:bg-brand-subtle/50' : ''}`} data-testid="fpo-notification-row" data-read={n.read ? 'true' : 'false'}>
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.read ? 'bg-border' : 'bg-brand-primary'}`} aria-label={n.read ? 'Read' : 'Unread'} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-foreground">{n.title}</p>
                        <span className="rounded-full border border-border bg-background-secondary/60 px-2 py-0.5 text-[10px] font-semibold text-foreground-secondary">{typeLabel(n.type)}</span>
                      </div>
                      {n.message && <p className="mt-0.5 text-sm text-foreground-secondary">{n.message}</p>}
                      <p className="mt-1 text-[11px] text-foreground-muted">
                        {n.createdAt ? new Date(n.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''}
                      </p>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        disabled={busyId === n.id}
                        onClick={() => markRead(n.id)}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-border bg-white px-2.5 py-1.5 text-[11px] font-semibold text-brand-deep hover:border-brand-fresh disabled:opacity-50"
                      >
                        {busyId === n.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
                        Mark read
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </DashboardLayout>
  );
};

// ===========================================================================
// BUYER — /buyer/matches  (AI supplier matching across all requirements)
// ===========================================================================
export const BuyerMatchesPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(async () => {
    const list = await strictGet<any>('/buyer/requirements');
    const requirements: any[] = list?.requirements ?? [];
    const ranked = [...requirements].sort((a, b) => {
      const order = { PROPOSALS_AVAILABLE: 0, MATCHING: 1, OPEN: 2 } as Record<string, number>;
      return (order[a.status] ?? 3) - (order[b.status] ?? 3);
    });
    const detailed = await Promise.all(
      ranked.slice(0, 12).map(async (r) => {
        try {
          const d = await strictGet<any>(`/buyer/requirements/${r.id}/matches`);
          return { requirement: d?.requirement ?? r, matches: d?.matches ?? [], plan: d?.plan ?? null };
        } catch {
          return { requirement: r, matches: [], plan: null };
        }
      }),
    );
    return detailed;
  });

  const groups = data ?? [];
  const allMatches = groups.flatMap((g) => g.matches);

  return (
    <DashboardLayout role="buyer">
      <PageHead icon={<GitMerge className="h-4 w-4" />} title="Supplier Matches"
        subtitle="Deterministic, explainable supplier scores for each of your open requirements."
        right={<DemoBadge label="Scored on live data" />} />

      {loading && <Loading text="Scoring suppliers…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Requirements scored" value={num(groups.length)} icon={<ClipboardList className="h-4 w-4" />} />
            <MetricCard label="Candidate suppliers" value={num(allMatches.length)} icon={<Users className="h-4 w-4" />} accent />
            <MetricCard label="Eligible now" value={num(allMatches.filter((m) => m.eligible).length)} icon={<CheckCircle2 className="h-4 w-4" />} />
            <MetricCard label="Best score" value={allMatches.length ? `${Math.max(...allMatches.map((m) => Number(m.matchScore ?? 0)))}%` : '—'} icon={<TrendingUp className="h-4 w-4" />} />
          </div>

          {groups.length === 0 ? (
            <div className="mt-5"><Empty text="You have no requirements to match yet." hint={
              <Link to="/buyer/requirements" className="text-xs font-semibold text-brand-deep hover:underline">Create a procurement requirement →</Link>
            } /></div>
          ) : (
            <div className="mt-5 space-y-5">
              {groups.map((g) => (
                <Panel key={g.requirement.id} title={`${g.requirement.cropName} · ${num(g.requirement.quantity)} ${g.requirement.unit}`}
                  subtitle={`${g.requirement.requirementCode} · ${g.requirement.deliveryLocation} · ${g.requirement.status}`}
                  action={<Link to={`/buyer/requirements/${g.requirement.id}`} className="text-xs font-semibold text-brand-deep hover:underline">Open requirement →</Link>}>

                  {g.plan && (
                    <div className="mb-4 rounded-xl border border-brand-fresh/30 bg-brand-subtle p-3 text-xs">
                      <span className="font-bold text-brand-deep">
                        {g.plan.kind === 'MULTI_SUPPLIER' ? 'Multi-supplier plan' : 'Single-supplier plan'}
                      </span>
                      <span className="text-foreground-secondary"> · {g.plan.supplierCount} supplier(s) cover {g.plan.coveredQuantity} of {g.requirement.quantity} {g.requirement.unit} ({g.plan.coveragePct}%)</span>
                      {Number(g.plan.shortfall) > 0 && <span className="font-semibold text-red-600"> · shortfall {g.plan.shortfall}</span>}
                    </div>
                  )}

                  {g.matches.length === 0 ? <Empty text="No supplier candidates found for this requirement yet." /> : (
                    <div className="space-y-3">
                      {g.matches.map((m) => {
                        const reasons = parseMaybeJson<string[]>(m.reasons, []);
                        const breakdown = parseMaybeJson<Record<string, number>>(m.scoreBreakdown, {});
                        return (
                          <div key={m.id} className="rounded-2xl border border-border p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-foreground">{m.supplierName}</span>
                                  <Pill tone="bg-background-secondary text-foreground-secondary border-border">{m.supplierType}</Pill>
                                  {m.eligible
                                    ? <Pill tone={STATUS_TONE.COMPLETED}>Eligible</Pill>
                                    : <Pill tone={STATUS_TONE.CANCELLED}>Not eligible</Pill>}
                                </div>
                                <p className="mt-1 text-xs text-foreground-secondary">
                                  {num(m.availableQuantity)} {g.requirement.unit} available · Grade {m.qualityGrade ?? '—'} · {money(m.pricePerUnit)}/{g.requirement.unit}
                                  {m.distanceKm != null ? ` · ${m.distanceKm} km` : ''}
                                  {m.deliveryEstimateDays != null ? ` · ~${m.deliveryEstimateDays}d` : ''}
                                </p>
                              </div>
                              <div className="text-right">
                                <div className="font-display text-xl font-extrabold text-brand-deep">{Number(m.matchScore ?? 0)}%</div>
                                <div className="text-[10px] uppercase tracking-wider text-foreground-muted">match</div>
                              </div>
                            </div>

                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              {reasons.length > 0 && (
                                <ul className="space-y-1">
                                  {reasons.map((r, i) => (
                                    <li key={i} className="flex items-start gap-1.5 text-xs text-foreground-secondary">
                                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-primary" />{r}
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {Object.keys(breakdown).length > 0 && (
                                <div className="space-y-1.5">
                                  {Object.entries(breakdown).map(([k, v]) => (
                                    <div key={k} className="flex items-center gap-2">
                                      <span className="w-28 shrink-0 text-[10px] uppercase tracking-wide text-foreground-muted">{k.replace(/_/g, ' ')}</span>
                                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-background-secondary">
                                        <div className="h-full rounded-full bg-brand-fresh" style={{ width: `${Math.min(100, Number(v) || 0)}%` }} />
                                      </div>
                                      <span className="w-8 text-right font-mono text-[10px] text-foreground-secondary">{Math.round(Number(v) || 0)}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Panel>
              ))}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};

// ===========================================================================
// BUYER — /buyer/bids  (proposals suppliers placed against my requirements)
// ===========================================================================
export const BuyerBidsPage: React.FC = () => {
  const navigate = useNavigate();
  const { data, loading, error, reload, setData } = useAsync(() => strictGet<any>('/buyer/procurement'));
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  const proposals: any[] = data?.proposals ?? [];

  const accept = async (proposalId: string) => {
    setBusy(proposalId);
    setActionError('');
    try {
      const res = await strictPost<any>(`/buyer/proposals/${proposalId}/accept`);
      setNotice(`Proposal accepted — ${res?.orders?.length ?? 1} procurement order(s) created and inventory reserved.`);
      const fresh = await strictGet<any>('/buyer/procurement');
      setData(fresh);
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : String((e as Error).message));
    } finally {
      setBusy(null);
    }
  };

  const reject = async (proposalId: string) => {
    setBusy(proposalId);
    setActionError('');
    try {
      await strictPost<any>(`/buyer/proposals/${proposalId}/reject`, { reason: 'Buyer declined' });
      setData(await strictGet<any>('/buyer/procurement'));
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : String((e as Error).message));
    } finally {
      setBusy(null);
    }
  };

  return (
    <DashboardLayout role="buyer">
      <PageHead icon={<Gavel className="h-4 w-4" />} title="Supplier Bids"
        subtitle="Procurement proposals raised against your requirements — single-source and aggregated." />

      {loading && <Loading text="Loading bids…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          {notice && (
            <div className="mt-5 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800" data-testid="bid-notice">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /><span>{notice}</span>
            </div>
          )}
          {actionError && (
            <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" data-testid="bid-error">{actionError}</div>
          )}

          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Proposals received" value={num(proposals.length)} icon={<Gavel className="h-4 w-4" />} accent />
            <MetricCard label="Awaiting your call" value={num(proposals.filter((p) => p.status === 'PROPOSED').length)} icon={<Clock className="h-4 w-4" />} />
            <MetricCard label="Aggregated bids" value={num(proposals.filter((p) => p.kind === 'MULTI_SUPPLIER').length)} icon={<GitMerge className="h-4 w-4" />} />
            <MetricCard label="Value on the table" value={money(proposals.filter((p) => p.status === 'PROPOSED').reduce((s, p) => s + Number(p.totalValue ?? 0), 0))} icon={<IndianRupee className="h-4 w-4" />} />
          </div>

          {proposals.length === 0 ? (
            <div className="mt-5"><Empty text="No supplier bids yet." hint={
              <Link to="/buyer/requirements" className="text-xs font-semibold text-brand-deep hover:underline">Create a requirement to invite bids →</Link>
            } /></div>
          ) : (
            <div className="mt-5 space-y-4">
              {proposals.map((p) => {
                const allocations: any[] = p.allocations ?? [];
                return (
                  <Card key={p.id}>
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-brand-deep">{p.proposalCode}</span>
                          <Pill tone={p.kind === 'MULTI_SUPPLIER' ? 'bg-violet-50 text-violet-700 border-violet-200' : 'bg-blue-50 text-blue-700 border-blue-200'}>
                            {p.kind === 'MULTI_SUPPLIER' ? 'Multi-supplier' : 'Single supplier'}
                          </Pill>
                          <Pill tone={tone(p.status)}>{p.status}</Pill>
                        </div>
                        <p className="mt-1.5 text-xs text-foreground-secondary">
                          {p.requirement?.cropName ? `${p.requirement.cropName} · ` : ''}
                          {num(p.totalQuantity)} units · {p.supplierCount} supplier(s) · {p.coveragePct}% coverage
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="font-display text-lg font-bold text-foreground">{money(p.totalValue)}</div>
                        <div className="text-[11px] text-foreground-muted">proposal value</div>
                      </div>
                    </div>

                    {allocations.length > 0 && (
                      <div className="mt-4 overflow-x-auto rounded-xl border border-border">
                        <table className="w-full text-xs">
                          <thead className="bg-background-secondary/60 text-left text-[11px] uppercase tracking-wider text-foreground-muted">
                            <tr>
                              <th className="px-3 py-2 font-semibold">Supplier</th>
                              <th className="px-3 py-2 font-semibold">Type</th>
                              <th className="px-3 py-2 font-semibold">Quantity</th>
                              <th className="px-3 py-2 font-semibold">Rate</th>
                              <th className="px-3 py-2 font-semibold">Grade</th>
                              <th className="px-3 py-2 font-semibold">Pickup</th>
                              <th className="px-3 py-2 font-semibold">Match</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {allocations.map((a) => (
                              <tr key={a.id}>
                                <td className="px-3 py-2 font-medium text-foreground">{a.supplierName}</td>
                                <td className="px-3 py-2 text-foreground-secondary">{a.supplierType}</td>
                                <td className="px-3 py-2 font-mono">{num(a.quantity)}</td>
                                <td className="px-3 py-2 font-mono">{money(a.pricePerUnit)}</td>
                                <td className="px-3 py-2">{a.qualityGrade ? <Pill tone={gradeTone(a.qualityGrade)}>{a.qualityGrade}</Pill> : '—'}</td>
                                <td className="px-3 py-2 text-foreground-secondary">{a.pickupLocation ?? '—'}</td>
                                <td className="px-3 py-2 font-semibold text-brand-deep">{a.matchScore != null ? `${a.matchScore}%` : '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {p.status === 'PROPOSED' && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button disabled={busy === p.id} onClick={() => accept(p.id)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-brand-deep px-4 py-2 text-xs font-semibold text-white hover:bg-[#1c2e24] disabled:opacity-50"
                          data-testid={`accept-proposal-${p.id}`}>
                          {busy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                          Accept &amp; create procurement order
                        </button>
                        <button disabled={busy === p.id} onClick={() => reject(p.id)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-4 py-2 text-xs font-semibold text-foreground hover:bg-background-secondary disabled:opacity-50">
                          <XIcon className="h-3.5 w-3.5" /> Decline
                        </button>
                      </div>
                    )}

                    {p.status === 'ALLOCATED' && (
                      <button onClick={() => navigate('/buyer/orders')} className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-deep hover:underline">
                        View the procurement order(s) <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};

// ===========================================================================
// BUYER — /buyer/escrow
// ===========================================================================
export const BuyerEscrowPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(async () => {
    const [ordersRes, escrows] = await Promise.all([
      strictGet<any>('/buyer/orders?limit=20'),
      // One bulk call instead of N per-order lookups: order rows without an
      // escrow record simply come back joined as null.
      strictGet<any[]>('/escrow/list').catch(() => [] as any[]),
    ]);
    const orders: any[] = ordersRes?.orders ?? [];
    const list = Array.isArray(escrows) ? escrows : [];
    return orders.map((o) => ({ order: o, escrow: list.find((e: any) => e.orderId === o.id) ?? null }));
  });

  const rows = data ?? [];
  const withEscrow = rows.filter((r) => r.escrow);
  const held = withEscrow.filter((r) => ['HELD', 'INITIATED', 'DELIVERY_VERIFIED'].includes(String(r.escrow.status)));
  const released = withEscrow.filter((r) => r.escrow.status === 'RELEASED');

  return (
    <DashboardLayout role="buyer">
      <PageHead icon={<Wallet className="h-4 w-4" />} title="Escrow"
        subtitle="Funds held against each procurement order until you accept delivery."
        right={<DemoBadge label="Sandbox payments" />} />

      {loading && <Loading text="Loading escrow positions…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Orders with escrow" value={num(withEscrow.length)} icon={<Wallet className="h-4 w-4" />} accent />
            <MetricCard label="Currently held" value={money(held.reduce((s, r) => s + Number(r.escrow.amount ?? 0), 0))} icon={<Clock className="h-4 w-4" />} />
            <MetricCard label="Released to suppliers" value={money(released.reduce((s, r) => s + Number(r.escrow.amount ?? 0), 0))} icon={<CheckCircle2 className="h-4 w-4" />} />
            <MetricCard label="Open disputes" value={num(withEscrow.filter((r) => r.escrow.status === 'DISPUTED').length)} icon={<Gavel className="h-4 w-4" />} />
          </div>

          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-800">
            No payment gateway is configured. Escrow movements are recorded against a sandbox provider
            (<span className="font-mono">RAZORPAY_MOCK</span>) and represent state transitions in the database — no real money moves.
          </div>

          {withEscrow.length === 0 ? (
            <div className="mt-5"><Empty text="No escrow records against your orders yet." /></div>
          ) : (
            <div className="mt-5 space-y-3">
              {withEscrow.map(({ order, escrow }) => (
                <Card key={escrow.id ?? order.id}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/buyer/orders/${order.id}`} className="font-mono text-sm font-bold text-brand-deep hover:underline">{order.orderNumber}</Link>
                        <Pill tone={tone(escrow.status)}>{escrow.status}</Pill>
                        {order.parentProcurementId && <Pill tone="bg-violet-50 text-violet-700 border-violet-200">Aggregated</Pill>}
                      </div>
                      <p className="mt-1.5 text-xs text-foreground-secondary">
                        {escrow.paymentProvider ?? 'RAZORPAY_MOCK'}
                        {escrow.paymentReference ? ` · ${escrow.paymentReference}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="font-display text-lg font-bold text-foreground">{money(escrow.amount)}</div>
                      <div className="text-[11px] text-foreground-muted">escrowed value</div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-border/60 pt-3 text-[11px] sm:grid-cols-4">
                    <div><div className="text-foreground-muted">Held at</div><div className="font-semibold text-foreground">{escrow.heldAt ? new Date(escrow.heldAt).toLocaleString('en-IN') : '—'}</div></div>
                    <div><div className="text-foreground-muted">Delivery verified</div><div className="font-semibold text-foreground">{escrow.deliveryVerifiedAt ? new Date(escrow.deliveryVerifiedAt).toLocaleString('en-IN') : '—'}</div></div>
                    <div><div className="text-foreground-muted">Released at</div><div className="font-semibold text-foreground">{escrow.releasedAt ? new Date(escrow.releasedAt).toLocaleString('en-IN') : '—'}</div></div>
                    <div><div className="text-foreground-muted">Auto-release</div><div className="font-semibold text-foreground">{escrow.autoReleaseAt ? new Date(escrow.autoReleaseAt).toLocaleDateString('en-IN') : '—'}</div></div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};


// ===========================================================================
// BUYER — /buyer/logistics
// ===========================================================================
export const BuyerLogisticsPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(() => strictGet<any>('/logistics/shipments'));

  const shipments: any[] = data?.shipments ?? [];
  const active = shipments.filter((s) => !['DELIVERED', 'CANCELLED'].includes(s.status));
  const atRisk = shipments.filter((s) => s.atRisk);

  return (
    <DashboardLayout role="buyer">
      <PageHead icon={<Truck className="h-4 w-4" />} title="Inbound Logistics"
        subtitle="Pickup and delivery tracking for produce heading to your facility."
        right={<DemoBadge label="Simulated GPS" />} />

      {loading && <Loading text="Loading shipments…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Total shipments" value={num(shipments.length)} icon={<Truck className="h-4 w-4" />} />
            <MetricCard label="In motion" value={num(active.length)} icon={<Clock className="h-4 w-4" />} accent />
            <MetricCard label="Delivered" value={num(shipments.filter((s) => s.status === 'DELIVERED').length)} icon={<CheckCircle2 className="h-4 w-4" />} />
            <MetricCard label="Load in transit" value={`${num(active.reduce((s, x) => s + Number(x.loadKg ?? 0), 0))} kg`} icon={<Package className="h-4 w-4" />} />
          </div>

          {atRisk.length > 0 && (
            <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {atRisk.length} shipment(s) flagged at risk: {atRisk.map((s) => `${s.shipmentCode} (${s.riskReason ?? 'unknown reason'})`).join(', ')}
            </div>
          )}

          {shipments.length === 0 ? (
            <div className="mt-5"><Empty text="No shipments planned yet." /></div>
          ) : (
            <div className="mt-5 space-y-3">
              {shipments.map((s) => (
                <Card key={s.id}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-brand-deep">{s.shipmentCode}</span>
                        <Pill tone={tone(s.status)}>{s.status}</Pill>
                        {s.atRisk && <Pill tone={STATUS_TONE.DISPUTED}>At risk</Pill>}
                      </div>
                      <p className="mt-1.5 text-xs text-foreground-secondary">{s.cropName} · {num(s.loadKg)} kg</p>
                    </div>
                    <div className="text-right text-xs">
                      <div className="font-mono font-bold text-foreground">{s.distanceKm != null ? `${Number(s.distanceKm).toFixed(1)} km` : '—'}</div>
                      <div className="text-foreground-muted">
                        {s.etaMinutes != null ? `~${Math.floor(Number(s.etaMinutes) / 60)} h ${Math.round(Number(s.etaMinutes)) % 60} m` : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
                    <div className="flex items-start gap-2 text-xs">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-primary" />
                      <div><div className="text-foreground-muted">Pickup</div><div className="font-medium text-foreground">{s.pickupName ?? '—'}</div></div>
                    </div>
                    <div className="flex items-start gap-2 text-xs">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
                      <div><div className="text-foreground-muted">Drop</div><div className="font-medium text-foreground">{s.dropName ?? '—'}</div></div>
                    </div>
                  </div>

                  {s.pickupLat != null && s.dropLat != null && (
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-foreground-muted">
                      <span className="font-mono">pickup {Number(s.pickupLat).toFixed(4)}, {Number(s.pickupLng).toFixed(4)}</span>
                      <span className="font-mono">drop {Number(s.dropLat).toFixed(4)}, {Number(s.dropLng).toFixed(4)}</span>
                      <span>Tracking: {s.trackingMode ?? 'SIMULATED'} (demo coordinates)</span>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};

// ===========================================================================
// BUYER — /buyer/requirements/:id
// ===========================================================================
export const BuyerRequirementDetailPage: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');

  const { data, loading, error, reload, setData } = useAsync(async () => {
    const [detail, proposals] = await Promise.all([
      strictGet<any>(`/buyer/requirements/${id}`),
      strictGet<any>(`/buyer/requirements/${id}/proposals`),
    ]);
    return { detail, proposals };
  }, [id]);

  const requirement = data?.detail?.requirement;
  const matches: any[] = data?.detail?.matches ?? [];
  const proposals: any[] = data?.proposals?.proposals ?? [];

  const rematch = async () => {
    setBusy('match'); setErr('');
    try {
      await strictPost<any>(`/buyer/requirements/${id}/match`, {});
      setNotice('Supplier matches recomputed from current inventory.');
      setData(await Promise.all([
        strictGet<any>(`/buyer/requirements/${id}`),
        strictGet<any>(`/buyer/requirements/${id}/proposals`),
      ]).then(([detail, prop]) => ({ detail, proposals: prop })));
    } catch (e) { setErr(e instanceof ApiError ? e.message : String((e as Error).message)); }
    finally { setBusy(null); }
  };

  const buildProposal = async () => {
    setBusy('proposal'); setErr('');
    try {
      await strictPost<any>(`/buyer/requirements/${id}/proposals`, {});
      setNotice('Procurement proposal built from the top-ranked eligible suppliers.');
      setData(await Promise.all([
        strictGet<any>(`/buyer/requirements/${id}`),
        strictGet<any>(`/buyer/requirements/${id}/proposals`),
      ]).then(([detail, prop]) => ({ detail, proposals: prop })));
    } catch (e) { setErr(e instanceof ApiError ? e.message : String((e as Error).message)); }
    finally { setBusy(null); }
  };

  if (loading) return <DashboardLayout role="buyer"><Loading text="Loading requirement…" /></DashboardLayout>;
  if (error) return <DashboardLayout role="buyer"><ErrorState message={error} onRetry={reload} /></DashboardLayout>;
  if (!requirement) return <DashboardLayout role="buyer"><Empty text="This requirement could not be found." /></DashboardLayout>;

  return (
    <DashboardLayout role="buyer">
      <button onClick={() => navigate('/buyer/requirements')} className="mb-4 text-xs font-semibold text-brand-deep hover:underline">← All requirements</button>
      <PageHead icon={<ClipboardList className="h-4 w-4" />} title={`${requirement.cropName}· ${num(requirement.quantity)} ${requirement.unit}`}
        subtitle={`${requirement.requirementCode} · created ${new Date(requirement.createdAt).toLocaleDateString('en-IN')}`}
        right={<Pill tone={tone(requirement.status)}>{requirement.status}</Pill>} />

      {notice && <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}
      {err && <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{err}</div>}

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <Panel title="Requirement terms" className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3">
            {[
              ['Variety', requirement.variety || 'Any'],
              ['Grade required', requirement.qualityRequired || 'Any'],
              ['Price band', requirement.minPrice || requirement.maxPrice ? `${money(requirement.minPrice)} – ${money(requirement.maxPrice)}` : 'Open'],
              ['Delivery location', requirement.deliveryLocation],
              ['District', requirement.deliveryDistrict || '—'],
              ['Deadline', requirement.deadline ? new Date(requirement.deadline).toLocaleDateString('en-IN') : '—'],
              ['Delivery window', requirement.deliveryWindow || '—'],
              ['Packaging', requirement.packaging || '—'],
              ['Min shelf life', requirement.minShelfLifeDays ? `${requirement.minShelfLifeDays} days` : '—'],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <div className="text-[11px] uppercase tracking-wide text-foreground-muted">{label}</div>
                <div className="mt-0.5 font-medium text-foreground">{value}</div>
              </div>
            ))}
          </div>
          {requirement.requirements && (
            <p className="mt-4 rounded-xl bg-background-secondary/60 p-3 text-xs text-foreground-secondary">{requirement.requirements}</p>
          )}
        </Panel>

        <Panel title="Sourcing actions">
          <div className="space-y-2.5">
            <button disabled={busy !== null} onClick={rematch}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-deep px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1c2e24] disabled:opacity-50"
              data-testid="rematch-button">
              {busy === 'match' ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitMerge className="h-4 w-4" />} Recompute matches
            </button>
            <button disabled={busy !== null} onClick={buildProposal}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-fresh px-4 py-2.5 text-sm font-semibold text-brand-dark hover:brightness-95 disabled:opacity-50"
              data-testid="build-proposal-button">
              {busy === 'proposal' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />} Build proposal
            </button>
            <Link to="/buyer/bids" className="block pt-1 text-center text-xs font-semibold text-brand-deep hover:underline">
              Review bids &amp; accept →
            </Link>
          </div>
          <p className="mt-4 text-[11px] text-foreground-muted">
            Inventory is only reserved once you accept a proposal — recomputing matches never moves stock.
          </p>
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Ranked suppliers" subtitle={`${matches.length} candidate(s), highest score first`}>
          {matches.length === 0 ? <Empty text="No supplier candidates yet — recompute matches." /> : (
            <div className="space-y-3">
              {matches.map((m) => {
                const reasons = parseMaybeJson<string[]>(m.reasons, []);
                return (
                  <div key={m.id} className="rounded-xl border border-border p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">{m.supplierName}</span>
                          <Pill tone="bg-background-secondary text-foreground-secondary border-border">{m.supplierType}</Pill>
                          {!m.eligible && <Pill tone={STATUS_TONE.CANCELLED}>Ineligible</Pill>}
                        </div>
                        <p className="mt-1 text-[11px] text-foreground-secondary">
                          {num(m.availableQuantity)} {requirement.unit} · Grade {m.qualityGrade ?? '—'} · {money(m.pricePerUnit)}/{requirement.unit}
                          {m.distanceKm != null ? ` · ${m.distanceKm} km` : ''}
                        </p>
                      </div>
                      <div className="font-display text-lg font-extrabold text-brand-deep">{Number(m.matchScore ?? 0)}%</div>
                    </div>
                    {reasons.length > 0 && (
                      <ul className="mt-2 space-y-0.5">
                        {reasons.slice(0, 4).map((r, i) => (
                          <li key={i} className="flex items-start gap-1.5 text-[11px] text-foreground-secondary">
                            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-brand-primary" />{r}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel title="Proposals" subtitle={`${proposals.length} proposal(s) against this requirement`}>
          {proposals.length === 0 ? <Empty text="No proposal built yet." /> : (
            <div className="space-y-3">
              {proposals.map((p) => (
                <div key={p.id} className="rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-brand-deep">{p.proposalCode}</span>
                        <Pill tone={tone(p.status)}>{p.status}</Pill>
                      </div>
                      <p className="mt-1 text-[11px] text-foreground-secondary">
                        {p.kind === 'MULTI_SUPPLIER' ? 'Multi-supplier' : 'Single supplier'} · {p.supplierCount} supplier(s) · {p.coveragePct}% coverage
                      </p>
                    </div>
                    <div className="font-mono text-sm font-bold text-foreground">{money(p.totalValue)}</div>
                  </div>
                </div>
              ))}
              <Link to="/buyer/bids" className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-deep hover:underline">
                Accept a proposal <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </Panel>
      </div>
    </DashboardLayout>
  );
};

// ===========================================================================
// BUYER — /buyer/orders/:id
// ===========================================================================
export const BuyerOrderDetailPage: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState('');
  const [notice, setNotice] = useState('');

  const { data, loading, error, reload } = useAsync(async () => {
    const order = await strictGet<any>(`/buyer/orders/${id}`);
    let escrow: any = null;
    try { escrow = await strictGet<any>(`/escrow/${id}`); } catch { escrow = null; }
    let ledger: any[] = [];
    try { ledger = (await strictGet<any[]>(`/blockchain/orders/${id}/events`)) ?? []; } catch { ledger = []; }
    return { order, escrow, ledger };
  }, [id]);

  const order = data?.order;
  const escrow = data?.escrow;
  const ledger = data?.ledger ?? [];

  /**
   * Settle or confirm an order from its detail screen.
   *
   * The list view has always exposed these actions, but the detail page was
   * read-only — a buyer who opened an order to check it could not actually pay
   * for or accept it, and had to navigate back and hunt for the row again.
   * Both actions are gated on the server's own state, so the button only
   * appears when the transition is legal.
   */
  const runAction = async (kind: 'pay' | 'confirm') => {
    setBusy(kind);
    setActionErr('');
    setNotice('');
    try {
      if (kind === 'pay') {
        await strictPost<any>(`/orders/${id}/pay`, { method: 'UPI' });
        setNotice('Payment captured in the sandbox gateway — funds are now held in escrow.');
      } else {
        await strictPost<any>(`/orders/${id}/confirm-delivery`, {});
        setNotice('Delivery confirmed — escrow released to the supplier.');
      }
      await reload();
    } catch (e) {
      setActionErr(e instanceof ApiError ? e.message : String((e as Error).message));
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <DashboardLayout role="buyer"><Loading text="Loading order…" /></DashboardLayout>;
  if (error) return <DashboardLayout role="buyer"><ErrorState message={error} onRetry={reload} /></DashboardLayout>;
  if (!order) return <DashboardLayout role="buyer"><Empty text="Order not found." /></DashboardLayout>;

  const timeline: any[] = order.timeline ?? [];
  const items: any[] = order.items ?? [];

  // The server owns the lifecycle; these mirrors only decide what to offer.
  const canPay = ['PENDING_PAYMENT', 'PAYMENT_PROCESSING', 'PENDING'].includes(order.status)
    && !['PAID', 'PROCESSING'].includes(order.paymentStatus);
  const canConfirm = ['SHIPPED', 'DELIVERED', 'IN_TRANSIT', 'BUYER_CONFIRMATION'].includes(order.status)
    && order.status !== 'COMPLETED';

  return (
    <DashboardLayout role="buyer">
      <button onClick={() => navigate('/buyer/orders')} className="mb-4 text-xs font-semibold text-brand-deep hover:underline">← All orders</button>

      {notice && (
        <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>
      )}
      {actionErr && (
        <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{actionErr}</div>
      )}

      {(canPay || canConfirm) && (
        <div className="mb-4 flex flex-wrap gap-2" data-testid="order-detail-actions">
          {canPay && (
            <button
              onClick={() => runAction('pay')}
              disabled={busy !== null}
              data-testid="order-detail-pay"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-fresh px-5 py-2.5 text-sm font-semibold text-brand-dark hover:brightness-95 disabled:opacity-50"
            >
              {busy === 'pay' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
              Pay Now
            </button>
          )}
          {canConfirm && (
            <button
              onClick={() => runAction('confirm')}
              disabled={busy !== null}
              data-testid="order-detail-confirm-delivery"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-deep px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1c2e24] disabled:opacity-50"
            >
              {busy === 'confirm' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Confirm Delivery
            </button>
          )}
          <span className="self-center text-[11px] text-foreground-muted">
            Sandbox payment — no real funds move.
          </span>
        </div>
      )}

      <PageHead icon={<Package className="h-4 w-4" />} title={order.orderNumber}
        subtitle={`Placed ${new Date(order.createdAt).toLocaleDateString('en-IN')} · ${order.shippingAddress ?? '—'}`}
        right={<div className="flex flex-wrap gap-2">
          <Pill tone={tone(order.status)}>{order.status}</Pill>
          <Pill tone={tone(order.paymentStatus)}>{order.paymentStatus ?? 'UNPAID'}</Pill>
          {order.parentProcurementId && <Pill tone="bg-violet-50 text-violet-700 border-violet-200">Aggregated procurement</Pill>}
        </div>} />

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard label="Order value" value={money(order.totalAmount)} icon={<IndianRupee className="h-4 w-4" />} accent />
        <MetricCard label="Subtotal" value={money(order.subtotal)} icon={<Wallet className="h-4 w-4" />} />
        <MetricCard label="Transport" value={money(order.transportCost)} icon={<Truck className="h-4 w-4" />} />
        <MetricCard label="Escrow status" value={escrow?.status ?? 'None'} icon={<ShieldCheck className="h-4 w-4" />} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title="Line items" className="lg:col-span-2">
          {items.length === 0 ? <Empty text="No line items." /> : (
            <div className="overflow-x-auto rounded-2xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-background-secondary/60 text-left text-[11px] uppercase tracking-wider text-foreground-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Item</th>
                    <th className="px-4 py-3 font-semibold">Quantity</th>
                    <th className="px-4 py-3 font-semibold">Unit price</th>
                    <th className="px-4 py-3 font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {items.map((it) => (
                    <tr key={it.id}>
                      <td className="px-4 py-3 text-foreground">
                        {it.listing?.cropName ?? it.produce?.crop?.name ?? it.cropName ?? it.listingId ?? '—'}
                      </td>
                      <td className="px-4 py-3 font-mono">{num(it.quantity)}</td>
                      {/* The API returns `pricePerUnit` (and a computed `total`), not
                          `price` — reading `it.price` rendered every line as ₹0
                          even though the order subtotal was correct. */}
                      <td className="px-4 py-3 font-mono">{money(it.pricePerUnit ?? it.price ?? 0)}</td>
                      <td className="px-4 py-3 font-mono font-semibold">{money(it.total ?? Number(it.quantity ?? 0) * Number(it.pricePerUnit ?? it.price ?? 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Order timeline" subtitle={`${timeline.length} recorded transition(s)`}>
          {timeline.length === 0 ? <Empty text="No status history recorded." /> : (
            <ol className="space-y-3">
              {timeline.map((t) => (
                <li key={t.id} className="flex gap-3">
                  <div className="mt-1 flex flex-col items-center">
                    <span className="h-2.5 w-2.5 rounded-full bg-brand-fresh" />
                    <span className="w-px flex-1 bg-border" />
                  </div>
                  <div className="pb-1">
                    <Pill tone={tone(t.status)}>{t.status}</Pill>
                    <p className="mt-1 text-xs text-foreground">{t.note ?? t.description ?? ''}</p>
                    <p className="text-[11px] text-foreground-muted">{t.createdAt ? new Date(t.createdAt).toLocaleString('en-IN') : ''}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Escrow &amp; payment" subtitle="Sandbox provider — no real funds move">
          {!escrow ? <Empty text="No escrow record for this order." /> : (
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-foreground-secondary">Status</span><Pill tone={tone(escrow.status)}>{escrow.status}</Pill></div>
              <div className="flex justify-between"><span className="text-foreground-secondary">Amount</span><span className="font-mono font-bold">{money(escrow.amount)}</span></div>
              <div className="flex justify-between"><span className="text-foreground-secondary">Provider</span><span className="font-mono text-xs">{escrow.paymentProvider ?? 'RAZORPAY_MOCK'}</span></div>
              <div className="flex justify-between"><span className="text-foreground-secondary">Reference</span><span className="font-mono text-xs">{escrow.paymentReference ?? '—'}</span></div>
              <div className="flex justify-between"><span className="text-foreground-secondary">Buyer confirmed</span><span className="font-semibold">{escrow.buyerConfirmed ? 'Yes' : 'No'}</span></div>
              <div className="flex justify-between"><span className="text-foreground-secondary">Farmer confirmed</span><span className="font-semibold">{escrow.farmerConfirmed ? 'Yes' : 'No'}</span></div>
              {escrow.releasedAt && <div className="flex justify-between"><span className="text-foreground-secondary">Released</span><span className="text-xs">{new Date(escrow.releasedAt).toLocaleString('en-IN')}</span></div>}
            </div>
          )}
        </Panel>

        <Panel title="Ledger proofs" subtitle={`${ledger.length} blockchain record(s) for this order`}>
          {ledger.length === 0 ? (
            <Empty text="No ledger proofs written for this order yet." />
          ) : (
            <div className="space-y-2">
              {ledger.map((rec) => {
                const payload = parseMaybeJson<any>(rec.data, {});
                return (
                  <div key={rec.id} className="rounded-xl border border-border p-3">
                    <div className="flex items-center justify-between">
                      <Pill tone="bg-brand-subtle text-brand-deep border-brand-fresh/30">{payload.event ?? rec.entityType}</Pill>
                      <span className="text-[10px] text-foreground-muted">block #{rec.blockNumber}</span>
                    </div>
                    <p className="mt-1 break-all font-mono text-[10px] text-foreground-muted">{rec.hash}</p>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </DashboardLayout>
  );
};

// ===========================================================================
// ADMIN — /admin/quality
// ===========================================================================
export const AdminQualityPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(() => strictGet<any[]>('/quality/scans'));

  const scans = Array.isArray(data) ? data : [];
  const completed = scans.filter((s) => s.status === 'COMPLETED');
  const avg = completed.length ? completed.reduce((s, x) => s + Number(x.overallScore ?? 0), 0) / completed.length : 0;
  const byGrade = completed.reduce<Record<string, number>>((acc, s) => {
    const g = String(s.grade ?? 'N/A');
    acc[g] = (acc[g] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <DashboardLayout role="admin">
      <PageHead icon={<Award className="h-4 w-4" />} title="Quality Analytics"
        subtitle="Platform-wide produce grading, model output and certificate issuance." />

      {loading && <Loading text="Loading quality data…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Total scans" value={num(scans.length)} icon={<Award className="h-4 w-4" />} />
            <MetricCard label="Completed" value={num(completed.length)} icon={<CheckCircle2 className="h-4 w-4" />} accent />
            <MetricCard label="Mean score" value={completed.length ? avg.toFixed(1) : '—'} icon={<TrendingUp className="h-4 w-4" />} />
            <MetricCard label="Certificates issued" value={num(completed.filter((s) => s.certificate).length)} icon={<FileCheck className="h-4 w-4" />} />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            <Panel title="Grade distribution" className="lg:col-span-2">
              {Object.keys(byGrade).length === 0 ? <Empty text="No completed scans yet." /> : (
                <div className="space-y-3">
                  {Object.entries(byGrade).sort().map(([g, count]) => (
                    <div key={g} className="flex items-center gap-3">
                      <span className="w-14"><Pill tone={gradeTone(g)}>{g}</Pill></span>
                      <div className="h-3 flex-1 overflow-hidden rounded-full bg-background-secondary">
                        <div className="h-full rounded-full bg-brand-deep" style={{ width: `${Math.round((count / completed.length) * 100)}%` }} />
                      </div>
                      <span className="w-8 text-right font-mono text-xs text-foreground-secondary">{count}</span>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title="Model health">
              <div className="space-y-3 text-sm">
                <div className="flex justify-between"><span className="text-foreground-secondary">Mean confidence</span>
                  <span className="font-mono font-bold">
                    {completed.length ? `${Math.round((completed.reduce((s, x) => s + Number(x.confidence ?? 0), 0) / completed.length) * 100)}%` : '—'}
                  </span>
                </div>
                <div className="flex justify-between"><span className="text-foreground-secondary">Processing</span><span className="font-mono font-bold text-amber-600">{num(scans.filter((s) => s.status === 'PROCESSING').length)}</span></div>
                <div className="flex justify-between"><span className="text-foreground-secondary">Failed</span><span className="font-mono font-bold text-red-600">{num(scans.filter((s) => s.status === 'FAILED').length)}</span></div>
              </div>
              <p className="mt-4 text-[11px] text-foreground-muted">
                Scores are computed server-side by the quality service from the submitted image. The client cannot submit a score.
              </p>
            </Panel>
          </div>

          <div className="mt-5">
            <Panel title="Recent scans" subtitle="Newest first">
              {scans.length === 0 ? <Empty text="No scan records." /> : (
                <div className="overflow-x-auto rounded-2xl border border-border">
                  <table className="w-full text-sm">
                    <thead className="bg-background-secondary/60 text-left text-[11px] uppercase tracking-wider text-foreground-muted">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Scan</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Grade</th>
                        <th className="px-4 py-3 font-semibold">Score</th>
                        <th className="px-4 py-3 font-semibold">Confidence</th>
                        <th className="px-4 py-3 font-semibold">Certificate</th>
                        <th className="px-4 py-3 font-semibold">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {scans.slice(0, 25).map((s) => (
                        <tr key={s.id}>
                          <td className="px-4 py-3 font-mono text-xs text-brand-deep">{s.id.slice(-8)}</td>
                          <td className="px-4 py-3"><Pill tone={tone(s.status)}>{s.status}</Pill></td>
                          <td className="px-4 py-3">{s.grade ? <Pill tone={gradeTone(s.grade)}>{s.grade}</Pill> : '—'}</td>
                          <td className="px-4 py-3 font-mono">{s.overallScore ?? '—'}</td>
                          <td className="px-4 py-3 font-mono text-foreground-secondary">{s.confidence != null ? `${Math.round(Number(s.confidence) * 100)}%` : '—'}</td>
                          <td className="px-4 py-3 font-mono text-xs">{s.certificate?.certificateNumber ?? '—'}</td>
                          <td className="px-4 py-3 text-xs text-foreground-secondary">{new Date(s.createdAt).toLocaleDateString('en-IN')}</td>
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

// ===========================================================================
// ADMIN — /admin/traceability
// ===========================================================================
export const AdminTraceabilityPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(async () => {
    const [batches, verify] = await Promise.all([
      strictGet<any[]>('/traceability'),
      strictGet<any>('/blockchain/verify'),
    ]);
    return { batches: Array.isArray(batches) ? batches : [], verify };
  });

  const batches = data?.batches ?? [];
  const chainValid = data?.verify?.valid;
  const events = batches.reduce((s, b) => s + (b.events?.length ?? 0), 0);

  return (
    <DashboardLayout role="admin">
      <PageHead icon={<QrCode className="h-4 w-4" />} title="Traceability Oversight"
        subtitle="Every produce batch and its farm-to-buyer event chain across the platform." />

      {loading && <Loading text="Loading traceability…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Batches" value={num(batches.length)} icon={<QrCode className="h-4 w-4" />} />
            <MetricCard label="Trace events" value={num(events)} icon={<Link2 className="h-4 w-4" />} />
            <MetricCard label="Verified batches" value={num(batches.filter((b) => b.verified).length)} icon={<ShieldCheck className="h-4 w-4" />} accent />
            <MetricCard label="Ledger integrity" value={chainValid === undefined ? '—' : chainValid ? 'Valid' : 'Broken'} icon={<Link2 className="h-4 w-4" />} />
          </div>

          {chainValid === false && (
            <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              The hash chain failed verification — at least one record&apos;s previousHash does not match its predecessor.
            </div>
          )}

          {batches.length === 0 ? (
            <div className="mt-5"><Empty text="No traceability batches recorded." /></div>
          ) : (
            <div className="mt-5 space-y-3">
              {batches.map((b) => (
                <Card key={b.id}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-brand-deep">{b.batchCode}</span>
                        {b.qualityGrade && <Pill tone={gradeTone(b.qualityGrade)}>Grade {b.qualityGrade}</Pill>}
                        {b.verified ? <Pill tone={STATUS_TONE.COMPLETED}>Verified</Pill> : <Pill tone={STATUS_TONE.PENDING}>Unverified</Pill>}
                      </div>
                      <p className="mt-1 text-xs text-foreground-secondary">{b.origin}</p>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-sm font-bold text-foreground">{num(b.quantity)} {b.unit}</div>
                      <div className="text-[11px] text-foreground-muted">{b.events?.length ?? 0} events</div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/60 pt-3">
                    {(b.events ?? []).map((e: any) => (
                      <Pill key={e.id} tone="bg-background-secondary text-foreground-secondary border-border">{e.eventType}</Pill>
                    ))}
                    {(b.events ?? []).length === 0 && <span className="text-[11px] text-foreground-muted">No events</span>}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};

// ===========================================================================
// ADMIN — /admin/audit
// ===========================================================================
export const AdminAuditPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(async () => {
    const [records, disputes, verify] = await Promise.all([
      strictGet<any[]>('/blockchain/records'),
      strictGet<any[]>('/disputes'),
      strictGet<any>('/blockchain/verify'),
    ]);
    return {
      records: Array.isArray(records) ? records : [],
      disputes: Array.isArray(disputes) ? disputes : [],
      verify,
    };
  });

  const records = data?.records ?? [];
  const disputes = data?.disputes ?? [];
  const entityTypes = useMemo(
    () => Array.from(new Set(records.map((r) => r.entityType))),
    [records],
  );

  return (
    <DashboardLayout role="admin">
      <PageHead icon={<ShieldCheck className="h-4 w-4" />} title="Audit Trail"
        subtitle="Append-only hash-chained ledger of platform events, plus dispute resolutions."
        right={<DemoBadge label={`chain ${data?.verify?.valid === false ? 'broken' : 'valid'}`} />} />

      {loading && <Loading text="Loading audit trail…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Ledger records" value={num(records.length)} icon={<Link2 className="h-4 w-4" />} accent />
            <MetricCard label="Entity types" value={num(entityTypes.length)} icon={<Layers className="h-4 w-4" />} />
            <MetricCard label="Disputes" value={num(disputes.length)} icon={<Gavel className="h-4 w-4" />} />
            <MetricCard label="Unresolved" value={num(disputes.filter((d) => d.status !== 'RESOLVED').length)} icon={<AlertCircle className="h-4 w-4" />} />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <Panel title="Dispute register" subtitle="Buyer/supplier escalations and their outcome">
              {disputes.length === 0 ? <Empty text="No disputes recorded." /> : (
                <div className="space-y-3">
                  {disputes.map((d) => (
                    <div key={d.id} className="rounded-xl border border-border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Pill tone={tone(d.status)}>{d.status}</Pill>
                          <Pill tone="bg-background-secondary text-foreground-secondary border-border">{d.raisedByRole}</Pill>
                          {d.resolution && <Pill tone={tone(d.resolution)}>{d.resolution}</Pill>}
                        </div>
                        <span className="font-mono text-[11px] text-foreground-muted">{d.order?.orderNumber ?? d.orderId.slice(-8)}</span>
                      </div>
                      <p className="mt-2 text-xs font-medium text-foreground">{d.reason}</p>
                      {d.description && <p className="mt-0.5 text-[11px] text-foreground-secondary">{d.description}</p>}
                      {(d.refundAmount || d.releaseAmount) && (
                        <p className="mt-2 text-[11px] text-foreground-secondary">
                          {d.refundAmount ? `Refunded ${money(d.refundAmount)}` : ''}
                          {d.refundAmount && d.releaseAmount ? ' · ' : ''}
                          {d.releaseAmount ? `Released ${money(d.releaseAmount)}` : ''}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title="Ledger tail" subtitle="Most recent 25 hash-chained records">
              {records.length === 0 ? <Empty text="No ledger records." /> : (
                <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
                  {records.slice(0, 25).map((r) => {
                    const payload = parseMaybeJson<any>(r.data, {});
                    return (
                      <div key={r.id} className="rounded-xl border border-border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <Pill tone="bg-brand-subtle text-brand-deep border-brand-fresh/30">{payload.event ?? r.entityType}</Pill>
                          <span className="text-[10px] text-foreground-muted">#{r.blockNumber}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-foreground-secondary">{r.entityType}</p>
                        <p className="mt-0.5 break-all font-mono text-[10px] text-foreground-muted">{r.hash}</p>
                        <p className="text-[10px] text-foreground-muted">
                          {r.timestamp ? new Date(r.timestamp).toLocaleString('en-IN') : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </DashboardLayout>
  );
};
