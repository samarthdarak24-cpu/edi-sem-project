import React, { useEffect, useState, useRef } from 'react';
import { motion, useInView } from 'framer-motion';

interface StatItem {
  value: string;
  number: number;
  prefix?: string;
  suffix?: string;
  label: string;
  sublabel: string;
}

const statsData: StatItem[] = [
  {
    value: '10K+',
    number: 10,
    suffix: 'K+',
    label: 'Farmers Connected',
    sublabel: 'Across 14 agricultural districts',
  },
  {
    value: '500+',
    number: 500,
    suffix: '+',
    label: 'Verified Buyers',
    sublabel: 'Retailers, processors & exporters',
  },
  {
    value: '120+',
    number: 120,
    suffix: '+',
    label: 'Active FPOs',
    sublabel: 'Aggregating regional farm supply',
  },
  {
    value: '₹25Cr+',
    number: 25,
    prefix: '₹',
    suffix: 'Cr+',
    label: 'Trade Facilitated',
    sublabel: 'Transparent & escrow secured',
  },
];

const Counter: React.FC<{ stat: StatItem }> = ({ stat }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true, margin: '-50px' });
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!isInView) return;
    let start = 0;
    const end = stat.number;
    const duration = 1600;
    const incrementTime = 30;
    const steps = duration / incrementTime;
    const stepIncrement = end / steps;

    const timer = setInterval(() => {
      start += stepIncrement;
      if (start >= end) {
        setCount(end);
        clearInterval(timer);
      } else {
        setCount(Math.floor(start));
      }
    }, incrementTime);

    return () => clearInterval(timer);
  }, [isInView, stat.number]);

  return (
    <span ref={ref} className="font-extrabold tracking-tight">
      {stat.prefix}
      {count}
      {stat.suffix}
    </span>
  );
};

export const Stats: React.FC = () => {
  return (
    <section className="relative py-12 sm:py-16 border-y border-border/60 bg-background-secondary/40">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-0 lg:divide-x divide-border/60">
          {statsData.map((stat, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: idx * 0.1 }}
              className="flex flex-col items-start lg:items-center text-left lg:text-center px-0 lg:px-8"
            >
              <div className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-foreground mb-1.5 font-sans tracking-tight">
                <Counter stat={stat} />
              </div>
              <div className="text-sm sm:text-base font-semibold text-foreground mb-0.5">
                {stat.label}
              </div>
              <div className="text-xs text-foreground-secondary font-normal">
                {stat.sublabel}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};
