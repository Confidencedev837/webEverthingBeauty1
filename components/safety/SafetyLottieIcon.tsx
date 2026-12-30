import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ShieldCheck,
  KeyRound,
  Wallet,
  MessageCircle,
  Sun,
  HeartHandshake,
  Eye,
  LifeBuoy,
  Check,
  Lock,
} from 'lucide-react';

export type SafetyLottieVariant =
  | 'hero'
  | 'account'
  | 'payments'
  | 'in-app'
  | 'visits'
  | 'phrases'
  | 'signs'
  | 'support';

interface SafetyLottieIconProps {
  variant: SafetyLottieVariant;
  /** Compact size for section headers; hero size for page top */
  size?: 'sm' | 'lg';
  /** User-controlled pause state for WCAG 2.2.2 compliance */
  paused?: boolean;
}

/**
 * Minimalist, friendly looping vector compositions modeled after the app's
 * LottieEmptyState pattern (compositor-only transform/opacity, zero external packages).
 * Strictly decorative (`aria-hidden="true"`) and stops cleanly on reduced motion or pause.
 */
export const SafetyLottieIcon: React.FC<SafetyLottieIconProps> = ({
  variant,
  size = 'sm',
  paused = false,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isStatic = Boolean(prefersReducedMotion || paused);

  if (variant === 'hero' || size === 'lg') {
    return (
      <div
        aria-hidden="true"
        className="relative w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center shrink-0 select-none"
      >
        {/* Soft calming outer ring */}
        <motion.div
          animate={
            isStatic
              ? { scale: 1, opacity: 0.4 }
              : { scale: [0.94, 1.08, 0.94], opacity: [0.45, 0.18, 0.45] }
          }
          transition={
            isStatic
              ? { duration: 0 }
              : { duration: 5.5, repeat: Infinity, ease: 'easeInOut' }
          }
          className="absolute inset-0 rounded-full border border-brand-interactive/25 dark:border-brand-accent/25"
        />

        {/* Delicate orbiting dot */}
        <motion.div
          animate={isStatic ? { rotate: 0 } : { rotate: 360 }}
          transition={
            isStatic
              ? { duration: 0 }
              : { duration: 16, repeat: Infinity, ease: 'linear' }
          }
          className="absolute inset-1.5"
        >
          <span className="block w-2 h-2 rounded-full bg-brand-interactive/65 dark:bg-brand-accent/75 mx-auto" />
        </motion.div>

        {/* Center soft circle */}
        <motion.div
          animate={isStatic ? { y: 0 } : { y: [0, -4, 0] }}
          transition={
            isStatic
              ? { duration: 0 }
              : { duration: 4.2, repeat: Infinity, ease: 'easeInOut' }
          }
          className="relative w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full bg-brand-surface dark:bg-brand-interactive/15 border border-brand-interactive/15 dark:border-brand-accent/25 flex items-center justify-center"
        >
          <ShieldCheck className="w-8 h-8 sm:w-9 sm:h-9 text-brand-interactive dark:text-brand-accent stroke-[1.75]" />
          <motion.span
            animate={isStatic ? { scale: 1 } : { scale: [1, 1.12, 1] }}
            transition={
              isStatic
                ? { duration: 0 }
                : { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }
            }
            className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-brand-background dark:ring-[#0D0D0D]"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
          </motion.span>
        </motion.div>
      </div>
    );
  }

  // Calm section-level minimalist animated icons (48x48)
  const palette: Record<
    Exclude<SafetyLottieVariant, 'hero'>,
    {
      bg: string;
      ring: string;
      iconColor: string;
      dot: string;
    }
  > = {
    account: {
      bg: 'bg-brand-surface dark:bg-brand-interactive/15',
      ring: 'border-brand-interactive/20 dark:border-brand-accent/25',
      iconColor: 'text-brand-interactive dark:text-brand-accent',
      dot: 'bg-brand-interactive/60 dark:bg-brand-accent/70',
    },
    payments: {
      bg: 'bg-emerald-500/[0.08] dark:bg-emerald-400/12',
      ring: 'border-emerald-500/20 dark:border-emerald-400/25',
      iconColor: 'text-emerald-700 dark:text-emerald-300',
      dot: 'bg-emerald-500/70 dark:bg-emerald-400/75',
    },
    'in-app': {
      bg: 'bg-sky-500/[0.08] dark:bg-sky-400/12',
      ring: 'border-sky-500/20 dark:border-sky-400/25',
      iconColor: 'text-sky-700 dark:text-sky-300',
      dot: 'bg-sky-500/70 dark:bg-sky-400/75',
    },
    visits: {
      bg: 'bg-amber-500/[0.09] dark:bg-amber-400/12',
      ring: 'border-amber-500/20 dark:border-amber-400/25',
      iconColor: 'text-amber-700 dark:text-amber-300',
      dot: 'bg-amber-500/70 dark:bg-amber-400/75',
    },
    phrases: {
      bg: 'bg-brand-surface dark:bg-brand-interactive/15',
      ring: 'border-brand-interactive/20 dark:border-brand-accent/25',
      iconColor: 'text-brand-interactive dark:text-brand-accent',
      dot: 'bg-brand-interactive/60 dark:bg-brand-accent/70',
    },
    signs: {
      bg: 'bg-slate-500/[0.08] dark:bg-white/[0.07]',
      ring: 'border-slate-500/20 dark:border-white/15',
      iconColor: 'text-[#32104D] dark:text-[#D5C5EC]',
      dot: 'bg-brand-interactive/55 dark:bg-brand-accent/65',
    },
    support: {
      bg: 'bg-emerald-500/[0.08] dark:bg-emerald-400/12',
      ring: 'border-emerald-500/20 dark:border-emerald-400/25',
      iconColor: 'text-emerald-700 dark:text-emerald-300',
      dot: 'bg-emerald-500/70 dark:bg-emerald-400/75',
    },
  };

  const styles = palette[variant];

  const renderGlyph = () => {
    switch (variant) {
      case 'account':
        return (
          <motion.div
            animate={isStatic ? { rotate: 0 } : { rotate: [0, -8, 6, 0] }}
            transition={
              isStatic
                ? { duration: 0 }
                : { duration: 4.6, repeat: Infinity, ease: 'easeInOut' }
            }
          >
            <KeyRound className={`w-5 h-5 ${styles.iconColor} stroke-[1.85]`} />
          </motion.div>
        );
      case 'payments':
        return (
          <motion.div
            animate={isStatic ? { y: 0 } : { y: [0, -2.5, 0] }}
            transition={
              isStatic
                ? { duration: 0 }
                : { duration: 3.8, repeat: Infinity, ease: 'easeInOut' }
            }
          >
            <Wallet className={`w-5 h-5 ${styles.iconColor} stroke-[1.85]`} />
          </motion.div>
        );
      case 'in-app':
        return (
          <motion.div
            animate={isStatic ? { scale: 1 } : { scale: [1, 1.07, 1] }}
            transition={
              isStatic
                ? { duration: 0 }
                : { duration: 4, repeat: Infinity, ease: 'easeInOut' }
            }
          >
            <MessageCircle className={`w-5 h-5 ${styles.iconColor} stroke-[1.85]`} />
          </motion.div>
        );
      case 'visits':
        return (
          <motion.div
            animate={isStatic ? { rotate: 0 } : { rotate: 360 }}
            transition={
              isStatic
                ? { duration: 0 }
                : { duration: 22, repeat: Infinity, ease: 'linear' }
            }
          >
            <Sun className={`w-5 h-5 ${styles.iconColor} stroke-[1.85]`} />
          </motion.div>
        );
      case 'phrases':
        return (
          <motion.div
            animate={isStatic ? { scale: 1 } : { scale: [1, 1.06, 1] }}
            transition={
              isStatic
                ? { duration: 0 }
                : { duration: 4.4, repeat: Infinity, ease: 'easeInOut' }
            }
          >
            <HeartHandshake className={`w-5 h-5 ${styles.iconColor} stroke-[1.85]`} />
          </motion.div>
        );
      case 'signs':
        return (
          <motion.div
            animate={isStatic ? { scale: 1 } : { scale: [1, 1.05, 1] }}
            transition={
              isStatic
                ? { duration: 0 }
                : { duration: 4.8, repeat: Infinity, ease: 'easeInOut' }
            }
          >
            <Eye className={`w-5 h-5 ${styles.iconColor} stroke-[1.85]`} />
          </motion.div>
        );
      case 'support':
        return (
          <motion.div
            animate={isStatic ? { rotate: 0 } : { rotate: [0, 10, -10, 0] }}
            transition={
              isStatic
                ? { duration: 0 }
                : { duration: 5.2, repeat: Infinity, ease: 'easeInOut' }
            }
          >
            <LifeBuoy className={`w-5 h-5 ${styles.iconColor} stroke-[1.85]`} />
          </motion.div>
        );
      default:
        return <Lock className={`w-5 h-5 ${styles.iconColor} stroke-[1.85]`} />;
    }
  };

  return (
    <div
      aria-hidden="true"
      className="relative w-12 h-12 flex items-center justify-center shrink-0 select-none"
    >
      <motion.span
        animate={
          isStatic
            ? { scale: 1, opacity: 0.45 }
            : { scale: [0.96, 1.1, 0.96], opacity: [0.5, 0.16, 0.5] }
        }
        transition={
          isStatic
            ? { duration: 0 }
            : { duration: 5, repeat: Infinity, ease: 'easeInOut' }
        }
        className={`absolute inset-0 rounded-full border ${styles.ring}`}
      />
      <div
        className={`relative w-10 h-10 rounded-full ${styles.bg} flex items-center justify-center`}
      >
        {renderGlyph()}
      </div>
      <motion.span
        animate={isStatic ? { opacity: 0.7 } : { opacity: [0.4, 0.9, 0.4] }}
        transition={
          isStatic
            ? { duration: 0 }
            : { duration: 3.6, repeat: Infinity, ease: 'easeInOut' }
        }
        className={`absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full ${styles.dot}`}
      />
    </div>
  );
};

export default SafetyLottieIcon;
