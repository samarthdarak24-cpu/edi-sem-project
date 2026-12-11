import React from 'react';
import { motion } from 'framer-motion';
import { ShoppingBag, Search, Sparkles, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

const matches = [
  ['FPO Nashik', '98%', '12 tons'],
  ['Farmer Pune', '94%', '6 tons'],
  ['FPO Ahmednagar', '89%', '18 tons'],
];

export const BuyerExperience: React.FC = () => (
  <section className="py-24 sm:py-32 bg-background-secondary/40">
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
      <div className="grid lg:grid-cols-2 gap-12 items-center">
        <Reveal delay={0.15} className="lg:order-2">
          <SectionHeading
            label="For Buyers"
            title={<>Procurement<br />made intelligent.</>}
            subtitle="Search verified supply, get AI-matched suppliers and manage bulk orders with full traceability."
          />
          <div className="mt-8">
            <Link
              to="/register?role=buyer"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-brand-deep text-white font-semibold hover:bg-[#1c2e24] transition-all hover:-translate-y-0.5"
            >
              Start Procuring <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        </Reveal>

        <Reveal className="lg:order-1">
          <div className="glass-card rounded-[2rem] p-6 sm:p-8">
            <div className="flex items-center gap-3 mb-5">
              <span className="w-10 h-10 rounded-2xl bg-brand-deep grid place-items-center text-brand-fresh">
                <ShoppingBag className="w-5 h-5" />
              </span>
              <div>
                <div className="font-display font-bold text-foreground">Buyer Console</div>
                <div className="text-[11px] text-foreground-secondary">Procurement intelligence</div>
              </div>
            </div>

            <div className="relative mb-4">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground-muted" />
              <div className="h-12 pl-11 pr-4 rounded-2xl bg-white border border-border flex items-center text-sm text-foreground-secondary">
                5 tons Grade A Tomato near Pune
              </div>
            </div>

            <div className="space-y-2.5">
              {matches.map(([name, pct, qty], i) => (
                <motion.div
                  key={name}
                  initial={{ opacity: 0, x: -16 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.1 }}
                  className="flex items-center justify-between rounded-2xl bg-white/70 border border-border px-4 py-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-foreground">{name}</div>
                    <div className="text-[11px] text-foreground-secondary">{qty} available</div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-brand-fresh/20 text-brand-deep text-[12px] font-bold font-mono">{pct} Match</span>
                </motion.div>
              ))}
            </div>

            <div className="mt-4 rounded-2xl bg-brand-subtle border border-brand-fresh/30 p-4 flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-brand-primary shrink-0 mt-0.5" />
              <p className="text-sm text-foreground-secondary leading-snug">
                AI recommends <strong className="text-brand-deep">FPO Nashik</strong> for best price-to-quality fit and on-time fulfillment.
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </div>
  </section>
);
