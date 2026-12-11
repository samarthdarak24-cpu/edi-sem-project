import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowRight, Star, Quote } from 'lucide-react';
import { TESTIMONIALS } from '../data/mockData';

export const Testimonials: React.FC = () => {
  const [currentIndex, setCurrentIndex] = useState(0);

  const nextTestimonial = () => {
    setCurrentIndex((prev) => (prev + 1) % TESTIMONIALS.length);
  };

  const prevTestimonial = () => {
    setCurrentIndex((prev) => (prev - 1 + TESTIMONIALS.length) % TESTIMONIALS.length);
  };

  return (
    <section className="py-24 sm:py-32 bg-background-secondary/30 relative overflow-hidden border-t border-border/60">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-16 sm:mb-20">
          <div>

            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-foreground leading-[1.05]">
              Proven in the Fields. <br />
              <span className="text-brand-deep">Trusted in the Boardrooms.</span>
            </h2>
          </div>
          
          {/* Carousel Arrows */}
          <div className="flex items-center gap-3 mt-6 md:mt-0">
            <button
              onClick={prevTestimonial}
              className="w-12 h-12 rounded-full border border-border bg-white flex items-center justify-center text-foreground hover:bg-brand-deep hover:text-white hover:border-brand-deep transition-colors shadow-xs"
              aria-label="Previous testimonial"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              onClick={nextTestimonial}
              className="w-12 h-12 rounded-full border border-border bg-white flex items-center justify-center text-foreground hover:bg-brand-deep hover:text-white hover:border-brand-deep transition-colors shadow-xs"
              aria-label="Next testimonial"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Testimonials Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
          {TESTIMONIALS.map((item, idx) => {
            const isFeatured = idx === currentIndex;
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: idx * 0.12 }}
                onClick={() => setCurrentIndex(idx)}
                className={`cursor-pointer p-7 sm:p-8 rounded-3xl border transition-all duration-300 flex flex-col justify-between ${
                  isFeatured 
                    ? 'bg-white shadow-xl border-brand-primary/40 -translate-y-1.5' 
                    : 'bg-white/60 border-border hover:bg-white hover:border-border/80'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <span className="text-xs font-mono font-bold text-brand-primary bg-brand-light/70 px-2.5 py-1 rounded-full">
                      {item.metrics}
                    </span>
                    <div className="flex text-amber-400 gap-0.5">
                      {[...Array(5)].map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                  </div>

                  <p className="text-sm sm:text-base text-foreground leading-relaxed font-normal mb-8">
                    "{item.quote}"
                  </p>
                </div>

                <div className="pt-5 border-t border-border/50 flex items-center gap-3.5">
                  <img
                    src={item.avatar}
                    alt={item.author}
                    className="w-11 h-11 rounded-full object-cover border border-border"
                  />
                  <div>
                    <h4 className="text-sm font-bold text-foreground">
                      {item.author}
                    </h4>
                    <p className="text-xs text-foreground-secondary font-medium">
                      {item.role}
                    </p>
                    <p className="text-[11px] text-foreground-muted">
                      {item.location}
                    </p>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

      </div>
    </section>
  );
};
