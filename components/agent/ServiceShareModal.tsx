import React, { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { X, Copy, Check, Play } from 'lucide-react';
import { Service } from '../../types';
import { buildPublicShareUrl } from '../../constants';
import { isVideoUrl } from '../../services/supabaseService';

interface ServiceShareModalProps {
  service: Partial<Service> | null;
  isOpen: boolean;
  onClose: () => void;
}

const SPRING_SHEET = {
  type: 'spring',
  stiffness: 380,
  damping: 32,
  mass: 0.85,
} as const;

const SPRING_TAP = {
  type: 'spring',
  stiffness: 520,
  damping: 24,
} as const;

const ServiceShareModal: React.FC<ServiceShareModalProps> = ({
  service,
  isOpen,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const serviceId = service?.id || '';
  const serviceKey = service?.slug || serviceId;
  const shareUrl = buildPublicShareUrl(`/services/${serviceKey}`);
  const serviceTitle = service?.name || 'Beauty Service';
  const priceStr = service?.price ? `₦${Number(service.price).toLocaleString()}` : '';
  const specialistPart = service?.agentName ? ` by ${service.agentName}` : '';
  const pricePart = priceStr ? ` (${priceStr})` : '';
  const shareText = `Take a look at ${serviceTitle}${specialistPart}${pricePart} on Everything Beauty: ${shareUrl}`;

  const previewUrl =
    service?.image ||
    service?.gallery?.[0]?.thumbnail ||
    service?.gallery?.[0]?.url ||
    '';
  const previewIsVideo = isVideoUrl(previewUrl);

  const triggerHaptic = () => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  };

  const handleCopy = () => {
    triggerHaptic();
    void navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const handleWhatsAppShare = () => {
    triggerHaptic();
    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleTikTokShare = () => {
    triggerHaptic();
    void navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
    window.open('https://www.tiktok.com/', '_blank', 'noopener,noreferrer');
  };

  const handleInstagramShare = () => {
    triggerHaptic();
    void navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
  };

  return (
    <AnimatePresence>
      {isOpen && service && (
        <div
          className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Share ${serviceTitle}`}
        >
          {/* Soft backdrop fade */}
          <motion.div
            key="share-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-sm"
          />

          {/* Compact iOS-style Spring Bottom Sheet (slides up smoothly on phone, gentle spring on desktop) */}
          <motion.div
            key="share-sheet"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { y: '100%', opacity: 0.65, scale: 0.98 }
            }
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { y: '100%', opacity: 0, scale: 0.98 }
            }
            transition={SPRING_SHEET}
            data-lenis-prevent
            className="relative z-10 w-full sm:max-w-sm bg-white dark:bg-[#141414] rounded-t-[2rem] sm:rounded-[2rem] overflow-hidden shadow-2xl border-t sm:border border-[#EFEAF6] dark:border-white/10"
          >
            {/* Bright Full-Bleed Service Media Preview */}
            <div className="relative h-44 sm:h-48 w-full bg-[#F5F1FA] dark:bg-[#1E1E1E] overflow-hidden">
              {previewUrl && !imgFailed ? (
                previewIsVideo ? (
                  <div className="relative w-full h-full bg-black">
                    <video
                      src={previewUrl}
                      className="w-full h-full object-cover"
                      muted
                      playsInline
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/20 pointer-events-none">
                      <Play className="w-8 h-8 text-white fill-white/90" />
                    </span>
                  </div>
                ) : (
                  <img
                    src={previewUrl}
                    alt={serviceTitle}
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                )
              ) : (
                <div className="w-full h-full flex items-center justify-center text-sm font-semibold text-brand-interactive/60">
                  {service.category || 'Your Service'}
                </div>
              )}

              {/* Subtle mobile grabber bar */}
              <div
                aria-hidden="true"
                className="sm:hidden absolute top-2.5 left-1/2 -translate-x-1/2 w-10 h-1 rounded-full bg-white/80 shadow-sm"
              />

              {/* Clean floating close button */}
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                transition={SPRING_TAP}
                onClick={onClose}
                aria-label="Close share sheet"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/50 hover:bg-black/70 text-white backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            {/* Clean Typographic Body (Zero nested boxes, zero ALL-CAPS) */}
            <div className="px-5 pt-4 pb-6 space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#6E657A] dark:text-[#9892A8]">
                  {[service.category, priceStr].filter(Boolean).join(' · ')}
                </p>
                <h3 className="text-lg font-bold tracking-tight text-[#191521] dark:text-white leading-snug line-clamp-2 mt-0.5">
                  {serviceTitle}
                </h3>
                <p className="text-xs text-[#6E657A] dark:text-[#9892A8] leading-relaxed mt-1">
                  Share this link anywhere — WhatsApp and socials automatically show your photo and price.
                </p>
              </div>

              {/* Row 1 (Primary — strictly 2 buttons) */}
              <div className="flex items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                  transition={SPRING_TAP}
                  onClick={handleWhatsAppShare}
                  className="flex-1 min-h-[44px] px-4 rounded-full bg-[#25D366] hover:bg-[#20ba59] text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.664-.698c.997.545 1.761.815 2.796.815 3.183 0 5.769-2.587 5.77-5.766.001-3.18-2.585-5.766-5.77-5.766zm9.969 5.766c0 5.485-4.464 9.949-9.969 9.949-1.748 0-3.385-.453-4.819-1.246l-5.212 1.359 1.385-5.064c-.9-1.492-1.423-3.238-1.423-5.098 0-5.485 4.464-9.949 9.969-9.949 5.505 0 9.969 4.464 9.969 9.949z" />
                  </svg>
                  <span>WhatsApp</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                  transition={SPRING_TAP}
                  onClick={handleCopy}
                  className={`min-h-[44px] px-5 rounded-full font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 ${copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-brand-interactive hover:bg-brand-interactive/90 text-white'
                    }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Link</span>
                    </>
                  )}
                </motion.button>
              </div>

              {/* Row 2 (Secondary channels — strictly 2 buttons) */}
              <div className="grid grid-cols-2 gap-2">
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                  transition={SPRING_TAP}
                  onClick={handleTikTokShare}
                  className="min-h-[42px] px-4 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black text-[#191521] dark:text-white font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
                  </svg>
                  <span>TikTok</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                  transition={SPRING_TAP}
                  onClick={handleInstagramShare}
                  className="min-h-[42px] px-4 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-[#E1306C] hover:text-white text-[#191521] dark:text-white font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                  </svg>
                  <span>Instagram</span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ServiceShareModal;
