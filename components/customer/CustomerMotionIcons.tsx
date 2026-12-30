import React from 'react';
import { motion, useReducedMotion, type Transition } from 'framer-motion';

const ICON_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 24,
  mass: 0.72,
};

interface KineticIconProps {
  active?: boolean;
  className?: string;
}

/**
 * Lottie-grade kinetic Calendar icon: binding rings pop and appointment dot springs in when active.
 */
export const KineticVisitsIcon: React.FC<KineticIconProps> = ({
  active = false,
  className = 'w-5 h-5',
}) => {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      animate={
        reduced
          ? undefined
          : active
            ? { scale: [1, 1.14, 1], rotate: [0, -5, 2, 0] }
            : { scale: 1, rotate: 0 }
      }
      transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
    >
      <motion.rect
        x="3.5"
        y="5.5"
        width="17"
        height="15"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.85"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.14 : 0}
      />
      <path d="M3.5 10.2H20.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <motion.path
        d="M8.2 3.3V6.8"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        animate={reduced ? undefined : active ? { y: [0, -1.2, 0] } : { y: 0 }}
        transition={{ duration: 0.38, delay: 0.04 }}
      />
      <motion.path
        d="M15.8 3.3V6.8"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        animate={reduced ? undefined : active ? { y: [0, -1.2, 0] } : { y: 0 }}
        transition={{ duration: 0.38, delay: 0.1 }}
      />
      <motion.circle
        cx="9.2"
        cy="14.6"
        r="1.45"
        fill="currentColor"
        animate={reduced ? undefined : active ? { scale: [0.6, 1.3, 1] } : { scale: 1 }}
        transition={ICON_SPRING}
      />
      <motion.path
        d="M13 14.6H16.2"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        animate={reduced ? undefined : active ? { pathLength: [0.2, 1] } : { pathLength: 1 }}
        transition={{ duration: 0.42, ease: 'easeOut' }}
      />
    </motion.svg>
  );
};

/**
 * Lottie-grade kinetic Messages icon: rounded speech bubble with 3 cascading wave typing dots.
 */
export const KineticMessagesIcon: React.FC<KineticIconProps> = ({
  active = false,
  className = 'w-5 h-5',
}) => {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      animate={reduced ? undefined : active ? { scale: [1, 1.12, 1] } : { scale: 1 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
    >
      <path
        d="M5.5 18.2L4 20.5L8.2 19.3C9.4 19.8 10.7 20 12 20C16.7 20 20.5 16.5 20.5 12.1C20.5 7.7 16.7 4.2 12 4.2C7.3 4.2 3.5 7.7 3.5 12.1C3.5 14.5 4.3 16.7 5.5 18.2Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinejoin="round"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.14 : 0}
      />
      {[8.6, 12, 15.4].map((cx, i) => (
        <motion.circle
          key={cx}
          cx={cx}
          cy="12.1"
          r="1.15"
          fill="currentColor"
          animate={
            reduced
              ? undefined
              : active
                ? { y: [0, -2.1, 0] }
                : { y: 0 }
          }
          transition={{
            duration: 0.52,
            delay: i * 0.1,
            ease: 'easeInOut',
          }}
        />
      ))}
    </motion.svg>
  );
};

/**
 * Lottie-grade kinetic Saved ribbon icon: elastic ribbon pull with smooth inner accent dot.
 */
export const KineticSavedIcon: React.FC<KineticIconProps> = ({
  active = false,
  className = 'w-5 h-5',
}) => {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      animate={
        reduced
          ? undefined
          : active
            ? { scaleY: [1, 1.16, 0.94, 1], y: [0, -1.5, 0] }
            : { scaleY: 1, y: 0 }
      }
      transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
    >
      <path
        d="M6.5 5.4C6.5 4.3 7.4 3.5 8.5 3.5H15.5C16.6 3.5 17.5 4.3 17.5 5.4V20.2L12 16.5L6.5 20.2V5.4Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinejoin="round"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.16 : 0}
      />
      <motion.path
        d="M9.7 9.4H14.3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        animate={reduced ? undefined : active ? { pathLength: [0, 1] } : { pathLength: 1 }}
        transition={{ duration: 0.38, ease: 'easeOut' }}
      />
    </motion.svg>
  );
};

