import React, { useRef, useState, useEffect } from 'react';
import { motion, useMotionValue, useTransform, useSpring } from 'framer-motion';
import { ArrowUpRight, ArrowDown, Sprout, Users, ShoppingBag, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp, UserRole } from '../context/AppContext';

export const Hero: React.FC = () => {
  const { setCursorLabel, role, setRole } = useApp();
  const videoRef = useRef<HTMLVideoElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  
  // Mouse parallax
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  
  const imageX = useSpring(useTransform(mouseX, [-1, 1], [-4, 4]), { stiffness: 50, damping: 20 });
  const imageY = useSpring(useTransform(mouseY, [-1, 1], [-3, 3]), { stiffness: 50, damping: 20 });
  const badgeX = useSpring(useTransform(mouseX, [-1, 1], [-3, 3]), { stiffness: 50, damping: 20 });
  const badgeY = useSpring(useTransform(mouseY, [-1, 1], [-3, 3]), { stiffness: 50, damping: 20 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!heroRef.current || window.innerWidth < 1024) return;
      
      const rect = heroRef.current.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      
      const x = (e.clientX - centerX) / (rect.width / 2);
      const y = (e.clientY - centerY) / (rect.height / 2);
      
      mouseX.set(x);
      mouseY.set(y);
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [mouseX, mouseY]);

  // Control video duration to play only 18 seconds
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleTimeUpdate = () => {
      if (video.currentTime >= 18) {
        video.currentTime = 0;
        video.play();
      }
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    return () => video.removeEventListener('timeupdate', handleTimeUpdate);
  }, []);

  const scrollToNext = () => {
    const nextSection = document.getElementById('stats-section') || document.getElementById('marketplace-preview');
    if (nextSection) {
      nextSection.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.scrollBy({ top: window.innerHeight * 0.85, behavior: 'smooth' });
    }
  };

  return (
    <section className="relative w-full">
      {/* Main Full-Screen Hero Frame */}
      <div 
        ref={heroRef}
        className="relative w-full min-h-screen flex flex-col justify-between bg-slate-900"
        onMouseEnter={() => setCursorLabel('EXPLORE')}
        onMouseLeave={() => setCursorLabel('')}
      >
        {/* Background Video with Parallax and Cinematic Zoom */}
        <motion.div 
          className="absolute inset-0 w-full h-full overflow-hidden bg-slate-900 z-0"
          initial={{ scale: 1.06, opacity: 0.85 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 1.8, ease: [0.16, 1, 0.3, 1] }}
          style={{ x: imageX, y: imageY }}
        >
          <motion.video
            ref={videoRef}
            autoPlay
            loop
            muted
            playsInline
            className="w-full h-full object-cover object-center"
            animate={{ scale: [1, 1.025, 1] }}
            transition={{ duration: 25, repeat: Infinity, ease: "easeInOut" }}
            poster="https://images.unsplash.com/photo-1500937386664-56d1dfef3854?auto=format&fit=crop&w=2000&q=85"
          >
            <source src="/hero-video-new.mp4" type="video/mp4" />
            Your browser does not support the video tag.
          </motion.video>

          {/* Cinematic Gradient Overlays */}
          <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/30 to-black/20 pointer-events-none" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/42 to-black/35 pointer-events-none" />
        </motion.div>

        {/* Spacer for navbar */}
        <div className="h-20"></div>

        {/* ============================================================ */}
        {/* 2. HERO CENTER CONTENT - Enhanced Animations */}
        {/* ============================================================ */}
        <div className="relative z-10 w-full px-5 sm:px-10 lg:px-14 py-8 sm:py-12 my-auto max-w-4xl">
          <div className="space-y-6 sm:space-y-8">
            {/* Badge with animated dot */}
            <motion.div 
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/25"
              initial={{ opacity: 0, y: 15, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.4, ease: [0.16, 1, 0.3, 1] }}
            >
              <motion.span 
                className="w-2 h-2 rounded-full bg-[#D4F05A]"
                animate={{ opacity: [0.6, 1, 0.6] }}
                transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
              />
              <span className="text-[11px] sm:text-xs font-semibold tracking-widest uppercase text-white/90">
                FOR FARMERS, FPOs & BUYERS
              </span>
            </motion.div>

            {/* Main Heading - Line by Line */}
            <div className="text-4xl sm:text-6xl md:text-7xl lg:text-[5rem] font-bold text-white tracking-tight leading-[1.05] sm:leading-[1.02] drop-shadow-md">
              <motion.div
                initial={{ opacity: 0, y: 50 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
              >
                Connecting Farms
              </motion.div>
              <motion.div
                initial={{ opacity: 0, y: 50 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, delay: 0.65, ease: [0.16, 1, 0.3, 1] }}
              >
                to{' '}
                <motion.span 
                  className="font-serif italic font-normal tracking-tight text-[#D4F05A] inline-block"
                  initial={{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
                  animate={{ opacity: 1, clipPath: 'inset(0 0% 0 0)' }}
                  transition={{ duration: 0.8, delay: 0.85, ease: [0.16, 1, 0.3, 1] }}
                >
                  Better Markets.
                </motion.span>
              </motion.div>
            </div>

            {/* Description Subtitle */}
            <motion.p 
              className="text-white/85 text-sm sm:text-base md:text-lg max-w-xl font-normal leading-relaxed drop-shadow-sm"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 1.05, ease: [0.16, 1, 0.3, 1] }}
            >
              Find buyers, check market prices, and sell your produce with confidence.
            </motion.p>

            {/* Call to Action Buttons */}
            <div className="flex flex-wrap items-center gap-3.5 sm:gap-4 pt-2">
              {/* Primary Lime CTA */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 1.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <Link
                  to="/register"
                  className="group inline-flex items-center gap-2 px-6 sm:px-7 py-3.5 rounded-full bg-[#D4F05A] text-[#10271D] font-bold text-sm sm:text-[15px] shadow-xl shadow-black/20 hover:bg-[#c2e240] hover:scale-[1.02] hover:-translate-y-0.5 active:scale-[0.98] transition-all duration-250"
                >
                  <span>Get Started</span>
                  <ArrowUpRight className="w-4 h-4 transition-transform duration-250 group-hover:translate-x-1 group-hover:-translate-y-1" />
                </Link>
              </motion.div>

              {/* Secondary Translucent Frosted Glass CTA */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 1.3, ease: [0.16, 1, 0.3, 1] }}
              >
                <Link
                  to="/marketplace"
                  className="inline-flex items-center justify-center px-6 sm:px-7 py-3.5 rounded-full bg-black/35 backdrop-blur-md border border-white/40 text-white font-medium text-sm sm:text-[15px] hover:bg-white/15 hover:border-white/60 hover:-translate-y-0.5 active:scale-[0.98] transition-all duration-250 shadow-md"
                >
                  Explore Marketplace
                </Link>
              </motion.div>
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 3. HERO BOTTOM OVERLAY (SCROLL & BADGE) */}
        {/* ============================================================ */}
        <div className="relative z-10 w-full px-5 sm:px-10 lg:px-14 pb-8 flex items-center justify-between text-white">
          {/* Scroll Down Cue with Animated Arrow */}
          <motion.button
            onClick={scrollToNext}
            className="group flex items-center gap-2 text-white/90 text-xs sm:text-sm font-semibold tracking-wider hover:text-white transition-colors cursor-pointer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 1.4 }}
          >
            <span>SCROLL</span>
            <motion.div
              animate={{ y: [0, 5, 0] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </motion.div>
          </motion.button>

          {/* Market info badge */}
          <motion.div 
            className="flex items-center gap-2.5 px-3.5 sm:px-4 py-2 rounded-full bg-black/40 backdrop-blur-xl border border-white/20 shadow-lg hover:bg-black/50 transition-colors duration-250"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 1, ease: [0.16, 1, 0.3, 1] }}
            style={{ x: badgeX, y: badgeY }}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D4F05A]" />
            <span className="text-white text-xs sm:text-[13px] font-semibold">
              Know Your Market
            </span>
          </motion.div>
        </div>

        {/* ============================================================ */}
        {/* 4. AGRICULTURAL ECOSYSTEM STRIP (KisanNexus-Specific) */}
        {/* ============================================================ */}
        <motion.div 
          className="relative z-20 w-full bg-[#F9F9F7] px-6 sm:px-10 lg:px-14 py-4 border-t border-[rgba(20,30,20,0.08)] flex flex-col sm:flex-row items-center justify-between gap-4"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.6, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* Left: Ecosystem Statement */}
          <div className="text-left shrink-0">
            <div className="text-[11px] sm:text-xs font-bold tracking-[0.05em] uppercase text-[#1a1a1a] leading-none">
              FARMERS, FPOs & BUYERS
            </div>
          </div>

          {/* Right: Four Ecosystem Stakeholders */}
          <div className="flex items-center gap-6 sm:gap-8 lg:gap-10">
            
            {/* FARMERS */}
            <motion.div 
              className="flex items-center gap-1.5 group cursor-default"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.75 }}
              whileHover={{ scale: 1.05 }}
            >
              <Sprout className="w-3.5 h-3.5 text-[#4a7856]" strokeWidth={2.5} />
              <span className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#1a1a1a]">
                FARMERS
              </span>
            </motion.div>

            {/* FPOs */}
            <motion.div 
              className="flex items-center gap-1.5 group cursor-default"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.85 }}
              whileHover={{ scale: 1.05 }}
            >
              <Users className="w-3.5 h-3.5 text-[#4a7856]" strokeWidth={2.5} />
              <span className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#1a1a1a]">
                FPOs
              </span>
            </motion.div>

            {/* BUYERS */}
            <motion.div 
              className="flex items-center gap-1.5 group cursor-default"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.95 }}
              whileHover={{ scale: 1.05 }}
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#4a7856]" strokeWidth={2.5} />
              <span className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#1a1a1a]">
                BUYERS
              </span>
            </motion.div>

            {/* MARKET PRICES */}
            <motion.div 
              className="flex items-center gap-1.5 group cursor-default"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 1.05 }}
              whileHover={{ scale: 1.05 }}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#4a7856]" strokeWidth={2.5} />
              <span className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#1a1a1a]">
                MARKET PRICES
              </span>
            </motion.div>

          </div>
        </motion.div>

      </div>
    </section>
  );
};
