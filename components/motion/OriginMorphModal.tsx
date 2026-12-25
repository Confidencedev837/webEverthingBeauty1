import React, { useMemo, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  IOS_MORPH_SPRING,
  IOS_MORPH_BACKDROP,
  MorphOriginSnapshot,
  computeOriginMorphKeyframes,
  getRecentMorphOrigin,
  refreshMorphOrigin,
} from './iosMorph';

export interface OriginMorphModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Layout placement: 'center' for dialogs/popups, 'bottom-sheet' for mobile-bottom / desktop-center sheets, 'right-drawer' for chat panes. */
  placement?: 'center' | 'bottom-sheet' | 'right-drawer';
  /** Estimated width & height in px used for exact origin-to-modal FLIP vector math before paint. */
  estimatedWidth?: number;
  estimatedHeight?: number;
  /** Target resting corner radius in px (e.g. 24 for rounded-3xl, 32 for rounded-[2rem]). */
  targetRadius?: number;
  /** Optional explicit layoutId if the trigger button shares the exact same LayoutGroup. */
  layoutId?: string;
  /** Additional classes for the morphing surface container. */
  surfaceClassName?: string;
  /** Backdrop z-index class (default: 'z-[90]'). */
  zIndexClass?: string;
  /** Prevent backdrop click dismiss while an async request is running. */
  disableBackdropClose?: boolean;
  /** Enable vertical drag-to-dismiss on mobile bottom sheets. */
  enableSwipeDown?: boolean;
  role?: 'dialog' | 'alertdialog';
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
}

/**
 * Reusable iOS-style morphing modal/sheet wrapper.
 * Automatically stretches out of the exact tapped button's position, size, and
 * corner roundness with spring physics, shrinks smoothly back into that exact
 * button on close, and can be interrupted halfway in either direction.
 */
const OriginMorphModal: React.FC<OriginMorphModalProps> = ({
  isOpen,
  onClose,
  children,
  placement = 'center',
  estimatedWidth = 448,
  estimatedHeight = 360,
  targetRadius = 28,
  layoutId,
  surfaceClassName = '',
  zIndexClass = 'z-[90]',
  disableBackdropClose = false,
  enableSwipeDown = false,
  role = 'dialog',
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
}) => {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const originRef = useRef<MorphOriginSnapshot | null>(null);
  const wasOpenRef = useRef(false);

  // Capture trigger geometry synchronously on the exact render that opens the modal,
  // and refresh its live DOM position when closing so exit shrinks to the exact spot.
  if (isOpen && !wasOpenRef.current) {
    originRef.current = getRecentMorphOrigin();
    wasOpenRef.current = true;
  } else if (!isOpen && wasOpenRef.current) {
    originRef.current = refreshMorphOrigin(originRef.current);
    wasOpenRef.current = false;
  }

  const keyframes = useMemo(() => {
    if (prefersReducedMotion) {
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      };
    }
    return computeOriginMorphKeyframes(originRef.current, {
      targetWidth: estimatedWidth,
      targetHeight: estimatedHeight,
      targetPlacement: placement,
    });
  }, [isOpen, prefersReducedMotion, estimatedWidth, estimatedHeight, placement]);

  const useSharedLayout = Boolean(layoutId && !prefersReducedMotion);
  const alignmentClasses =
    placement === 'right-drawer'
      ? 'justify-end items-stretch p-0'
      : placement === 'bottom-sheet'
        ? 'items-end sm:items-center justify-center p-0 sm:p-4'
        : 'items-center justify-center p-4';

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className={`fixed inset-0 ${zIndexClass} flex ${alignmentClasses}`}
          role={role}
          aria-modal="true"
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
        >
          {/* Frosted Backdrop Veil */}
          <motion.div
            key="origin-morph-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={IOS_MORPH_BACKDROP}
            onClick={() => {
              if (!disableBackdropClose) onClose();
            }}
            className="fixed inset-0 bg-black/55 backdrop-blur-sm"
          />

          {/* Morphing Surface */}
          <motion.div
            key="origin-morph-surface"
            layoutId={useSharedLayout ? layoutId : undefined}
            initial={useSharedLayout ? false : keyframes.initial}
            animate={keyframes.animate}
            exit={useSharedLayout ? undefined : keyframes.exit}
            transition={prefersReducedMotion ? { duration: 0.14 } : IOS_MORPH_SPRING}
            drag={enableSwipeDown && !prefersReducedMotion ? 'y' : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.35 }}
            onDragEnd={(_, info) => {
              if (enableSwipeDown && !disableBackdropClose && (info.offset.y > 105 || info.velocity.y > 480)) {
                onClose();
              }
            }}
            style={{ willChange: 'transform, opacity' }}
            className={`relative z-10 transform-gpu ${surfaceClassName}`}
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default OriginMorphModal;