/**
 * Lottie-grade kinetic Wallet icon: card peek slides up & coin clasp pops when active.
 */
export const KineticWalletIcon: React.FC<KineticIconProps> = ({
  active = false,
  className = 'w-5 h-5',
}) => {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      animate={reduced ? undefined : active ? { scale: [1, 1.1, 1] } : { scale: 1 }}
      transition={{ duration: 0.42 }}
    >
      <motion.path
        d="M6 7.5V5.7C6 4.7 6.8 3.9 7.8 3.9H16.6C17.6 3.9 18.4 4.7 18.4 5.7V7.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        animate={reduced ? undefined : active ? { y: [0, -1.6, 0] } : { y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      />
      <rect
        x="3.5"
        y="7.5"
        width="17"
        height="12.5"
        rx="3.5"
        stroke="currentColor"
        strokeWidth="1.85"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.14 : 0}
      />
      <motion.rect
        x="14.2"
        y="11.6"
        width="6.3"
        height="4.3"
        rx="2.15"
        stroke="currentColor"
        strokeWidth="1.7"
        fill="none"
        animate={reduced ? undefined : active ? { x: [1.5, 0] } : { x: 0 }}
        transition={ICON_SPRING}
      />
      <motion.circle
        cx="16.5"
        cy="13.75"
        r="0.95"
        fill="currentColor"
        animate={reduced ? undefined : active ? { scale: [0.5, 1.35, 1] } : { scale: 1 }}
        transition={ICON_SPRING}
      />
    </motion.svg>
  );
};

/**
 * Lottie-grade kinetic Profile icon: smooth portrait nod and sweeping outer arc.
 */
export const KineticProfileIcon: React.FC<KineticIconProps> = ({
  active = false,
  className = 'w-5 h-5',
}) => {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      animate={reduced ? undefined : active ? { scale: [1, 1.12, 1] } : { scale: 1 }}
      transition={{ duration: 0.42 }}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="1.8"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.14 : 0}
      />
      <motion.circle
        cx="12"
        cy="9.2"
        r="2.7"
        stroke="currentColor"
        strokeWidth="1.75"
        animate={reduced ? undefined : active ? { y: [0, -1, 0] } : { y: 0 }}
        transition={{ duration: 0.4 }}
      />
      <motion.path
        d="M6.8 18.2C8.1 16 9.9 14.9 12 14.9C14.1 14.9 15.9 16 17.2 18.2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        animate={reduced ? undefined : active ? { pathLength: [0.4, 1] } : { pathLength: 1 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
      />
    </motion.svg>
  );
};

/**
 * Lottie-grade kinetic Completed Check icon: draws the check path smoothly.
 */
export const KineticCompletedIcon: React.FC<KineticIconProps> = ({
  active = false,
  className = 'w-5 h-5',
}) => {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="12"
        cy="12"
        r="8.8"
        stroke="currentColor"
        strokeWidth="1.85"
        fill="currentColor"
        fillOpacity={active ? 0.16 : 0.08}
      />
      <motion.path
        d="M8.4 12.2L10.9 14.7L15.8 9.6"
        stroke="currentColor"
        strokeWidth="2.05"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
      />
    </motion.svg>
  );
};

/* -------------------------------------------------------------------------- */
/* Multi-Layer Lottie-Grade Animated Empty State Scenes                       */
/* Vector-only, GPU-composited transform/opacity/path animation               */
/* -------------------------------------------------------------------------- */

/**
 * Upcoming Visits Empty Scene:
 * Floating 3D-layered appointment ticket with orbiting clock dial & gentle doorstep pin.
 */
