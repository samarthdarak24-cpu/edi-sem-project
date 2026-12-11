import React from 'react';
import { motion } from 'framer-motion';
import { QrCode, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal } from '../ui/Reveal';
import { SectionLabel } from '../ui/SectionHeading';

const QRMock: React.FC = () => (
  <div className="relative w-44 h-44 rounded-2xl bg-white p-3 overflow-hidden">
    <svg viewBox="0 0 100 100" className="w-full h-full">
      <rect width="100" height="100" fill="#fff" />
      {Array.from({ length: 100 }).map((_, i) => {
        const x = (i % 10) * 10;
        const y = Math.floor(i / 10) * 10;
        const on = (x * 7 + y * 13 + i * 3) % 5 < 2 || (x === 0 && y === 0);
        return on ? <rect key={i} x={x} y={y} width="10" height="10" fill="#25382D" /> : null;
      })}
      {/* corner markers */}
      {[[0, 0], [70, 0], [0, 70]].map(([x, y], i) => (
        <g key={i}>
          <rect x={x} y={y} width="30" height="30" fill="none" stroke="#25382D" strokeWidth="6" />
          <rect x={x + 8} y={y + 8} width="14" height="14" fill="#25382D" />
        </g>
      ))}
    </svg>
    <div className="absolute inset-x-3 top-3 h-0.5 bg-brand-fresh shadow-[0_0_12px_#9CCB45] animate-scan" />
  </div>
);

const details = [
  ['ORIGIN', 'Nashik, Maharashtra'],
  ['SUPPLIER', 'Verified FPO'],
  ['HARVEST', '12 Aug 2026'],
  ['QUALITY', 'Grade A'],
  ['SCORE', '91/100'],
  ['DELIVERY', 'Nashik → Pune'],
];

export const TraceabilitySection: React.FC = () => (
  <section className="py-24 sm:py-32 bg-brand-dark text-white relative overflow-hidden">
    <div className="absolute inset-0 editorial-grid-dark opacity-20" />
    <div className="absolute -top-20 -left-20 w-96 h-96 bg-brand-fresh/10 rounded-full blur-3xl" />
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8 relative">
      <div className="grid lg:grid-cols-2 gap-12 items-center">
        <Reveal>
          <SectionLabel light className="mb-4">Traceability</SectionLabel>
          <h2 className="font-display font-extrabold tracking-tight text-white leading-[1.05] text-[2.4rem] sm:text-[3.25rem] lg:text-[3.5rem]">
            Know where your food comes from.
          </h2>
          <p className="mt-5 text-white/70 text-base sm:text-lg max-w-md leading-relaxed">
            Every KisanNexus batch carries an immutable digital passport — origin, quality assays and cold-chain telemetry, verifiable in seconds.
          </p>
          <Link
            to="/traceability"
            className="mt-8 inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-brand-fresh text-brand-dark font-semibold hover:bg-white transition-all"
          >
            Explore Traceability <ArrowUpRight className="w-4 h-4" />
          </Link>
        </Reveal>

        <Reveal delay={0.15}>
          <div className="glass-dark rounded-[2rem] p-7 sm:p-10 flex flex-col sm:flex-row gap-8 items-center">
            <div className="shrink-0">
              <div className="text-[10px] font-mono uppercase tracking-wider text-brand-fresh mb-3">Scan Batch</div>
              <QRMock />
            </div>
            <div className="flex-1 w-full">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-fresh/15 text-brand-fresh text-[11px] font-mono font-bold mb-4">
                <QrCode className="w-3.5 h-3.5" /> KNX-TMT-2026-00124
              </div>
              <div className="grid grid-cols-2 gap-y-4 gap-x-4">
                {details.map(([k, v]) => (
                  <div key={k}>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-white/45">{k}</div>
                    <div className="text-sm font-semibold text-white">{v}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </div>
  </section>
);
