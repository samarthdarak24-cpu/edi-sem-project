import React from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal } from '../ui/Reveal';

const particles = [
  { x: '12%', y: '30%', s: 8, d: 0 },
  { x: '80%', y: '20%', s: 6, d: 0.6 },
  { x: '30%', y: '70%', s: 10, d: 1.2 },
  { x: '65%', y: '60%', s: 5, d: 1.8 },
  { x: '90%', y: '75%', s: 7, d: 0.9 },
  { x: '45%', y: '25%', s: 6, d: 2.2 },
  { x: '20%', y: '85%', s: 9, d: 1.4 },
  { x: '75%', y: '45%', s: 5, d: 0.3 },
];

export const FinalCTA: React.FC = () => (
  <section className="px-5 sm:px-8 pb-24">
    <div className="max-w-[1320px] mx-auto">
      <Reveal>
        <div className="relative rounded-[2.5rem] overflow-hidden bg-brand-dark text-white px-8 sm:px-16 py-20 text-center">
          <div className="absolute inset-0 editorial-grid-dark opacity-25" />
          <div className="absolute -top-24 -right-24 w-[28rem] h-[28rem] bg-brand-fresh/10 rounded-full blur-3xl" />
          <div className="absolute -bottom-24 -left-24 w-[24rem] h-[24rem] bg-brand-primary/15 rounded-full blur-3xl" />

          {/* Particles */}
          {particles.map((p, i) => (
            <motion.span
              key={i}
              className="absolute rounded-full bg-brand-fresh/40"
              style={{ left: p.x, top: p.y, width: p.s, height: p.s }}
              animate={{ y: [0, -18, 0], opacity: [0.3, 0.8, 0.3] }}
              transition={{ duration: 4 + (i % 3), repeat: Infinity, delay: p.d }}
            />
          ))}

          <div className="relative">
            <h2 className="font-display font-extrabold tracking-tight leading-[1.05] text-[2.5rem] sm:text-[3.5rem] lg:text-[4rem]">
              Turn agricultural data<br />into better decisions.
            </h2>
            <p className="mt-5 text-white/70 text-base sm:text-lg max-w-xl mx-auto">
              Connect to better markets with KisanNexus.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Link
                to="/marketplace"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-brand-fresh text-brand-dark font-semibold hover:bg-white transition-all hover:-translate-y-0.5"
              >
                Explore Marketplace <ArrowUpRight className="w-4 h-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-white/10 border border-white/25 text-white font-medium hover:bg-white/20 transition-all"
              >
                Join KisanNexus
              </Link>
            </div>
          </div>
        </div>
      </Reveal>
    </div>
  </section>
);
