import React, { useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, CheckCircle2, ShieldCheck, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { GlassButton } from '../ui/GlassButton';

const platformSignals = [
  { icon: CheckCircle2, label: 'Verified Farms' },
  { icon: CheckCircle2, label: 'Live Pricing' },
  { icon: ShieldCheck, label: 'Secure Payments' },
  { icon: Truck, label: 'Reliable Logistics' },
] as const;

const trustMarks = ['MARKET DATA', 'QUALITY LABS', 'ESCROW PAYMENTS'] as const;

export const Hero: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement>(null);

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

  return (
    <section className="relative pt-28 sm:pt-32 lg:pt-36 pb-10 overflow-hidden min-h-screen flex items-center">
      {/* Background Video */}
      <div className="absolute inset-0 w-full h-full overflow-hidden z-0">
        <video
          ref={videoRef}
          autoPlay
          loop
          muted
          playsInline
          className="w-full h-full object-cover"
        >
          <source src="/hero-video-new.mp4" type="video/mp4" />
        </video>
        {/* Darker overlay for better text readability */}
        <div className="absolute inset-0 bg-gradient-to-br from-black/40 via-black/30 to-black/40" />
        <div className="absolute inset-y-0 left-0 w-full lg:w-[68%] bg-gradient-to-r from-[#07140E]/80 via-[#07140E]/45 to-transparent" />
      </div>

      {/* Content */}
      <div className="relative z-10 w-full max-w-none px-5 sm:px-8 lg:px-16">
        <div className="grid items-center justify-items-start gap-12 lg:grid-cols-1 lg:gap-14">
          {/* Left Aligned Content */}
          <div className="w-full max-w-3xl text-left">
            <motion.h1
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="mt-0 font-display font-extrabold tracking-tight text-white leading-[1.02] text-[2.75rem] sm:text-[3.75rem] lg:text-[4.5rem] drop-shadow-2xl"
            >
              Connecting Farms
              <br />
              to{' '}
              <span className="text-[#D4F05A] relative inline-block">
                Better Markets.
                <motion.span 
                  className="absolute -bottom-1 left-0 w-full h-1.5 bg-[#D4F05A]/50 rounded-full"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.8, delay: 0.5 }}
                />
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.25 }}
              className="mt-6 text-base sm:text-lg text-white/90 max-w-2xl leading-relaxed drop-shadow-lg"
            >
              An AI-powered agricultural marketplace connecting farmers, FPOs and buyers with smarter pricing, demand intelligence and transparent supply chains.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.4 }}
              className="mt-8 flex flex-wrap items-center gap-3"
            >
              <GlassButton variant="primary" size="lg" href="/marketplace" arrow>
                Explore Marketplace
              </GlassButton>
              <Link
                to="/register?role=farmer"
                className="inline-flex items-center gap-2 px-6 sm:px-7 py-3.5 rounded-full bg-[#D4F05A] text-[#10271D] font-bold text-sm sm:text-[15px] shadow-xl shadow-black/20 hover:bg-[#c2e240] hover:scale-[1.02] hover:-translate-y-0.5 active:scale-[0.98] transition-all duration-250"
              >
                Join as Farmer
              </Link>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
              className="mt-6"
            >
              <Link to="/how-it-works" className="inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-[#D4F05A] transition-colors drop-shadow-lg">
                See How KisanNexus Works
                <ArrowUpRight className="w-4 h-4" />
              </Link>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.7 }}
              className="mt-8 flex max-w-2xl flex-wrap gap-x-5 gap-y-3"
            >
              {platformSignals.map(({ icon: Icon, label }) => (
                <div key={label} className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 drop-shadow-lg">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[#D4F05A]" />
                  <span>{label}</span>
                </div>
              ))}
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.85 }}
              className="mt-7 max-w-2xl border-t border-white/20 pt-4"
            >
              <p className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-white/50">One trusted layer from market to doorstep</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
                {trustMarks.map((mark) => (
                  <span key={mark} className="text-[10px] font-display font-extrabold tracking-[0.12em] text-white/75">{mark}</span>
                ))}
              </div>
            </motion.div>
          </div>

        </div>

      </div>
    </section>
  );
};
