import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Service } from '../../types';
import ServiceCreatorFlow from './ServiceCreatorFlow';

interface CreateServiceModalProps {
  agentId: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (createdService: Partial<Service>) => void;
}

/**
 * Unified iOS-spring sheet wrapper around ServiceCreatorFlow so every "Add Service"
 * trigger across Agent Dashboard, Profile Studio, and /agent/create-service shares
 * the exact same step-by-step experience.
 */
const CreateServiceModal: React.FC<CreateServiceModalProps> = ({
  agentId,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [closeRequestTick, setCloseRequestTick] = useState(0);

  // Reset tick whenever modal re-opens
  useEffect(() => {
    if (isOpen) setCloseRequestTick(0);
  }, [isOpen]);

  // Lock background scroll & support Escape key cleanly while sheet is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCloseRequestTick((t) => t + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create new service"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={() => setCloseRequestTick((t) => t + 1)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          {/* Morphing Bottom Sheet (mobile) / Centered Sheet (desktop) */}
          <motion.div
            initial={{ opacity: 0, y: 48, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.85 }}
            className="relative z-10 w-full sm:max-w-xl bg-brand-background dark:bg-[#111111] rounded-t-[2rem] sm:rounded-[2rem] border-t sm:border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[93dvh] sm:max-h-[88vh]"
          >
            {/* Subtle iOS drag grabber bar on phone */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
              <div className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/20" />
            </div>

            <ServiceCreatorFlow
              agentId={agentId}
              mode="modal"
              onClose={onClose}
              onSuccess={onSuccess}
              closeRequestTick={closeRequestTick}
            />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default CreateServiceModal;
