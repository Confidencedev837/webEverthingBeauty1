import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Calendar } from 'lucide-react';
import { Service } from '../types';

interface StickyBookFABProps {
  services?: Service[];
  onSelectService?: (service: Service) => void;
}

const StickyBookFAB: React.FC<StickyBookFABProps> = () => {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();

  const handleClick = () => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(10);
      } catch {
        // Ignore haptic restrictions
      }
    }
    navigate('/services?all=true&scroll=catalog');
  };

  return (
    <motion.div
      data-eb-fab="true"
      initial={prefersReducedMotion ? { opacity: 1 } : { scale: 0.9, opacity: 0, y: 16 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 360, damping: 26, delay: 0.15 }}
      className="fixed bottom-24 sm:bottom-8 right-4 sm:right-8 z-40"
    >
      <motion.button
        type="button"
        whileHover={prefersReducedMotion ? undefined : { scale: 1.04, y: -2 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
        onClick={handleClick}
        className="min-h-[48px] px-5 sm:px-6 py-3 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white font-bold text-sm sm:text-base shadow-[0_10px_28px_rgba(108,53,166,0.42)] transition-colors inline-flex items-center gap-2 border border-white/20 cursor-pointer"
      >
        <Calendar className="w-4 h-4" />
        <span>Book Now</span>
      </motion.button>
    </motion.div>
  );
};

export default StickyBookFAB;
