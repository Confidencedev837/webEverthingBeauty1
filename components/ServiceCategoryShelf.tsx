import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { CanonicalServiceCategory } from '../constants';

export interface ServiceCategoryVisual {
  id: CanonicalServiceCategory;
  /** Full card title used in spacious creator layouts */
  shortTitle: string;
  /** Compact title for 5-column horizontal browse shelf */
  shelfTitle: string;
  /** Full subtitle for creator cards */
  subtitle: string;
  /** Concise 2-3 word hint for compact browse shelf */
  shelfHint: string;
  image: string;
  /** Framing classes for the 2-column creator grid */
  imageClass: string;
  /** Framing classes tuned for the compact horizontal/5-column browse shelf */
  shelfImageClass: string;
  lightBg: string;
  darkBg: string;
  lightText: string;
  darkText: string;
  ringAccent: string;
  wide?: boolean;
}

/**
 * Single source of truth for the 5 studio-cutout category cards shared across
 * the Beauty Agent Service Creator and the Services browse page.
 */
export const SERVICE_CATEGORY_VISUALS: readonly ServiceCategoryVisual[] = [
  {
    id: 'Hair Styling & Braids',
    shortTitle: 'Hair & Braids',
    shelfTitle: 'Hair & Braids',
    subtitle: 'Braids, cornrows, twists & locs',
    shelfHint: 'Braids & locs',
    image: '/images/categories/hair-braids.webp',
    imageClass: 'h-[86%] sm:h-[90%] right-0.5',
    shelfImageClass: 'h-[82%] lg:h-[84%] right-0.5',
    lightBg: 'bg-[#FDF4D7]',
    darkBg: 'dark:bg-[#2A2315]',
    lightText: 'text-[#735300]',
    darkText: 'dark:text-[#F6D57A]',
    ringAccent: 'ring-[#C99A18]/65 dark:ring-[#F6D57A]/60',
  },
  {
    id: 'Nails & Pedicure',
    shortTitle: 'Nail Bar',
    shelfTitle: 'Nail Bar',
    subtitle: 'Acrylics, gel polish & pedicure',
    shelfHint: 'Acrylics & gel',
    image: '/images/categories/nails-pedicure.webp',
    imageClass: 'h-[84%] sm:h-[88%] right-0',
    shelfImageClass: 'h-[80%] lg:h-[84%] right-0',
    lightBg: 'bg-[#E6F4EF]',
    darkBg: 'dark:bg-[#142722]',
    lightText: 'text-[#1D5746]',
    darkText: 'dark:text-[#86E0C2]',
    ringAccent: 'ring-[#2D8A6E]/60 dark:ring-[#86E0C2]/55',
  },
  {
    id: 'Makeup',
    shortTitle: 'Makeup',
    shelfTitle: 'Makeup',
    subtitle: 'Soft glam, bridal & gele tying',
    shelfHint: 'Glam & bridal',
    image: '/images/categories/makeup.webp',
    imageClass: 'h-[112%] sm:h-[118%] -right-4 sm:-right-2 -bottom-1.5 sm:-bottom-2 max-w-[76%] sm:max-w-[70%]',
    shelfImageClass: 'h-[104%] lg:h-[108%] -right-3 -bottom-1.5 max-w-[64%]',
    lightBg: 'bg-[#FDE6F0]',
    darkBg: 'dark:bg-[#2B1722]',
    lightText: 'text-[#862657]',
    darkText: 'dark:text-[#F6A5CA]',
    ringAccent: 'ring-[#C94A86]/60 dark:ring-[#F6A5CA]/55',
  },
  {
    id: 'Barbing & Haircuts',
    shortTitle: 'Barbing',
    shelfTitle: 'Barbing',
    subtitle: 'Haircuts, beard trim & kids cut',
    shelfHint: 'Fades & trims',
    image: '/images/categories/barbing-haircuts.webp',
    imageClass: 'h-[88%] sm:h-[92%] right-0',
    shelfImageClass: 'h-[84%] lg:h-[88%] right-0',
    lightBg: 'bg-[#EFE8E2]',
    darkBg: 'dark:bg-[#251E1A]',
    lightText: 'text-[#5C4130]',
    darkText: 'dark:text-[#DFC1AE]',
    ringAccent: 'ring-[#9B7257]/60 dark:ring-[#DFC1AE]/55',
  },
  {
    id: 'Wig Installation & Styling',
    shortTitle: 'Wig Installation & Styling',
    shelfTitle: 'Wig Styling',
    subtitle: 'Frontal, closure, wig washing & straightening',
    shelfHint: 'Lace & installs',
    image: '/images/categories/wig-styling.webp',
    imageClass: 'h-[112%] sm:h-[118%] right-2 sm:right-5 -bottom-2.5 sm:-bottom-3',
    shelfImageClass: 'h-[104%] lg:h-[108%] -right-1 -bottom-2 max-w-[62%]',
    lightBg: 'bg-[#EFE8FA]',
    darkBg: 'dark:bg-[#21182E]',
    lightText: 'text-[#4D2380]',
    darkText: 'dark:text-[#CFA8FA]',
    ringAccent: 'ring-[#6C35A6]/65 dark:ring-[#CFA8FA]/60',
    wide: true,
  },
];

