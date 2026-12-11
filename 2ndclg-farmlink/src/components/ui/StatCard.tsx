import React, { useRef } from 'react';
import { useInView } from 'framer-motion';
import { useCountUp } from './useCountUp';

export const StatCard: React.FC<{
  value: number;
  prefix?: string;
  suffix?: string;
  label: string;
  className?: string;
  dark?: boolean;
  compact?: boolean;
}> = ({ value, prefix = '', suffix = '', label, className = '', dark = false, compact = false }) => {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const count = useCountUp(value, 1700, inView);

  return (
    <div ref={ref} className={`text-center px-4 ${className}`}>
      <div className={`font-display font-extrabold tracking-tight ${compact ? 'text-2xl sm:text-3xl lg:text-4xl' : 'text-3xl sm:text-4xl lg:text-[2.75rem]'} ${dark ? 'text-white' : 'text-foreground'}`}>
        {prefix}
        {count}
        {suffix}
      </div>
      <div className={`mt-1.5 text-xs sm:text-[13px] font-medium ${dark ? 'text-white/60' : 'text-foreground-secondary'}`}>
        {label}
      </div>
    </div>
  );
};
