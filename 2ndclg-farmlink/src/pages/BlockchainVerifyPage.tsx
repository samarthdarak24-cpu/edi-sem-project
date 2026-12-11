import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Shield, Search, CheckCircle, FileText, Award, Activity, RefreshCw, AlertTriangle, CreditCard, Copy } from 'lucide-react';
import { httpBlockchain } from '../system/http';
import { DashboardLayout } from '../components/dashboard/DashboardLayout';

interface TraceJourney {
  stage: string; location: string; timestamp: string; verified: boolean; hash: string; actor: string;
}

interface TraceRecord {
  id: string; batchCode: string; product: string; farmerId: string; farmerName: string;
  origin: string; harvestDate: string; qualityGrade: string; currentHolder: string;
  journey: TraceJourney[];
  certifications: { name: string; issuer: string; validUntil: string }[];
  nftCertId?: string; consumerViews: number; trustScore: number; createdAt: string;
}

interface Contract {
  id: string; name: string; type: string; status: string; executions: number;
  totalValue: number; conditions: { name: string; status: string; progress: number }[];
  createdAt: string;
}

interface PaymentBlockchainRecord {
  id: string; orderId: string; transactionHash: string; amount: number;
  escrowStatus: 'NONE' | 'HELD' | 'RELEASED' | 'REFUNDED';
  deliveryStatus: string; blockNumber: number; timestamp: string; verified: boolean; parties: string[];
}

const DEFAULT_CONTRACTS: Contract[] = [];
const DEFAULT_PAYMENTS: PaymentBlockchainRecord[] = [];

