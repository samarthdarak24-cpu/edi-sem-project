import React from 'react';
import { motion } from 'framer-motion';

export const MetricCard: React.FC<{
  label: string;
  value: string;
  delta?: string;
  icon?: React.ReactNode;
  accent?: boolean;
}> = ({ label, value, delta, icon, accent }) => (
  <div className={`rounded-2xl p-5 border ${accent ? 'bg-brand-deep text-white border-transparent' : 'bg-white border-border'}`}>
    <div className="flex items-center justify-between">
      <span className={`text-[11px] ${accent ? 'text-white/60' : 'text-foreground-secondary'}`}>{label}</span>
      {icon && <span className={accent ? 'text-brand-fresh' : 'text-brand-primary'}>{icon}</span>}
    </div>
    <div className={`font-display font-extrabold text-2xl mt-2 ${accent ? 'text-white' : 'text-foreground'}`}>{value}</div>
    {delta && <div className={`text-[11px] mt-1 ${accent ? 'text-brand-fresh' : 'text-brand-primary font-semibold'}`}>{delta}</div>}
  </div>
);

export const Panel: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  dark?: boolean;
}> = ({ title, subtitle, action, children, className = '', dark = false }) => (
  <div className={`rounded-3xl p-6 border ${dark ? 'bg-brand-dark text-white border-transparent' : 'bg-white border-border'} ${className}`}>
    <div className="flex items-center justify-between mb-4">
      <div>
        <h3 className={`font-display font-bold text-base ${dark ? 'text-white' : 'text-foreground'}`}>{title}</h3>
        {subtitle && <p className={`text-[11px] ${dark ? 'text-white/50' : 'text-foreground-secondary'}`}>{subtitle}</p>}
      </div>
      {action}
    </div>
    {children}
  </div>
);

export const Recommendation: React.FC<{ text: string }> = ({ text }) => (
  <div className="rounded-2xl bg-brand-subtle border border-brand-fresh/30 p-4 flex items-start gap-3">
    <span className="w-7 h-7 rounded-lg bg-brand-fresh/20 grid place-items-center text-brand-deep shrink-0 text-sm">AI</span>
    <p className="text-sm text-foreground-secondary leading-snug">{text}</p>
  </div>
);
