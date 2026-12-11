import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Shield, ShieldCheck, Camera, Upload, Eye, Award, CheckCircle, AlertTriangle, RefreshCw, QrCode, Download, BarChart3, Star, TrendingUp, Cpu, Check, X, Loader2 } from 'lucide-react';
import { analyzeQuality, downloadDocument, getQualityScans, onionScan, roboflowFuse } from '../system/api-client';
import { cropImage } from '../system/cropImages';
import { httpQuality } from '../system/http';
import { DashboardLayout } from '../components/dashboard/DashboardLayout';
import { Loading } from '../components/ui/Loading';
import { CheckAllBar, CheckAllCheckbox, CheckAllStatus, Checkbox } from '../components/selection/CheckboxUI';
import { useSelection } from '../components/selection/useSelection';

interface Detection {
  x: number; y: number; w: number; h: number;
  label: string; confidence: number; color: string;
}

interface QualityScan {
  id: string;
  crop: string;
  variety: string;
  grade: string;
  score: number;
  colorQuality: number;
  sizeUniformity: number;
  freshnessScore: number;
  defects: { type: string; severity: 'Low' | 'Medium' | 'High'; count: number }[];
  damagePercent: number;
  recommendations: string[];
  imageUrl?: string;
  producedAt: string;
  blockchainHash?: string;
  certificateId?: string;
  detectionMethod?: string;
  modelVersion?: string;
  detectionConfidence?: number;
  processingTime?: number;
  annotatedImage?: string | null;
  imageQualityScore?: number;
  finalScore?: number;
  detections?: Detection[];
  onionAnalysis?: {
    mode: string;
    total: number;
    counts: Record<string, number>;
    percentages: Record<string, number>;
    visionScore: number;
    defectRate: number;
    grade: string;
    gradeAPercentage: number;
    ursPercentage: number;
    rejectedPercentage: number;
    totalDefectsPercentage: number;
  };
}

const gradeConfig: Record<string, { label: string; color: string; bg: string; textColor: string; border: string }> = {
  'GRADE A': { label: 'Premium Grade A', color: 'from-emerald-400 to-emerald-600', bg: 'bg-emerald-50', textColor: 'text-emerald-700', border: 'border-emerald-200' },
  'URS': { label: 'Usable Reduced Standard', color: 'from-amber-400 to-amber-600', bg: 'bg-amber-50', textColor: 'text-amber-700', border: 'border-amber-200' },
  'REJECTED': { label: 'Below Standard', color: 'from-red-500 to-red-700', bg: 'bg-red-50', textColor: 'text-red-700', border: 'border-red-200' },
  'A+': { label: 'Premium', color: 'from-emerald-400 to-emerald-600', bg: 'bg-emerald-50', textColor: 'text-emerald-700', border: 'border-emerald-200' },
  'A': { label: 'Excellent', color: 'from-blue-500 to-blue-700', bg: 'bg-blue-50', textColor: 'text-blue-700', border: 'border-blue-200' },
  'B': { label: 'Good', color: 'from-amber-500 to-amber-700', bg: 'bg-amber-50', textColor: 'text-amber-700', border: 'border-amber-200' },
  'C': { label: 'Fair', color: 'from-orange-500 to-orange-700', bg: 'bg-orange-50', textColor: 'text-orange-700', border: 'border-orange-200' },
  'D': { label: 'Poor', color: 'from-red-500 to-red-700', bg: 'bg-red-50', textColor: 'text-red-700', border: 'border-red-200' },
};

const GRADE_BREAKDOWN = [
  { label: 'Avg Quality Score', key: 'score' as const, icon: Star, color: 'from-emerald-500 to-teal-600' },
  { label: 'Total Scans', key: 'total' as const, icon: Camera, color: 'from-blue-500 to-indigo-600' },
  { label: 'A+ Grade', key: 'aplus' as const, icon: Award, color: 'from-purple-500 to-pink-600' },
  { label: 'Certificates Issued', key: 'certified' as const, icon: ShieldCheck, color: 'from-cyan-500 to-blue-600' },
];

