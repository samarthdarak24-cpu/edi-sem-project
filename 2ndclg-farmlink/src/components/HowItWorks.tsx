import React from 'react';
import { motion } from 'framer-motion';
import { 
  UserCheck, 
  Cpu, 
  Handshake, 
  Truck, 
  ArrowRight, 
  CheckCircle2,
  Sparkles,
  ShieldCheck
} from 'lucide-react';
import { Link } from 'react-router-dom';

const steps = [
  {
    step: '01',
    title: 'List Your Produce',
    subtitle: 'Farmer & FPO Onboarding',
    description: "Tell us what you're growing, how much you have, and where your farm is located. Use your phone camera or voice to list crops quickly.",
    badge: 'Step 01: Get Started',
    icon: UserCheck,
    tag: 'Quick Setup',
    stat: '98.8% Verified Profiles',
  },
  {
    step: '02',
    title: 'Check Market Prices',
    subtitle: 'Price Discovery',
    description: 'See current prices from 1,400+ markets and get recommendations on when to sell based on demand and weather patterns.',
    badge: 'Step 02: Know Prices',
    icon: Cpu,
    tag: 'Live Updates',
    stat: '+18.4% Better Returns',
  },
  {
    step: '03',
    title: 'Find a Buyer',
    subtitle: 'Direct Connections',
    description: 'Connect with buyers who need your produce. Get secure payments through escrow protection that keeps both sides safe.',
    badge: 'Step 03: Sell Direct',
    icon: Handshake,
    tag: 'Safe Payments',
    stat: '0% Payment Defaults',
  },
  {
    step: '04',
    title: 'Track Your Order',
    subtitle: 'Delivery & Quality',
    description: 'Track your produce from farm to buyer with QR codes. Buyers can verify quality, harvest date, and safety on delivery.',
    badge: 'Step 04: Delivery',
    icon: Truck,
    tag: 'Full Tracking',
    stat: '24-Hour Dispatch',
  },
];

export const HowItWorks: React.FC = () => {
  return (
    <section id="solutions-section" className="py-24 sm:py-32 bg-white relative overflow-hidden">
      {/* Background Subtle Accent Grids */}
      <div className="absolute inset-0 bg-radial-at-c from-brand-subtle/30 via-transparent to-transparent pointer-events-none" />

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 relative">
        
        {/* Section Eyebrow & Title */}
        <div className="max-w-3xl mb-16 sm:mb-20">
          <h2 className="text-3xl sm:text-5xl font-extrabold text-foreground tracking-tight leading-[1.08]">
            From Listing to Payment: <br />
            <span className="text-brand-deep">Four Simple Steps.</span>
          </h2>
          <p className="text-foreground-secondary text-base sm:text-lg mt-4 leading-relaxed font-normal">
            List your produce, check prices, find buyers, and get paid. All in one place.
          </p>
        </div>

        {/* 4-Step Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
          {steps.map((item, index) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, y: 25 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-60px' }}
                transition={{ duration: 0.5, delay: index * 0.12 }}
                className="group relative bg-background rounded-3xl p-6 sm:p-7 border border-border hover:border-brand-primary/40 hover:shadow-xl hover:shadow-brand-deep/5 transition-all duration-300 flex flex-col justify-between"
              >
                <div>
                  {/* Top Step Number & Icon */}
                  <div className="flex items-center justify-between mb-6">
                    <span className="text-2xl sm:text-3xl font-mono font-extrabold text-brand-deep/80">
                      {item.step}
                    </span>
                    <div className="w-11 h-11 rounded-2xl bg-brand-light/60 flex items-center justify-center text-brand-deep group-hover:scale-110 transition-transform duration-300">
                      <Icon className="w-5 h-5" />
                    </div>
                  </div>

                  {/* Badge */}
                  <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-brand-primary mb-2">
                    {item.badge}
                  </div>

                  {/* Title */}
                  <h3 className="text-lg sm:text-xl font-bold text-foreground mb-2 group-hover:text-brand-deep transition-colors">
                    {item.title}
                  </h3>

                  {/* Description */}
                  <p className="text-xs sm:text-sm text-foreground-secondary leading-relaxed font-normal mb-6">
                    {item.description}
                  </p>
                </div>

                {/* Bottom Metric Pill */}
                <div className="pt-4 border-t border-border/60 flex items-center justify-between text-xs font-semibold">
                  <span className="text-brand-deep font-mono">{item.stat}</span>
                  <span className="text-foreground-muted text-[11px] bg-white px-2 py-0.5 rounded-full border border-border/80">
                    {item.tag}
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Bottom CTA Banner */}
        <div className="mt-14 p-6 sm:p-8 rounded-3xl bg-brand-deep text-white flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xl">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-brand-accent" />
            </div>
            <div>
              <h4 className="text-base sm:text-lg font-bold">
                Secure Payments & Quality Checks
              </h4>
              <p className="text-xs sm:text-sm text-white/70">
                Every payment on KisanNexus is protected with escrow until delivery is confirmed.
              </p>
            </div>
          </div>
          <Link
            to="/register"
            className="shrink-0 px-6 py-3 rounded-full bg-brand-accent text-brand-dark font-bold text-xs sm:text-sm hover:bg-white transition-all shadow-md"
          >
            Start Selling Today →
          </Link>
        </div>

      </div>
    </section>
  );
};
