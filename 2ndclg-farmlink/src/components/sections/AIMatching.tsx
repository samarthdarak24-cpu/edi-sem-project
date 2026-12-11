import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles, MapPin } from 'lucide-react';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

const CircularMatch: React.FC<{ value: number; label: string; sub: string; delay: number }> = ({
  value, label, sub, delay,
}) => {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.6, delay }}
      className="flex items-center gap-4 glass-card rounded-3xl p-5"
    >
      <div className="relative w-[92px] h-[92px] shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(30,50,30,0.10)" strokeWidth="7" />
          <motion.circle
            cx="50" cy="50" r={r} fill="none" stroke="#9CCB45" strokeWidth="7" strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            whileInView={{ strokeDashoffset: c - (value / 100) * c }}
            viewport={{ once: true }}
            transition={{ duration: 1.4, delay, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <span className="font-display font-extrabold text-xl text-brand-deep">{value}%</span>
        </div>
      </div>
      <div>
        <div className="text-[10px] font-mono uppercase tracking-wider text-brand-primary font-bold">Match</div>
        <div className="font-display font-bold text-foreground">{label}</div>
        <div className="text-xs text-foreground-secondary">{sub}</div>
      </div>
    </motion.div>
  );
};

export const AIMatching: React.FC = () => (
  <section className="py-24 sm:py-32 bg-background">
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
      <Reveal>
        <SectionHeading
          label="AI Matching"
          title={<>Your requirement.<br />Matched intelligently.</>}
          subtitle="KisanNexus weighs quantity, price, quality, location, availability and reliability to surface the best suppliers."
        />
      </Reveal>

      <div className="mt-12 grid lg:grid-cols-12 gap-6">
        <Reveal className="lg:col-span-4">
          <div className="glass-card rounded-3xl p-7 h-full">
            <div className="inline-flex items-center gap-2 text-brand-primary text-[11px] font-mono font-bold uppercase tracking-wider mb-4">
              <Sparkles className="w-4 h-4" /> Buyer Requirement
            </div>
            <div className="space-y-3">
              {[['Crop', 'Tomato'], ['Quantity', '5 Tons'], ['Grade', 'Grade A'], ['Location', 'Pune'], ['Budget', '₹2,700–₹2,900']].map(([k, v]) => (
                <div key={k} className="flex justify-between items-center border-b border-border/60 pb-2.5">
                  <span className="text-xs text-foreground-secondary">{k}</span>
                  <span className="text-sm font-semibold text-foreground">{v}</span>
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-center gap-2 text-xs text-foreground-secondary">
              <MapPin className="w-4 h-4 text-brand-primary" />
              Sourcing radius: 250 km
            </div>
          </div>
        </Reveal>

        <div className="lg:col-span-8 grid sm:grid-cols-2 gap-5 content-center">
          <CircularMatch value={98} label="FPO Nashik" sub="2.1 km • 12 tons available" delay={0.1} />
          <CircularMatch value={94} label="Farmer Pune" sub="0.8 km • 6 tons available" delay={0.2} />
          <CircularMatch value={89} label="FPO Ahmednagar" sub="84 km • 18 tons available" delay={0.3} />
          <div className="glass-card rounded-3xl p-5 flex flex-col justify-center bg-brand-subtle/60">
            <div className="text-[11px] font-mono uppercase tracking-wider text-brand-primary font-bold mb-1">Why these?</div>
            <p className="text-sm text-foreground-secondary leading-relaxed">
              Matching considers quantity, price, quality, location, availability and historical reliability.
            </p>
          </div>
        </div>
      </div>
    </div>
  </section>
);