export const AnimatedVisitsEmptyScene: React.FC = () => {
  const reduced = useReducedMotion() ?? false;
  return (
    <div className="relative w-44 h-36 mx-auto flex items-center justify-center select-none pointer-events-none">
      {/* Ambient layered halo */}
      <motion.div
        animate={reduced ? undefined : { scale: [1, 1.08, 1], opacity: [0.65, 0.95, 0.65] }}
        transition={{ duration: 4.6, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute w-32 h-32 rounded-full bg-gradient-to-tr from-brand-interactive/20 via-brand-accent/20 to-amber-400/20 dark:from-brand-interactive/30 dark:via-brand-accent/20 dark:to-amber-400/20 blur-2xl"
      />

      {/* Back tilted layered card */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -4, 0], rotate: [-7, -5, -7] }}
        transition={{ duration: 5.2, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute w-28 h-20 rounded-2xl bg-[#EFE7FA] dark:bg-[#241B35] border border-brand-interactive/20 dark:border-white/10 -translate-x-5 translate-y-1 shadow-sm"
      />

      {/* Front floating appointment ticket */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -7, 0] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
        className="relative z-10 w-32 rounded-2xl bg-white dark:bg-[#191624] border border-[#E3D7F4] dark:border-white/15 p-3 shadow-[0_14px_30px_-10px_rgba(50,16,77,0.22)] dark:shadow-[0_16px_34px_-10px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-center justify-between mb-2.5">
          <span className="h-2 w-12 rounded-full bg-brand-interactive/25 dark:bg-brand-accent/30" />
          <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-[#6C35A6] to-[#F59E0B] flex items-center justify-center">
            <svg viewBox="0 0 16 16" className="w-3 h-3 text-white" fill="none">
              <motion.path
                d="M3.8 8.3L6.6 11L12.2 5.2"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 1.1, repeat: reduced ? 0 : Infinity, repeatDelay: 2.8, ease: 'easeOut' }}
              />
            </svg>
          </span>
        </div>
        <div className="space-y-1.5">
          <div className="h-2.5 w-20 rounded-full bg-[#32104D]/80 dark:bg-white/85" />
          <div className="h-2 w-14 rounded-full bg-[#9E95B0]/55 dark:bg-white/25" />
        </div>
        <div className="mt-3 pt-2 border-t border-[#EFE8FA] dark:border-white/10 flex items-center justify-between">
          <span className="h-1.5 w-9 rounded-full bg-emerald-500/75" />
          <span className="h-1.5 w-7 rounded-full bg-amber-400/80" />
        </div>
      </motion.div>

      {/* Orbiting Floating Clock Badge */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -6, 0], x: [0, 3, 0] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
        className="absolute right-2 top-3 z-20 w-10 h-10 rounded-full bg-white dark:bg-[#221D31] border border-[#E5D9F4] dark:border-white/15 shadow-md flex items-center justify-center text-brand-interactive dark:text-brand-accent"
      >
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
          <circle cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="1.8" />
          <motion.path
            d="M12 7.5V12L15 13.8"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            animate={reduced ? undefined : { rotate: [0, 360] }}
            style={{ originX: '12px', originY: '12px' }}
            transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
          />
        </svg>
      </motion.div>

      {/* Floating Doorstep Pin */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -5, 0] }}
        transition={{ duration: 3.1, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
        className="absolute left-3 bottom-3 z-20 w-9 h-9 rounded-full bg-gradient-to-br from-[#6C35A6] to-[#4A1C7C] text-white shadow-md flex items-center justify-center"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
          <path
            d="M12 20.5C12 20.5 18 15.2 18 10.2C18 6.8 15.3 4.2 12 4.2C8.7 4.2 6 6.8 6 10.2C6 15.2 12 20.5 12 20.5Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="10.2" r="2.2" fill="currentColor" />
        </svg>
      </motion.div>
    </div>
  );
};

/**
 * Past Visits / History Empty Scene:
 * Stacked receipt & visit timeline cards with smooth emerald checkmark draw-on.
 */
export const AnimatedHistoryEmptyScene: React.FC = () => {
  const reduced = useReducedMotion() ?? false;
  return (
    <div className="relative w-44 h-36 mx-auto flex items-center justify-center select-none pointer-events-none">
      <div className="absolute w-28 h-28 rounded-full bg-emerald-500/15 dark:bg-emerald-400/15 blur-2xl" />
      <motion.div
        animate={reduced ? undefined : { y: [0, -3, 0], rotate: [5, 7, 5] }}
        transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute w-28 h-20 rounded-2xl bg-[#EAE2F7] dark:bg-[#231C32] border border-brand-interactive/15 translate-x-4 translate-y-1"
      />
      <motion.div
        animate={reduced ? undefined : { y: [0, -6, 0] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
        className="relative z-10 w-32 rounded-2xl bg-white dark:bg-[#191624] border border-[#E3D7F4] dark:border-white/15 p-3.5 shadow-lg space-y-2.5"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
              <motion.path
                d="M5.5 12.6L10 17L18.5 7.5"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 1.1, repeat: reduced ? 0 : Infinity, repeatDelay: 2.5 }}
              />
            </svg>
          </div>
          <div className="space-y-1.5 flex-1">
            <div className="h-2 w-14 rounded-full bg-[#32104D]/75 dark:bg-white/80" />
            <div className="h-1.5 w-10 rounded-full bg-[#9E95B0]/55 dark:bg-white/25" />
          </div>
        </div>
        <div className="h-1.5 w-full rounded-full bg-[#F1EAF9] dark:bg-white/10 overflow-hidden">
          <motion.div
            animate={reduced ? undefined : { scaleX: [0.35, 1, 0.35] }}
            style={{ originX: 0 }}
            transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
            className="h-full w-full rounded-full bg-gradient-to-r from-brand-interactive to-emerald-500"
          />
        </div>
      </motion.div>
    </div>
  );
};

/**
 * Messages Empty Scene:
 * Twin floating conversation bubbles bobbing in counter-phase with animated wave dots.
 */
export const AnimatedMessagesEmptyScene: React.FC = () => {
  const reduced = useReducedMotion() ?? false;
  return (
    <div className="relative w-44 h-36 mx-auto flex items-center justify-center select-none pointer-events-none">
      <div className="absolute w-32 h-32 rounded-full bg-brand-interactive/20 dark:bg-brand-interactive/25 blur-2xl" />

      {/* Beauty Agent Incoming Bubble */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -6, 0] }}
        transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute left-3 top-5 z-10 w-28 rounded-2xl rounded-bl-sm bg-gradient-to-br from-[#6C35A6] to-[#522385] text-white p-3 shadow-lg"
      >
        <div className="flex items-center gap-1.5 mb-2">
          <span className="w-4 h-4 rounded-full bg-amber-300/90" />
          <span className="h-1.5 w-12 rounded-full bg-white/75" />
        </div>
        <div className="flex items-center gap-1.5 pl-0.5">
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              animate={reduced ? undefined : { y: [0, -3.5, 0], opacity: [0.55, 1, 0.55] }}
              transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.16, ease: 'easeInOut' }}
              className="w-1.5 h-1.5 rounded-full bg-white"
            />
          ))}
        </div>
      </motion.div>

      {/* Customer Reply Bubble */}
      <motion.div
        animate={reduced ? undefined : { y: [0, 5, 0] }}
        transition={{ duration: 4.1, repeat: Infinity, ease: 'easeInOut', delay: 0.35 }}
        className="absolute right-3 bottom-4 z-20 w-28 rounded-2xl rounded-br-sm bg-white dark:bg-[#1D192B] border border-[#E4D8F5] dark:border-white/15 p-3 shadow-md space-y-1.5"
      >
        <div className="h-2 w-16 rounded-full bg-[#32104D]/75 dark:bg-white/80" />
        <div className="h-1.5 w-11 rounded-full bg-brand-interactive/35 dark:bg-brand-accent/40" />
      </motion.div>
    </div>
  );
};

