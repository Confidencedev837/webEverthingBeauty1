import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowUp } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { smoothScrollTo } from './SmoothScroll';

const ScrollToTopButton: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);
  const [hasBottomRightFab, setHasBottomRightFab] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    let ticking = false;

    const syncFabPresence = () => {
      setHasBottomRightFab(Boolean(document.querySelector('[data-eb-fab="true"]')));
    };

    const checkScroll = (y: number) => {
      setIsVisible(y > 380);
      syncFabPresence();
    };

    syncFabPresence();
    const rafId = window.requestAnimationFrame(syncFabPresence);

    const handleWindowScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          checkScroll(window.scrollY);
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleWindowScroll, { passive: true });

    const lenis = (window as any).lenis;
    const unsubscribeLenis = typeof lenis?.on === 'function'
      ? lenis.on('scroll', ({ scroll }: { scroll: number }) => {
          checkScroll(scroll);
        })
      : undefined;

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleWindowScroll);
      if (typeof unsubscribeLenis === 'function') {
        unsubscribeLenis();
      }
    };
  }, [pathname]);

  const scrollToTop = () => {
    smoothScrollTo(0, { duration: 1.15 });
  };

  const positionClass = hasBottomRightFab
    ? 'bottom-[156px] right-4 sm:bottom-[100px] sm:right-8'
    : 'bottom-24 right-4 sm:bottom-8 sm:right-8';

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.button
          initial={{ opacity: 0, scale: 0.7, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.7, y: 15 }}
          whileHover={{ scale: 1.08, y: -2 }}
          whileTap={{ scale: 0.92 }}
          transition={{ type: 'spring', stiffness: 420, damping: 26 }}
          onClick={scrollToTop}
          aria-label="Scroll to top"
          className={`fixed ${positionClass} z-40 w-11 h-11 sm:w-12 sm:h-12 aspect-square rounded-full bg-white/95 dark:bg-[#16151D]/95 backdrop-blur-2xl border border-black/[0.08] dark:border-white/[0.14] shadow-[0_8px_24px_rgba(25,18,38,0.16)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.55)] hover:border-brand-interactive/50 text-brand-interactive dark:text-brand-accent transition-[bottom,box-shadow,border-color] duration-200 flex items-center justify-center cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive`}
        >
          <ArrowUp className="w-5 h-5 group-hover:-translate-y-0.5 transition-transform duration-200 ease-out" />
          <span className="sr-only">Back to top</span>
        </motion.button>
      )}
    </AnimatePresence>
  );
};

export default ScrollToTopButton;
