import React, { useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';

export interface ConfirmActionModalProps {
  isOpen: boolean;
  /** Question shown as the modal heading, e.g. "Are you sure you want to cancel this booking?" */
  question: string;
  /** Optional calm 1-2 sentence explanation below the question. */
  description?: string;
  /** Label on the right-hand confirmation button (defaults to "Yes"). */
  confirmLabel?: string;
  /** Label on the left-hand safe button (defaults to "Go Back"). */
  cancelLabel?: string;
  /** Visual semantic color of the right confirmation button. */
  tone?: 'danger' | 'brand';
  isLoading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  isOpen,
  question,
  description,
  confirmLabel = 'Yes',
  cancelLabel = 'Go Back',
  tone = 'danger',
  isLoading = false,
  onConfirm,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isLoading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLoading, onClose]);

  const confirmButtonStyles =
    tone === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-[0_8px_20px_-4px_rgba(225,29,72,0.45)] focus-visible:ring-rose-500'
      : 'bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white shadow-[0_8px_20px_-4px_rgba(108,53,166,0.45)] focus-visible:ring-brand-interactive';

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-action-title"
          aria-describedby={description ? 'confirm-action-desc' : undefined}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              if (!isLoading) onClose();
            }}
            className="absolute inset-0 bg-black/55 backdrop-blur-sm"
          />

          {/* Rounded Modal Card */}
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.93, y: 14 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.95, y: 10 }
            }
            transition={{ type: 'spring', stiffness: 440, damping: 32, mass: 0.78 }}
            className="relative z-10 w-full max-w-md rounded-3xl bg-white dark:bg-[#171421] border border-[#E6DCF2] dark:border-[#2E2740] p-6 sm:p-7 shadow-[0_24px_60px_-12px_rgba(25,12,42,0.35)] dark:shadow-[0_24px_64px_-12px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`w-11 h-11 rounded-2xl shrink-0 flex items-center justify-center ${
                  tone === 'danger'
                    ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                    : 'bg-brand-interactive/12 text-brand-interactive dark:text-brand-accent'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>

              <div className="min-w-0 flex-1">
                <h2
                  id="confirm-action-title"
                  className="text-base sm:text-lg font-bold leading-snug text-[#191521] dark:text-white"
                >
                  {question}
                </h2>
                {description && (
                  <p
                    id="confirm-action-desc"
                    className="text-sm text-[#5E586B] dark:text-[#A8A3B5] mt-1.5 leading-relaxed"
                  >
                    {description}
                  </p>
                )}
              </div>
            </div>

            {/* Required Layout: Go Back on the left, colored rounded Yes button on the right */}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isLoading}
                onClick={onClose}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#F2ECF9] dark:bg-white/[0.08] hover:bg-[#E7DDF4] dark:hover:bg-white/[0.13] text-sm font-semibold text-[#191521] dark:text-white transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
              >
                {cancelLabel}
              </button>

              <button
                type="button"
                disabled={isLoading}
                onClick={onConfirm}
                className={`min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${confirmButtonStyles}`}
              >
                {isLoading ? 'Please wait...' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ConfirmActionModal;
