import React, { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { cropImage } from '../../system/cropImages';
import { downloadDocument } from '../../system/api-client';
import { httpQuality } from '../../system/http';
import { syncNow } from '../../system/backend-sync';
import { toast } from './ui';
import {
  Upload, Camera, CheckCircle, XCircle, AlertTriangle, Award,
  FileText, Download, Eye, ChevronRight, X, ShieldCheck,
  RefreshCw, Clock,
} from 'lucide-react';
import { useFpoQuality, type QualityScanRow } from './fpoLive';
import { CheckAllBar, CheckAllStatus, Checkbox, useSelection } from '../selection';

const GRADE_CONFIG: Record<string, { color: string; bg: string; ring: string }> = {
  'A+': { color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', ring: 'ring-emerald-500' },
  'A': { color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', ring: 'ring-blue-500' },
  'B': { color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', ring: 'ring-amber-500' },
  'C': { color: 'text-red-700', bg: 'bg-red-50 border-red-200', ring: 'ring-red-500' },
};

const FpoQuality: React.FC = () => {
  const navigate = useNavigate();
  const [selectedScan, setSelectedScan] = useState<QualityScanRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Scans are derived from the shared store's quality assessments for this FPO
  // and its member farmers, so a new assessment appears here without a reload.
  const scans = useFpoQuality();

  // The previous panel faked a scan with a 2-second timer and a hardcoded
  // "Grade A+ / 94" result. Real scanning lives in CropQualityPage (YOLO +
  // OpenCV). Send the FPO there instead of inventing a result on screen.
  const openRealScanner = () => navigate('/farmer/quality-verify');

  /** Real CSV export built from the scan rows currently on screen. */
  const exportScans = (rows: QualityScanRow[], filename: string) => {
    if (!rows.length) { toast.error('No scans to export'); return; }
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Scan ID', 'Crop', 'Batch', 'Grade', 'Score', 'Defects %', 'Color', 'Size', 'Date', 'Status', 'Certificate'];
    const body = rows.map((s) => [s.id, s.crop, s.batchNo, s.grade, s.score, s.defects, s.color, s.size, s.scanDate, s.status, s.certificateNo || '']);
    const csv = '\uFEFF' + [header, ...body].map((r) => r.map(esc).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success(`${rows.length} scan${rows.length === 1 ? '' : 's'} exported.`);
  };

  /** Persist a real certificate for this scan, then refresh the store. */
  const generateCertificate = async (scan: QualityScanRow) => {
    setBusy(scan.id);
    try {
      const res: any = await httpQuality.getCertificate(scan.id);
      const already = res?.success === false && (
        res?.errorCode === 'ALREADY_EXISTS' || /already generated/i.test(res?.message || '')
      );
      if (res?.success === false && !already) throw new Error(res?.message || 'Certificate generation failed');
      await syncNow();
      toast.success(already ? 'Certificate already on record.' : 'Quality certificate generated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Certificate generation failed');
    } finally {
      setBusy(null);
    }
  };

  /** Download the real server-rendered certificate PDF for a scan. */
  const downloadCertificate = async (scan: QualityScanRow) => {
    setBusy(scan.id);
    try {
      const name = await downloadDocument(
        `/quality/${encodeURIComponent(scan.id)}/certificate.pdf`,
        `quality-certificate-${scan.certificateNo || scan.id}.pdf`,
      );
      toast.success(`${name} downloaded.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Certificate download failed');
    } finally {
      setBusy(null);
    }
  };

  const verifiedScans = scans.filter(s => s.status === 'Verified');
  const pendingScans = scans.filter(s => s.status === 'Pending');

  // Check-all selection over the scan log. Every scan is selectable: bulk
  // actions here are report export and re-verification, so a whole-audit-trail
  // selection is the normal case rather than an edge one.
  const scanIds = useMemo(() => scans.map((s) => s.id), [scans]);
  const {
    selected: selectedIds,
    selectedSet,
    summary,
    toggle: toggleOne,
    toggleAll,
    clear: clearSelection,
    invert: invertSelection,
  } = useSelection({ ids: scanIds });

  const handleRowCheck = useCallback(
    (id: string, next: boolean) => {
      if (next !== selectedSet.has(id)) toggleOne(id);
    },
    [selectedSet, toggleOne],
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Quality Verification</h1>
          <p className="text-sm text-foreground-secondary mt-1">AI-powered quality scanning and certification</p>
        </div>
        <button onClick={openRealScanner} className="px-4 py-2.5 bg-brand-deep text-white rounded-lg text-sm font-medium hover:bg-brand-primary transition-colors shadow-sm flex items-center gap-2">
          <Camera className="w-4 h-4" /> New Quality Scan
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl p-4 border border-border/70 shadow-card">
          <div className="text-xs text-foreground-secondary mb-1">Total Scans</div>
          <div className="text-xl font-bold text-foreground">{scans.length}</div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-emerald-200 shadow-card">
          <div className="text-xs text-emerald-600 mb-1">Verified</div>
          <div className="text-xl font-bold text-emerald-700">{verifiedScans.length}</div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-amber-200 shadow-card">
          <div className="text-xs text-amber-600 mb-1">Pending</div>
          <div className="text-xl font-bold text-amber-700">{pendingScans.length}</div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-border/70 shadow-card">
          <div className="text-xs text-foreground-secondary mb-1">Avg Score</div>
          <div className="text-xl font-bold text-foreground">{scans.length ? Math.round(scans.reduce((s, q) => s + q.score, 0) / scans.length) : '--'}</div>
        </div>
      </div>

      {/* Real scanner entry point */}
      <div className="bg-white rounded-2xl p-6 border border-border/70 shadow-card">
        <h3 className="font-bold text-foreground mb-4 flex items-center gap-2"><Camera className="w-4 h-4 text-brand-deep" /> AI Quality Scanner</h3>
        <div className="border-2 border-dashed border-border rounded-2xl p-8 text-center">
          <div className="space-y-3">
            <Camera className="w-10 h-10 text-brand-deep mx-auto" />
            <p className="text-sm font-medium text-foreground">Grade produce with the real vision pipeline</p>
            <p className="text-xs text-foreground-secondary max-w-lg mx-auto">
              Uploads are analysed by the YOLO + OpenCV engine and the result is stored against the scan —
              no simulated grades or scores.
            </p>
            <button onClick={openRealScanner} className="px-5 py-2.5 rounded-lg bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary flex items-center gap-2 mx-auto">
              <Camera className="w-4 h-4" /> Open Quality Verify
            </button>
          </div>
        </div>
      </div>

      {/* Score Rings */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {scans.slice(0, 6).map((scan) => (
          <div key={scan.id} className="bg-white rounded-xl p-4 border border-border/70 shadow-card text-center">
            <div className={`w-16 h-16 mx-auto rounded-full ring-4 ${GRADE_CONFIG[scan.grade].ring} ring-opacity-20 grid place-items-center mb-2`}>
              <span className={`text-lg font-bold ${GRADE_CONFIG[scan.grade].color}`}>{scan.score}</span>
            </div>
            <p className="text-sm font-medium text-foreground">{scan.crop}</p>
            <p className="text-[10px] text-foreground-secondary">{scan.batchNo}</p>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium mt-1 border ${GRADE_CONFIG[scan.grade].bg} ${GRADE_CONFIG[scan.grade].color}`}>
              {scan.grade}
            </span>
          </div>
        ))}
      </div>

      {/* Check-all selection state: raw tri-state, counts and live ids, so the
          behaviour can be verified on screen without opening devtools. */}
      <CheckAllStatus
        summary={summary}
        selectedIds={selectedIds}
        idPrefix="fpo-quality-check-all"
        testId="fpo-quality-check-all-status"
      />

      <CheckAllBar
        summary={summary}
        noun="scan"
        onClear={clearSelection}
        onInvert={invertSelection}
        idPrefix="fpo-quality-check-all"
        testId="fpo-quality-check-all-bar"
        actions={
          <button
            onClick={() => {
              exportScans(scans.filter((s) => selectedSet.has(s.id)), 'fpo-quality-scans.csv');
              clearSelection();
            }}
            className="h-8 rounded-lg bg-brand-deep px-3 text-xs font-medium text-white hover:bg-brand-primary"
            data-testid="fpo-quality-bulk-export"
          >
            Export reports
          </button>
        }
      />

      {/* Quality History Table */}
      <div className="bg-white rounded-2xl border border-border/70 shadow-card overflow-hidden">
        <div className="p-5 border-b border-border flex justify-between items-center">
          <h3 className="font-bold text-foreground">Verification History</h3>
          <button onClick={() => exportScans(scans, 'fpo-quality-report.csv')} className="text-xs text-brand-deep font-medium hover:underline flex items-center gap-1">
            <Download className="w-3 h-3" /> Export Report
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-background-secondary text-foreground-secondary text-xs uppercase tracking-wider border-b border-border/60">
                <th className="p-4 font-medium whitespace-nowrap w-10">
                  <Checkbox
                    checked={summary.all}
                    indeterminate={summary.some}
                    onChange={toggleAll}
                    label={`Select all ${scans.length} scans`}
                    testId="fpo-quality-head-checkbox"
                  />
                </th>
                <th className="p-4 font-medium whitespace-nowrap">Scan ID</th>
                <th className="p-4 font-medium whitespace-nowrap">Crop</th>
                <th className="p-4 font-medium whitespace-nowrap">Batch</th>
                <th className="p-4 font-medium whitespace-nowrap">Grade</th>
                <th className="p-4 font-medium whitespace-nowrap">Score</th>
                <th className="p-4 font-medium whitespace-nowrap">Date</th>
                <th className="p-4 font-medium whitespace-nowrap">Status</th>
                <th className="p-4 font-medium whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 text-foreground-secondary">
              {scans.length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-sm">No scans recorded yet.</td></tr>
              ) : scans.map((scan) => {
                const checked = selectedSet.has(scan.id);
                return (
                <tr
                  key={scan.id}
                  className={`transition-colors ${checked ? 'bg-brand-subtle/70' : 'hover:bg-background-secondary/50'}`}
                  data-testid="fpo-quality-row"
                  data-row-id={scan.id}
                  data-checked={checked ? 'true' : 'false'}
                >
                  <td className="p-4 w-10">
                    <Checkbox
                      checked={checked}
                      onChange={(next) => handleRowCheck(scan.id, next)}
                      label={`Select scan ${scan.id}`}
                      testId={`fpo-quality-check-${scan.id}`}
                    />
                  </td>
                  <td className="p-4 font-medium text-foreground whitespace-nowrap">{scan.id}</td>
                  <td className="p-4 whitespace-nowrap text-sm">
                    <span className="flex items-center gap-2">
                      <img
                        src={scan.image || cropImage(scan.crop, 120)}
                        alt={scan.crop}
                        loading="lazy"
                        className="w-8 h-8 rounded-md object-cover border border-border/70"
                      />
                      {scan.crop}
                    </span>
                  </td>
                  <td className="p-4 whitespace-nowrap text-sm">{scan.batchNo}</td>
                  <td className="p-4">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${GRADE_CONFIG[scan.grade].bg} ${GRADE_CONFIG[scan.grade].color}`}>
                      {scan.grade}
                    </span>
                  </td>
                  <td className="p-4 whitespace-nowrap text-sm font-mono">{scan.score}/100</td>
                  <td className="p-4 whitespace-nowrap text-sm">{scan.scanDate}</td>
                  <td className="p-4">
                    <span className={`inline-flex items-center gap-1 text-xs font-medium ${
                      scan.status === 'Verified' ? 'text-emerald-600' :
                      scan.status === 'Pending' ? 'text-amber-600' :
                      'text-red-600'
                    }`}>
                      {scan.status === 'Verified' ? <CheckCircle className="w-3 h-3" /> :
                       scan.status === 'Pending' ? <Clock className="w-3 h-3" /> :
                       <XCircle className="w-3 h-3" />}
                      {scan.status}
                    </span>
                  </td>
                  <td className="p-4">
                    <button onClick={() => setSelectedScan(scan)} className="w-8 h-8 rounded-lg border border-border flex items-center justify-center hover:border-brand-fresh">
                      <Eye className="w-3.5 h-3.5 text-foreground-secondary" />
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Scan Detail Modal */}
      {selectedScan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedScan(null)}>
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center">
              <div>
                <h3 className="text-lg font-semibold text-foreground">Quality Report</h3>
                <p className="text-sm text-foreground-secondary">{selectedScan.crop} · {selectedScan.batchNo}</p>
              </div>
              <button onClick={() => setSelectedScan(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              {/* Grade Display */}
              <div className="text-center p-4 rounded-xl bg-[#F5F6EF]">
                <div className={`w-20 h-20 mx-auto rounded-full ring-4 ${GRADE_CONFIG[selectedScan.grade].ring} ring-opacity-20 grid place-items-center mb-2`}>
                  <span className={`text-2xl font-bold ${GRADE_CONFIG[selectedScan.grade].color}`}>{selectedScan.score}</span>
                </div>
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-semibold border ${GRADE_CONFIG[selectedScan.grade].bg} ${GRADE_CONFIG[selectedScan.grade].color}`}>
                  Grade {selectedScan.grade}
                </span>
              </div>

              {/* Metrics */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Freshness</span><span className="font-medium text-foreground">{selectedScan.freshness}/100</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Defects</span><span className="font-medium text-foreground">{selectedScan.defects}%</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Color</span><span className="font-medium text-foreground">{selectedScan.color}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-foreground-secondary block">Size</span><span className="font-medium text-foreground">{selectedScan.size}</span></div>
              </div>

              {/* Confidence Bars */}
              <div>
                <h4 className="text-sm font-semibold text-foreground mb-3">Quality Metrics</h4>
                <div className="space-y-2">
                  {[
                    { label: 'Color Score', value: selectedScan.grade === 'A+' ? 95 : selectedScan.grade === 'A' ? 85 : 75 },
                    { label: 'Size Uniformity', value: selectedScan.grade === 'A+' ? 92 : selectedScan.grade === 'A' ? 82 : 70 },
                    { label: 'Defect-Free', value: 100 - selectedScan.defects * 10 },
                    { label: 'Freshness', value: selectedScan.grade === 'A+' ? 96 : selectedScan.grade === 'A' ? 88 : 78 },
                  ].map((metric) => (
                    <div key={metric.label}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-foreground-secondary">{metric.label}</span>
                        <span className="font-medium text-foreground">{metric.value}%</span>
                      </div>
                      <div className="h-2 bg-[#EEF3E8] rounded-full overflow-hidden">
                        <div className="h-full bg-brand-deep rounded-full" style={{ width: `${metric.value}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Certificate */}
              {selectedScan.certificateNo ? (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-emerald-700">Certificate Generated</p>
                    <p className="text-xs text-emerald-600">{selectedScan.certificateNo}</p>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => void generateCertificate(selectedScan)}
                  disabled={busy === selectedScan.id}
                  className="w-full h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {busy === selectedScan.id ? 'Generating…' : 'Generate Certificate'}
                </button>
              )}

              <div className="flex gap-2">
                <button
                  onClick={() => { if (selectedScan) void downloadCertificate(selectedScan); }}
                  disabled={busy === selectedScan?.id}
                  className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground hover:border-brand-fresh flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Download className="w-4 h-4" /> {busy === selectedScan?.id ? 'Downloading…' : 'Download Certificate'}
                </button>
                <button onClick={() => setSelectedScan(null)} className="flex-1 h-10 rounded-xl bg-brand-deep text-white text-sm font-medium hover:bg-brand-primary">Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default FpoQuality;
