import React from 'react';
import { motion } from 'framer-motion';
import { Plus, Equal, Layers } from 'lucide-react';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

const farmers = [
  { id: '01', kg: 500 },
  { id: '02', kg: 700 },
  { id: '03', kg: 300 },
  { id: '04', kg: 800 },
];

export const FPOAggregation: React.FC = () => (
  <section className="py-24 sm:py-32 bg-background-secondary/40">
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
      <Reveal>
        <SectionHeading
          label="FPO Aggregation"
          title={<>Small farms.<br />Collective strength.</>}
          subtitle="KisanNexus aggregates individual farmer lots into verified bulk supply — unlocking better prices and institutional buyers."
        />
      </Reveal>

      <Reveal delay={0.1}>
        <div className="mt-14 glass-card rounded-[2rem] p-8 sm:p-12">
          <div className="flex flex-col lg:flex-row items-center justify-center gap-5 lg:gap-3 flex-wrap">
            {farmers.map((f, i) => (
              <React.Fragment key={f.id}>
                <motion.div
                  initial={{ opacity: 0, x: -30 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.6, delay: i * 0.12 }}
                  className="w-40 rounded-2xl bg-white border border-border p-5 text-center shadow-sm"
                >
                  <div className="text-[11px] font-mono text-foreground-muted">Farmer {f.id}</div>
                  <div className="font-display font-extrabold text-2xl text-brand-deep font-mono">{f.kg}</div>
                  <div className="text-[11px] text-foreground-secondary">KG</div>
                </motion.div>
                {i < farmers.length - 1 && (
                  <Plus className="w-6 h-6 text-brand-primary/60 hidden lg:block" />
                )}
              </React.Fragment>
            ))}

            <Equal className="w-7 h-7 text-brand-deep mx-2 hidden lg:block" />

            <motion.div
              initial={{ opacity: 0, scale: 0.85 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: 0.6 }}
              className="relative w-64 rounded-3xl bg-brand-deep text-white p-7 text-center overflow-hidden"
            >
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-brand-fresh/25 rounded-full blur-2xl" />
              <Layers className="w-6 h-6 text-brand-fresh mx-auto mb-2" />
              <div className="font-display font-extrabold text-4xl font-mono">2,300</div>
              <div className="text-xs text-white/70 tracking-wider uppercase">KG Aggregated</div>
              <div className="mt-3 inline-block px-3 py-1 rounded-full bg-brand-fresh/20 text-brand-fresh text-[11px] font-bold">
                GRADE A TOMATO
              </div>
            </motion.div>
          </div>

          <div className="mt-10 grid sm:grid-cols-3 gap-4">
            {[
              ['Aggregated Volume', '2.3T', 'from 4 farmers'],
              ['Avg Price Realized', '₹2,810', '+₹130 vs mandi'],
              ['Buyer Matched', 'FreshRoots', 'Retail chain'],
            ].map(([l, v, s]) => (
              <div key={l} className="rounded-2xl bg-white/60 border border-border p-5">
                <div className="text-[11px] text-foreground-secondary">{l}</div>
                <div className="font-display font-bold text-xl text-brand-deep">{v}</div>
                <div className="text-[11px] text-brand-primary">{s}</div>
              </div>
            ))}
          </div>
        </div>
      </Reveal>
    </div>
  </section>
);
