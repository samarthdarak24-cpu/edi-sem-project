import React from 'react';

/**
 * KisanNexus branded mark — a stylised sprout inside the brand-dark rounded
 * square. Used in the dashboard sidebar, page titles, and the favicon so the
 * project identity stays consistent across every screen.
 */
export const LogoMark: React.FC<{ size?: number; className?: string }> = ({ size = 40, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    width={size}
    height={size}
    className={className}
    aria-label="KisanNexus"
  >
    <rect width="64" height="64" rx="14" fill="#25382D" />
    <path d="M32 52 C32 52 32 38 32 30" stroke="#9CCB45" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M32 36 C27 36 21 33 19 25 C26 26 31 30 32 35" fill="#9CCB45" />
    <path d="M32 33 C37 33 43 30 45 22 C38 23 33 27 32 32" fill="#7BB83C" />
    <path d="M32 31 C29 31 25 28 24 22 C28 23 31 26 32 30" fill="#9CCB45" opacity="0.9" />
    <ellipse cx="32" cy="53" rx="10" ry="2" fill="#1A2A20" />
  </svg>
);

/**
 * Logo block — icon + wordmark + tagline. Used at the top of every dashboard
 * sidebar so the brand reads consistently across farmer, FPO, buyer and admin.
 */
const Logo: React.FC<{ size?: 'sm' | 'md' | 'lg'; tagline?: string; iconClass?: string }> = ({
  size = 'md',
  tagline,
  iconClass,
}) => {
  const px = size === 'sm' ? 36 : size === 'lg' ? 52 : 40;
  const titleSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  return (
    <div className="flex items-center gap-3">
      <LogoMark size={px} className={iconClass} />
      <div className="leading-tight">
        <div className={`font-display font-extrabold tracking-tight ${titleSize}`}>
          <span className="text-brand-fresh">Kisan</span>
          <span>Nexus</span>
        </div>
        {tagline && <div className="text-[10px] font-medium opacity-70">{tagline}</div>}
      </div>
    </div>
  );
};

export default Logo;