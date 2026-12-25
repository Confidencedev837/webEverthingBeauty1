import React from 'react';
import { ShieldAlert } from 'lucide-react';

interface AuthenticWorkNoticeProps {
  /** Tighter spacing for small upload modals (e.g. cover banner or quick media picker) */
  compact?: boolean;
  /** Optional interactive element rendered right beneath the note (e.g. confirmation checkbox) */
  children?: React.ReactNode;
  className?: string;
}

/**
 * Clean, card-free left-accent notice reminding beauty specialists to upload
 * genuine photos and videos of their own work rather than AI-generated media.
 */
export const AuthenticWorkNotice: React.FC<AuthenticWorkNoticeProps> = ({
  compact = false,
  children,
  className = '',
}) => {
  return (
    <div
      className={`border-l-2 border-amber-400 dark:border-amber-400/80 pl-3.5 py-0.5 ${
        compact ? 'space-y-1' : 'space-y-1.5'
      } ${className}`}
    >
      <div className="flex items-start gap-2">
        <ShieldAlert
          className={`${
            compact ? 'w-3.5 h-3.5 mt-0.5' : 'w-4 h-4 mt-0.5'
          } text-amber-500 dark:text-amber-400 shrink-0`}
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1">
          <p
            className={`${
              compact ? 'text-xs' : 'text-xs sm:text-sm'
            } font-bold text-[#191521] dark:text-white leading-snug`}
          >
            {compact
              ? 'Real photos and clips only — skip AI-generated media'
              : 'Show your real work — skip AI-generated photos and videos'}
          </p>
          <p className="text-xs text-[#6E657A] dark:text-[#A39CB2] leading-relaxed">
            {compact ? (
              <>
                AI-generated videos or photos bring the wrong leads and can get your account banned.
                Customers book faster when they see your genuine results.
              </>
            ) : (
              <>
                Customers book you for the finish you deliver in person. Uploading AI-generated videos
                or photos, stock shots, or someone else&apos;s work attracts bad leads, disappoints
                customers, and can lead to your account being banned. Clear, real shots of your own
                craft always bring better bookings.
              </>
            )}
          </p>
        </div>
      </div>

      {children && <div className="pt-2">{children}</div>}
    </div>
  );
};

export default AuthenticWorkNotice;