/**
 * Saved / Liked Looks Empty Scene:
 * Fan of portrait lookbook frames opening smoothly with kinetic bookmark or heart centerpiece.
 */
export const AnimatedSavedEmptyScene: React.FC<{ variant?: 'saved' | 'liked' }> = ({
  variant = 'saved',
}) => {
  const reduced = useReducedMotion() ?? false;
  return (
    <div className="relative w-44 h-36 mx-auto flex items-center justify-center select-none pointer-events-none">
      <div
        className={`absolute w-32 h-32 rounded-full blur-2xl ${
          variant === 'liked'
            ? 'bg-rose-500/20 dark:bg-rose-500/25'
            : 'bg-brand-interactive/20 dark:bg-brand-interactive/25'
        }`}
      />

      {/* Left fanned portrait tile */}
      <motion.div
        animate={reduced ? undefined : { rotate: [-12, -15, -12], x: [-16, -20, -16] }}
        transition={{ duration: 4.8, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute w-16 h-24 rounded-2xl bg-[#FDE6F0] dark:bg-[#2B1722] border border-white/70 dark:border-white/10 shadow-sm"
      />

      {/* Right fanned portrait tile */}
      <motion.div
        animate={reduced ? undefined : { rotate: [12, 15, 12], x: [16, 20, 16] }}
        transition={{ duration: 4.8, repeat: Infinity, ease: 'easeInOut', delay: 0.25 }}
        className="absolute w-16 h-24 rounded-2xl bg-[#FDF4D7] dark:bg-[#2A2315] border border-white/70 dark:border-white/10 shadow-sm"
      />

      {/* Center floating portrait card */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -7, 0] }}
        transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
        className="relative z-10 w-20 h-28 rounded-2xl bg-white dark:bg-[#191624] border border-[#E3D7F4] dark:border-white/15 shadow-lg flex flex-col items-center justify-center gap-2 p-2.5"
      >
        <motion.div
          animate={reduced ? undefined : { scale: [1, 1.14, 1] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          className={`w-10 h-10 rounded-full flex items-center justify-center ${
            variant === 'liked'
              ? 'bg-rose-500/15 text-rose-500'
              : 'bg-brand-interactive/15 text-brand-interactive dark:text-brand-accent'
          }`}
        >
          {variant === 'liked' ? (
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
              <path d="M12 20.3C11.7 20.3 11.4 20.2 11.1 20C6.5 16.5 3.5 13.4 3.5 9.6C3.5 6.8 5.6 4.7 8.3 4.7C9.9 4.7 11.2 5.5 12 6.7C12.8 5.5 14.1 4.7 15.7 4.7C18.4 4.7 20.5 6.8 20.5 9.6C20.5 13.4 17.5 16.5 12.9 20C12.6 20.2 12.3 20.3 12 20.3Z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
              <path d="M7 4.5C7 3.7 7.7 3 8.5 3H15.5C16.3 3 17 3.7 17 4.5V20.5L12 17L7 20.5V4.5Z" />
            </svg>
          )}
        </motion.div>
        <div className="h-1.5 w-11 rounded-full bg-[#32104D]/25 dark:bg-white/25" />
      </motion.div>
    </div>
  );
};

/**
 * Following Beauty Agents Empty Scene:
 * Trio of circular gradient-ringed portraits gently floating around a verified badge.
 */
export const AnimatedFollowingEmptyScene: React.FC = () => {
  const reduced = useReducedMotion() ?? false;
  return (
    <div className="relative w-44 h-36 mx-auto flex items-center justify-center select-none pointer-events-none">
      <div className="absolute w-32 h-32 rounded-full bg-gradient-to-tr from-brand-interactive/20 to-amber-400/20 blur-2xl" />

      {/* Left satellite portrait */}
      <motion.div
        animate={reduced ? undefined : { y: [0, 5, 0] }}
        transition={{ duration: 3.9, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute left-5 top-8 w-11 h-11 rounded-full aspect-square p-[2px] bg-gradient-to-tr from-[#6C35A6] to-[#F59E0B] shadow-md"
      >
        <div className="w-full h-full rounded-full aspect-square bg-white dark:bg-[#191624] flex items-center justify-center text-brand-interactive/70">
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
            <circle cx="12" cy="9" r="3.2" stroke="currentColor" strokeWidth="1.8" />
            <path d="M6.5 19C7.8 16.4 9.7 15.2 12 15.2C14.3 15.2 16.2 16.4 17.5 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
      </motion.div>

      {/* Right satellite portrait */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -5, 0] }}
        transition={{ duration: 4.3, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
        className="absolute right-5 top-9 w-11 h-11 rounded-full aspect-square p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-md"
      >
        <div className="w-full h-full rounded-full aspect-square bg-white dark:bg-[#191624] flex items-center justify-center text-brand-interactive/70">
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
            <circle cx="12" cy="9" r="3.2" stroke="currentColor" strokeWidth="1.8" />
            <path d="M6.5 19C7.8 16.4 9.7 15.2 12 15.2C14.3 15.2 16.2 16.4 17.5 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
      </motion.div>

      {/* Center hero portrait with verified badge */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -6, 0] }}
        transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut', delay: 0.15 }}
        className="relative z-10 w-16 h-16 rounded-full aspect-square p-[2.5px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F59E0B] shadow-xl"
      >
        <div className="w-full h-full rounded-full aspect-square bg-white dark:bg-[#191624] flex items-center justify-center text-brand-interactive dark:text-brand-accent">
          <svg viewBox="0 0 24 24" className="w-7 h-7" fill="none">
            <circle cx="12" cy="9" r="3.4" stroke="currentColor" strokeWidth="1.9" />
            <path d="M6 19.2C7.4 16.2 9.5 14.9 12 14.9C14.5 14.9 16.6 16.2 18 19.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        </div>
        <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-emerald-500 text-white border-2 border-white dark:border-[#14121C] flex items-center justify-center shadow-sm">
          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none">
            <path d="M4 8.2L6.8 11L12 5.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </motion.div>
    </div>
  );
};

/**
 * Wallet & Receipts Empty Scene:
 * Floating Paystack-protected escrow card with animated emerald shield draw-on & floating gold Naira medallion.
 */
export const AnimatedWalletEmptyScene: React.FC = () => {
  const reduced = useReducedMotion() ?? false;
  return (
    <div className="relative w-44 h-36 mx-auto flex items-center justify-center select-none pointer-events-none">
      <motion.div
        animate={reduced ? undefined : { scale: [1, 1.07, 1], opacity: [0.6, 0.9, 0.6] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute w-32 h-32 rounded-full bg-gradient-to-tr from-emerald-500/20 via-brand-interactive/20 to-amber-400/25 blur-2xl"
      />

      {/* Floating Escrow Card */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -6, 0] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
        className="relative z-10 w-36 h-[88px] rounded-2xl bg-gradient-to-br from-[#32104D] via-[#4D1E7A] to-[#6C35A6] p-3.5 text-white shadow-[0_14px_30px_-10px_rgba(50,16,77,0.45)]"
      >
        <div className="flex items-center justify-between mb-3">
          <span className="w-6 h-4 rounded bg-amber-300/85" />
          <svg viewBox="0 0 24 24" className="w-5 h-5 text-emerald-300" fill="none">
            <path
              d="M12 3.2L19 6.2V11.8C19 16.2 16 19.7 12 21C8 19.7 5 16.2 5 11.8V6.2L12 3.2Z"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <motion.path
              d="M8.8 12.1L11 14.3L15.4 9.8"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.1, repeat: reduced ? 0 : Infinity, repeatDelay: 2.6 }}
            />
          </svg>
        </div>
        <div className="space-y-1.5">
          <div className="h-2 w-20 rounded-full bg-white/75" />
          <div className="h-1.5 w-12 rounded-full bg-white/40" />
        </div>
      </motion.div>

      {/* Levitating Gold Naira Coin */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -8, 0] }}
        transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
        className="absolute right-2 top-3 z-20 w-10 h-10 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-[#32104D] font-extrabold text-base flex items-center justify-center shadow-lg border-2 border-white dark:border-[#191624]"
      >
        ₦
      </motion.div>
    </div>
  );
};
