import React from 'react';
import { motion } from 'framer-motion';
import { IntroSection } from '../components/IntroSection';
import { TrustSection } from '../components/TrustSection';
import { Testimonials } from '../components/Testimonials';
import { FinalCTA } from '../components/FinalCTA';

export const AboutPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-background pt-20">
      {/* Page Header */}
      <section className="pt-20 pb-16 sm:pb-20 bg-background border-b border-border/60">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="max-w-3xl"
          >
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-foreground leading-tight mb-6">
              About KisanNexus
            </h1>
            <p className="text-lg sm:text-xl text-foreground-secondary leading-relaxed">
              Connecting farmers, FPOs, and buyers through better market access and transparent pricing.
            </p>
          </motion.div>
        </div>
      </section>

      {/* About Content */}
      <IntroSection />
      <TrustSection />
      <Testimonials />
      
      {/* CTA */}
      <FinalCTA />
    </div>
  );
};
