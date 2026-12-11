import React from 'react';
import { ArrowUpRight, ArrowRight } from 'lucide-react';

type Variant = 'primary' | 'lime' | 'ghost' | 'white' | 'outline';
type Size = 'sm' | 'md' | 'lg';

interface GlassButtonProps {
  children: React.ReactNode;
  variant?: Variant;
  size?: Size;
  href?: string;
  arrow?: boolean;
  className?: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
}

const variantCls: Record<Variant, string> = {
  primary: 'bg-brand-deep text-white hover:bg-[#1c2e24] shadow-[0_10px_30px_rgba(37,56,45,0.25)]',
  lime: 'bg-brand-fresh text-brand-dark font-semibold hover:bg-[#8cba36] shadow-[0_10px_30px_rgba(156,203,69,0.30)]',
  ghost: 'bg-white/60 text-foreground hover:bg-white border border-border',
  white: 'bg-white text-brand-deep hover:bg-brand-light border border-border',
  outline: 'bg-transparent text-foreground border border-border hover:border-brand-fresh/60 hover:bg-white/40',
};

const sizeCls: Record<Size, string> = {
  sm: 'px-4 py-2 text-[13px]',
  md: 'px-6 py-3 text-sm',
  lg: 'px-7 py-3.5 text-[15px]',
};

export const GlassButton: React.FC<GlassButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  href,
  arrow = false,
  className = '',
  onClick,
  type = 'button',
}) => {
  const cls = `group inline-flex items-center justify-center gap-2 rounded-full font-medium transition-all duration-250 hover:-translate-y-0.5 active:scale-[0.98] ${variantCls[variant]} ${sizeCls[size]} ${className}`;
  const inner = (
    <>
      <span>{children}</span>
      {arrow && (
        <ArrowUpRight className="w-4 h-4 transition-transform duration-250 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      )}
    </>
  );

  if (href) {
    return (
      <a href={href} className={cls} onClick={onClick}>
        {inner}
      </a>
    );
  }
  return (
    <button type={type} className={cls} onClick={onClick}>
      {inner}
    </button>
  );
};
