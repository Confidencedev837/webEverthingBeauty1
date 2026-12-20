import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Download,
  Share,
  PlusSquare,
  MoreVertical,
  CheckCircle2,
  X,
  Smartphone,
} from 'lucide-react';
import {
  OPEN_INSTALL_GUIDE_EVENT,
  usePwaInstall,
} from '../hooks/usePwaInstall';
import { useSnackbar } from './Snackbar';

const IOS_SPRING = { type: 'spring' as const, stiffness: 360, damping: 30, mass: 0.85 };
const AUTO_PROMPT_DELAY_SECONDS = 50; // Appears smoothly after ~50s (within 45s-60s browsing window)

const BLOCKED_AUTO_PREFIXES: readonly string[] = [
  '/dashboard',
  '/customer/',
  '/agent/',
  '/admin/',
  '/book/',
  '/booking/',
  '/auth',
  '/reset-password',
  '/create-service',
];

type GuidePlatformTab = 'ios' | 'android';

const InstallAppPrompt: React.FC = () => {
  const { pathname } = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const { showSnackbar } = useSnackbar();
  const {
    isInstalled,
    platform,
    canPromptNatively,
    inCooldown,
    dismissForCooldown,
    triggerNativeInstall,
  } = usePwaInstall();

  const [bannerVisible, setBannerVisible] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<GuidePlatformTab>(() =>
    platform === 'ios-safari' || platform === 'ios-other' ? 'ios' : 'android'
  );
  const [installing, setInstalling] = useState(false);

  const browsedSecondsRef = useRef(0);
  const autoShownThisSessionRef = useRef(false);

  const isBlockedRoute = BLOCKED_AUTO_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );

  // Immediately hide floating banner if user navigates into booking, auth, or any dashboard
  useEffect(() => {
    if (isBlockedRoute && bannerVisible) {
      setBannerVisible(false);
    }
  }, [isBlockedRoute, bannerVisible]);

  // Active browsing timer: counts only while tab is visible on public pages
  useEffect(() => {
    if (isInstalled || inCooldown || isBlockedRoute || autoShownThisSessionRef.current) {
      return;
    }

    const tick = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      browsedSecondsRef.current += 1;
      if (browsedSecondsRef.current >= AUTO_PROMPT_DELAY_SECONDS) {
        autoShownThisSessionRef.current = true;
        setBannerVisible(true);
        window.clearInterval(tick);
      }
    }, 1000);

    return () => window.clearInterval(tick);
  }, [isInstalled, inCooldown, isBlockedRoute]);

  // Manual trigger from Footer "Install App" button (works even during cooldown)
  useEffect(() => {
    const onManualOpen = async () => {
      if (isInstalled) {
        showSnackbar('Everything Beauty is already installed on your device.', 'info');
        return;
      }
      setBannerVisible(false);
      if (canPromptNatively) {
        setInstalling(true);
        const outcome = await triggerNativeInstall();
        setInstalling(false);
        if (outcome === 'accepted') {
          showSnackbar('Everything Beauty is being added to your home screen.', 'success');
          return;
        }
        if (outcome === 'dismissed') return;
      }
      setGuideTab(platform === 'ios-safari' || platform === 'ios-other' ? 'ios' : 'android');
      setGuideOpen(true);
    };

    window.addEventListener(OPEN_INSTALL_GUIDE_EVENT, onManualOpen);
    return () => window.removeEventListener(OPEN_INSTALL_GUIDE_EVENT, onManualOpen);
  }, [isInstalled, canPromptNatively, triggerNativeInstall, platform, showSnackbar]);

  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuideOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  const handleDismissBanner = () => {
    setBannerVisible(false);
    dismissForCooldown();
  };

  const handlePrimaryAction = async () => {
    if (canPromptNatively) {
      setInstalling(true);
      const outcome = await triggerNativeInstall();
      setInstalling(false);
      if (outcome === 'accepted') {
        setBannerVisible(false);
        showSnackbar('Everything Beauty is being added to your home screen.', 'success');
        return;
      }
      if (outcome === 'dismissed') {
        setBannerVisible(false);
        return;
      }
    }

    setBannerVisible(false);
    setGuideTab(platform === 'ios-safari' || platform === 'ios-other' ? 'ios' : 'android');
    setGuideOpen(true);
  };

  const handleCloseGuide = () => {
    setGuideOpen(false);
    if (!inCooldown) {
      dismissForCooldown();
    }
  };

  if (isInstalled) return null;

  const isIos = platform === 'ios-safari' || platform === 'ios-other';
  const primaryLabel = canPromptNatively
    ? installing
      ? 'Installing...'
      : 'Install App'
    : isIos
      ? 'Show Me How'
      : 'Install App';

  return (
    <>
      {/* 1. SUBTLE AUTO-APPEARING INSTALL INVITE (Clears mobile bottom nav cleanly) */}
      <AnimatePresence>
        {bannerVisible && !guideOpen && !isBlockedRoute && (
          <motion.aside
            role="region"
            aria-label="Install Everything Beauty app"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.97 }}
            transition={IOS_SPRING}
            className="fixed bottom-20 left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:w-[372px] z-[85] rounded-3xl bg-white/95 dark:bg-[#16141F]/95 backdrop-blur-xl border border-[#E5DCF2] dark:border-white/10 shadow-[0_18px_45px_-12px_rgba(50,16,77,0.28)] dark:shadow-[0_20px_50px_-10px_rgba(0,0,0,0.75)] p-4 sm:p-5"
          >
            <div className="flex items-start gap-3.5">
              <img
                src="/apple-touch-icon.png"
                alt="Everything Beauty"
                className="w-11 h-11 rounded-2xl object-cover shrink-0 shadow-sm border border-black/5 dark:border-white/10"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm sm:text-[15px] font-bold text-[#191521] dark:text-white leading-snug">
                    Add Everything Beauty to your phone
                  </h3>
                  <button
                    type="button"
                    onClick={handleDismissBanner}
                    aria-label="Dismiss install suggestion"
                    className="w-7 h-7 -mt-1 -mr-1 rounded-full text-[#7A7288] hover:text-[#191521] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1 leading-relaxed">
                  Open in one tap, browse faster, and track doorstep bookings like a native app.
                </p>
              </div>
            </div>

            {/* Max 2 buttons on row: Not Now left, Primary right */}
            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleDismissBanner}
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#F4EFFB] dark:bg-white/[0.07] hover:bg-[#EAE1F7] dark:hover:bg-white/[0.12] text-xs font-bold text-[#463F54] dark:text-[#D5D1E0] active:scale-95 transition-all cursor-pointer"
              >
                Not Now
              </button>
              <button
                type="button"
                disabled={installing}
                onClick={() => void handlePrimaryAction()}
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-brand-interactive hover:bg-[#5B2A90] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_8px_20px_-6px_rgba(108,53,166,0.5)] active:scale-95 transition-all cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{primaryLabel}</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* 2. STEP-BY-STEP INSTALL GUIDE SHEET (Safari iOS + Chrome Android/Desktop) */}
      <AnimatePresence>
        {guideOpen && (
          <div
            className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-guide-heading"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={handleCloseGuide}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />

            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 32, scale: 0.98 }}
              transition={IOS_SPRING}
              className="relative w-full sm:max-w-md bg-white dark:bg-[#141418] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
            >
              {/* Mobile grab handle */}
              <div className="sm:hidden flex justify-center pt-3 pb-1">
                <div className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/15" />
              </div>

              {/* Header */}
              <div className="px-6 pt-4 pb-4 flex items-start justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="/apple-touch-icon.png"
                    alt="Everything Beauty"
                    className="w-11 h-11 rounded-2xl object-cover shrink-0 shadow-sm border border-black/5 dark:border-white/10"
                  />
                  <div className="min-w-0">
                    <h3
                      id="install-guide-heading"
                      className="text-base sm:text-lg font-bold text-[#191521] dark:text-white leading-tight"
                    >
                      Install Everything Beauty
                    </h3>
                    <p className="text-xs text-[#6E6C68] dark:text-[#9694A2] mt-0.5">
                      Takes 5 seconds — no App Store download needed.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCloseGuide}
                  aria-label="Close install guide"
                  className="w-9 h-9 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#6E6C68] dark:text-[#A09EAE] hover:text-[#191521] dark:hover:text-white flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Platform Switcher (Morphing Pill) */}
              <div className="px-6 pt-4">
                <div className="relative grid grid-cols-2 p-1 rounded-xl bg-[#F4EFFB] dark:bg-white/[0.06]">
                  {(
                    [
                      { id: 'ios' as const, label: 'iPhone (Safari)' },
                      { id: 'android' as const, label: 'Android / Chrome' },
                    ] as const
                  ).map((tab) => {
                    const active = guideTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setGuideTab(tab.id)}
                        className={`relative min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'text-brand-primary dark:text-white'
                            : 'text-[#5E586B] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="pwa-guide-platform-tab"
                            transition={IOS_SPRING}
                            className="absolute inset-0 rounded-lg bg-white dark:bg-[#231F30] shadow-sm"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Unboxed Hairline Steps */}
              <div className="px-6 py-4 overflow-y-auto">
                <AnimatePresence mode="wait">
                  {guideTab === 'ios' ? (
                    <motion.ol
                      key="guide-ios"
                      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 10 }}
                      transition={{ duration: 0.18 }}
                      className="divide-y divide-black/[0.06] dark:divide-white/[0.08]"
                    >
                      {platform === 'ios-other' && (
                        <li className="pb-3.5 text-xs text-amber-700 dark:text-amber-300 border-l-2 border-amber-500 pl-3 mb-2">
                          For the smoothest iPhone install, open{' '}
                          <span className="font-bold">everythingbeauty.app</span> in Safari, or use your browser&apos;s Share button below.
                        </li>
                      )}
                      <li className="py-3.5 flex items-start gap-3.5">
                        <span className="w-9 h-9 rounded-full bg-brand-interactive/12 text-brand-interactive flex items-center justify-center shrink-0">
                          <Share className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#191521] dark:text-white">
                            1. Tap the Share button
                          </p>
                          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5 leading-relaxed">
                            Look for the square icon with an upward arrow at the bottom bar of Safari.
                          </p>
                        </div>
                      </li>
                      <li className="py-3.5 flex items-start gap-3.5">
                        <span className="w-9 h-9 rounded-full bg-brand-interactive/12 text-brand-interactive flex items-center justify-center shrink-0">
                          <PlusSquare className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#191521] dark:text-white">
                            2. Choose &ldquo;Add to Home Screen&rdquo;
                          </p>
                          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5 leading-relaxed">
                            Scroll slightly down the Share sheet and tap Add to Home Screen.
                          </p>
                        </div>
                      </li>
                      <li className="py-3.5 flex items-start gap-3.5">
                        <span className="w-9 h-9 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#191521] dark:text-white">
                            3. Tap &ldquo;Add&rdquo; at the top right
                          </p>
                          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5 leading-relaxed">
                            Everything Beauty will appear on your home screen just like a regular app.
                          </p>
                        </div>
                      </li>
                    </motion.ol>
                  ) : (
                    <motion.ol
                      key="guide-android"
                      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -10 }}
                      transition={{ duration: 0.18 }}
                      className="divide-y divide-black/[0.06] dark:divide-white/[0.08]"
                    >
                      <li className="py-3.5 flex items-start gap-3.5">
                        <span className="w-9 h-9 rounded-full bg-brand-interactive/12 text-brand-interactive flex items-center justify-center shrink-0">
                          <MoreVertical className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#191521] dark:text-white">
                            1. Open Chrome&apos;s browser menu
                          </p>
                          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5 leading-relaxed">
                            Tap the three-dot menu icon in the top-right corner of Chrome (or the install icon in the desktop address bar).
                          </p>
                        </div>
                      </li>
                      <li className="py-3.5 flex items-start gap-3.5">
                        <span className="w-9 h-9 rounded-full bg-brand-interactive/12 text-brand-interactive flex items-center justify-center shrink-0">
                          <Smartphone className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#191521] dark:text-white">
                            2. Tap &ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo;
                          </p>
                          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5 leading-relaxed">
                            Confirm by tapping Install — the icon appears on your phone right away.
                          </p>
                        </div>
                      </li>
                    </motion.ol>
                  )}
                </AnimatePresence>
              </div>

              {/* Footer Action */}
              <div className="px-6 pb-6 pt-2 flex items-center gap-2.5">
                {canPromptNatively && guideTab === 'android' ? (
                  <>
                    <button
                      type="button"
                      onClick={handleCloseGuide}
                      className="flex-1 min-h-[44px] rounded-xl bg-[#F4EFFB] dark:bg-white/[0.07] text-xs font-bold text-[#463F54] dark:text-[#D5D1E0] active:scale-95 transition-all cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={installing}
                      onClick={() => void handlePrimaryAction()}
                      className="flex-1 min-h-[44px] rounded-xl bg-brand-interactive hover:bg-[#5B2A90] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{installing ? 'Installing...' : 'Install Now'}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleCloseGuide}
                    className="w-full min-h-[46px] rounded-xl bg-brand-interactive hover:bg-[#5B2A90] text-white text-sm font-bold active:scale-[0.98] transition-all cursor-pointer"
                  >
                    Got It
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

export default InstallAppPrompt;
