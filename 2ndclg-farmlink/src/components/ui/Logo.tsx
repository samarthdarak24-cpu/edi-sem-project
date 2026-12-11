import React from 'react';

export const Logo: React.FC<{ className?: string; size?: number; light?: boolean }> = ({
  className = '',
  size = 32,
  light = false,
}) => {
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <span
        className="relative grid place-items-center rounded-xl"
        style={{
          width: size,
          height: size,
          background: light ? 'rgba(255,255,255,0.12)' : '#25382D',
          boxShadow: '0 6px 18px rgba(37,56,45,0.25)',
        }}
      >
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none">
          {/* Hexagon shape representing nexus/connection */}
          <path
            d="M12 2L20 7v10l-8 5-8-5V7l8-5z"
            fill="#9CCB45"
            opacity="0.9"
          />
          {/* Inner leaf/plant symbol */}
          <path
            d="M12 6C10 8.5 9 10.5 9 13a3 3 0 106 0c0-2.5-1-4.5-3-7z"
            fill="#25382D"
          />
          {/* Connection nodes */}
          <circle cx="12" cy="7" r="1.2" fill="#D4F05A" />
          <circle cx="9" cy="12" r="1.2" fill="#D4F05A" />
          <circle cx="15" cy="12" r="1.2" fill="#D4F05A" />
          <circle cx="12" cy="17" r="1.2" fill="#D4F05A" />
          {/* Connection lines */}
          <path d="M12 7v10M9 12h6" stroke="#D4F05A" strokeWidth="0.8" opacity="0.6" />
        </svg>
      </span>
      <span className={`font-display font-extrabold tracking-tight text-[1.15rem] ${light ? 'text-white' : 'text-brand-deep'}`}>
        KISANNEXUS
      </span>
    </div>
  );
};
