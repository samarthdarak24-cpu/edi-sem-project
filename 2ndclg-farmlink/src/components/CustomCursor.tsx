import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useApp } from '../context/AppContext';

export const CustomCursor: React.FC = () => {
  const { cursorLabel } = useApp();
  const [mousePosition, setMousePosition] = useState({ x: -100, y: -100 });
  const [isVisible, setIsVisible] = useState(false);
  const [isClicking, setIsClicking] = useState(false);

  useEffect(() => {
    // Only enable on pointer fine devices (desktop mouse)
    if (window.matchMedia('(pointer: coarse)').matches) {
      return;
    }

    const updateMousePosition = (e: MouseEvent) => {
      setMousePosition({ x: e.clientX, y: e.clientY });
      if (!isVisible) setIsVisible(true);
    };

    const handleMouseDown = () => setIsClicking(true);
    const handleMouseUp = () => setIsClicking(false);
    const handleMouseLeave = () => setIsVisible(false);
    const handleMouseEnter = () => setIsVisible(true);

    window.addEventListener('mousemove', updateMousePosition);
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);
    document.documentElement.addEventListener('mouseleave', handleMouseLeave);
    document.documentElement.addEventListener('mouseenter', handleMouseEnter);

    return () => {
      window.removeEventListener('mousemove', updateMousePosition);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      document.documentElement.removeEventListener('mouseleave', handleMouseLeave);
      document.documentElement.removeEventListener('mouseenter', handleMouseEnter);
    };
  }, [isVisible]);

  if (!isVisible) return null;

  const hasLabel = Boolean(cursorLabel);

  return (
    <div className="custom-cursor pointer-events-none fixed inset-0 z-50 overflow-hidden hidden md:block">
      {/* Outer subtle follower */}
      <motion.div
        className="fixed top-0 left-0 flex items-center justify-center rounded-full pointer-events-none transition-transform"
        animate={{
          x: mousePosition.x - (hasLabel ? 36 : isClicking ? 12 : 16),
          y: mousePosition.y - (hasLabel ? 36 : isClicking ? 12 : 16),
          width: hasLabel ? 72 : isClicking ? 24 : 32,
          height: hasLabel ? 72 : isClicking ? 24 : 32,
          backgroundColor: hasLabel ? '#173D2B' : 'rgba(23, 61, 43, 0.08)',
          borderColor: hasLabel ? '#416B42' : 'rgba(23, 61, 43, 0.3)',
        }}
        transition={{
          type: 'spring',
          damping: 28,
          stiffness: 300,
          mass: 0.5,
        }}
        style={{
          borderWidth: 1,
        }}
      >
        {hasLabel && (
          <motion.span
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="text-[10px] font-bold tracking-widest text-white uppercase select-none"
          >
            {cursorLabel}
          </motion.span>
        )}
      </motion.div>

      {/* Center sharp dot */}
      {!hasLabel && (
        <motion.div
          className="fixed top-0 left-0 w-2 h-2 rounded-full bg-brand-deep pointer-events-none"
          animate={{
            x: mousePosition.x - 4,
            y: mousePosition.y - 4,
            scale: isClicking ? 1.5 : 1,
          }}
          transition={{
            type: 'spring',
            damping: 35,
            stiffness: 600,
          }}
        />
      )}
    </div>
  );
};
