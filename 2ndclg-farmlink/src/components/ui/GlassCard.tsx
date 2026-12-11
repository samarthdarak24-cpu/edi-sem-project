import React from 'react';

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  hover?: boolean;
  dark?: boolean;
  className?: string;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  hover = false,
  dark = false,
  className = '',
  ...rest
}) => {
  const base = dark ? 'glass-dark' : 'glass-card';
  const hoverCls = hover ? '' : 'hover:transform-none hover:shadow-[0_20px_60px_rgba(30,50,30,0.08)]';
  return (
    <div className={`${base} ${hover ? '' : hoverCls} ${className}`} {...rest}>
      {children}
    </div>
  );
};
