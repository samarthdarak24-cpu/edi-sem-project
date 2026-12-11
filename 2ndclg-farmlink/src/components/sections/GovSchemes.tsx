import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Landmark, ArrowUpRight } from 'lucide-react';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

const schemes = [
  { name: 'PM-KISAN', eligibility: 'Farmer', benefit: '₹6,000/yr direct income support', deadline: 'Rolling', tag: 'Farmer' },
  { name: 'Agri Infrastructure Fund', eligibility: 'FPO', benefit: '3% interest subvention on cold storage', deadline: '31 Mar 2027', tag: 'FPO' },
  { name: 'e-NAM Integration', eligibility: 'State', benefit: 'Cross-list across 1,000+ mandis', deadline: 'Open', tag: 'State' },
  { name: 'PMFBY Crop Insurance', eligibility: 'Crop', benefit: 'Satellite-indexed claim settlement', deadline: 'Sowing window', tag: 'Crop' },
];

const filters = ['All', 'Farmer', 'FPO', 'State', 'Crop'];

export const GovSchemes: React.FC = () => {
  const [f, setF] = useState('All');
  const list = schemes.filter((s) => f === 'All' || s.tag === f);

  return (
    <section className="py-24 sm:py-32 bg-background-secondary/40">
      <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
        <Reveal>
          <SectionHeading
            label="Opportunities"
            title={<>Beyond the<br />marketplace.</>}
            subtitle="Direct gateways to verified government schemes, subsidies and inter-mandi access."
          />
        </Reveal>

        <Reveal delay={0.1} className="mt-8 flex flex-wrap gap-2">
          {filters.map((x) => (
            <button
              key={x}
              onClick={() => setF(x)}
              className={`px-4 py-2 rounded-full text-[13px] font-medium transition-all ${
                f === x ? 'bg-brand-deep text-white' : 'bg-white border border-border text-foreground-secondary hover:text-foreground'
              }`}
            >
              {x}
            </button>
          ))}
        </Reveal>

        <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {list.map((s, i) => (
            <motion.div
              key={s.name}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06 }}
              className="glass-card rounded-3xl p-6 flex flex-col"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="w-9 h-9 rounded-xl bg-brand-subtle grid place-items-center text-brand-deep">
                  <Landmark className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-mono uppercase tracking-wider text-brand-primary bg-brand-fresh/15 px-2 py-0.5 rounded-full">{s.tag}</span>
              </div>
              <h3 className="font-display font-bold text-lg text-foreground">{s.name}</h3>
              <div className="mt-3 space-y-1.5 text-xs flex-1">
                <div className="flex justify-between"><span className="text-foreground-secondary">Eligibility</span><span className="font-medium text-foreground">{s.eligibility}</span></div>
                <div className="text-foreground-secondary leading-snug">{s.benefit}</div>
                <div className="flex justify-between pt-1"><span className="text-foreground-secondary">Deadline</span><span className="font-mono text-brand-deep">{s.deadline}</span></div>
              </div>
              <button className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-deep hover:text-brand-primary transition-colors">
                View Scheme <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};
