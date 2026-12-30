import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Download, Maximize2, Bell, Zap } from 'lucide-react';
import { openInstallAppSheet, usePwaInstall } from '../hooks/usePwaInstall';

const EASE = [0.22, 1, 0.36, 1] as const;

const HOME_SCREEN_TILES: ReadonlyArray<{ id: string; tint: string }> = [
  { id: 't1', tint: 'bg-[#EADFF7] dark:bg-[#2B2040]' },
  { id: 't2', tint: 'bg-[#FDE6F0] dark:bg-[#2B1722]' },
  { id: 't3', tint: 'bg-[#FDF4D7] dark:bg-[#2A2315]' },
  { id: 't4', tint: 'bg-[#E6F4EF] dark:bg-[#142722]' },
  { id: 't5', tint: 'bg-[#EFE8E2] dark:bg-[#251E1A]' },
  { id: 't6', tint: 'bg-[#EFE8FA] dark:bg-[#21182E]' },
  { id: 't7', tint: 'bg-[#FDE6F0] dark:bg-[#2B1722]' },
];

/**
 * Hand-built Lottie-grade looping scene: a phone home screen where the Everything Beauty icon
 * drops into its slot, ripples, and a download arrow cycles above it. Transform/opacity only.
 */
const InstallPhoneScene: React.FC = () => {
  const reduced = useReducedMotion() ?? false;
  const loop = { duration: 6.4, repeat: Infinity, ease: 'easeInOut' as const };

  return (
    <div className="relative mx-auto w-[168px] sm:w-[216px] md:w-[232px] aspect-[9/17] select-none" aria-hidden="true">
      {/* Subtle geometric offset frame — editorial graphic print motif */}
      <div className="absolute -inset-2.5 -translate-x-2 translate-y-2 rounded-[2.6rem] border border-brand-primary/15 dark:border-white/10 pointer-events-none" />

      {/* Soft ambient glow */}
      <motion.div
        animate={reduced ? undefined : { scale: [1, 1.07, 1], opacity: [0.45, 0.72, 0.45] }}
        transition={{ duration: 5.2, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -inset-6 rounded-full bg-gradient-to-tr from-brand-interactive/20 via-brand-accent/20 to-amber-400/20 blur-3xl"
      />

      {/* Floating accent discs */}
      <motion.span
        animate={reduced ? undefined : { y: [0, -8, 0] }}
        transition={{ duration: 4.4, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -left-5 top-14 w-8 h-8 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 opacity-85"
      />
      <motion.span
        animate={reduced ? undefined : { y: [0, 7, 0] }}
        transition={{ duration: 5.1, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
        className="absolute -right-4 bottom-20 w-6 h-6 rounded-full bg-brand-interactive/65"
      />

      {/* Phone body */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -6, 0], rotate: [-1.2, 0.6, -1.2] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute inset-0 rounded-[2.4rem] bg-[#15101F] p-[7px] shadow-[0_30px_60px_-20px_rgba(50,16,77,0.55)]"
      >
        <div className="relative w-full h-full rounded-[2rem] overflow-hidden bg-gradient-to-b from-[#F6F0FC] to-[#EADFF7] dark:from-[#1B1428] dark:to-[#120D1C]">
          {/* Notch */}
          <span className="absolute top-2.5 left-1/2 -translate-x-1/2 w-16 h-4 rounded-full bg-[#15101F] z-20" />

          {/* Home screen grid */}
          <div className="absolute inset-x-4 top-12 grid grid-cols-4 gap-x-3 gap-y-4">
            {HOME_SCREEN_TILES.map((tile, i) => (
              <motion.span
                key={tile.id}
                initial={reduced ? false : { opacity: 0, scale: 0.7 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ delay: 0.15 + i * 0.05, type: 'spring', stiffness: 380, damping: 24 }}
                className={`aspect-square rounded-[0.9rem] ${tile.tint}`}
              />
            ))}

            {/* Reserved slot that the app icon drops into */}
            <span className="aspect-square rounded-[0.9rem] border-2 border-dashed border-brand-interactive/35 dark:border-brand-accent/35 relative">
              {/* Ripple */}
              {!reduced && (
                <motion.span
                  animate={{ scale: [0.6, 2.1], opacity: [0, 0.45, 0] }}
                  transition={{ ...loop, times: [0.46, 0.5, 0.78] }}
                  className="absolute inset-0 rounded-[0.9rem] bg-brand-interactive/40"
                />
              )}
              {/* App icon */}
              <motion.img
                src="/android-chrome-192x192.png"
                alt=""
                width={192}
                height={192}
                loading="lazy"
                animate={
                  reduced
                    ? undefined
                    : {
                        y: [-120, -120, 0, -5, 0, 0],
                        scale: [0.6, 0.6, 1, 1.08, 1, 1],
                        opacity: [0, 0, 1, 1, 1, 0],
                      }
                }
                transition={{ ...loop, times: [0, 0.14, 0.46, 0.54, 0.62, 0.96] }}
                className="absolute inset-0 w-full h-full rounded-[0.9rem] object-cover shadow-lg"
                style={reduced ? undefined : { opacity: 0 }}
              />
              {reduced && (
                <img
                  src="/android-chrome-192x192.png"
                  alt=""
                  width={192}
                  height={192}
                  className="absolute inset-0 w-full h-full rounded-[0.9rem] object-cover shadow-lg"
                />
              )}
            </span>
          </div>

          {/* Download arrow cycling above the slot */}
          <motion.div
            animate={reduced ? undefined : { y: [0, 14, 0], opacity: [0, 1, 0] }}
            transition={{ ...loop, times: [0, 0.22, 0.46] }}
            className="absolute left-1/2 top-[38%] -translate-x-1/2 w-11 h-11 rounded-full bg-brand-interactive text-white flex items-center justify-center shadow-lg"
          >
            <Download className="w-5 h-5" />
          </motion.div>

          {/* Bottom dock */}
          <div className="absolute inset-x-4 bottom-4 h-14 rounded-3xl bg-white/70 dark:bg-white/[0.07] backdrop-blur flex items-center justify-around px-3">
            {['d1', 'd2', 'd3', 'd4'].map((id) => (
              <span key={id} className="w-8 h-8 rounded-xl bg-brand-interactive/15 dark:bg-white/10" />
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  );
};

const BENEFITS: ReadonlyArray<{ id: string; icon: React.ReactNode; text: string }> = [
  { id: 'b1', icon: <Zap className="w-4 h-4" />, text: 'Opens in one tap from your home screen' },
  { id: 'b2', icon: <Maximize2 className="w-4 h-4" />, text: 'Full screen, no browser bars' },
  { id: 'b3', icon: <Bell className="w-4 h-4" />, text: 'Keeps your bookings and chats close' },
];

/**
 * Quiet "Add to your home screen" band for the guest homepage.
 * Reuses the app-wide install flow (native prompt on Android/desktop Chromium,
 * guided sheet on iPhone Safari) via openInstallAppSheet().
 */
const InstallAppSection: React.FC = () => {
  const { isInstalled } = usePwaInstall();
  const reduced = useReducedMotion() ?? false;

  if (isInstalled) return null;

  return (
    <section
      aria-labelledby="install-app-heading"
      className="relative overflow-hidden bg-brand-surface dark:bg-[#0D0D0D] py-12 sm:py-16 md:py-20"
    >
      {/* Supplied halftone grain texture, framed as an editorial wash with no harsh seams */}
      <div className="absolute inset-0 pointer-events-none z-0">
        <div
          className="w-full h-full bg-cover bg-left-bottom opacity-[0.42] dark:opacity-[0.20] dark:invert mix-blend-multiply dark:mix-blend-screen"
          style={{ backgroundImage: 'url(/images/install-texture.jpg)' }}
        />
        {/* Gentle tonal fade straight into the surrounding sections (zero hard line above FAQ) */}
        <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-brand-surface/75 via-brand-surface/20 to-transparent dark:from-[#0D0D0D] dark:via-[#0D0D0D]/55 dark:to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-brand-surface via-brand-surface/65 to-transparent dark:from-[#0D0D0D] dark:via-[#0D0D0D]/60 dark:to-transparent" />
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10 items-center">
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, ease: EASE }}
            className="md:col-span-7 min-w-0 text-center md:text-left order-2 md:order-1"
          >
            <p className="text-xs sm:text-sm font-semibold text-brand-interactive dark:text-brand-accent mb-2.5">
              No app store needed
            </p>
            <h2
              id="install-app-heading"
              className="text-2xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-[#191521] dark:text-white"
            >
              Keep beauty one tap away,{' '}
              <span className="font-editorial font-normal text-brand-primary dark:text-brand-accent">
                right on your home screen.
              </span>
            </h2>
            <p className="mt-3.5 text-sm sm:text-base text-[#4E475C] dark:text-[#B0B0B0] max-w-xl mx-auto md:mx-0 leading-relaxed">
              Add Everything Beauty to your phone in seconds. It opens full screen like a regular app, skips the app store download, and updates automatically.
            </p>

            <ul className="mt-5 space-y-2 inline-block text-left">
              {BENEFITS.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-3 text-sm font-medium text-[#2A2436] dark:text-[#D5D0E2]"
                >
                  <span className="text-brand-interactive dark:text-brand-accent shrink-0">{item.icon}</span>
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>

            <div className="mt-7 flex flex-col items-center md:items-start gap-2">
              <motion.button
                type="button"
                whileTap={reduced ? undefined : { scale: 0.96 }}
                onClick={openInstallAppSheet}
                className="min-h-[48px] px-7 py-3 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_12px_28px_-8px_rgba(108,53,166,0.5)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D0D0D]"
              >
                <Download className="w-4 h-4" />
                <span>Add to Home Screen</span>
              </motion.button>
              <p className="text-xs text-[#6E677D] dark:text-[#9690A6]">
                Works on iPhone and Android. Takes about ten seconds.
              </p>
            </div>
          </motion.div>

          <motion.div
            initial={reduced ? false : { opacity: 0, y: 20, scale: 0.96 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.6, ease: EASE, delay: 0.08 }}
            className="md:col-span-5 order-1 md:order-2 flex justify-center py-2"
          >
            <InstallPhoneScene />
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default InstallAppSection;
