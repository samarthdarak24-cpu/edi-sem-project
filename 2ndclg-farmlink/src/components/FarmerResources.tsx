import React from 'react';
import { motion } from 'framer-motion';
import { Landmark, ArrowUpRight, FileCheck, ShieldAlert, Sparkles } from 'lucide-react';
import { GOV_RESOURCES } from '../data/mockData';

export const FarmerResources: React.FC = () => {
  return (
    <section className="py-24 sm:py-32 bg-background-secondary/40 relative overflow-hidden border-t border-border/60">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-16 sm:mb-20">
          <div>

            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-foreground leading-[1.05]">
              More Than <br />
              <span className="text-brand-deep">a Marketplace.</span>
            </h2>
          </div>
          <p className="text-base sm:text-lg text-foreground-secondary max-w-md mt-4 lg:mt-0 font-normal">
            Direct gateway to verified government schemes, e-NAM inter-mandi integration, crop insurance claiming, and cold storage subsidies.
          </p>
        </div>

        {/* Resource Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {GOV_RESOURCES.map((res, idx) => (
            <motion.div
              key={res.id}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: idx * 0.1 }}
              className="bg-white p-6 sm:p-7 rounded-3xl border border-border hover:border-brand-primary/40 shadow-card hover:shadow-float transition-all duration-300 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-brand-primary font-bold px-2 py-0.5 bg-brand-light/60 rounded">
                    {res.category}
                  </span>
                  <div className="w-8 h-8 rounded-full bg-background-secondary flex items-center justify-center text-brand-deep">
                    <Landmark className="w-4 h-4" />
                  </div>
                </div>

                <h3 className="text-lg font-bold text-foreground mb-2">
                  {res.title}
                </h3>
                <p className="text-xs sm:text-sm text-foreground-secondary leading-relaxed mb-6">
                  {res.description}
                </p>
              </div>

              <div className="pt-4 border-t border-border/50">
                <a
                  href={res.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-deep hover:text-brand-primary transition-colors group"
                >
                  <span>{res.actionLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </a>
              </div>
            </motion.div>
          ))}
        </div>

      </div>
    </section>
  );
};