export const BlockchainVerifyPage: React.FC<{ role?: string }> = ({ role = 'farmer' }) => {
  const [activeTab, setActiveTab] = useState('overview');
  const [dashboard, setDashboard] = useState<any>(null);
  const [traces, setTraces] = useState<TraceRecord[]>([]);
  const [contracts, setContracts] = useState<Contract[]>(DEFAULT_CONTRACTS);
  const [selectedTrace, setSelectedTrace] = useState<TraceRecord | null>(null);
  const [searchCode, setSearchCode] = useState('');
  const [searchResult, setSearchResult] = useState<any>(null);
  const [searchError, setSearchError] = useState('');
  const [paymentRecords, setPaymentRecords] = useState<PaymentBlockchainRecord[]>(DEFAULT_PAYMENTS);
  const [chainStatus, setChainStatus] = useState<{ valid: boolean; brokenAt?: number } | null>(null);

  const loadData = async () => {
    try {
      const [dashRes, traceRes, contractRes, paymentRes, chainRes] = await Promise.allSettled([
        httpBlockchain.getDashboard(),
        httpBlockchain.getTraces(),
        httpBlockchain.getContracts(),
        httpBlockchain.getPayments(),
        httpBlockchain.verifyChain(),
      ]);
      if (dashRes.status === 'fulfilled' && dashRes.value.success) setDashboard(dashRes.value.data);
      if (traceRes.status === 'fulfilled' && traceRes.value.success) setTraces(traceRes.value.data || []);
      if (contractRes.status === 'fulfilled' && contractRes.value.success) setContracts(contractRes.value.data || []);
      if (paymentRes.status === 'fulfilled' && paymentRes.value.success) setPaymentRecords(paymentRes.value.data || []);
      if (chainRes.status === 'fulfilled' && chainRes.value.success) setChainStatus(chainRes.value.data || null);
    } catch { /* keep whatever loaded successfully */ }
  };

  useEffect(() => { loadData(); }, []);

  const handleSearch = async () => {
    const code = searchCode.trim();
    if (!code) {
      setSearchError('Enter a batch code or certificate ID first.');
      return;
    }
    setSearchError('');
    try {
      const res = await httpBlockchain.getTrace(code);
      if (res.success) {
        setSearchResult(res.data);
        setSelectedTrace(res.data);
        setActiveTab('provenance');
      } else {
        // Previously a miss was completely silent — Track/Verify appeared dead.
        setSearchResult(null);
        setSearchError(res.message || `No trace record found for “${code}”.`);
      }
    } catch (e) {
      setSearchResult(null);
      setSearchError(e instanceof Error ? e.message : 'Could not look up that record. Please try again.');
    }
  };

  const handleCodeChange = (value: string) => {
    setSearchCode(value);
    if (searchError) setSearchError('');
  };

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'provenance', label: 'Provenance', icon: Search },
    { id: 'contracts', label: 'Contracts', icon: FileText },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'certification', label: 'Certs', icon: Award },
    { id: 'verify', label: 'Verify', icon: Shield },
  ];

  return (
    <DashboardLayout role={role}>
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="font-display font-bold text-2xl text-foreground">Blockchain Verify</h1>
          <p className="text-foreground-secondary text-sm">Immutable supply chain traceability & smart contracts</p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> System Online
        </div>
      </div>

      {chainStatus && (
        <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${chainStatus.valid ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} role="status">
          {chainStatus.valid
            ? 'Hash chain integrity verified — every record links to the previous block.'
            : `Hash chain broken at block ${chainStatus.brokenAt ?? '?'} — records from there on cannot be trusted until the ledger is repaired.`}
        </div>
      )}

      <div className="mb-6 flex items-center justify-between flex-wrap gap-4">
        <div className="flex gap-2">
          {tabs.map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all ${
                activeTab === tab.id ? 'bg-brand-deep text-white shadow-lg' : 'bg-white border border-border text-foreground-secondary hover:bg-brand-sage/10'
              }`}>
              <tab.icon size={16} />
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground-secondary" />
            <input value={searchCode} onChange={e => handleCodeChange(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSearch()}
              placeholder="Enter batch code or certificate ID..."
              className="h-10 pl-9 pr-4 rounded-xl bg-white border border-border text-foreground text-sm focus:outline-none focus:border-brand-fresh w-72" />
          </div>
          <button onClick={handleSearch}
            className="h-10 px-5 rounded-xl bg-brand-deep text-white font-semibold text-sm hover:bg-[#1c2e24] transition-colors">
            Track
          </button>
          <button onClick={loadData} className="flex items-center gap-2 h-10 px-4 rounded-xl bg-white border border-border text-foreground-secondary text-sm font-semibold hover:bg-brand-sage/10 transition-all">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {searchError && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {searchError}
        </div>
      )}

      {activeTab === 'overview' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[
              { label: 'Total Records', value: dashboard?.totalRecords || 0, icon: Shield, color: 'text-blue-600', bg: 'bg-blue-50' },
              { label: 'Verified', value: dashboard?.verifiedRecords || 0, icon: CheckCircle, color: 'text-emerald-600', bg: 'bg-emerald-50' },
              { label: 'Blocks', value: dashboard?.totalBlocks || 0, icon: CreditCard, color: 'text-purple-600', bg: 'bg-purple-50' },
              { label: 'Contracts', value: contracts.length, icon: FileText, color: 'text-amber-600', bg: 'bg-amber-50' },
              { label: 'Trust Score', value: `${dashboard?.avgTrustScore || 0}%`, icon: Shield, color: 'text-brand-deep', bg: 'bg-brand-sage/10' },
            ].map((kpi, i) => (
              <div key={i} className={`${kpi.bg} rounded-2xl p-5 border border-transparent`}>
                <kpi.icon size={20} className={kpi.color} />
                <p className="text-2xl font-black text-foreground mt-2">{kpi.value}</p>
                <p className="text-xs font-medium text-foreground-secondary">{kpi.label}</p>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl p-6 border border-border">
            <h3 className="font-bold text-foreground text-lg mb-4">Recent Blockchain Activity</h3>
            <div className="space-y-3">
              {(traces.length > 0 ? traces : []).slice(0, 5).map(t => (
                <div key={t.id} className="flex items-center justify-between p-4 rounded-xl hover:bg-surface/50 transition-colors cursor-pointer"
                  onClick={() => { setSelectedTrace(t); setActiveTab('provenance'); }}>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
                      <Shield size={20} className="text-blue-600" />
                    </div>
                    <div>
                      <p className="font-bold text-foreground">{t.product}</p>
                      <p className="text-xs text-foreground-secondary font-mono">{t.batchCode} • {t.farmerName}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-foreground-secondary">{(t.journey?.length ?? 0)} stages</span>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-700 text-xs font-bold">VERIFIED</span>
                  </div>
                </div>
              ))}
              {traces.length === 0 && (
                <div className="text-center py-10">
                  <Shield size={40} className="mx-auto mb-3 text-foreground-secondary opacity-30" />
                  <p className="text-foreground-secondary font-medium">No trace records yet — blockchain data will appear here</p>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {activeTab === 'provenance' && selectedTrace && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="bg-white rounded-2xl p-6 border border-border">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="font-black text-xl text-foreground">{selectedTrace.product}</h3>
                <p className="text-sm text-foreground-secondary font-mono mt-1">{selectedTrace.batchCode}</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <p className="text-2xl font-black text-emerald-600">{selectedTrace.trustScore}%</p>
                  <p className="text-xs text-foreground-secondary">Trust Score</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-foreground">{(selectedTrace.consumerViews ?? 0).toLocaleString()}</p>
                  <p className="text-xs text-foreground-secondary">Consumer Views</p>
                </div>
              </div>
            </div>
            <div className="relative pl-8">
              <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-border" />
              <div className="space-y-6">
                {(selectedTrace.journey ?? []).map((step, i) => (
                  <div key={i} className="relative">
                    <div className={`absolute -left-4 w-8 h-8 rounded-full flex items-center justify-center ${step.verified ? 'bg-emerald-500' : 'bg-gray-400'}`}>
                      {step.verified ? <CheckCircle size={16} className="text-white" /> : <AlertTriangle size={16} className="text-white" />}
                    </div>
                    <div className="bg-surface rounded-xl p-4 ml-2">
                      <div className="flex items-center justify-between mb-1">
                        <h4 className="font-bold text-foreground">{step.stage}</h4>
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-lg ${step.verified ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                          {step.verified ? 'VERIFIED' : 'PENDING'}
                        </span>
                      </div>
                      <p className="text-sm text-foreground-secondary">{step.location}</p>
                      <p className="text-xs text-foreground-secondary mt-1">{step.actor} • {new Date(step.timestamp).toLocaleString()}</p>
                      <p className="text-xs font-mono text-foreground-secondary/60 mt-1">{step.hash.slice(0, 24)}...</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {activeTab === 'provenance' && !selectedTrace && (
        <div className="bg-white rounded-2xl p-16 text-center border border-border">
          <Search size={48} className="mx-auto mb-4 text-foreground-secondary opacity-30" />
          <p className="text-foreground-secondary font-medium">Enter a batch code or click a record in Overview</p>
        </div>
      )}

      {activeTab === 'contracts' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          {contracts.length === 0 && (
            <div className="bg-white rounded-2xl p-16 text-center border border-border">
              <FileText size={40} className="mx-auto mb-3 text-foreground-secondary opacity-30" />
              <p className="text-foreground-secondary font-medium">No contracts yet</p>
              <p className="text-xs text-foreground-secondary mt-1">Escrow agreements and quality guarantees appear here once an order is paid or a certificate is issued.</p>
            </div>
          )}
          {contracts.map(c => (
            <div key={c.id} className="bg-white rounded-2xl p-6 border border-border">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${c.status === 'ACTIVE' ? 'bg-blue-100' : 'bg-gray-100'}`}>
                    <FileText size={20} className={c.status === 'ACTIVE' ? 'text-blue-600' : 'text-gray-600'} />
                  </div>
                  <div>
                    <h4 className="font-black text-foreground">{c.name}</h4>
                    <p className="text-xs text-foreground-secondary font-mono">{c.id}</p>
                  </div>
                </div>
                <span className={`text-xs font-bold px-3 py-1 rounded-xl ${c.status === 'ACTIVE' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>{c.status}</span>
              </div>
              <div className="grid grid-cols-3 gap-4 mb-4">
                {c.conditions.map((cond, i) => (
                  <div key={i} className={`p-3 rounded-xl ${cond.status === 'met' ? 'bg-emerald-50 border border-emerald-200' : 'bg-surface'}`}>
                    <p className="text-xs font-semibold text-foreground-secondary mb-1.5">{cond.name}</p>
                    <div className="h-1.5 bg-border rounded-full overflow-hidden">
                      <div className={`h-full ${cond.status === 'met' ? 'bg-emerald-500' : 'bg-blue-500'} rounded-full`} style={{ width: `${cond.progress}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <div className="flex gap-6 text-sm">
                  <div><span className="font-bold text-foreground">{c.executions}</span> <span className="text-foreground-secondary">executions</span></div>
                  <div><span className="font-bold text-emerald-600">₹{c.totalValue.toLocaleString()}</span> <span className="text-foreground-secondary">total value</span></div>
                </div>
              </div>
            </div>
          ))}
        </motion.div>
      )}

      {activeTab === 'payments' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          <div className="bg-white rounded-2xl p-6 border border-border">
            <h3 className="font-bold text-foreground text-lg mb-2">Payment Escrow on Blockchain</h3>
            <p className="text-sm text-foreground-secondary mb-6">Track payment status, escrow state, and transaction hashes for all orders.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/60 bg-background-secondary/40 text-foreground-secondary text-xs uppercase tracking-wider">
                    <th className="py-3 px-4 text-left">Order ID</th>
                    <th className="py-3 px-4 text-left">Amount</th>
                    <th className="py-3 px-4 text-left">Escrow</th>
                    <th className="py-3 px-4 text-left">Delivery</th>
                    <th className="py-3 px-4 text-left">Hash</th>
                    <th className="py-3 px-4 text-left">Block</th>
                    <th className="py-3 px-4 text-left">Verified</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {paymentRecords.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-foreground-secondary">
                        No payment proofs yet — pay for an order to record it on the ledger.
                      </td>
                    </tr>
                  )}
                  {paymentRecords.map(p => (
                    <tr key={p.id} className="hover:bg-background-secondary/30 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-brand-deep">{p.orderId}</td>
                      <td className="py-3 px-4 font-mono">₹{p.amount.toLocaleString()}</td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${
                          p.escrowStatus === 'RELEASED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                          p.escrowStatus === 'HELD' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                          p.escrowStatus === 'REFUNDED' ? 'bg-gray-50 text-gray-600 border-gray-200' :
                          'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>{p.escrowStatus}</span>
                      </td>
                      <td className="py-3 px-4">{p.deliveryStatus}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-foreground-muted">{p.transactionHash.slice(0, 20)}...</span>
                          <button onClick={() => navigator.clipboard.writeText(p.transactionHash)} className="w-6 h-6 rounded bg-white border border-border flex items-center justify-center hover:border-brand-fresh">
                            <Copy className="w-3 h-3 text-foreground-secondary" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs">{p.blockNumber.toLocaleString()}</td>
                      <td className="py-3 px-4">
                        {p.verified ? <CheckCircle className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-amber-600" />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      )}

      {activeTab === 'certification' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <div className="bg-white rounded-2xl p-6 border border-border">
            <h3 className="font-bold text-foreground text-lg mb-6">Certifications</h3>
            <div className="space-y-4">
              {(traces || []).flatMap(t => t.certifications ?? []).length > 0 ? (traces || []).flatMap(t =>
                (t.certifications ?? []).map((cert, i) => (
                  <div key={`${t.id}-${i}`} className="flex items-center gap-4 p-5 rounded-2xl bg-amber-50 border border-amber-200">
                    <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center">
                      <Award size={24} className="text-amber-600" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-black text-foreground">{cert.name}</h4>
                      <p className="text-sm text-foreground-secondary">Issued by {cert.issuer}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-amber-700">Valid until {cert.validUntil}</p>
                      <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700">VERIFIED</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-12">
                  <Award size={40} className="mx-auto mb-3 text-foreground-secondary opacity-30" />
                  <p className="text-foreground-secondary font-medium">No certifications found</p>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {activeTab === 'verify' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <div className="bg-white rounded-2xl p-6 border border-border max-w-lg mx-auto">
            <h3 className="font-black text-xl text-foreground mb-2">Verify Product Authenticity</h3>
            <p className="text-sm text-foreground-secondary mb-6">Enter a batch code or certificate ID to verify the supply chain record</p>
            <div className="flex gap-3 mb-6">
              <input value={searchCode} onChange={e => handleCodeChange(e.target.value)}
                placeholder="e.g., KNX-TMT-2026-01000"
                className="flex-1 h-12 px-4 rounded-xl bg-surface border border-border text-foreground font-mono focus:outline-none focus:border-brand-fresh" />
              <button onClick={handleSearch}
                className="h-12 px-6 rounded-xl bg-brand-deep text-white font-bold hover:bg-[#1c2e24] transition-colors">
                Verify
              </button>
            </div>
            {searchResult && (
              <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200">
                <div className="flex items-center gap-3 mb-4">
                  <CheckCircle className="text-emerald-600" size={24} />
                  <div>
                    <h4 className="font-black text-emerald-800">Verified Authentic</h4>
                    <p className="text-sm text-emerald-700">{searchResult.batchCode} — {searchResult.product}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="bg-white/80 rounded-xl p-3">
                    <p className="text-xs text-foreground-secondary">Trust Score</p>
                    <p className="font-black text-emerald-700">{searchResult.trustScore}%</p>
                  </div>
                  <div className="bg-white/80 rounded-xl p-3">
                    <p className="text-xs text-foreground-secondary">Stages</p>
                    <p className="font-black text-foreground">{searchResult.journey?.length ?? 0}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </DashboardLayout>
  );
};
