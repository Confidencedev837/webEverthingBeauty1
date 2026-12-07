import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';

interface LoadingStateProps {
  message?: string;
  text?: string;
}

const DEFAULT_CUES = [
  'Curating verified specialists',
  'Loading live portfolios',
  'Checking open time slots',
  'Preparing your experience',
];

const LoadingState: React.FC<LoadingStateProps> = ({ message, text }) => {
  const prefersReducedMotion = useReducedMotion();
  const explicitMessage = message || text;
  const [cueIndex, setCueIndex] = useState(0);

  useEffect(() => {
    if (explicitMessage || prefersReducedMotion) return;
    const timer = setInterval(() => {
      setCueIndex((prev) => (prev + 1) % DEFAULT_CUES.length);
    }, 1500);
    return () => clearInterval(timer);
  }, [explicitMessage, prefersReducedMotion]);

  const activeText = explicitMessage || DEFAULT_CUES[cueIndex];

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center min-h-[34vh] w-full px-4 gap-3.5 select-none"
    >
      {/* Compact Centerpiece Logo + Sweeping Halo */}
      <div className="relative flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16">
        {!prefersReducedMotion && (
          <motion.div
            animate={{ scale: [0.95, 1.15, 0.95], opacity: [0.22, 0.48, 0.22] }}
            transition={{ duration: 1.7, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 rounded-full bg-gradient-to-tr from-[#6C35A6]/35 via-[#F43F5E]/25 to-[#A78BCE]/35 blur-md"
          />
        )}

        <motion.div
          animate={prefersReducedMotion ? undefined : { rotate: 360 }}
          transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
          className="absolute inset-0.5 rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#F43F5E] to-[#A78BCE] shadow-[0_0_14px_rgba(108,53,166,0.3)]"
        >
          <div className="w-full h-full rounded-full bg-brand-background dark:bg-[#0D0D0D]" />
        </motion.div>

        {!prefersReducedMotion && (
          <motion.div
            animate={{ rotate: -360 }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-1.5 rounded-full border border-transparent border-t-brand-interactive/70 border-r-[#F43F5E]/50"
          />
        )}

        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  scale: [1, 1.05, 0.97, 1],
                }
          }
          transition={{
            duration: 0.85,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          className="relative z-10 w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden shadow-md border border-white dark:border-[#1A1A1A] bg-brand-background"
        >
          <img
            src="/logo.jpg"
            alt="Everything Beauty"
            className="w-full h-full object-cover"
          />
        </motion.div>
      </div>

      {/* Compact Crossover Orbs */}
      <div className="relative w-12 h-3.5 flex items-center justify-center" aria-hidden="true">
        {prefersReducedMotion ? (
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-brand-interactive" />
            <span className="w-2 h-2 rounded-full bg-[#F43F5E]" />
          </div>
        ) : (
          <>
            <motion.span
              animate={{
                x: [-9, 9, -9],
                scale: [1, 1.2, 0.8, 1],
                zIndex: [2, 1, 2],
              }}
              transition={{
                duration: 0.85,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="absolute w-2 h-2 rounded-full bg-[#6C35A6] shadow-[0_0_8px_rgba(108,53,166,0.7)]"
            />
            <motion.span
              animate={{
                x: [9, -9, 9],
                scale: [1, 0.8, 1.2, 1],
                zIndex: [1, 2, 1],
              }}
              transition={{
                duration: 0.85,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="absolute w-2 h-2 rounded-full bg-[#F43F5E] shadow-[0_0_8px_rgba(244,63,94,0.65)] mix-blend-normal dark:mix-blend-screen"
            />
          </>
        )}
      </div>

      {/* Compact Status Copy + Slim Shimmer Rail */}
      <div className="flex flex-col items-center gap-2 w-full max-w-[240px]">
        <div className="h-5 relative w-full flex items-center justify-center overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.p
              key={activeText}
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="text-xs font-sans font-semibold text-[#4A4A5A] dark:text-[#C8B3E6] text-center truncate px-2"
            >
              {activeText}
            </motion.p>
          </AnimatePresence>
        </div>

        <div className="w-24 h-[3px] rounded-full bg-brand-surface dark:bg-[#1E1E1E] overflow-hidden relative">
          {!prefersReducedMotion && (
            <motion.div
              animate={{ x: ['-100%', '160%'] }}
              transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-brand-interactive via-[#F43F5E] to-brand-accent"
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default LoadingState;
