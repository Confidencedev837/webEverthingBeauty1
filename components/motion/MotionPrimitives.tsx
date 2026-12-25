import React, { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';

/**
 * Shared spring presets tuned for responsive 60fps iOS-feel micro-interactions.
 * Always pair with GPU-composited properties (`transform`, `opacity`).
 */
export const MOTION_SPRINGS = {
  gentle: {
    type: 'spring' as const,
    stiffness: 280,
    damping: 28,
    mass: 0.9,
  },
  snappy: {
    type: 'spring' as const,
    stiffness: 440,
    damping: 32,
    mass: 0.75,
  },
  bouncy: {
    type: 'spring' as const,
    stiffness: 380,
    damping: 22,
    mass: 0.8,
  },
  smooth: {
    type: 'spring' as const,
    stiffness: 320,
    damping: 32,
    mass: 0.85,
  },
} as const;

export const MOTION_EASINGS = {
  appleEaseOut: [0.22, 1, 0.36, 1] as const,
  easeOut: [0.16, 1, 0.3, 1] as const,
  easeInOut: [0.4, 0, 0.2, 1] as const,
} as const;

/** Feature-detected light haptic tap for supported mobile devices. */
export function triggerHaptic(pattern: number | number[] = 10): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore vibration blocks when device/browser disallows haptics
    }
  }
}

export interface ParallaxLayerProps {
  children: React.ReactNode;
  /** Maximum vertical travel in pixels (default 14). */
  distance?: number;
  className?: string;
}

/**
 * Lightweight GPU-only vertical scroll parallax wrapper.
 * Automatically disables movement when the user prefers reduced motion.
 */
export const ParallaxLayer: React.FC<ParallaxLayerProps> = ({
  children,
  distance = 14,
  className = '',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });
  const y = useTransform(scrollYProgress, [0, 1], [distance, -distance]);

  return (
    <motion.div
      ref={containerRef}
      style={prefersReducedMotion ? undefined : { y, willChange: 'transform' }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export interface OrganicHeroBlobProps {
  className?: string;
}

/**
 * Restrained ambient brand plum/violet + subtle gold wash for editorial hero backgrounds.
 * Runs purely on GPU transform/opacity and pauses cleanly under reduced motion.
 */
export const OrganicHeroBlob: React.FC<OrganicHeroBlobProps> = ({ className = '' }) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      aria-hidden="true"
      animate={
        prefersReducedMotion
          ? undefined
          : {
              scale: [1, 1.06, 0.98, 1],
              x: [0, 12, -8, 0],
              y: [0, -10, 8, 0],
            }
      }
      transition={
        prefersReducedMotion
          ? undefined
          : {
              duration: 16,
              repeat: Infinity,
              ease: 'easeInOut',
            }
      }
      style={{
        background:
          'radial-gradient(circle at 35% 35%, rgba(108, 53, 166, 0.24) 0%, rgba(212, 168, 58, 0.12) 48%, rgba(108, 53, 166, 0) 74%)',
        willChange: 'transform',
      }}
      className={`pointer-events-none select-none rounded-full ${className}`}
    />
  );
};

export interface MicroParticleBurstProps {
  active: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const BURST_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
const BURST_COLORS = ['#FFFFFF', '#FBBF24', '#A78BCE', '#34D399'];

/**
 * Minimal geometric confirmation burst (circular dots only — zero emojis or sparkle shapes).
 */
export const MicroParticleBurst: React.FC<MicroParticleBurstProps> = ({
  active,
  size = 'md',
  className = '',
}) => {
  const prefersReducedMotion = useReducedMotion();
  if (!active || prefersReducedMotion) return null;

  const radius = size === 'sm' ? 22 : size === 'lg' ? 42 : 30;
  const dotSize = size === 'sm' ? 4 : size === 'lg' ? 6 : 5;

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${className}`}
    >
      {BURST_ANGLES.map((deg, idx) => {
        const rad = (deg * Math.PI) / 180;
        const dx = Math.cos(rad) * radius;
        const dy = Math.sin(rad) * radius;
        const color = BURST_COLORS[idx % BURST_COLORS.length];

        return (
          <motion.span
            key={deg}
            initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
            animate={{ x: dx, y: dy, scale: [0.4, 1.15, 0], opacity: [1, 1, 0] }}
            transition={{ duration: 0.55, ease: MOTION_EASINGS.appleEaseOut }}
            style={{
              width: dotSize,
              height: dotSize,
              backgroundColor: color,
              position: 'absolute',
              left: -dotSize / 2,
              top: -dotSize / 2,
              borderRadius: '9999px',
            }}
          />
        );
      })}
    </span>
  );
};
