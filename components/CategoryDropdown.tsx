import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ChevronDown, Check, Tag } from 'lucide-react';

interface CategoryDropdownProps {
  categories: string[];
  selected: string;
  onSelect: (category: string) => void;
  label?: string;
}

const CategoryDropdown: React.FC<CategoryDropdownProps> = ({
  categories,
  selected,
  onSelect,
  label = 'Category',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (categories.length <= 1) return null;

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
              navigator.vibrate(8);
            } catch {
              // Ignore haptic restrictions
            }
          }
          setOpen((prev) => !prev);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`min-h-[44px] px-4 py-2 rounded-full bg-brand-background dark:bg-[#1A1A1A] border text-xs sm:text-sm font-bold inline-flex items-center gap-2.5 shadow-sm transition-all active:scale-95 cursor-pointer ${
          open || selected !== 'All'
            ? 'border-brand-interactive text-brand-primary dark:text-white'
            : 'border-brand-interactive/20 text-[#1A1A1A] dark:text-white hover:border-brand-interactive/50'
        }`}
      >
        <span className="w-6 h-6 rounded-full bg-brand-interactive/10 text-brand-interactive flex items-center justify-center shrink-0">
          <Tag className="w-3.5 h-3.5" />
        </span>
        <span className="flex flex-col items-start leading-tight text-left">
          <span className="text-[10px] font-bold text-[#6C757D] dark:text-[#A09BAE]">
            {label}
          </span>
          <span className="truncate max-w-[150px] sm:max-w-[190px]">{selected}</span>
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          className="text-[#6C757D] dark:text-[#A09BAE] shrink-0"
        >
          <ChevronDown className="w-4 h-4" />
        </motion.span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            aria-label={label}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="absolute left-0 mt-2 w-60 max-h-72 overflow-y-auto z-40 rounded-2xl bg-white dark:bg-[#181620] border border-[#E5DCF2] dark:border-white/10 shadow-[0_18px_40px_-10px_rgba(25,12,42,0.28)] p-1.5 space-y-0.5"
          >
            {categories.map((cat) => {
              const isSelected = selected.toLowerCase() === cat.toLowerCase();
              return (
                <li key={cat} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                        try {
                          navigator.vibrate(8);
                        } catch {
                          // Ignore haptic restrictions
                        }
                      }
                      onSelect(cat);
                      setOpen(false);
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-brand-interactive text-white'
                        : 'text-[#191521] dark:text-[#EAE6F3] hover:bg-brand-interactive/10'
                    }`}
                  >
                    <span className="truncate">{cat}</span>
                    {isSelected && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
};

export default CategoryDropdown;
