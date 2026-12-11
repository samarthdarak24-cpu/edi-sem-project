import React from 'react';
import { motion } from 'framer-motion';
import { 
  ShieldCheck, 
  Building2, 
  BadgePercent, 
  Lock, 
  QrCode,
  Sparkles
} from 'lucide-react';

const trustPillars = [
  {
    icon: ShieldCheck,
    title: 'Verified Farmers',
    description: 'Aadhaar eKYC, land record validation, and on-ground field geotagging ensure genuine agricultural producers.',
  },
  {
    icon: Building2,
    title: 'Verified FPOs',
    description: 'Registered producer companies with audited packhouse capacities, member rosters, and collective quality SLAs.',
  },
  {
    icon: BadgePercent,
    title: 'Transparent Pricing',
    description: 'Zero hidden commission, no opaque trader cartels. Direct mandi benchmark indices and open bid-ask spreads.',
  },
  {
    icon: Lock,
    title: 'Escrow-Style Payment Protection',
    description: 'Payment is held in a database-backed escrow ledger and released on delivery sign-off. The payment flow is simulated in this demo.',
  },
  {
    icon: QrCode,
    title: 'Traceable Single Origin',
    description: 'Full digital batch passport with quality assay results and cold-chain temperature telemetry.',
  },
];

export const TrustSection: React.FC = () => {
  return (
    <section className="py-24 sm:py-32 bg-background relative overflow-hidden border-t border-border/60">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-16 sm:mb-20">

          <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-foreground leading-tight">
            Built Around Trust.
          </h2>
          <p className="text-base sm:text-lg text-foreground-secondary mt-4">
            Agricultural trade cannot scale without absolute confidence in produce quality, origin authenticity, and financial safety.
          </p>
        </div>

        {/* 5 Pillars Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-6">
          {trustPillars.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: idx * 0.1 }}
                className="bg-white p-6 rounded-3xl border border-border hover:border-brand-primary/40 shadow-card hover:shadow-float transition-all duration-300 flex flex-col justify-between"
              >
                <div>
                  <div className="w-10 h-10 rounded-2xl bg-brand-light/70 text-brand-deep flex items-center justify-center mb-5">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-foreground mb-2">
                    {item.title}
                  </h3>
                  <p className="text-xs text-foreground-secondary leading-relaxed">
                    {item.description}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-border/40 text-[10px] font-mono text-brand-primary font-bold uppercase">
                  VERIFIED PROTOCOL
                </div>
              </motion.div>
            );
          })}
        </div>

      </div>
    </section>
  );
};
