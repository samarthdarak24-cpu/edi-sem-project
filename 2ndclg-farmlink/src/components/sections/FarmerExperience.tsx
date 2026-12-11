import React from 'react';
import { motion } from 'framer-motion';
import { Sprout, ShoppingBag, Sparkles, ArrowUpRight, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

const metrics: [string, string, React.ElementType][] = [
  ['Produce Listed', '12', Sprout],
  ['Active Orders', '8', ShoppingBag],
  ['Estimated Revenue', '₹2.84L', TrendingUp],
  ['Average Crop Price', '₹2,780', Sparkles],
];

export const FarmerExperience: React.FC = () => (
  <section className="py-24 sm:py-32 bg-background">
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
      <div className="grid lg:grid-cols-2 gap-12 items-center">
        <Reveal>
          <SectionHeading
            label="For Farmers"
            title={<>Built for farmers.<br />Designed for simplicity.</>}
            subtitle="A calm, mobile-first dashboard that shows what matters: your listings, orders, prices and AI guidance."
          />
          <div className="mt-8">
            <Link
              to="/register?role=farmer"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-brand-deep text-white font-semibold hover:bg-[#1c2e24] transition-all hover:-translate-y-0.5"
            >
              Join as Farmer <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        </Reveal>

        <Reveal delay={0.15}>
          <div className="glass-card rounded-[2rem] p-6 sm:p-8">
            <div className="flex items-center justify-between mb-6">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-foreground-muted">Good morning, Samarth</div>
                <div className="font-display font-bold text-lg text-foreground">Here's your farm today</div>
              </div>
              <span className="w-9 h-9 rounded-full bg-brand-fresh/20 grid place-items-center text-brand-deep">
                <Sprout className="w-4 h-4" />
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4">
              {metrics.map(([label, value, Icon]) => (
                <div key={label} className="rounded-2xl bg-white/70 border border-border p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-foreground-secondary">{label}</span>
                    <Icon className="w-3.5 h-3.5 text-brand-primary" />
                  </div>
                  <div className="font-display font-extrabold text-xl text-brand-deep mt-1">{value}</div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-brand-subtle border border-brand-fresh/30 p-4 flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-brand-primary shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-brand-primary font-bold">AI Recommendation</div>
                <p className="text-sm text-foreground-secondary leading-snug">
                  Tomato demand is expected to increase <strong className="text-brand-deep">19%</strong> over the next 14 days. Consider listing within 7 days.
                </p>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </div>
  </section>
);
