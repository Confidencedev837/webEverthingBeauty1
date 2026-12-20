import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  KeyRound,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import { Booking } from '../../types';
import {
  requestBookingCompletionCode,
  verifyBookingCompletionCode,
} from '../../services/paymentService';
import { useSnackbar } from '../Snackbar';

interface CompletionPinFlowProps {
  booking: Booking;
  onOpenChat: () => void;
  onCompleted: (bookingId: string, completedAtIso: string) => void;
}

const IOS_SPRING = { type: 'spring' as const, stiffness: 380, damping: 30, mass: 0.85 };

export const CompletionPinFlow: React.FC<CompletionPinFlowProps> = ({
  booking,
  onOpenChat,
  onCompleted,
}) => {
  const { showSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion();

  const [step, setStep] = useState<'idle' | 'entering' | 'done'>('idle');
  const [requesting, setRequesting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [digits, setDigits] = useState<string[]>(['', '', '', '']);
  const [inlineError, setInlineError] = useState('');
  const [nudgeTick, setNudgeTick] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  const handleRequestCode = async (isResend = false) => {
    if (requesting || (isResend && cooldownSec > 0)) return;
    setRequesting(true);
    setInlineError('');

    const res = await requestBookingCompletionCode(booking.id);
    setRequesting(false);

    if (res.alreadyCompleted) {
      showSnackbar('This booking is already marked as completed.', 'info');
      onCompleted(booking.id, new Date().toISOString());
      return;
    }

    if (!res.success) {
      showSnackbar(res.error || 'Could not send completion code right now.', 'error');
      return;
    }

    setStep('entering');
    setCooldownSec(res.cooldownSeconds || 60);
    if (isResend) {
      setDigits(['', '', '', '']);
    }

    showSnackbar(
      res.alreadySentRecently
        ? res.message || 'Your client already has an active 4-digit code.'
        : `4-digit completion code sent to ${booking.customerName}'s email and dashboard.`,
      'success'
    );

    window.setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 140);
  };

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    setInlineError('');

    if (cleaned.length > 1) {
      // Handle pasting or autocomplete of all 4 digits
      const next = ['', '', '', ''];
      for (let i = 0; i < 4; i++) {
        next[i] = cleaned[i] || '';
      }
      setDigits(next);
      const focusIdx = Math.min(3, cleaned.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);

    if (cleaned && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      e.preventDefault();
      const next = [...digits];
      next[index - 1] = '';
      setDigits(next);
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 3) {
      inputRefs.current[index + 1]?.focus();
    } else if (e.key === 'Enter' && digits.join('').length === 4) {
      e.preventDefault();
      void handleVerify();
    }
  };

  const handleVerify = async () => {
    const code = digits.join('');
    if (code.length !== 4 || verifying) {
      setInlineError('Enter all 4 digits from your client.');
      setNudgeTick((n) => n + 1);
      return;
    }

    setVerifying(true);
    setInlineError('');
    const res = await verifyBookingCompletionCode(booking.id, code);
    setVerifying(false);

    if (!res.success) {
      setInlineError(res.error || 'That code does not match. Ask your client to double-check.');
      setNudgeTick((n) => n + 1);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([25, 35, 25]);
      }
      return;
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(14);
    }

    setStep('done');
    const verifiedNgn =
      typeof booking.amountPaidKobo === 'number' && booking.amountPaidKobo > 0
        ? Math.round(booking.amountPaidKobo / 100)
        : booking.price || 0;

    showSnackbar(
      `Service completed! ₦${verifiedNgn.toLocaleString()} is now in Your Balance and unlocks for withdrawal in 2 hours.`,
      'success'
    );

    const completedAtIso = res.completed_at || new Date().toISOString();
    window.setTimeout(() => {
      onCompleted(booking.id, completedAtIso);
    }, 320);
  };

  const isCodeComplete = digits.every((d) => d.length === 1);

  return (
    <div className="space-y-3 sm:pl-16 md:pl-[72px]">
      {/* Primary Action Row — strictly max 2 buttons */}
      <div className="flex items-center gap-2.5">
        {step === 'idle' ? (
          <motion.button
            type="button"
            disabled={requesting}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 520, damping: 24 }}
            onClick={() => void handleRequestCode(false)}
            className="flex-1 sm:flex-none min-h-[44px] px-5 sm:px-6 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-60 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {requesting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Sending Code...</span>
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Service Completed — Request Code</span>
              </>
            )}
          </motion.button>
        ) : step === 'entering' ? (
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
            onClick={() => setStep('idle')}
            className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-full bg-amber-400/20 text-amber-900 dark:text-amber-200 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Enter 4-Digit Code Below</span>
          </motion.button>
        ) : (
          <div className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Completed &amp; Added to Balance</span>
          </div>
        )}

        <motion.button
          type="button"
          whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
          onClick={onOpenChat}
          className="min-h-[44px] px-5 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-brand-primary dark:text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
          aria-label={`Message ${booking.customerName}`}
        >
          <MessageSquare className="w-4 h-4 text-brand-interactive" />
          <span>Chat</span>
        </motion.button>
      </div>

      {/* Smoothly Morphing Inline 4-Digit Code Entry */}
      <AnimatePresence initial={false}>
        {step === 'entering' && (
          <motion.div
            key="pin-drawer"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
            transition={IOS_SPRING}
            className="overflow-hidden"
          >
            <div className="pt-2 pb-1 border-l-2 border-amber-400 pl-4 space-y-3.5">
              <div>
                <p className="text-xs sm:text-sm font-bold text-[#191521] dark:text-white">
                  Enter {booking.customerName}&apos;s 4-digit completion code
                </p>
                <p className="text-xs text-[#6E657A] dark:text-[#9892A8] mt-0.5 leading-relaxed">
                  We sent the code to their email and dashboard. Confirming it closes the booking and starts your 2-hour payout countdown immediately.
                </p>
              </div>

              <motion.div
                key={nudgeTick}
                animate={
                  nudgeTick > 0 && !prefersReducedMotion
                    ? { x: [0, -6, 6, -4, 4, 0] }
                    : { x: 0 }
                }
                transition={{ duration: 0.34 }}
                className="flex items-center gap-2.5"
              >
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    maxLength={4}
                    value={digit}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                    aria-label={`Completion code digit ${idx + 1}`}
                    className={`w-12 h-13 sm:w-14 sm:h-14 text-center text-xl sm:text-2xl font-extrabold tabular-nums rounded-2xl border transition-all outline-none bg-white dark:bg-[#14141A] text-[#191521] dark:text-white ${
                      inlineError
                        ? 'border-rose-500 focus:ring-2 focus:ring-rose-500/30'
                        : digit
                          ? 'border-amber-400 dark:border-amber-400/80 ring-2 ring-amber-400/20'
                          : 'border-[#E2D8EE] dark:border-white/[0.12] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/25'
                    }`}
                  />
                ))}
              </motion.div>

              {inlineError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {inlineError}
                </p>
              )}

              {/* Max 2 actions on one row */}
              <div className="flex items-center gap-2.5 pt-0.5">
                <motion.button
                  type="button"
                  disabled={!isCodeComplete || verifying}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                  onClick={() => void handleVerify()}
                  className="min-h-[44px] px-6 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Confirming...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Confirm &amp; Complete</span>
                    </>
                  )}
                </motion.button>

                <button
                  type="button"
                  onClick={() => {
                    setStep('idle');
                    setInlineError('');
                  }}
                  className="min-h-[44px] px-4 rounded-full text-xs font-bold text-[#6E657A] dark:text-[#A09BAE] hover:text-[#191521] dark:hover:text-white transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>

              {/* Quiet resend row below */}
              <div className="pt-0.5">
                <button
                  type="button"
                  disabled={requesting || cooldownSec > 0}
                  onClick={() => void handleRequestCode(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] hover:text-brand-interactive disabled:opacity-55 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${requesting ? 'animate-spin' : ''}`} />
                  <span>
                    {cooldownSec > 0
                      ? `Resend Code in ${cooldownSec}s`
                      : 'Resend Code to Client'}
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
