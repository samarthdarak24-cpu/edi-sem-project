import React, { useState } from 'react';
import { toast } from './ui';
import {
  Search, X, CheckCircle, MapPin, Calendar, ShieldCheck,
  ChevronRight, FileText, QrCode, Package, Truck, Sprout,
  Warehouse, Award, ArrowRight,
} from 'lucide-react';
import { useBuyerTrace, type TraceRecord } from './buyerLive';
import { downloadDocument } from '../../system/api-client';

const TIMELINE_STEPS = [
  { key: 'harvest', label: 'Crop Harvested', icon: Sprout },
  { key: 'collection', label: 'FPO Collection', icon: Package },
  { key: 'quality', label: 'Quality Check', icon: Award },
  { key: 'storage', label: 'Storage', icon: Warehouse },
  { key: 'transport', label: 'Transport', icon: Truck },
  { key: 'delivery', label: 'Delivered', icon: CheckCircle },
];

const BuyerTraceability: React.FC = () => {
  const records = useBuyerTrace();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRecord, setSelectedRecord] = useState<TraceRecord | null>(null);
  const [searchedBatch, setSearchedBatch] = useState('');

  const handleSearch = () => {
    const found = records.find(r => r.batchId.toLowerCase() === searchedBatch.toLowerCase());
    if (found) {
      setSelectedRecord(found);
    } else if (searchedBatch.trim()) {
      toast.error(`Batch ID "${searchedBatch}" not found. Please verify the batch ID and try again.`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[#18221C]">Traceability</h1>
          <p className="text-xs text-[#687268]">Track produce from farm to delivery with full transparency</p>
        </div>
      </div>

      {/* Search */}
      <div className="rounded-2xl border border-[rgba(30,50,30,0.12)] bg-white p-5">
        <h3 className="text-sm font-semibold text-[#18221C] mb-3 flex items-center gap-2">
          <QrCode className="w-4 h-4 text-[#3F6B3F]" /> Search by Batch ID / QR Code
        </h3>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A938A]" />
            <input
              type="text"
              placeholder="Enter Batch ID (e.g., BATCH-NK-2026-0891) or scan QR code..."
              value={searchedBatch}
              onChange={(e) => setSearchedBatch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              className="w-full pl-10 pr-4 h-10 rounded-xl border border-[rgba(30,50,30,0.12)] bg-white text-sm focus:outline-none focus:border-[#3F6B3F]"
            />
          </div>
          <button onClick={handleSearch} className="h-10 px-6 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] flex items-center gap-2">
            <Search className="w-4 h-4" /> Search
          </button>
        </div>
        <div className="flex gap-2 mt-3">
          <span className="text-xs text-[#687268]">Quick search:</span>
          {records.map(r => (
            <button key={r.batchId} onClick={() => { setSearchedBatch(r.batchId); setSelectedRecord(r); }}
              className="text-xs px-2 py-0.5 rounded bg-[#EEF3E8] text-[#3F6B3F] font-mono hover:bg-[#3F6B3F] hover:text-white transition-colors">
              {r.batchId}
            </button>
          ))}
        </div>
      </div>

      {/* Available Records */}
      <div>
        <h3 className="text-sm font-semibold text-[#18221C] mb-3">Recent Traceability Records</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {records.map(record => (
            <button key={record.batchId} onClick={() => setSelectedRecord(record)}
              className="text-left rounded-xl border border-[rgba(30,50,30,0.12)] bg-white p-4 hover:shadow-md hover:border-[#3F6B3F] transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono text-[#3F6B3F] bg-[#EEF3E8] px-2 py-0.5 rounded">{record.batchId}</span>
                <ChevronRight className="w-4 h-4 text-[#8A938A]" />
              </div>
              <h4 className="text-sm font-semibold text-[#18221C]">{record.crop} — {record.variety}</h4>
              <p className="text-xs text-[#687268] mt-0.5">{record.sellerName} · {record.farmLocation.split('(')[0]}</p>
              <div className="flex items-center gap-3 mt-2 text-[10px] text-[#8A938A]">
                <span className="flex items-center gap-0.5"><Calendar className="w-3 h-3" /> Harvested: {record.harvestDate}</span>
                <span className="flex items-center gap-0.5"><ShieldCheck className="w-3 h-3 text-emerald-500" /> {record.certifications.length} certs</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Traceability Detail Modal */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setSelectedRecord(null)}>
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-[rgba(30,50,30,0.08)]">
              <div>
                <h3 className="text-base font-semibold text-[#18221C]">Traceability Report</h3>
                <p className="text-xs text-[#687268] font-mono">{selectedRecord.batchId}</p>
              </div>
              <button onClick={() => setSelectedRecord(null)} className="w-8 h-8 rounded-full bg-[#F5F6EF] flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-5">
              {/* Product Info */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Crop</span><span className="font-medium text-[#18221C]">{selectedRecord.crop}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Variety</span><span className="font-medium text-[#18221C]">{selectedRecord.variety}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Farmer</span><span className="font-medium text-[#18221C]">{selectedRecord.farmerName}</span></div>
                <div className="p-3 rounded-xl bg-[#F5F6EF]"><span className="text-xs text-[#687268] block">Supplier</span><span className="font-medium text-[#18221C]">{selectedRecord.sellerName}</span></div>
              </div>

              {/* Visual Timeline */}
              <div>
                <span className="text-xs font-medium text-[#687268] uppercase tracking-wide block mb-3">Supply Chain Journey</span>
                <div className="relative">
                  <div className="absolute left-4 top-4 bottom-4 w-0.5 bg-[#E7ECE2]" />
                  <div className="space-y-4">
                    {TIMELINE_STEPS.map((step, i) => {
                      const Icon = step.icon;
                      const dateMap: Record<string, string> = {
                        harvest: selectedRecord.harvestDate,
                        collection: selectedRecord.collectionDate,
                        quality: selectedRecord.qualityCheckDate,
                        storage: selectedRecord.storageDate,
                        transport: selectedRecord.transportDate,
                        delivery: selectedRecord.deliveryDate,
                      };
                      return (
                        <div key={step.key} className="flex items-start gap-3 relative">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 z-10 ${
                            i < 5 ? 'bg-emerald-500 text-white' : 'bg-[#3F6B3F] text-white'
                          }`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="flex-1 p-3 rounded-lg bg-[#F5F6EF]">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-medium text-[#18221C]">{step.label}</span>
                              <span className="text-xs font-mono text-[#687268]">{dateMap[step.key]}</span>
                            </div>
                            {i < selectedRecord.transactions.length && (
                              <p className="text-xs text-[#687268] mt-0.5">
                                {selectedRecord.transactions[i]?.actor} · {selectedRecord.transactions[i]?.location}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Farm Location */}
              <div className="p-3 rounded-xl bg-[#EEF3E8] flex items-center gap-3">
                <MapPin className="w-5 h-5 text-[#3F6B3F] shrink-0" />
                <div>
                  <span className="text-xs text-[#687268] block">Farm Origin</span>
                  <span className="text-sm font-medium text-[#18221C]">{selectedRecord.farmLocation}</span>
                </div>
              </div>

              {/* Certifications */}
              <div>
                <span className="text-xs font-medium text-[#687268] uppercase tracking-wide block mb-2">Certifications</span>
                <div className="flex flex-wrap gap-2">
                  {selectedRecord.certifications.map(cert => (
                    <span key={cert} className="text-xs px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" /> {cert}
                    </span>
                  ))}
                </div>
              </div>

              {/* Transaction History */}
              <div>
                <span className="text-xs font-medium text-[#687268] uppercase tracking-wide block mb-2">Transaction History</span>
                <div className="space-y-1.5">
                  {selectedRecord.transactions.map((tx, i) => (
                    <div key={i} className="flex items-center justify-between p-2.5 rounded-lg bg-[#F5F6EF]">
                      <div className="flex items-center gap-2">
                        <ArrowRight className="w-3 h-3 text-[#3F6B3F]" />
                        <span className="text-sm text-[#18221C]">{tx.action}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-[#687268]">{tx.actor}</span>
                        <span className="text-[10px] text-[#8A938A] ml-2">{tx.date}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <button
                onClick={async () => {
                  try {
                    const filename = await downloadDocument(
                      `/traceability/${encodeURIComponent(selectedRecord.batchId)}/certificate.pdf`,
                      `traceability-${selectedRecord.batchId}.pdf`,
                    );
                    toast.success(`${filename} saved.`);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Certificate download failed');
                  }
                }}
                className="w-full h-10 rounded-xl bg-[#3F6B3F] text-white text-sm font-medium hover:bg-[#2d5a3d] flex items-center justify-center gap-2">
                <FileText className="w-4 h-4" /> Download Certificate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BuyerTraceability;
