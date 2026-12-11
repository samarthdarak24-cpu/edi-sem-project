import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { 
  QrCode, 
  CheckCircle2, 
  MapPin, 
  Calendar, 
  ShieldCheck, 
  Truck, 
  ArrowRight, 
  Sparkles,
  ThermometerSnowflake,
  ExternalLink
} from 'lucide-react';
import { TRACEABILITY_BATCH_DETAIL } from '../data/mockData';
import { Link } from 'react-router-dom';

export const SmartTraceability: React.FC = () => {
  const [activeStepIndex, setActiveStepIndex] = useState(3);
  const batch = TRACEABILITY_BATCH_DETAIL;

  return (
    <section className="py-24 sm:py-32 bg-background relative overflow-hidden">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-16 sm:mb-20">
          <div>

            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-foreground leading-[1.05]">
              Know Where <br />
              <span className="text-brand-deep">Your Produce Comes From.</span>
            </h2>
          </div>
          <p className="text-base sm:text-lg text-foreground-secondary max-w-md mt-4 lg:mt-0 font-normal">
            Every KisanNexus batch receives an immutable digital passport logging seed genetic source, soil health, harvest hour, cold-chain telemetry and lab safety assays.
          </p>
        </div>

        {/* Traceability Explorer Card with Background Backdrop */}
        <div className="relative rounded-3xl sm:rounded-4xl overflow-hidden border border-border/80 shadow-2xl bg-brand-deep">
          
          {/* Subtle Background Photography */}
          <div className="absolute inset-0 opacity-20">
            <img
              src="https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=1800&q=80"
              alt="Single origin farm background"
              className="w-full h-full object-cover filter contrast-125"
            />
          </div>

          <div className="relative z-10 p-6 sm:p-10 lg:p-12 text-white">
            
            {/* Top Batch Header Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-6 border-b border-white/15 gap-4 mb-8">
              <div className="flex items-center gap-4">
                {/* Simulated QR Code Box */}
                <div className="w-16 h-16 bg-white p-1.5 rounded-2xl flex items-center justify-center shrink-0 shadow-lg">
                  <div className="w-full h-full border-2 border-dashed border-brand-dark p-1 flex flex-col justify-between">
                    <div className="flex justify-between">
                      <div className="w-2.5 h-2.5 bg-brand-dark" />
                      <div className="w-2.5 h-2.5 bg-brand-dark" />
                    </div>
                    <div className="flex justify-center">
                      <span className="text-[7px] font-mono font-bold text-brand-dark">FL-QR</span>
                    </div>
                    <div className="flex justify-between">
                      <div className="w-2.5 h-2.5 bg-brand-dark" />
                      <div className="w-1.5 h-1.5 bg-brand-dark" />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-brand-accent uppercase font-bold tracking-wider">
                      BATCH DIGITAL PASSPORT
                    </span>
                    <span className="text-[10px] bg-brand-fresh/30 text-brand-light px-2 py-0.5 rounded-full font-mono">
                      GEN-4 HASH VERIFIED
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                    {batch.batchId}
                  </h3>
                  <div className="text-xs text-white/70">
                    {batch.productName} • {batch.quantity}
                  </div>
                </div>
              </div>

              {/* Batch Quick Meta */}
              <div className="flex flex-wrap gap-4 text-xs font-mono">
                <div className="bg-black/30 px-3.5 py-2 rounded-xl border border-white/10">
                  <span className="text-white/50 block text-[10px]">HARVEST TIMESTAMP</span>
                  <span className="text-white font-bold">{batch.harvestDate}</span>
                </div>
                <div className="bg-black/30 px-3.5 py-2 rounded-xl border border-white/10">
                  <span className="text-white/50 block text-[10px]">CURRENT COLD CHAIN</span>
                  <span className="text-brand-accent font-bold flex items-center gap-1">
                    <ThermometerSnowflake className="w-3.5 h-3.5" /> 11.8°C (Optimal)
                  </span>
                </div>
              </div>
            </div>

            {/* Traceability Flow Steps: FARM -> FARMER -> FPO -> QUALITY CHECK -> BUYER -> DELIVERY */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3 mb-8">
              {batch.steps.map((step, idx) => {
                const isCurrent = idx === activeStepIndex;
                const isDone = idx < activeStepIndex;

                return (
                  <button
                    key={step.id}
                    onClick={() => setActiveStepIndex(idx)}
                    className={`text-left p-4 rounded-2xl border transition-all ${
                      isCurrent
                        ? 'bg-brand-accent/20 border-brand-accent shadow-lg shadow-black/30'
                        : isDone
                        ? 'bg-white/10 border-white/20 hover:bg-white/15'
                        : 'bg-white/5 border-white/10 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-mono font-bold text-brand-light">
                        {step.id}
                      </span>
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-brand-accent fill-brand-accent/20" />
                      ) : isCurrent ? (
                        <span className="w-2 h-2 rounded-full bg-brand-accent animate-ping" />
                      ) : (
                        <span className="text-[10px] text-white/40">Queue</span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-white line-clamp-1 mb-1">
                      {step.title}
                    </div>
                    <div className="text-[10px] text-white/60 line-clamp-1">
                      {step.location}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Step Detail Panel */}
            <div className="glass-panel-dark p-6 rounded-2xl border border-white/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono text-brand-accent mb-1 uppercase font-bold">
                  <span>STEP {batch.steps[activeStepIndex].id} AUDIT LOG</span>
                  <span>•</span>
                  <span>{batch.steps[activeStepIndex].date}</span>
                </div>
                <h4 className="text-lg font-bold text-white mb-1">
                  {batch.steps[activeStepIndex].title}
                </h4>
                <p className="text-xs sm:text-sm text-white/80 max-w-2xl leading-relaxed">
                  {batch.steps[activeStepIndex].detail}
                </p>
                <div className="mt-2 text-xs text-white/60 font-mono">
                  Verified Actor: <span className="text-white font-medium">{batch.steps[activeStepIndex].actor}</span>
                </div>
              </div>

              <Link
                to="/traceability"
                className="self-start sm:self-auto shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-brand-dark text-xs font-bold hover:bg-brand-light transition-all"
              >
                <span>Verify Live Batch Hash</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

          </div>
        </div>

      </div>
    </section>
  );
};
