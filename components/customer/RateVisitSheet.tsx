import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { X, Star, CheckCircle2, AlertCircle } from 'lucide-react';
import { Booking } from '../../types';
import { createReview } from '../../services/supabaseService';

interface RateVisitSheetProps {
  booking: Booking | null;
  customerId: string;
  onClose: () => void;
  onSubmitted: (serviceId: string, bookingId: string) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Needs real improvement',
  2: 'Below expectations',
  3: 'Good experience',
  4: 'Great session',
  5: 'Loved every detail',
};

const QUICK_HIGHLIGHTS = [
  'Arrived on time',
  'Clean & neat kit',
  'Exact look requested',
  'Gentle & patient',
  'Warm & professional',
] as const;

const triggerHaptic = (ms = 10) => {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore browser haptic blocks
    }
  }
};

const RateVisitSheet: React.FC<RateVisitSheetProps> = ({
  booking,
  customerId,
  onClose,
  onSubmitted,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [rating, setRating] = useState<number>(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (booking) {
      setRating(5);
      setSelectedTags([]);
      setComment('');
      setError('');
    }
  }, [booking?.id]);

  useEffect(() => {
    if (!booking) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [booking, submitting, onClose]);

  const toggleTag = (tag: string) => {
    triggerHaptic(8);
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking || !customerId || !booking.serviceId) return;

    const parts = [
      selectedTags.length > 0 ? selectedTags.join(' · ') : '',
      comment.trim(),
    ].filter(Boolean);
    const finalComment =
      parts.join(' — ') || `${RATING_LABELS[rating]} with ${booking.agentName}.`;

    setSubmitting(true);
    setError('');

    const ok = await createReview({
      customerId,
      serviceId: booking.serviceId,
      bookingId: booking.id,
      rating,
      comment: finalComment,
    });

    setSubmitting(false);

    if (ok) {
      triggerHaptic(18);
      onSubmitted(booking.serviceId, booking.id);
      onClose();
    } else {
      setError('We could not save your review right now. Please try again.');
    }
  };

  return (
    <AnimatePresence>
      {booking && (
        <div
          key="rate-visit-overlay"
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rate-visit-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => {
              if (!submitting) onClose();
            }}
            className="fixed inset-0 bg-black/55 backdrop-blur-sm"
          />

          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 32, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            drag={prefersReducedMotion || submitting ? false : 'y'}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.35 }}
            onDragEnd={(_, info) => {
              if (!submitting && (info.offset.y > 110 || info.velocity.y > 500)) {
                onClose();
              }
            }}
            className="relative z-10 w-full sm:max-w-md bg-white dark:bg-[#16141E] rounded-t-[2rem] sm:rounded-3xl border border-[#E5DBF2] dark:border-white/10 shadow-2xl overflow-hidden"
          >
          <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
            <span className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/20" aria-hidden="true" />
          </div>

          <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-4 border-b border-[#EFE9F7] dark:border-white/[0.08] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {booking.agentAvatar ? (
                <img
                  src={booking.agentAvatar}
                  alt={booking.agentName}
                  className="w-11 h-11 rounded-full aspect-square object-cover border border-brand-interactive/25 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-full aspect-square bg-brand-interactive/12 text-brand-interactive font-bold text-sm flex items-center justify-center shrink-0">
                  {booking.agentName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h2
                  id="rate-visit-title"
                  className="text-base sm:text-lg font-bold text-[#191521] dark:text-white leading-tight truncate"
                >
                  How was your session?
                </h2>
                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                  {booking.serviceName} with {booking.agentName}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              aria-label="Close review sheet"
              className="w-9 h-9 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#6C757D] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
            {/* Interactive Star Selector */}
            <div className="text-center space-y-2">
              <div className="flex items-center justify-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = star <= rating;
                  return (
                    <motion.button
                      key={star}
                      type="button"
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.82 }}
                      animate={
                        prefersReducedMotion || !active ? { scale: 1 } : { scale: [1, 1.18, 1] }
                      }
                      transition={{ duration: 0.2 }}
                      onClick={() => {
                        triggerHaptic(10);
                        setRating(star);
                      }}
                      aria-label={`Rate ${star} out of 5 stars`}
                      aria-pressed={rating === star}
                      className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
                    >
                      <Star
                        className={`w-8 h-8 transition-colors ${
                          active
                            ? 'text-amber-400 fill-amber-400 drop-shadow-[0_2px_8px_rgba(251,191,36,0.45)]'
                            : 'text-[#D8D0E5] dark:text-white/20'
                        }`}
                      />
                    </motion.button>
                  );
                })}
              </div>
              <p className="text-sm font-semibold text-brand-primary dark:text-brand-accent">
                {RATING_LABELS[rating]}
              </p>
            </div>

            {/* Quick Compliment Selectors */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                What stood out? (optional)
              </span>
              <div className="flex flex-wrap gap-2">
                {QUICK_HIGHLIGHTS.map((tag) => {
                  const selected = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95 cursor-pointer border ${
                        selected
                          ? 'bg-brand-interactive text-white border-brand-interactive shadow-sm'
                          : 'bg-[#F6F3FB] dark:bg-white/[0.05] text-[#463F54] dark:text-[#C5BFD4] border-transparent hover:border-brand-interactive/30'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Written Review */}
            <div className="space-y-1.5">
              <label
                htmlFor="rate-visit-comment"
                className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
              >
                Share a note for other customers (optional)
              </label>
              <textarea
                id="rate-visit-comment"
                rows={3}
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={`Tell us about your ${booking.serviceName.toLowerCase()} session...`}
                className="w-full p-3.5 rounded-2xl bg-[#F6F3FB] dark:bg-[#201D29] border border-[#E5DBF2] dark:border-white/10 text-sm text-[#191521] dark:text-white placeholder:text-[#8C859B] outline-none focus:border-brand-interactive resize-none"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-xs sm:text-sm font-semibold text-[#191521] dark:text-white cursor-pointer"
              >
                Maybe Later
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Saving Review...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Submit Review</span>
                  </>
                )}
              </button>
            </div>
          </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default RateVisitSheet;