export const CropQualityPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState('scanner');
  const [scans, setScans] = useState<QualityScan[]>([]);
  const [selectedScan, setSelectedScan] = useState<QualityScan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [certGenerating, setCertGenerating] = useState(false);
  // The Roboflow vision model in this deployment is trained for onion only.
  const [scanForm, setScanForm] = useState({ crop: 'Onion', variety: 'Nashik Red', batch: `ONN-${new Date().toISOString().slice(0,10).replace(/-/g,'')}` });
  const [certResult, setCertResult] = useState<any>(null);
  const [uploadedImage, setUploadedImage] = useState<string>('');
  const [uploadedImageBase64, setUploadedImageBase64] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [roboflowConf, setRoboflowConf] = useState(0.15);
  const fileRef = useRef<HTMLInputElement>(null);

  // Check-all over the certified scans. Only scans that produced a certificate
  // are listed, so the selectable set is that filtered slice — not every scan.
  const certifiedScans = useMemo(
    () => scans.filter(s => s.certificateId || s.blockchainHash),
    [scans],
  );
  const certifiedIds = useMemo(() => certifiedScans.map(s => s.id), [certifiedScans]);
  const selection = useSelection({ ids: certifiedIds });
  const [bulkNotice, setBulkNotice] = useState('');
  const [certBusy, setCertBusy] = useState<string>('');

  const downloadCertificate = async (scan: { id: string; certificateId?: string }) => {
    setCertBusy(scan.id);
    try {
      await downloadDocument(
        `/quality/${scan.id}/certificate.pdf`,
        `quality-certificate-${scan.certificateId || scan.id}.pdf`,
      );
      setBulkNotice('Certificate PDF saved.');
    } catch (err) {
      setBulkNotice(err instanceof Error ? `Download failed: ${err.message}` : 'Download failed.');
    } finally {
      setCertBusy('');
    }
  };

  const bulkDownloadCertificates = async () => {
    const targets = certifiedScans.filter(s => selection.selectedSet.has(s.id));
    if (!targets.length) {
      setBulkNotice('Select at least one certificate first.');
      return;
    }
    setBulkNotice(`Downloading ${targets.length} certificate PDF${targets.length === 1 ? '' : 's'}…`);
    let saved = 0;
    const failed: string[] = [];
    // One request per certificate; the browser treats each as a separate save.
    for (const scan of targets) {
      try {
        await downloadDocument(
          `/quality/${scan.id}/certificate.pdf`,
          `quality-certificate-${scan.certificateId || scan.id}.pdf`,
        );
        saved += 1;
      } catch {
        failed.push(scan.certificateId || scan.id);
      }
    }
    selection.clear();
    setBulkNotice(
      failed.length
        ? `Saved ${saved} certificate PDF${saved === 1 ? '' : 's'}; ${failed.length} failed (${failed.join(', ')}).`
        : `Saved ${saved} certificate PDF${saved === 1 ? '' : 's'}.`,
    );
  };

  const loadScans = async () => {
    try {
      const data = await getQualityScans();
      // The compat layer answers {success, data: {scans, total, data}}, so the
      // array can sit three levels deep. Reading only `data.data` produced an
      // object here, .map threw, and the Certificates tab silently stayed empty
      // — which is why no certificate could ever be downloaded.
      const candidates = [data, data?.data, data?.data?.scans, data?.scans, data?.data?.data];
      const rawScans: any[] = candidates.find((c) => Array.isArray(c)) ?? [];
      const mapped: QualityScan[] = rawScans.map((s: any) => ({
        id: s.id,
        // Compat sends crop as {name}, older payloads as a plain string. Passing
        // the object through made React throw error #31 when the card rendered.
        crop: s.cropName
          || (typeof s.crop === 'string' ? s.crop : s.crop?.name)
          || (s.cropId?.startsWith('crop-')
            ? s.cropId.slice(5).replace(/^./, (c: string) => c.toUpperCase())
            : '')
          || 'Unknown crop',
        variety: s.result?.variety || s.variety || '',
        grade: s.grade || 'B',
        score: s.overallScore || s.score || 0,
        colorQuality: s.result?.color || s.colorQuality || 0,
        sizeUniformity: s.result?.size || s.sizeUniformity || 0,
        freshnessScore: s.result?.freshness || s.freshnessScore || 0,
        defects: s.defects || [],
        damagePercent: Math.round(s.result?.damage ?? s.damagePercent ?? 0),
        recommendations: s.result?.recommendation ? [s.result.recommendation] : (s.recommendations || []),
        imageUrl: s.annotatedImage || s.imageUrl,
        annotatedImage: s.annotatedImage || null,
        producedAt: s.createdAt || s.producedAt,
        blockchainHash: s.certificate?.verificationHash,
        certificateId: s.certificate?.certificateNumber,
        detectionMethod: s.detectionMethod || 'OPENCV',
        modelVersion: s.modelVersion || 'unknown',
        detectionConfidence: s.detectionConfidence || 0.92,
        processingTime: s.processingTime || 0.48,
        imageQualityScore: s.imageQualityScore || s.score || 0,
        finalScore: s.finalScore || s.score || 0,
        detections: s.detections || [],
        onionAnalysis: s.result?.onionAnalysis || s.onionAnalysis || undefined,
      }));
      // The Results tab used to stay on "Run a scan..." until the user created
      // a new scan. Show the most recent stored scan as soon as history loads.
      setScans(mapped);
      setSelectedScan((current) => current ?? mapped[0] ?? null);
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => { loadScans(); }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUploadedImage(url);
    setPreviewUrl(url);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const b64 = ev.target?.result as string;
      setUploadedImageBase64(b64);
      setUploadedImage(b64);
    };
    reader.readAsDataURL(file);
  };

  const handleScan = async () => {
    if (!scanForm.crop) return;
    setScanning(true);
    setScanProgress(0);
    setError('');
    const progressInterval = setInterval(() => {
      setScanProgress(p => Math.min(p + 12, 90));
    }, 250);

    try {
      if (!uploadedImageBase64) {
        throw new Error('Upload a crop photo first — quality verification analyses the real pixels.');
      }
      const isOnion = scanForm.crop.toLowerCase() === 'onion';
      const envelope: any = isOnion
        ? await onionScan({
            crop: scanForm.crop,
            variety: scanForm.variety,
            batch: scanForm.batch,
            imageBase64: uploadedImageBase64,
            imageUrl: previewUrl || undefined,
            confidence: roboflowConf,
          })
        : await analyzeQuality({
            imageBase64: uploadedImageBase64,
            cropId: 'crop-' + scanForm.crop.toLowerCase(),
            cropName: scanForm.crop,
            variety: scanForm.variety,
            batch: scanForm.batch,
          });

      // The onion route wraps its payload in {success, data}; the generic
      // analyze route answers flat. Normalise both shapes here.
      const body: any = envelope?.data && typeof envelope.data === 'object' ? envelope.data : envelope;
      const r: any = body.result || body;
      const rawDetections: any[] = body.detections || r.detections || [];
      const detections: Detection[] = rawDetections.map((d: any) => {
        const box = d.bbox || {};
        return {
          x: Number(box.x ?? d.x ?? 0),
          y: Number(box.y ?? d.y ?? 0),
          w: Number(box.width ?? d.w ?? 0),
          h: Number(box.height ?? d.h ?? 0),
          label: d.label || d.class || 'Unknown',
          confidence: Number(d.confidence ?? 0),
          color: d.color || '#818cf8',
        };
      });

      const imgScore = Math.round(Number(
        body.imageQualityScore ?? r.imageQualityScore ?? r.score ?? r.overallScore ?? body.score ?? 0,
      ));
      const grade = String(r.grade || body.grade || 'D');
      const defectItems: any[] = body.defects || r.defects || [];
      const issues: string[] = Array.isArray(r.issues) ? r.issues : [];
      const recommendations: string[] = Array.isArray(body.recommendations)
        ? body.recommendations.map(String)
        : (r.recommendation ? [String(r.recommendation)] : []);

      const newScan: QualityScan = {
        id: body.scan?.id || body.id || 'scan-' + Date.now(),
        crop: scanForm.crop,
        variety: scanForm.variety,
        grade,
        score: imgScore,
        colorQuality: Math.round(Number(r.colorQuality ?? r.color ?? body.colorQuality ?? imgScore)),
        sizeUniformity: Math.round(Number(r.sizeUniformity ?? r.size ?? body.sizeUniformity ?? imgScore)),
        freshnessScore: Math.round(Number(r.freshnessScore ?? r.freshness ?? body.freshnessScore ?? imgScore)),
        defects: defectItems.length
          ? defectItems.map((d: any) => ({ type: String(d.type || d), severity: d.severity || 'Low', count: Number(d.count || 1) }))
          : issues.map(type => ({ type, severity: 'Low' as const, count: 1 })),
        damagePercent: Math.round(Number(r.damagePercent ?? r.damage ?? body.damagePercent ?? 0)),
        recommendations,
        imageUrl: body.annotatedImage || previewUrl || uploadedImage,
        annotatedImage: body.annotatedImage || null,
        producedAt: body.producedAt || body.scan?.createdAt || new Date().toISOString(),
        blockchainHash: body.certificate?.verificationHash || r.certificate?.verificationHash,
        certificateId: body.certificate?.certificateNumber || r.certificate?.certificateNumber,
        detectionMethod: String(body.detectionMethod || r.mode || body.mode || 'OPENCV'),
        modelVersion: String(body.modelVersion || r.modelVersion || 'unknown'),
        detectionConfidence: Number(body.detectionConfidence ?? r.confidence ?? 0),
        processingTime: Number(body.processingTime ?? r.processingTime ?? 0),
        imageQualityScore: imgScore,
        finalScore: Math.round(Number(body.finalScore ?? r.finalScore ?? imgScore)),
        detections,
        onionAnalysis: body.onionAnalysis || r.onionAnalysis || undefined,
      };

      setScans(prev => [newScan, ...prev]);
      setSelectedScan(newScan);
      setActiveTab('results');
      setUploadedImage('');
      setPreviewUrl('');
    } catch (err: any) {
      setError(err?.message || 'Quality verification failed');
    } finally {
      clearInterval(progressInterval);
      setScanning(false);
      setScanProgress(0);
    }
  };

  const handleGenerateCert = async (scanId: string) => {
    setCertGenerating(true);
    setError('');
    try {
      const scan = scans.find(s => s.id === scanId);
      // Persist a real certificate on the backend. The previous implementation
      // fabricated the id / QR / hash locally with Math.random() and never saved
      // anything, so the certificate vanished on reload and could not be verified.
      const res: any = await httpQuality.getCertificate(scanId);
      const data = res?.data ?? res ?? {};
      setCertResult({
        certificateId: data.certificateId ?? scan?.certificateId ?? '',
        qrCode: data.qrCode ?? '',
        blockchainHash: data.blockchainHash ?? '',
        scan,
      });
      setScans(prev => prev.map(s => s.id === scanId
        ? { ...s, certificateId: data.certificateId ?? s.certificateId, blockchainHash: data.blockchainHash ?? s.blockchainHash }
        : s));
    } catch (err: any) {
      setError(err?.message || 'Could not generate the certificate');
    } finally { setCertGenerating(false); }
  };

  const tabs = [
    { id: 'scanner', label: 'New Scan', icon: Camera },
    { id: 'results', label: 'Results', icon: Eye },
    { id: 'certificates', label: 'Certificates', icon: Award },
  ];

  const avgScore = scans.length ? Math.round(scans.reduce((s, x) => s + (x.finalScore || x.score), 0) / scans.length) : 0;
  const aPlusCount = scans.filter(s => s.grade === 'A+').length;
  const certifiedCount = scans.filter(s => s.certificateId).length;

  if (loading) return <Loading />;

  return (
    <DashboardLayout role="farmer">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="font-display font-bold text-2xl text-foreground">Quality Verify</h1>
          <p className="text-foreground-secondary text-sm">AI-powered crop quality laboratory & blockchain certification</p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          System Online
        </div>
      </div>

      <div className="mb-6 flex items-center justify-between flex-wrap gap-4">
        <div className="flex gap-2" role="tablist" aria-label="Quality sections">
          {tabs.map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              role="tab"
              aria-selected={activeTab === tab.id}
              data-testid={`quality-tab-${tab.id}`}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all ${
                activeTab === tab.id ? 'bg-brand-deep text-white shadow-lg' : 'bg-white border border-border text-foreground-secondary hover:bg-brand-sage/10'
              }`}>
              <tab.icon size={16} />
              {tab.label}
            </button>
          ))}
        </div>
        <button onClick={loadScans} className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm bg-white border border-border text-foreground-secondary hover:bg-brand-sage/10 transition-all">
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      {error && (
        <div className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertTriangle size={16} />
          {error}
          <button onClick={() => setError('')} className="ml-auto"><X size={14} /></button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {activeTab === 'scanner' && (
          <motion.div key="scanner" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Avg Quality Score', value: `${avgScore}%`, icon: Star, color: 'from-emerald-500 to-teal-600', gradient: true },
                { label: 'Total Scans', value: scans.length, icon: Camera, color: 'from-blue-500 to-indigo-600', gradient: true },
                { label: 'A+ Grade', value: aPlusCount, icon: Award, color: 'from-purple-500 to-pink-600', gradient: true },
                { label: 'Certificates Issued', value: certifiedCount, icon: ShieldCheck, color: 'from-cyan-500 to-blue-600', gradient: true },
              ].map((kpi, i) => (
                <div key={i} className="bg-white rounded-2xl p-5 border border-border shadow-sm">
                  <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${kpi.color} flex items-center justify-center text-white mb-3`}>
                    <kpi.icon size={22} />
                  </div>
                  <p className="text-2xl font-black text-foreground">{kpi.value}</p>
                  <p className="text-xs font-medium text-foreground-secondary mt-0.5">{kpi.label}</p>
                </div>
              ))}
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-white rounded-3xl p-8 border border-border shadow-sm">
                <div className="flex items-center gap-2 mb-6">
                  <Cpu size={20} className="text-brand-deep" />
                  <h2 className="font-black text-lg text-foreground">AI Quality Scanner</h2>
                </div>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-1.5">Crop</label>
                      <select value={scanForm.crop} onChange={e => setScanForm(f => ({ ...f, crop: e.target.value }))}
                        className="w-full h-11 px-3 rounded-xl bg-surface border border-border text-foreground text-sm focus:outline-none focus:border-brand-fresh">
                        {['Onion'].map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-1.5">Batch ID</label>
                      <input value={scanForm.batch} onChange={e => setScanForm(f => ({ ...f, batch: e.target.value }))}
                        placeholder="ONN-20260828"
                        className="w-full h-11 px-3 rounded-xl bg-surface border border-border text-foreground text-sm font-mono focus:outline-none focus:border-brand-fresh" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-1.5">Variety</label>
                    <input value={scanForm.variety} onChange={e => setScanForm(f => ({ ...f, variety: e.target.value }))}
                      placeholder="e.g., Nashik Red"
                      className="w-full h-11 px-3 rounded-xl bg-surface border border-border text-foreground text-sm focus:outline-none focus:border-brand-fresh" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-1.5">Crop Image</label>
                    <div className="relative rounded-xl border-2 border-dashed border-border overflow-hidden cursor-pointer hover:border-brand-fresh transition-colors"
                      onClick={() => fileRef.current?.click()}>
                      {previewUrl ? (
                        <div className="relative">
                          <img src={previewUrl} alt="Preview" className="w-full h-40 object-cover" />
                          <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                            <span className="text-white text-sm font-medium">Click to change</span>
                          </div>
                        </div>
                      ) : (
                        <div className="h-40 flex flex-col items-center justify-center text-foreground-secondary">
                          <Upload size={32} className="mb-2 opacity-40" />
                          <span className="text-sm font-medium">Upload or capture photo</span>
                          <span className="text-xs mt-1 opacity-60">JPG, PNG up to 10MB</span>
                        </div>
                      )}
                    </div>
                    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
                  </div>
                  <div className="mt-3 p-3 rounded-2xl border border-border bg-amber-50">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-foreground-secondary">Roboflow confidence threshold · onion model</span>
                      <span className="text-xs font-mono text-amber-700 font-bold">{Math.round(roboflowConf * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0.05"
                      max="0.9"
                      step="0.05"
                      value={roboflowConf}
                      onChange={(e) => setRoboflowConf(Number(e.target.value))}
                      className="w-full h-1.5 bg-amber-200 rounded-lg appearance-none cursor-pointer accent-amber-600"
                    />
                    <p className="text-[10px] text-amber-600 mt-1">
                      Lower = more boxes (weaker detections). Higher = fewer, stronger boxes.
                    </p>
                  </div>
                  <button onClick={handleScan} disabled={scanning || !scanForm.crop}
                    className="w-full h-13 rounded-2xl bg-brand-deep text-white font-bold text-base hover:bg-[#1c2e24] transition-colors flex items-center justify-center gap-3 disabled:opacity-50 mt-2">
                    {scanning ? (
                      <>
                        <Loader2 size={20} className="animate-spin" />
                        <span>Scanning... {scanProgress}%</span>
                        <div className="w-24 h-2 bg-white/30 rounded-full overflow-hidden">
                          <div className="h-full bg-white rounded-full transition-all duration-200" style={{ width: `${scanProgress}%` }} />
                        </div>
                      </>
                    ) : (
                      <>
                        <Camera size={20} />
                        Start AI Analysis
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-3xl p-8 border border-border shadow-sm">
                <div className="flex items-center gap-2 mb-2">
                  <ShieldCheck size={20} className="text-brand-deep" />
                  <h2 className="font-black text-lg text-foreground">Onion Quality Standards</h2>
                </div>
                <p className="text-xs text-foreground-secondary mb-5">
                  ONION_STANDARD_2026_V1 · the Roboflow model detects these five classes in every scan.
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-5">
                  {[
                    { label: 'Healthy', dot: 'bg-emerald-500', note: 'Grade A' },
                    { label: 'Damaged', dot: 'bg-orange-500', note: 'URS' },
                    { label: 'Rotten', dot: 'bg-red-500', note: 'Reject' },
                    { label: 'Sprouted', dot: 'bg-purple-500', note: 'URS' },
                    { label: 'Undersized', dot: 'bg-amber-500', note: 'Reject' },
                  ].map((c) => (
                    <div key={c.label} className="rounded-xl border border-border bg-surface/60 p-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${c.dot}`} />
                        <span className="text-[11px] font-bold text-foreground">{c.label}</span>
                      </div>
                      <p className="text-[10px] text-foreground-secondary mt-1">{c.note}</p>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-emerald-800">GRADE A · Premium</span>
                      <span className="font-mono text-xs font-bold text-emerald-700">score ≥ 85</span>
                    </div>
                    <p className="text-[11px] text-emerald-700 mt-1">Defects ≤ 10% · rotten &lt; 2% · gas stage not HIGH</p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-amber-800">URS · Usable Reduced Standard</span>
                      <span className="font-mono text-xs font-bold text-amber-700">score ≥ 65</span>
                    </div>
                    <p className="text-[11px] text-amber-700 mt-1">Defects ≤ 22% · rotten &lt; 5% · gas stage not HIGH</p>
                  </div>
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-red-800">REJECTED · Below Standard</span>
                      <span className="font-mono text-xs font-bold text-red-700">otherwise</span>
                    </div>
                    <p className="text-[11px] text-red-700 mt-1">Any failed threshold, including HIGH gas stage</p>
                  </div>
                </div>
                <p className="text-[11px] text-foreground-secondary mt-4">
                  The final grade applies the strictest failed rule across vision, gas and ambient readings.
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'results' && (
          <motion.div key="results" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            {selectedScan ? (
              <div className="space-y-6">
                <div className="bg-white rounded-3xl p-8 border border-border shadow-sm">
                  <div className="flex items-start justify-between mb-6">
                    <div>
                      <div className="flex items-center gap-3 mb-2">
                        <span className={`px-3 py-1.5 rounded-xl text-white font-black text-sm ${gradeConfig[selectedScan.grade]?.color.split(' ').map(c => c === 'from-emerald-400' ? 'bg-emerald-500' : c === 'from-blue-500' ? 'bg-blue-600' : c.replace('from-', 'bg-')).join(' ')}`}>
                          Grade {selectedScan.grade}
                        </span>
                        <span className="text-sm text-foreground-secondary">{selectedScan.crop} — {selectedScan.variety}</span>
                        <span className="ml-auto flex items-center gap-1.5 text-xs font-semibold px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{selectedScan.detectionMethod || 'YOLOv8'}
                        </span>
                      </div>
                      <div className="flex items-end gap-3 mt-3">
                        <span className="text-5xl font-black text-foreground">{selectedScan.finalScore || selectedScan.score}</span>
                        <span className="text-xl text-foreground-secondary mb-1.5">/100</span>
                        <span className="text-sm font-semibold text-foreground-secondary mb-2 ml-2">{gradeConfig[selectedScan.grade]?.label} Quality</span>
                      </div>
                    </div>
                    {!selectedScan.certificateId ? (
                      <button onClick={() => handleGenerateCert(selectedScan.id)} disabled={certGenerating}
                        className="flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 text-white font-bold hover:bg-emerald-600 transition-colors disabled:opacity-50">
                        {certGenerating ? <Loader2 size={16} className="animate-spin" /> : <Shield size={16} />}
                        {certGenerating ? 'Generating...' : 'Generate Certificate'}
                      </button>
                    ) : (
                      <button onClick={() => void downloadCertificate(selectedScan)}
                        className="flex items-center gap-2 px-5 py-3 rounded-xl bg-brand-deep text-white font-bold hover:bg-[#1c2e24] transition-colors">
                        <Award size={16} /> Download Certificate
                      </button>
                    )}
                  </div>

                  {certResult && (
                    <div className="relative mb-6 overflow-hidden rounded-2xl border-2 border-emerald-800/30 bg-gradient-to-br from-emerald-50 via-white to-amber-50/40 p-6 shadow-inner">
                      <div className="pointer-events-none absolute inset-2 rounded-xl border border-amber-600/30" />
                      <div className="pointer-events-none absolute -right-10 -top-12 w-40 h-40 rounded-full border-[10px] border-emerald-900/5" />
                      <div className="relative flex items-start justify-between gap-4">
                        <div>
                          <p className="text-[10px] font-black tracking-[0.3em] text-emerald-800">KISANNEXUS</p>
                          <h3 className="font-black text-xl text-emerald-900 mt-1">Certificate of Onion Quality</h3>
                          <p className="text-xs text-emerald-700 mt-0.5">Blockchain-verified quality record</p>
                        </div>
                        <div className="w-16 h-16 shrink-0 -rotate-6 rounded-full border-2 border-emerald-800 bg-emerald-50/90 shadow-md flex flex-col items-center justify-center">
                          <span className="text-[11px] font-black text-emerald-900 leading-none">KNX</span>
                          <span className="text-[7px] font-black text-emerald-700 mt-1">VERIFIED</span>
                          <span className="text-[7px] font-bold text-emerald-600">2026</span>
                        </div>
                      </div>
                      <div className="relative mt-5 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div className="rounded-lg bg-white/85 border border-emerald-100 p-3">
                          <p className="text-[10px] font-bold text-emerald-700 uppercase">Certificate ID</p>
                          <p className="font-mono font-bold text-emerald-900 text-sm mt-0.5">{certResult.certificateId}</p>
                        </div>
                        <div className="rounded-lg bg-white/85 border border-emerald-100 p-3">
                          <p className="text-[10px] font-bold text-emerald-700 uppercase">QR Code</p>
                          <p className="font-mono font-bold text-emerald-900 text-sm mt-0.5">{certResult.qrCode}</p>
                        </div>
                        <div className="col-span-2 rounded-lg bg-white/85 border border-emerald-100 p-3">
                          <p className="text-[10px] font-bold text-emerald-700 uppercase">Verification hash</p>
                          <p className="font-mono text-emerald-900 text-xs mt-0.5 break-all">{certResult.blockchainHash}</p>
                        </div>
                      </div>
                      <div className="relative mt-5 flex justify-end">
                        <div className="text-center w-48">
                          <div className="border-t-2 border-emerald-900/70" />
                          <p className="text-[10px] font-black text-emerald-900 mt-1">Authorised Signatory</p>
                          <p className="text-[9px] text-emerald-700">KisanNexus Quality Assurance</p>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid md:grid-cols-2 gap-6 mb-6">
                    <div>
                      <h4 className="font-bold text-foreground mb-3 flex items-center gap-2">
                        <Camera size={16} className="text-brand-deep" /> AI Detection Visualization
                      </h4>
                      <div className="relative rounded-2xl overflow-hidden bg-gray-100 border border-border">
                        <img src={selectedScan.imageUrl || cropImage(selectedScan.crop, 900)} alt={selectedScan.crop || 'Crop'} className="w-full h-56 object-cover" />
                        {(selectedScan.detections || []).map((d, i) => (
                          <div key={i} className="absolute border-2 rounded-sm" style={{
                            left: `${d.x}%`, top: `${d.y}%`, width: `${d.w}%`, height: `${d.h}%`,
                            borderColor: d.color, backgroundColor: `${d.color}22`,
                          }}>
                            <span className="absolute -top-5 left-0 text-[9px] font-bold px-1 py-0.5 rounded-t bg-inherit text-white whitespace-nowrap" style={{ backgroundColor: d.color }}>
                              {d.label} {(d.confidence * 100).toFixed(0)}%
                            </span>
                          </div>
                        ))}
                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/60 to-transparent p-3">
                          <div className="flex gap-3 text-white text-xs">
                            {selectedScan.onionAnalysis ? (
                              <>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Healthy {selectedScan.onionAnalysis.counts.healthy || 0}</span>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Damaged {selectedScan.onionAnalysis.counts.damaged || 0}</span>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> Rotten {selectedScan.onionAnalysis.counts.rotten || 0}</span>
                              </>
                            ) : (
                              <>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Fresh {selectedScan.detections?.filter(d => d.label === 'Fresh').length || 0}</span>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-500" /> Damaged {selectedScan.detections?.filter(d => d.label === 'Minor Damage').length || 0}</span>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> Spoiled {selectedScan.detections?.filter(d => d.label === 'Spoiled').length || 0}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-foreground-secondary">
                        <span>AI Model: {selectedScan.modelVersion || 'YOLOv8n-grape-v1.0'}</span>
                        <span className="flex items-center gap-2">
                          {selectedScan.modelVersion?.includes('onion') && (
                            <>
                              <span>{Math.round((selectedScan.detectionConfidence || 0) * 100)}% conf</span>
                              <span>{selectedScan.detections?.length || 0} boxes</span>
                            </>
                          )}
                          {selectedScan.processingTime || 0.48}s
                        </span>
                      </div>
                    </div>

                    <div>
                      <h4 className="font-bold text-foreground mb-3 flex items-center gap-2">
                        <BarChart3 size={16} className="text-brand-deep" /> Quality Breakdown
                      </h4>
                      <div className="space-y-3">
                        <div className="bg-surface rounded-xl p-4">
                          <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-semibold text-foreground-secondary">Image Quality (70%)</span>
                            <span className="text-sm font-black text-foreground">{selectedScan.imageQualityScore || selectedScan.score}%</span>
                          </div>
                          <div className="space-y-2">
                            {[
                              { label: 'Freshness', value: selectedScan.freshnessScore, color: 'bg-emerald-500' },
                              { label: 'Damage/Spoilage', value: 100 - selectedScan.damagePercent, color: 'bg-amber-500' },
                              { label: 'Color Uniformity', value: selectedScan.colorQuality, color: 'bg-purple-500' },
                              { label: 'Texture/Appearance', value: selectedScan.sizeUniformity, color: 'bg-blue-500' },
                            ].map(m => (
                              <div key={m.label}>
                                <div className="flex justify-between text-xs mb-1">
                                  <span className="text-foreground-secondary">{m.label}</span>
                                  <span className="font-semibold text-foreground">{m.value}%</span>
                                </div>
                                <div className="h-2 bg-border rounded-full overflow-hidden">
                                  <div className={`h-full ${m.color} rounded-full`} style={{ width: `${m.value}%` }} />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {selectedScan.onionAnalysis && (
                      <div className="bg-white rounded-3xl p-8 border border-border shadow-sm mb-6">
                        <h4 className="font-bold text-foreground mb-4 flex items-center gap-2">
                          <ShieldCheck size={16} className="text-brand-deep" />
                          Onion Quality Analysis (Roboflow YOLO)
                        </h4>
                        <div className="grid md:grid-cols-3 gap-4 mb-6">
                          <div className="bg-surface rounded-xl p-4 text-center">
                            <p className="text-xs font-semibold text-foreground-secondary mb-1">Vision Score</p>
                            <p className="text-2xl font-black text-foreground">{selectedScan.onionAnalysis.visionScore}</p>
                            <p className="text-[10px] text-foreground-muted">Weighted 5-class score</p>
                          </div>
                          <div className="bg-surface rounded-xl p-4 text-center">
                            <p className="text-xs font-semibold text-foreground-secondary mb-1">Defect Rate</p>
                            <p className="text-2xl font-black text-foreground">{selectedScan.onionAnalysis.defectRate}%</p>
                            <p className="text-[10px] text-foreground-muted">Non-healthy bulbs</p>
                          </div>
                          <div className="bg-surface rounded-xl p-4 text-center">
                            <p className="text-xs font-semibold text-foreground-secondary mb-1">Total Bulbs</p>
                            <p className="text-2xl font-black text-foreground">{selectedScan.onionAnalysis.total}</p>
                            <p className="text-[10px] text-foreground-muted">Detected in image</p>
                          </div>
                        </div>
                        <div className="space-y-3">
                          {[
                            { label: 'Healthy', value: selectedScan.onionAnalysis.percentages.healthy || 0, color: 'bg-emerald-500', count: selectedScan.onionAnalysis.counts.healthy || 0 },
                            { label: 'Damaged', value: selectedScan.onionAnalysis.percentages.damaged || 0, color: 'bg-amber-500', count: selectedScan.onionAnalysis.counts.damaged || 0 },
                            { label: 'Rotten', value: selectedScan.onionAnalysis.percentages.rotten || 0, color: 'bg-red-500', count: selectedScan.onionAnalysis.counts.rotten || 0 },
                            { label: 'Sprouted', value: selectedScan.onionAnalysis.percentages.sprouted || 0, color: 'bg-purple-500', count: selectedScan.onionAnalysis.counts.sprouted || 0 },
                            { label: 'Undersized', value: selectedScan.onionAnalysis.percentages.undersized || 0, color: 'bg-yellow-500', count: selectedScan.onionAnalysis.counts.undersized || 0 },
                          ].map(m => (
                            <div key={m.label}>
                              <div className="flex justify-between items-center mb-1">
                                <span className="text-xs font-semibold text-foreground-secondary">{m.label}</span>
                                <span className="font-semibold text-foreground">{m.value}% ({m.count})</span>
                              </div>
                              <div className="h-2 bg-border rounded-full overflow-hidden">
                                <div className={`h-full ${m.color} rounded-full`} style={{ width: `${m.value}%` }} />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="mt-4 p-4 rounded-xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200">
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-sm font-semibold text-foreground-secondary">Onion Grade</span>
                            <span className={`px-3 py-1 rounded-xl text-white font-bold text-sm ${selectedScan.onionAnalysis.grade === 'GRADE A' ? 'bg-emerald-500' : selectedScan.onionAnalysis.grade === 'URS' ? 'bg-amber-500' : 'bg-red-500'}`}>
                              {selectedScan.onionAnalysis.grade}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-4 text-sm">
                            <div className="bg-white/80 rounded-lg p-3">
                              <p className="text-[10px] font-bold text-emerald-600 uppercase">Grade A %</p>
                              <p className="font-mono font-bold text-emerald-900 text-sm mt-0.5">{selectedScan.onionAnalysis.gradeAPercentage}%</p>
                            </div>
                            <div className="bg-white/80 rounded-lg p-3">
                              <p className="text-[10px] font-bold text-amber-600 uppercase">URS %</p>
                              <p className="font-mono font-bold text-amber-900 text-sm mt-0.5">{selectedScan.onionAnalysis.ursPercentage}%</p>
                            </div>
                            <div className="bg-white/80 rounded-lg p-3">
                              <p className="text-[10px] font-bold text-red-600 uppercase">Rejected %</p>
                              <p className="font-mono font-bold text-red-900 text-sm mt-0.5">{selectedScan.onionAnalysis.rejectedPercentage}%</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-4 mb-6">
                    {[
                      { label: 'AI Confidence', value: `${Math.round((selectedScan.detectionConfidence || 0.92) * 100)}%`, sub: `${selectedScan.detectionConfidence ? (selectedScan.detectionConfidence * 100).toFixed(1) : 92}% confidence`, icon: Cpu, color: 'text-purple-600' },
                      { label: 'Processing Time', value: `${selectedScan.processingTime || 0.48}s`, sub: 'Real-time inference', icon: TrendingUp, color: 'text-blue-600' },
                      { label: 'Final Score', value: `${selectedScan.finalScore || selectedScan.score}`, sub: 'Weighted avg (70/30)', icon: Star, color: 'text-emerald-600' },
                    ].map(m => (
                      <div key={m.label} className="bg-surface rounded-xl p-4 text-center">
                        <m.icon size={20} className={`mx-auto mb-2 ${m.color}`} />
                        <p className="text-xs text-foreground-secondary mb-1">{m.label}</p>
                        <p className="text-xl font-black text-foreground">{m.value}</p>
                        <p className="text-[10px] text-foreground-muted mt-0.5">{m.sub}</p>
                      </div>
                    ))}
                  </div>

                  {selectedScan.recommendations.length > 0 && (
                    <div className="mb-4">
                      <h4 className="font-bold text-foreground mb-3 flex items-center gap-2">
                        <CheckCircle size={16} className="text-brand-fresh" /> AI Recommendations
                      </h4>
                      <div className="space-y-2">
                        {selectedScan.recommendations.map((r, i) => (
                          <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-brand-sage/10 border border-brand-sage/20">
                            <CheckCircle size={16} className="text-brand-fresh mt-0.5 shrink-0" />
                            <span className="text-sm font-medium text-foreground">{r}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              </div>
              ) : (
              <div className="bg-white rounded-3xl p-16 text-center border border-border">
                <Camera size={48} className="mx-auto mb-4 text-foreground-secondary opacity-30" />
                <p className="text-foreground-secondary font-medium">Run a scan to see results here</p>
                <button onClick={() => setActiveTab('scanner')} className="mt-4 px-6 py-2.5 rounded-xl bg-brand-deep text-white font-semibold text-sm hover:bg-[#1c2e24] transition-colors">
                  Start New Scan
                </button>
              </div>
            )}
          </motion.div>
        )}

        {activeTab === 'certificates' && (
          <motion.div key="certificates" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div className="bg-white rounded-3xl p-8 border border-border shadow-sm">
              <h3 className="font-bold text-lg text-foreground mb-6 flex items-center gap-2">
                <Shield size={20} className="text-brand-deep" /> Blockchain Quality Certificates
              </h3>

              {/* Check-all toolbar */}
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <CheckAllCheckbox
                  summary={selection.summary}
                  onToggleAll={selection.toggleAll}
                  noun="certificates"
                  testId="certificates-check-all"
                />
                <span className="text-xs text-foreground-muted font-mono" data-testid="certificates-rowcount">
                  {certifiedScans.length} certificates
                </span>
              </div>

              <div className="space-y-3 mb-4">
                <CheckAllStatus
                  summary={selection.summary}
                  selectedIds={selection.selected}
                  idPrefix="certificates-check-all"
                />

                <CheckAllBar
                  summary={selection.summary}
                  noun="certificate"
                  onClear={selection.clear}
                  onInvert={selection.invert}
                  idPrefix="certificates-check-all"
                  actions={
                    <button
                      onClick={bulkDownloadCertificates}
                      className="h-8 px-3 rounded-lg bg-brand-deep text-white text-xs font-medium hover:bg-brand-primary"
                      data-testid="certificates-bulk-download"
                    >
                      Download selected
                    </button>
                  }
                />

                {bulkNotice && (
                  <div
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
                    data-testid="certificates-bulk-notice"
                  >
                    {bulkNotice}
                  </div>
                )}
              </div>

              <div className="space-y-4">
                {certifiedScans.map(scan => (
                  <div
                    key={scan.id}
                    data-testid="certificate-card"
                    data-row-id={scan.id}
                    data-checked={selection.selectedSet.has(scan.id) ? 'true' : 'false'}
                    className={`p-6 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border-2 ${
                      selection.selectedSet.has(scan.id) ? 'border-brand-deep ring-1 ring-brand-deep/30' : 'border-emerald-200'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-4">
                        <div className="pt-1">
                          <Checkbox
                            checked={selection.selectedSet.has(scan.id)}
                            onChange={() => selection.toggle(scan.id)}
                            label={`Select certificate ${scan.certificateId ?? scan.id}`}
                            size="md"
                            testId={`certificate-check-${scan.id}`}
                          />
                        </div>
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
                          <Shield className="text-white" size={28} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <p className="font-black text-lg text-foreground">{scan.crop} — Grade {scan.grade}</p>
                            <span className="flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                              <Check size={10} /> VERIFIED
                            </span>
                          </div>
                          <p className="text-sm font-mono text-foreground-secondary">{scan.certificateId}</p>
                          <div className="flex items-center gap-4 mt-2 text-xs text-foreground-muted">
                            <span>AI: {scan.modelVersion || 'YOLOv8'}</span>
                            <span>Score: {scan.finalScore || scan.score}%</span>
                            <span>{new Date(scan.producedAt).toLocaleDateString()}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <div className="w-16 h-16 bg-white rounded-xl flex items-center justify-center border-2 border-emerald-200">
                          <QrCode size={36} className="text-emerald-600" />
                        </div>
                        <span className="text-[10px] font-mono text-emerald-600">FLQR-{scan.id.slice(0, 8).toUpperCase()}</span>
                      </div>
                    </div>
                    <div className="mt-3 p-3 rounded-xl bg-white/80">
                      <p className="text-xs font-semibold text-foreground-secondary mb-1">Blockchain Hash</p>
                      <p className="font-mono text-xs text-foreground break-all">{scan.blockchainHash}</p>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void downloadCertificate(scan)}
                        disabled={certBusy === scan.id}
                        data-testid="certificate-download"
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-border text-xs font-semibold text-foreground-secondary hover:bg-surface transition-colors disabled:opacity-50"
                      >
                        <Download size={12} /> {certBusy === scan.id ? 'Saving…' : 'Download PDF'}
                      </button>
                      <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-border text-xs font-semibold text-foreground-secondary hover:bg-surface transition-colors">
                        <QrCode size={12} /> Share QR
                      </button>
                    </div>
                  </div>
                ))}
                {certifiedScans.length === 0 && (
                  <div className="text-center py-16">
                    <Shield size={48} className="mx-auto mb-4 text-foreground-secondary opacity-25" />
                    <p className="font-medium text-foreground-secondary">No certificates generated yet</p>
                    <p className="text-sm text-foreground-muted mt-1">Complete a quality scan to generate a blockchain certificate</p>
                    <button onClick={() => setActiveTab('scanner')} className="mt-4 px-6 py-2.5 rounded-xl bg-brand-deep text-white font-semibold text-sm hover:bg-[#1c2e24] transition-colors">
                      Start Quality Scan
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </DashboardLayout>
  );
};
