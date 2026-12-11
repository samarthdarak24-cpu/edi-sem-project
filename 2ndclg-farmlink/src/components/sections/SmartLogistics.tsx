import React from 'react';
import { motion } from 'framer-motion';
import { MapPin, ShieldCheck, Truck, CheckCircle2 } from 'lucide-react';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

const steps = [
  { city: 'NASHIK', label: 'Pickup', status: 'Completed', done: true },
  { city: '', label: 'Quality Check', status: 'Completed', done: true },
  { city: '', label: 'In Transit', status: 'In Transit', active: true },
  { city: 'PUNE', label: 'Delivered', status: 'Pending', pending: true },
];

export const SmartLogistics: React.FC = () => (
  <section className="py-24 sm:py-32 bg-background">
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
      <Reveal>
        <SectionHeading
          label="Smart Logistics"
          title={<>Every shipment,<br />visible end to end.</>}
          subtitle="Reefer cold-chain, live telemetry and route optimization — from farm gate to buyer door."
        />
      </Reveal>

      <Reveal delay={0.1}>
        <div className="mt-12 glass-card rounded-[2rem] p-7 sm:p-10 relative overflow-hidden">
          <div className="absolute inset-0 editorial-grid opacity-40 pointer-events-none" />

          {/* Order meta */}
          <div className="relative flex flex-wrap gap-4 mb-10">
            {[
              ['Order', '#KNX1024'],
              ['Estimated Delivery', '2h 45m'],
              ['Status', 'In Transit'],
            ].map(([k, v]) => (
              <div key={k} className="px-4 py-2.5 rounded-2xl bg-white/70 border border-border">
                <div className="text-[10px] font-mono uppercase tracking-wider text-foreground-muted">{k}</div>
                <div className="text-sm font-semibold text-brand-deep">{v}</div>
              </div>
            ))}
          </div>

          {/* Route */}
          <div className="relative">
            <svg viewBox="0 0 1000 120" className="w-full h-28 sm:h-32">
              <path
                id="route"
                d="M60 80 C 260 80, 260 40, 460 40 S 760 40, 940 40"
                fill="none"
                stroke="rgba(30,50,30,0.12)"
                strokeWidth="3"
              />
              <motion.path
                d="M60 80 C 260 80, 260 40, 460 40 S 760 40, 940 40"
                fill="none"
                stroke="#9CCB45"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="1400"
                initial={{ strokeDashoffset: 1400 }}
                whileInView={{ strokeDashoffset: 380 }}
                viewport={{ once: true }}
                transition={{ duration: 2, ease: 'easeInOut' }}
              />
              {[60, 320, 600, 940].map((x, i) => (
                <g key={i}>
                  <circle cx={x} cy={i < 2 ? 80 : 40} r="13" fill="#25382D" />
                  <circle cx={x} cy={i < 2 ? 80 : 40} r="13" fill="none" stroke="#9CCB45" strokeWidth="3" opacity={i === 2 ? 1 : 0}>
                    {i === 2 && <animate attributeName="r" values="13;20;13" dur="1.8s" repeatCount="indefinite" />}
                  </circle>
                  <circle cx={x} cy={i < 2 ? 80 : 40} r="5" fill="#9CCB45" />
                </g>
              ))}
              <g transform="translate(600,40)">
                <motion.g
                  animate={{ x: [0, 40, 80] }}
                  transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
                >
                  <circle cx="0" cy="0" r="15" fill="#9CCB45" />
                </motion.g>
              </g>
            </svg>

            <div className="relative grid grid-cols-2 sm:grid-cols-4 gap-3 -mt-2">
              {steps.map((s, i) => (
                <div key={i} className="text-center">
                  <div className="flex items-center justify-center gap-1.5 mb-1">
                    {s.done ? <CheckCircle2 className="w-4 h-4 text-brand-primary" /> : s.active ? <Truck className="w-4 h-4 text-brand-primary animate-pulse-dot" /> : <MapPin className="w-4 h-4 text-foreground-muted" />}
                    <span className={`text-sm font-semibold ${s.pending ? 'text-foreground-muted' : 'text-foreground'}`}>{s.label}</span>
                  </div>
                  <div className="text-[11px] text-foreground-secondary">
                    {s.city && <span className="font-mono text-brand-deep">{s.city}</span>} · {s.status}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative mt-8 inline-flex items-center gap-2 text-xs text-foreground-secondary">
            <ShieldCheck className="w-4 h-4 text-brand-primary" />
            Refrigerated container maintained at 11.8°C · Real-time IoT telemetry active
          </div>
        </div>
      </Reveal>
    </div>
  </section>
);
