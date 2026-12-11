import React from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';

export const FinalCTA: React.FC = () => {
  return (
    <section className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 max-w-[1400px] mx-auto">
      <div className="relative rounded-3xl sm:rounded-4xl overflow-hidden bg-brand-dark p-8 sm:p-16 lg:p-20 text-white shadow-2xl border border-white/10">
        
        {/* Background Image & Vignette */}
        <div className="absolute inset-0 z-0">
          <img
            src="https://images.unsplash.com/photo-1595974482597-4b8da8879bc5?auto=format&fit=crop&w=2200&q=85"
            alt="Lush green sustainable farmlands"
            className="w-full h-full object-cover object-center filter brightness-[0.4] contrast-[1.05]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-brand-dark via-brand-deep/80 to-transparent pointer-events-none" />
        </div>

        {/* Content */}
        <div className="relative z-10 max-w-3xl mx-auto text-center space-y-6 sm:space-y-8">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs font-semibold uppercase tracking-wider text-brand-accent">
            <span>Join 10,000+ Verified Members</span>
          </div>

          <h2 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-[1.04]">
            Ready to Transform Your <br />
            <span className="text-brand-accent">Agricultural Future?</span>
          </h2>

          <p className="text-base sm:text-lg text-white/80 max-w-2xl mx-auto leading-relaxed font-normal">
            Whether you are a farmer maximizing your harvest value, an FPO scaling collective bargaining, or a buyer seeking verified high-grade produce — KisanNexus is your platform.
          </p>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <Link
              to="/register"
              className="group w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 rounded-full bg-brand-accent text-brand-dark font-bold text-sm sm:text-base hover:bg-white hover:shadow-xl hover:scale-105 transition-all duration-200"
            >
              <span>Get Started Now</span>
              <ArrowUpRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>

            <Link
              to="/marketplace"
              className="w-full sm:w-auto inline-flex items-center justify-center px-8 py-4 rounded-full bg-white/10 backdrop-blur-md border border-white/30 text-white font-medium text-sm sm:text-base hover:bg-white/20 transition-all duration-200"
            >
              Explore Live Marketplace
            </Link>
          </div>

          {/* Trust Highlights */}
          <div className="pt-8 border-t border-white/15 flex flex-wrap items-center justify-center gap-6 text-xs text-white/70">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-brand-accent" />
              <span>Instant Verification</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-brand-accent" />
              <span>Escrow-Style Payment Protection</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-brand-accent" />
              <span>Dedicated Supply Chain Support</span>
            </div>
          </div>
        </div>

      </div>
    </section>
  );
};
