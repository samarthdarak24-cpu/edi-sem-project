import React, { useMemo, useState } from 'react';
import {
  Eye, X, CheckCircle, AlertCircle, XCircle, Award, ShieldCheck,
  ChevronRight, FileText, AlertTriangle, RefreshCw,
} from 'lucide-react';
import { useBuyerQuality, type QualityRow } from './buyerLive';
import { toast } from './ui';
import { downloadDocument } from '../../system/api-client';
import { httpQuality, httpEscrow } from '../../system/http';
import { syncNow } from '../../system/backend-sync';
import { CheckAllBar, CheckAllCheckbox, CheckAllStatus, Checkbox } from '../selection/CheckboxUI';
import { useSelection } from '../selection/useSelection';

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  PENDING: { label: 'Pending Review', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: <AlertCircle className="w-4 h-4 text-amber-600" /> },
  APPROVED: { label: 'Approved', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <CheckCircle className="w-4 h-4 text-emerald-600" /> },
  REJECTED: { label: 'Rejected', color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: <XCircle className="w-4 h-4 text-red-600" /> },
  DISPUTED: { label: 'Disputed', color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200', icon: <AlertTriangle className="w-4 h-4 text-violet-600" /> },
};

const PARAM_STATUS_STYLES = {
  PASS: { bg: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Pass' },
  WARN: { bg: 'bg-amber-50 text-amber-700 border-amber-200', label: 'Warning' },
  FAIL: { bg: 'bg-red-50 text-red-700 border-red-200', label: 'Fail' },
};

const BuyerQuality: React.FC = () => {
  const baseVerifications = useBuyerQuality();
  // Rows come from the shared store; approve / reject / dispute are the
  // buyer's review decisions, held locally until a review API exists.
  const [reviewState, setReviewState] = useState<Record<string, QualityRow['status']>>({});
  const [selectedQv, setSelectedQv] = useState<QualityRow | null>(null);

  const verifications = baseVerifications.map((v) => ({ ...v, status: reviewState[v.id] ?? v.status }));

  const setStatus = (id: string, status: QualityRow['status']) =>
    setReviewState((prev) => ({ ...prev, [id]: status }));

  // Approving a lot releases the buyer's escrow for that order — the message
  // used to promise a release that never happened. Reject/dispute raise a real
  // dispute so the funds stay locked pending review.
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleApprove = async (row: QualityRow) => {
    if (!row.orderId) {
      toast.error('This scan is not linked to an order, so there is no escrow to release.');
      return;
    }
    setBusyId(row.id);
    try {
      // Walk the escrow machine: HELD -> DELIVERY_VERIFIED -> RELEASED.
      const verify = await httpEscrow.verifyDelivery(row.orderId);
      const release = await httpEscrow.releaseFunds(row.orderId);
      if (!release?.success) {
        toast.error(release?.message || verify?.message || 'Could not release the escrow.');
        return;
      }
      await syncNow();
      setStatus(row.id, 'APPROVED');
      toast.success('Quality approved — escrow released to the seller.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not release the escrow.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (row: QualityRow) => {
    if (!row.orderId) {
      setStatus(row.id, 'REJECTED');
      toast.error('Quality rejected.');
      return;
    }
    setBusyId(row.id);
    try {
      const res = await httpEscrow.raiseDispute(row.orderId, 'Quality rejected by buyer after inspection');
      if (!res?.success) {
        toast.error(res?.message || 'Could not raise the dispute.');
        return;
      }
      await syncNow();
      setStatus(row.id, 'REJECTED');
      toast.error('Quality rejected. A dispute has been raised and funds stay locked.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not raise the dispute.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDispute = async (row: QualityRow) => {
    if (!row.orderId) {
      setStatus(row.id, 'DISPUTED');
      toast.info('Marked as disputed.');
      return;
    }
    setBusyId(row.id);
    try {
      const res = await httpEscrow.raiseDispute(row.orderId, 'Buyer disputed the delivered quality');
      if (!res?.success) {
        toast.error(res?.message || 'Could not raise the dispute.');
        return;
      }
      await syncNow();
      setStatus(row.id, 'DISPUTED');
      toast.info('Dispute raised — the QC team will review it.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not raise the dispute.');
    } finally {
      setBusyId(null);
    }
  };

  const stats = {
    total: verifications.length,
    approved: verifications.filter(v => v.status === 'APPROVED').length,
    pending: verifications.filter(v => v.status === 'PENDING').length,
    avgScore: verifications.length
      ? Math.round(verifications.reduce((s, v) => s + v.aiScore, 0) / verifications.length)
      : 0,
  };

  // Generate a real blockchain certificate for a scan that does not have one
  // yet, then re-sync the store so the "View Certificate" action appears.
  const [generating, setGenerating] = useState<Record<string, boolean>>({});
  const handleGenerateCertificate = async (id: string) => {
    setGenerating((prev) => ({ ...prev, [id]: true }));
    try {
      const res: any = await httpQuality.getCertificate(id);
      if (res?.success === false) {
        // 409 means a certificate already exists. That is not a failure for
        // the user: resolve it to the existing PDF instead of showing a dead
        // "generation failed" toast.
        if (res?.errorCode === 'ALREADY_EXISTS' || /already generated/i.test(res?.message || '')) {
          await syncNow();
          setSelectedQv((prev) => prev && prev.id === id
            ? { ...prev, certificateUrl: `/quality/${id}/certificate.pdf` } : prev);
          toast.success('Certificate already on record — opening it.');
          return;
        }
        throw new Error(res?.message || 'Certificate generation failed');
      }
      await syncNow();
      const certNumber = res?.data?.certificateId ?? res?.certificateId;
      setSelectedQv((prev) =>
        prev && prev.id === id
          ? { ...prev, certificateUrl: certNumber ? `/quality/certificates/${certNumber}/pdf` : `/quality/${id}/certificate.pdf` }
          : prev,
      );
      toast.success('Quality certificate generated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Certificate generation failed');
    } finally {
      setGenerating((prev) => ({ ...prev, [id]: false }));
    }
  };

  // Check-all over the certificate list. There is no server-side filter on this
  // screen, so `ids` doubles as the known set — no separate `allIds` needed.
  const verificationIds = useMemo(() => verifications.map((v) => v.id), [verifications]);
  const selection = useSelection({ ids: verificationIds });

  const selectedVerifications = useMemo(
    () => verifications.filter((v) => selection.selectedSet.has(v.id)),
    [verifications, selection.selectedSet],
  );

  // Bulk review: applies the same decision to every picked certificate and
  // clears the selection, so the counter can never drift from the cards.
  const bulkReview = (status: QualityRow['status'], message: string) => {
    const n = selectedVerifications.length;
    setReviewState((prev) => {
      const next = { ...prev };
      for (const v of selectedVerifications) next[v.id] = status;
      return next;
    });
    toast.success(`${n} ${n === 1 ? 'certificate' : 'certificates'} — ${message}`);
    selection.clear();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[#18221C]">Quality Verification</h1>
          <p className="text-xs text-[#687268]">Review AI quality assessments and batch certifications</p>
        </div>
        <button
          onClick={async () => {
            // Pull fresh quality scans and orders, then repaint from the store.
            const res = await syncNow();
            if (res?.ok === false) toast.error('Refresh failed — showing the last synced data.');
            else toast.success('Quality data refreshed.');
          }}
          className="h-10 px-4 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm font-medium text-[#18221C] hover:border-[#3F6B3F] flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-4">
          <div className="text-xs text-[#687268] mb-1">Total Verifications</div>
          <div className="text-lg font-bold text-[#18221C] font-mono">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-4">
          <div className="text-xs text-[#687268] mb-1">Approved</div>
          <div className="text-lg font-bold text-emerald-600 font-mono">{stats.approved}</div>
        </div>
        <div className="rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-4">
          <div className="text-xs text-[#687268] mb-1">Pending Review</div>
          <div className="text-lg font-bold text-amber-600 font-mono">{stats.pending}</div>
        </div>
        <div className="rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-4">
          <div className="text-xs text-[#687268] mb-1">Avg AI Score</div>
          <div className="text-lg font-bold text-[#3F6B3F] font-mono">{stats.avgScore}/100</div>
        </div>
      </div>

      {/* Check-all toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <CheckAllCheckbox
          summary={selection.summary}
          onToggleAll={selection.toggleAll}
          noun="certificates"
          testId="buyer-quality-check-all"
        />
        <span className="text-xs text-[#8A938A] font-mono" data-testid="buyer-quality-rowcount">
          {verifications.length} certificates
        </span>
      </div>

      <CheckAllStatus
        summary={selection.summary}
        selectedIds={selection.selected}
        idPrefix="buyer-quality-check-all"
      />

      <CheckAllBar
        summary={selection.summary}
        noun="certificate"
        onClear={selection.clear}
        onInvert={selection.invert}
        idPrefix="buyer-quality-check-all"
        actions={
          <>
            <button
              onClick={() => bulkReview('APPROVED', 'approved. Payment will be released from escrow.')}
              className="h-8 px-3 rounded-lg bg-brand-deep text-white text-xs font-medium hover:bg-[#2d5a3d]"
              data-testid="buyer-quality-bulk-approve"
            >
              Approve selected
            </button>
            <button
              onClick={() => bulkReview('DISPUTED', 'flagged for QC review.')}
              className="h-8 px-3 rounded-lg border border-violet-200 bg-white text-xs font-medium text-violet-600 hover:bg-violet-50"
              data-testid="buyer-quality-bulk-dispute"
            >
              Raise dispute
            </button>
          </>
        }
      />

      {/* Quality Verifications */}
      <div className="space-y-3">
        {verifications.length === 0 && (
          <div className="rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-10 text-center">
            <ShieldCheck className="w-8 h-8 mx-auto mb-2 text-[#8A938A] opacity-40" />
            <p className="text-sm text-[#687268]">
              No quality certificates yet — place an order to see AI assessments here.
            </p>
          </div>
        )}
        {verifications.map((qv) => (
          <div
            key={qv.id}
            data-testid="buyer-quality-row"
            data-row-id={qv.id}
            data-checked={selection.selectedSet.has(qv.id) ? 'true' : 'false'}
            className={`rounded-xl border bg-white p-4 ${
              selection.selectedSet.has(qv.id) ? 'border-brand-deep ring-1 ring-brand-deep/30' : 'border-[rgba(30,50,30,0.12)]'
            }`}
          >
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-start gap-3">
                <div className="pt-0.5">
                  <Checkbox
                    checked={selection.selectedSet.has(qv.id)}
                    onChange={() => selection.toggle(qv.id)}
                    label={`Select ${qv.crop} certificate ${qv.batchId}`}
                    size="md"
                    testId={`buyer-quality-check-${qv.id}`}
                  />
                </div>
                <div className="relative w-10 h-10 rounded-lg bg-[#EEF3E8] grid place-items-center overflow-hidden shrink-0">
                  {qv.images[0] ? (
                    <img
                      src={qv.images[0]}
                      alt={qv.crop}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    STATUS_CONFIG[qv.status]?.icon
                  )}
                  {qv.images[0] && (
                    <span className="absolute bottom-0 right-0 bg-white/90 rounded-tl-md p-0.5">
                      {STATUS_CONFIG[qv.status]?.icon}
                    </span>
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-[#18221C]">{qv.crop}</h4>
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${STATUS_CONFIG[qv.status]?.bg} ${STATUS_CONFIG[qv.status]?.color}`}>
                      {STATUS_CONFIG[qv.status]?.label}
                    </span>
                  </div>
                  <p className="text-xs text-[#687268] mt-0.5">Batch: {qv.batchId} · {qv.sellerName}</p>
                </div>
              </div>
              <div className="text-right">
                <div className="flex items-center gap-1">
                  <Award className="w-4 h-4 text-[#3F6B3F]" />
                  <span className="text-lg font-bold font-mono text-[#3F6B3F]">{qv.aiScore}</span>
                </div>
                <span className="text-[10px] text-[#8A938A]">{qv.grade} Grade</span>
              </div>
            </div>

            {/* Parameters Preview */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-3">
              {qv.parameters.slice(0, 6).map((p, i) => (
                <div key={i} className={`p-2 rounded-lg border ${PARAM_STATUS_STYLES[p.status].bg}`}>
                  <div className="text-[9px] text-[#687268]">{p.name}</div>
                  <div className="text-[10px] font-mono font-medium">{p.value}</div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[rgba(30,50,30,0.08)]">
              <div className="flex items-center gap-2 text-xs text-[#687268]">
                <span>Verified: {qv.verifiedAt}</span>
                {qv.certificateUrl && <span className="flex items-center gap-0.5"><ShieldCheck className="w-3 h-3 text-emerald-500" /> Cert Available</span>}
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setSelectedQv(qv)} className="text-xs text-[#3F6B3F] font-medium flex items-center gap-1 hover:underline">
                  <Eye className="w-3 h-3" /> View Details
                </button>
                {qv.status === 'PENDING' && (
                  <>
                    <button onClick={() => handleApprove(qv)} className="h-7 px-3 rounded-lg bg-[#3F6B3F] text-white text-xs font-medium hover:bg-[#2d5a3d]">Approve</button>
                    <button onClick={() => handleReject(qv)} className="h-7 px-3 rounded-lg border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50">Reject</button>
                  </>
                )}
                {qv.status === 'APPROVED' && (
                  <button onClick={() => handleDispute(qv)} className="h-7 px-3 rounded-lg border border-violet-200 text-violet-600 text-xs font-medium hover:bg-violet-50">Raise Dispute</button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Quality Detail Modal */}
      {selectedQv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedQv(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-[rgba(30,50,30,0.08)]">
              <h3 className="text-base font-semibold text-[#18221C]">Quality Report — {selectedQv.batchId}</h3>
              <button onClick={() => setSelectedQv(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${STATUS_CONFIG[selectedQv.status]?.bg} ${STATUS_CONFIG[selectedQv.status]?.color}`}>
                    {STATUS_CONFIG[selectedQv.status]?.label}
                  </span>
                  <span className="text-xs font-mono text-[#3F6B3F] bg-[#EEF3E8] px-2 py-0.5 rounded">{selectedQv.grade} Grade</span>
                </div>
                <div className="flex items-center gap-1">
                  <Award className="w-5 h-5 text-[#3F6B3F]" />
                  <span className="text-2xl font-bold font-mono text-[#3F6B3F]">{selectedQv.aiScore}/100</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Crop</span><span className="font-medium text-[#18221C]">{selectedQv.crop}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Supplier</span><span className="font-medium text-[#18221C]">{selectedQv.sellerName}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Verified</span><span className="font-mono text-[#18221C]">{selectedQv.verifiedAt}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Batch ID</span><span className="font-mono text-[#18221C]">{selectedQv.batchId}</span></div>
              </div>

              {/* Images */}
              {selectedQv.images.length > 0 && (
                <div>
                  <span className="text-xs font-medium text-[#687268] block mb-2">Crop Images</span>
                  <div className="grid grid-cols-2 gap-2">
                    {selectedQv.images.map((img, i) => (
                      <div key={i} className="h-24 rounded-lg overflow-hidden bg-[#EEF3E8]">
                        <img src={img} alt={`Quality ${i + 1}`} className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Parameters */}
              <div>
                <span className="text-xs font-medium text-[#687268] uppercase tracking-wide block mb-2">Quality Parameters</span>
                <div className="space-y-1.5">
                  {selectedQv.parameters.map((p, i) => (
                    <div key={i} className="flex items-center justify-between p-2.5 rounded-lg bg-[#F5F6EF]">
                      <span className="text-sm text-[#18221C]">{p.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-mono text-[#18221C]">{p.value}</span>
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${PARAM_STATUS_STYLES[p.status].bg}`}>
                          {PARAM_STATUS_STYLES[p.status].label}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                {selectedQv.certificateUrl ? (
                  <button
                    onClick={async () => {
                      try {
                        const filename = await downloadDocument(
                          selectedQv.certificateUrl,
                          `quality-certificate-${selectedQv.batchId}.pdf`,
                        );
                        toast.success(`${filename} saved.`);
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : 'Certificate download failed');
                      }
                    }}
                    className="flex-1 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] text-sm font-medium text-[#18221C] hover:border-[#3F6B3F] flex items-center justify-center gap-2"
                  >
                    <FileText className="w-4 h-4" /> View Certificate
                  </button>
                ) : (
                  <button
                    onClick={() => handleGenerateCertificate(selectedQv.id)}
                    disabled={Boolean(generating[selectedQv.id])}
                    className="flex-1 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] text-sm font-medium text-[#18221C] hover:border-[#3F6B3F] flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <ShieldCheck className="w-4 h-4" /> {generating[selectedQv.id] ? 'Generating…' : 'Generate Certificate'}
                  </button>
                )}
                {selectedQv.status === 'PENDING' && (
                  <>
                    <button onClick={async () => { const row = selectedQv; setSelectedQv(null); if (row) await handleApprove(row); }} className="flex-1 h-10 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d]">Approve Quality</button>
                    <button onClick={async () => { const row = selectedQv; setSelectedQv(null); if (row) await handleDispute(row); }} className="h-10 px-4 rounded-xl border border-violet-200 text-violet-600 text-sm font-medium">Dispute</button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BuyerQuality;
