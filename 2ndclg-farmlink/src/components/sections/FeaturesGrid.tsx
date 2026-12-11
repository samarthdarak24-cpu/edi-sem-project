import React from 'react';
import { BrainCircuit, TrendingUp, Leaf, Workflow, Layers, QrCode } from 'lucide-react';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

const features = [
  { icon: BrainCircuit, t: 'AI Demand Forecasting', d: 'Predict where demand is heading before you sell.' },
  { icon: TrendingUp, t: 'Fair Price Prediction', d: 'Know the right price with confidence scoring.' },
  { icon: Leaf, t: 'Crop Quality AI', d: 'Grade produce from a single image, instantly.' },
  { icon: Workflow, t: 'Smart Matching', d: 'Connect the right buyer to the right supplier.' },
  { icon: Layers, t: 'FPO Aggregation', d: 'Pool small lots into verified bulk supply.' },
  { icon: QrCode, t: 'QR Traceability', d: 'Verify origin and quality at every step.' },
];

export const FeaturesGrid: React.FC = () => (
  <section className="py-24 sm:py-32 bg-background">
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
      <Reveal>
        <SectionHeading
          align="center"
          label="Platform Features"
          title={<>Everything you need<br />to trade with confidence.</>}
        />
      </Reveal>

      <div className="mt-14 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {features.map((f, i) => {
          const Icon = f.icon;
          return (
            <Reveal key={f.t} delay={i * 0.06}>
              <div className="glass-card rounded-3xl p-7 h-full group">
                <span className="w-12 h-12 rounded-2xl bg-brand-fresh/15 grid place-items-center text-brand-deep group-hover:bg-brand-fresh group-hover:text-brand-dark transition-colors">
                  <Icon className="w-5 h-5" />
                </span>
                <h3 className="mt-5 font-display font-bold text-lg text-foreground">{f.t}</h3>
                <p className="mt-2 text-sm text-foreground-secondary leading-relaxed">{f.d}</p>
              </div>
            </Reveal>
          );
        })}
      </div>
    </div>
  </section>
);
