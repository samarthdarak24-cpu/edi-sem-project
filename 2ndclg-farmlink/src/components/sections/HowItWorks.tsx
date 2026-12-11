import React from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ListChecks, BrainCircuit, Workflow, ShoppingCart, Truck, QrCode } from 'lucide-react';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

const steps = [
  { n: '01', t: 'LIST', d: 'Farmers list available produce.', icon: ListChecks },
  { n: '02', t: 'PREDICT', d: 'AI predicts demand and price trends.', icon: BrainCircuit },
  { n: '03', t: 'MATCH', d: 'KisanNexus connects the right buyer and supplier.', icon: Workflow },
  { n: '04', t: 'ORDER', d: 'Buyers place individual or bulk orders.', icon: ShoppingCart },
  { n: '05', t: 'DELIVER', d: 'Smart logistics manages movement.', icon: Truck },
  { n: '06', t: 'TRACE', d: 'Every batch verified through QR traceability.', icon: QrCode },
];

export const HowItWorks: React.FC = () => {
  const { scrollYProgress } = useScroll();
  const lineScale = useTransform(scrollYProgress, [0, 1], [0, 1]);

  return (
    <section className="py-24 sm:py-32 bg-background">
      <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
        <Reveal>
          <SectionHeading
            label="How KisanNexus Works"
            title={<>From farm to buyer.<br />Without the friction.</>}
            subtitle="Six coordinated steps connect supply and demand — with intelligence at every stage."
          />
        </Reveal>

        <div className="relative mt-16">
          {/* connecting line */}
          <div className="hidden md:block absolute top-12 left-0 right-0 h-px bg-border" />
          <motion.div
            className="hidden md:block absolute top-12 left-0 h-px bg-gradient-to-r from-brand-fresh to-brand-primary"
            style={{ scaleX: lineScale, transformOrigin: 'left', width: '100%' }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {steps.map((s, i) => {
              const Icon = s.icon;
              return (
                <Reveal key={s.n} delay={i * 0.08}>
                  <div className="glass-card rounded-3xl p-7 h-full relative">
                    <div className="flex items-center justify-between mb-5">
                      <span className="font-mono text-2xl font-extrabold text-brand-primary/80">{s.n}</span>
                      <span className="w-11 h-11 rounded-2xl bg-brand-fresh/15 grid place-items-center text-brand-deep">
                        <Icon className="w-5 h-5" />
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-xl text-foreground mb-2">{s.t}</h3>
                    <p className="text-sm text-foreground-secondary leading-relaxed">{s.d}</p>
                    <span className="absolute -top-1.5 left-7 w-3 h-3 rounded-full bg-brand-fresh ring-4 ring-background hidden md:block" />
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
