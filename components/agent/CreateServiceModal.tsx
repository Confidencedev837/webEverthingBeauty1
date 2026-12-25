import React, { useEffect, useState } from 'react';
import { Service } from '../../types';
import ServiceCreatorFlow from './ServiceCreatorFlow';
import OriginMorphModal from '../motion/OriginMorphModal';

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
    <OriginMorphModal
      isOpen={isOpen}
      onClose={() => setCloseRequestTick((t) => t + 1)}
      placement="bottom-sheet"
      estimatedWidth={576}
      estimatedHeight={640}
      targetRadius={32}
      zIndexClass="z-50"
      ariaLabel="Create new service"
      surfaceClassName="w-full sm:max-w-xl bg-brand-background dark:bg-[#111111] rounded-t-[2rem] sm:rounded-[2rem] border-t sm:border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[93dvh] sm:max-h-[88vh]"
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
    </OriginMorphModal>
  );
};

export default CreateServiceModal;
