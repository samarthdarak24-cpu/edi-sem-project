import React from 'react';
import { Check, ShieldCheck } from 'lucide-react';

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'lime' | 'green' | 'neutral' | 'white' | 'dark';
  className?: string;
}> = ({ children, tone = 'lime', className = '' }) => {
  const tones: Record<string, string> = {
    lime: 'bg-brand-fresh/15 text-brand-primary border-brand-fresh/30',
    green: 'bg-brand-subtle text-brand-primary border-brand-primary/20',
    neutral: 'bg-white/70 text-foreground-secondary border-border',
    white: 'bg-white/15 text-white border-white/25',
    dark: 'bg-brand-deep/8 text-brand-deep border-brand-deep/12',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider border ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
};

export const CheckBadge: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <span className={`inline-flex items-center gap-2 text-sm text-foreground-secondary ${className}`}>
    <span className="w-5 h-5 rounded-full bg-brand-fresh/20 flex items-center justify-center shrink-0">
      <Check className="w-3 h-3 text-brand-primary" strokeWidth={3} />
    </span>
    {children}
  </span>
);