export interface ServiceCategoryShelfProps {
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  categoryCounts?: Partial<Record<CanonicalServiceCategory, number>>;
  headerLabel?: string;
}

const ServiceCategoryShelf: React.FC<ServiceCategoryShelfProps> = ({
  selectedCategory,
  onSelectCategory,
  categoryCounts,
  headerLabel = 'Browse by category',
}) => {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const hasActiveFilter = selectedCategory !== 'All';
  const trackRef = useRef<HTMLDivElement>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);

  const updateScrollIndicator = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const overflowing = maxScroll > 8;
    setHasOverflow(overflowing);
    if (!overflowing) {
      setActiveSlideIndex(0);
      return;
    }
    const progress = Math.min(1, Math.max(0, el.scrollLeft / maxScroll));
    const idx = Math.round(progress * (SERVICE_CATEGORY_VISUALS.length - 1));
    setActiveSlideIndex(idx);
  }, []);

  useEffect(() => {
    updateScrollIndicator();
    const el = trackRef.current;
    if (!el) return;

    const handleResize = () => updateScrollIndicator();
    window.addEventListener('resize', handleResize, { passive: true });
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateScrollIndicator);
      resizeObserver.observe(el);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
    };
  }, [updateScrollIndicator]);

  const scrollToCardIndex = (index: number) => {
    const el = trackRef.current;
    if (!el) return;
    const cardEl = el.children[index] as HTMLElement | undefined;
    if (!cardEl) return;
    el.scrollTo({
      left: Math.max(0, cardEl.offsetLeft - 12),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  return (
    <div className="mt-4 sm:mt-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <p className="text-xs sm:text-[13px] font-semibold text-[#5E586B] dark:text-[#A09BAE]">
          {headerLabel}
        </p>
        <AnimatePresence>
          {hasActiveFilter && (
            <motion.button
              type="button"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9, x: 8 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.9, x: 8 }}
              transition={{ type: 'spring', stiffness: 460, damping: 28 }}
              onClick={() => onSelectCategory('All')}
              className="min-h-[36px] px-4 py-1.5 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-[13px] font-bold shadow-sm shadow-brand-interactive/25 active:scale-95 transition-all inline-flex items-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D0D0D]"
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Show All Services</span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <LayoutGroup id="services-browse-category-shelf">
        <div
          ref={trackRef}
          onScroll={updateScrollIndicator}
          style={{ scrollPaddingInline: '12px' }}
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-3 px-3 sm:-mx-4 sm:px-4 pb-1 lg:mx-0 lg:px-0 lg:pb-0 lg:grid lg:grid-cols-5 lg:gap-3.5 lg:overflow-visible"
        >
          {SERVICE_CATEGORY_VISUALS.map((card) => {
            const isSelected = selectedCategory === card.id;
            const count = categoryCounts?.[card.id];
            const subLabel =
              typeof count === 'number' && count > 0
                ? `${count} ${count === 1 ? 'service' : 'services'}`
                : card.shelfHint;

            return (
              <motion.button
                key={card.id}
                type="button"
                aria-pressed={isSelected}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.965 }}
                transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                onClick={() => onSelectCategory(isSelected ? 'All' : card.id)}
                className={`group relative text-left overflow-hidden rounded-[1.4rem] sm:rounded-[1.5rem] cursor-pointer snap-start shrink-0 w-[43vw] min-w-[154px] max-w-[192px] lg:w-auto lg:min-w-0 lg:max-w-none h-[108px] sm:h-[116px] lg:h-[122px] transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D0D0D] ${card.lightBg} ${card.darkBg} ${hasActiveFilter && !isSelected ? 'opacity-75 hover:opacity-100' : 'opacity-100'
                  }`}
              >
                {/* Shared-element spring selection ring */}
                {isSelected && (
                  <motion.div
                    layoutId="services-page-cat-ring"
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 420, damping: 30 }
                    }
                    className={`absolute inset-0 rounded-[1.4rem] sm:rounded-[1.5rem] ring-2 ring-inset ${card.ringAccent} pointer-events-none z-20`}
                  />
                )}

                {/* Left Text Stack */}
                <div className="relative z-10 p-3 sm:p-3.5 max-w-[64%] flex flex-col justify-between h-full">
                  <div>
                    <span
                      className={`block text-[14px] sm:text-[15px] font-bold tracking-tight leading-snug ${card.lightText} ${card.darkText}`}
                    >
                      {card.shelfTitle}
                    </span>
                    <span
                      className={`block text-[11px] sm:text-[11.5px] font-medium leading-snug mt-0.5 opacity-80 tabular-nums ${card.lightText} ${card.darkText}`}
                    >
                      {subLabel}
                    </span>
                  </div>

                  <AnimatePresence>
                    {isSelected && (
                      <motion.span
                        initial={prefersReducedMotion ? false : { scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={prefersReducedMotion ? undefined : { scale: 0.5, opacity: 0 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-interactive dark:text-white"
                      >
                        <span className="w-4 h-4 rounded-full bg-brand-interactive text-white inline-flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                        <span>Active</span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>

                {/* Bottom-Right Studio Cutout Image */}
                <motion.img
                  src={card.image}
                  alt={card.shelfTitle}
                  loading="eager"
                  decoding="async"
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : {
                        scale: isSelected ? 1.06 : 1,
                        y: isSelected ? -2 : 0,
                      }
                  }
                  transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                  className={`absolute w-auto object-contain object-bottom pointer-events-none select-none transition-transform duration-300 group-hover:scale-[1.04] ${card.shelfImageClass.includes('bottom-') ? '' : 'bottom-0'
                    } ${card.shelfImageClass.includes('max-w-') ? '' : 'max-w-[56%]'} ${card.shelfImageClass}`}
                />
              </motion.button>
            );
          })}
        </div>
      </LayoutGroup>

      {/* Mobile/Tablet Swipe Dash Indicator — signals horizontal scroll and jumps on tap */}
      {hasOverflow && (
        <div
          role="tablist"
          aria-label="Category shelf position"
          className="flex lg:hidden items-center justify-center gap-1.5 mt-2.5"
        >
          {SERVICE_CATEGORY_VISUALS.map((card, idx) => {
            const isActive = idx === activeSlideIndex;
            return (
              <button
                key={card.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Scroll to ${card.shelfTitle}`}
                onClick={() => scrollToCardIndex(idx)}
                className="py-1.5 px-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-full"
              >
                <span
                  className={`block h-[4px] rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${isActive
                      ? 'w-6 bg-brand-interactive dark:bg-brand-accent'
                      : 'w-2 bg-[#CFC2E2] dark:bg-white/20'
                    }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ServiceCategoryShelf;
