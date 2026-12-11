import React, { useEffect, useState } from 'react';

/**
 * First-paint loader. Kept dependency-free on purpose: importing framer-motion
 * here pulled ~70 KB gzip into the critical path for every visitor (U-08).
 * The same fade-in / slide-out is done with inline CSS transitions instead.
 */
export const InitialLoader: React.FC<{ onComplete?: () => void }> = ({ onComplete }) => {
  const [progress, setProgress] = useState(0);
  const [entered, setEntered] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(timer);
          // Let the CSS exit transition (600ms) finish before the host unmounts us.
          setLeaving(true);
          setTimeout(() => onComplete?.(), 600);
          return 100;
        }
        return prev + 15;
      });
    }, 100);

    return () => clearInterval(timer);
  }, [onComplete]);

  const easing = 'cubic-bezier(0.16, 1, 0.3, 1)';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background"
      style={{
        opacity: leaving ? 0 : entered ? 1 : 0,
        transform: leaving ? 'translateY(-20px)' : 'translateY(0)',
        transition: `opacity 600ms ${easing}, transform 600ms ${easing}`,
      }}
    >
      <div className="w-full max-w-xs flex flex-col items-center px-6 text-center">
        <p
          className="text-xs uppercase tracking-widest text-foreground-secondary mb-4"
          style={{
            opacity: entered && !leaving ? 1 : 0,
            transition: `opacity 300ms ease ${entered ? '150ms' : '0ms'}`,
          }}
        >
          Connecting farms to better markets
        </p>

        <div
          className="w-full h-1 bg-border rounded-full overflow-hidden"
          role="progressbar"
          aria-label="Loading progress"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full bg-brand-deep rounded-full transition-all duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>

        <span className="text-[10px] font-mono text-foreground-muted mt-3">
          {progress}%
        </span>
      </div>
    </div>
  );
};
