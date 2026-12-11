import React from 'react';
import { Check } from 'lucide-react';
import { Reveal } from '../ui/Reveal';
import { SectionLabel } from '../ui/SectionHeading';

const badges = [
  'Verified Farmers',
  'Verified FPOs',
  'Quality Assured',
  'Secure Payments',
  'QR Traceable',
];

export const TrustStrip: React.FC = () => (
  <section className="py-10 bg-background">
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
      <Reveal className="glass-card rounded-3xl px-6 sm:px-10 py-7 flex flex-col lg:flex-row lg:items-center gap-6 lg:gap-10">
        <SectionLabel className="shrink-0">Built for transparent commerce</SectionLabel>
        <h3 className="font-display font-bold text-lg text-foreground shrink-0 max-w-xs">
          Built for transparent agricultural commerce.
        </h3>
        <div className="flex flex-wrap gap-3 lg:gap-4 flex-1">
          {badges.map((b) => (
            <span
              key={b}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/70 border border-border text-sm font-medium text-foreground"
            >
              <span className="w-5 h-5 rounded-full bg-brand-fresh/20 grid place-items-center">
                <Check className="w-3 h-3 text-brand-primary" strokeWidth={3} />
              </span>
              {b}
            </span>
          ))}
        </div>
      </Reveal>
    </div>
  </section>
);
