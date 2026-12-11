import React from 'react';
import { motion } from 'framer-motion';
import { Star, Quote } from 'lucide-react';
import { TESTIMONIALS } from '../../data/mockData';
import { Reveal } from '../ui/Reveal';
import { SectionHeading } from '../ui/SectionHeading';

export const Testimonials: React.FC = () => (
  <section className="py-24 sm:py-32 bg-background-secondary/40">
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
      <Reveal>
        <SectionHeading
          align="center"
          label="Testimonials"
          title={<>Trusted across the<br />agricultural value chain.</>}
        />
      </Reveal>

      <div className="mt-14 grid md:grid-cols-3 gap-6">
        {TESTIMONIALS.map((t, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: i * 0.1 }}
            className="glass-card rounded-3xl p-7 flex flex-col"
          >
            <div className="flex items-center justify-between mb-4">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-fresh/15 text-brand-primary text-[11px] font-bold">{t.metrics}</span>
              <Quote className="w-5 h-5 text-brand-fresh/70" />
            </div>
            <p className="text-sm text-foreground leading-relaxed flex-1">"{t.quote}"</p>
            <div className="flex gap-0.5 my-4 text-brand-fresh">
              {Array.from({ length: 5 }).map((_, k) => (
                <Star key={k} className="w-3.5 h-3.5 fill-current" />
              ))}
            </div>
            <div className="flex items-center gap-3 pt-4 border-t border-border/60">
              <img src={t.avatar} alt={t.author} className="w-11 h-11 rounded-full object-cover" />
              <div>
                <div className="font-semibold text-sm text-foreground">{t.author}</div>
                <div className="text-[11px] text-foreground-secondary">{t.role}</div>
                <div className="text-[11px] text-foreground-muted">{t.location}</div>
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  </section>
);
