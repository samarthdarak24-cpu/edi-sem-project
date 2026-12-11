import React from 'react';

export const SectionLabel: React.FC<{
  children: React.ReactNode;
  className?: string;
  light?: boolean;
}> = ({ children, className = '', light = false }) => (
  <div className={`inline-flex items-center gap-2 ${className}`}>
    <span className={`w-1.5 h-1.5 rounded-full ${light ? 'bg-brand-fresh' : 'bg-brand-fresh'}`} />
    <span className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${light ? 'text-brand-fresh' : 'text-brand-primary'}`}>
      {children}
    </span>
  </div>
);

export const SectionHeading: React.FC<{
  label?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  light?: boolean;
  align?: 'left' | 'center';
  className?: string;
}> = ({ label, title, subtitle, light = false, align = 'left', className = '' }) => (
  <div className={`${align === 'center' ? 'text-center mx-auto' : ''} max-w-3xl ${className}`}>
    {label && <SectionLabel className={align === 'center' ? 'justify-center mb-4' : 'mb-4'}>{label}</SectionLabel>}
    <h2 className={`font-display font-extrabold tracking-tight leading-[1.05] text-[2.4rem] sm:text-[3.25rem] lg:text-[3.75rem] ${light ? 'text-white' : 'text-foreground'}`}>
      {title}
    </h2>
    {subtitle && (
      <p className={`mt-5 text-base sm:text-lg leading-relaxed ${light ? 'text-white/70' : 'text-foreground-secondary'} ${align === 'center' ? 'max-w-2xl mx-auto' : ''}`}>
        {subtitle}
      </p>
    )}
  </div>
);
