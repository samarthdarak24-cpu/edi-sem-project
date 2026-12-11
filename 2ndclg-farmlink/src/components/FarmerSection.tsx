import React from 'react';
import { motion } from 'framer-motion';
import { Check, ArrowRight, ShieldCheck, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';

const farmerFeatures = [
  'Find buyers directly without middlemen taking a cut',
  'Check current market prices from 1,400+ mandis',
  'See which crops buyers are looking for',
  'List your produce in 2 minutes with your smartphone',
  'Connect with your local FPO for larger orders',
  'Get paid through escrow-style payment protection',
];

export const FarmerSection: React.FC = () => {
  return (
    <section className="py-20 sm:py-28 lg:py-32 bg-background-secondary/40 relative overflow-hidden border-t border-border/60">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          
          {/* Left: Large Cinematic Farmer Photography */}
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7 }}
            className="lg:col-span-6 relative"
          >
            <div className="relative rounded-3xl sm:rounded-4xl overflow-hidden border border-border/80 shadow-2xl bg-brand-deep">
              <img
                src="https://images.unsplash.com/photo-1595974482597-4b8da8879bc5?auto=format&fit=crop&w=1200&q=80"
                alt="Empowered Indian farmer inspecting high quality crops in field"
                className="w-full aspect-[4/3] sm:aspect-[16/11] object-cover object-center filter brightness-95"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />

              {/* Floating Real-Time Earnings Pill */}
              <div className="absolute bottom-5 left-5 right-5 sm:right-auto glass-panel p-4 rounded-2xl border border-white/60 shadow-glass">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-brand-deep text-white flex items-center justify-center font-bold">
                    ₹
                  </div>
                  <div>
                    <div className="text-[11px] font-mono text-foreground-secondary uppercase tracking-wider">
                      Average Income Increase
                    </div>
                    <div className="text-base font-extrabold text-foreground">
                      +24.6% More Per Sale
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Subtle Star Marker */}
            <div className="absolute -top-3 -left-3 w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-xs font-mono text-brand-primary">
              ✦
            </div>
          </motion.div>

          {/* Right: Editorial Typography & Checklist */}
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7 }}
            className="lg:col-span-6"
          >

            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-foreground leading-[1.08] mb-6">
              Made for <br />
              <span className="text-brand-deep">Farmers.</span>
            </h2>

            <p className="text-base sm:text-lg text-foreground-secondary leading-relaxed mb-8">
              Find buyers for your produce, check prices before you sell, and get paid securely without dealing with middlemen.
            </p>

            {/* Checklist */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-10">
              {farmerFeatures.map((feat, idx) => (
                <div key={idx} className="flex items-start gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-brand-light flex items-center justify-center text-brand-deep shrink-0 mt-0.5">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                  <span className="text-xs sm:text-[13px] font-medium text-foreground leading-snug">
                    {feat}
                  </span>
                </div>
              ))}
            </div>

            {/* CTA */}
            <div className="flex items-center gap-4">
              <Link
                to="/register?role=farmer"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-brand-deep text-white text-sm font-semibold hover:bg-brand-primary hover:shadow-lg transition-all"
              >
                <span>Start Selling Produce</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/farmers"
                className="text-xs sm:text-sm font-medium text-foreground-secondary hover:text-foreground underline underline-offset-4"
              >
                Farmer Calculator →
              </Link>
            </div>

          </motion.div>

        </div>

      </div>
    </section>
  );
};
