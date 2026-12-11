import React from 'react';
import { motion } from 'framer-motion';
import { Compass, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';

export const IntroSection: React.FC = () => {
  return (
    <section className="py-20 sm:py-28 lg:py-36 relative overflow-hidden bg-background">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        


        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          
          {/* Left: Huge Editorial Statement */}
          <div className="lg:col-span-8">
            <motion.h2
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="text-3xl sm:text-4xl md:text-5xl lg:text-[3.75rem] font-bold tracking-tight text-foreground leading-[1.08] sm:leading-[1.05]"
            >
              Technology should not make farming more complicated.{' '}
              <span className="text-brand-deep">
                It should make opportunity easier to reach.
              </span>
            </motion.h2>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="mt-8 text-base sm:text-lg text-foreground-secondary leading-relaxed max-w-2xl"
            >
              Too many farmers sell through middlemen who take large cuts. Too many buyers struggle to find quality produce. KisanNexus connects them directly with clear pricing and verified quality.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 15 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.35 }}
              className="mt-8 flex flex-wrap gap-4"
            >
              <Link
                to="/about"
                className="inline-flex items-center gap-2 text-sm font-semibold text-brand-deep hover:text-brand-primary underline underline-offset-8 transition-colors"
              >
                Read our manifesto & vision →
              </Link>
            </motion.div>
          </div>

          {/* Right: Architectural Texture / High Res Organic Crop Asset */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="lg:col-span-4 relative"
          >
            <div className="relative rounded-3xl overflow-hidden border border-border/80 shadow-xl bg-brand-deep">
              <img
                src="https://images.unsplash.com/photo-1595974482597-4b8da8879bc5?auto=format&fit=crop&w=800&q=80"
                alt="Agricultural field precision texture"
                className="w-full h-80 sm:h-96 object-cover object-center filter brightness-95"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
              
              <div className="absolute bottom-5 left-5 right-5 text-white">
                <div className="flex items-center gap-2 text-xs font-semibold text-brand-light mb-1">
                  <span>Live Market Prices</span>
                </div>
                <p className="text-xs text-white/80 font-normal leading-snug">
                  See current prices before you sell.
                </p>
              </div>
            </div>

            {/* Decorative Corner Marker */}
            <div className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-xs font-mono text-brand-primary">
              ✦
            </div>
          </motion.div>

        </div>
      </div>
    </section>
  );
};
