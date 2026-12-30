import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, X } from 'lucide-react';

interface AgentSafetyNoticeProps {
  onDismiss: () => void;
}

/**
 * Quiet, static, single-row safety reminder shown at the top of the Beauty Agent
 * dashboard. Deliberately has no animation, pop-up, badge, or warning colours so it
 * never competes with daily bookings or tasks.
 */
export const AgentSafetyNotice: React.FC<AgentSafetyNoticeProps> = ({ onDismiss }) => {
  return (
    <aside
      aria-label="Beauty Agent safety tips"
      className="mb-5 sm:mb-6 flex items-center justify-between gap-2 rounded-2xl bg-brand-surface/75 dark:bg-white/[0.04] border border-brand-interactive/12 dark:border-white/[0.08] pl-3.5 pr-1.5 py-1"
    >
      <Link
        to="/agent-safety"
        className="flex-1 min-w-0 min-h-[44px] py-2 inline-flex items-center gap-2.5 text-xs sm:text-sm text-[#32104D] dark:text-[#E5DEF0] rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-interactive"
      >
        <ShieldCheck
          className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0"
          aria-hidden="true"
        />
        <span className="leading-snug break-words">
          Stay safe while you work.{' '}
          <span className="font-semibold text-brand-interactive dark:text-brand-accent underline underline-offset-4 decoration-brand-interactive/40 dark:decoration-brand-accent/45">
            Read our safety tips.
          </span>
        </span>
      </Link>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Close safety tips notice"
        className="min-w-[44px] min-h-[44px] shrink-0 inline-flex items-center justify-center rounded-xl text-[#6E657A] dark:text-[#9892A8] hover:text-[#191521] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-interactive cursor-pointer"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </aside>
  );
};

export default AgentSafetyNotice;
