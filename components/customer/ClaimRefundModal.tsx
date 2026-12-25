import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShieldCheck, Building, CreditCard, User, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Booking } from '../../types';
import {
  SUPPORTED_NIGERIAN_BANKS,
  claimBookingRefund,
} from '../../services/paymentService';
import { humanizeError } from '../../services/errorFormatter';

interface ClaimRefundModalProps {
  booking: Booking | null;
  defaultAccountName?: string;
  onClose: () => void;
  onRefundCompleted: (bookingId: string, refundReference: string) => void;
}

const ClaimRefundModal: React.FC<ClaimRefundModalProps> = ({
  booking,
  defaultAccountName = '',
  onClose,
  onRefundCompleted,
}) => {
  const [mode, setMode] = useState<'instant_bank_transfer' | 'original_channel'>(
    'instant_bank_transfer'
  );
  const [bankName, setBankName] = useState<string>(SUPPORTED_NIGERIAN_BANKS[0]);
  const [accountNumber, setAccountNumber] = useState<string>('');
  const [accountName, setAccountName] = useState<string>(defaultAccountName);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    setMode('instant_bank_transfer');
    setBankName(SUPPORTED_NIGERIAN_BANKS[0]);
    setAccountNumber('');
    setAccountName(defaultAccountName);
    setError('');
  }, [booking?.id, defaultAccountName]);

  useEffect(() => {
    if (!booking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [booking, submitting, onClose]);

  if (!booking) return null;

  const refundNgn =
    typeof booking.amountPaidKobo === 'number' && booking.amountPaidKobo > 0
      ? Math.round(booking.amountPaidKobo / 100)
      : booking.price || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'instant_bank_transfer') {
      if (accountNumber.trim().length !== 10) {
        setError('Please enter your exact 10-digit bank account number.');
        return;
      }
      if (accountName.trim().length < 3) {
        setError('Enter the full name on your bank account.');
        return;
      }
    }

    setSubmitting(true);
    const res = await claimBookingRefund({
      bookingId: booking.id,
      mode,
      bankName: mode === 'instant_bank_transfer' ? bankName : undefined,
      accountNumber: mode === 'instant_bank_transfer' ? accountNumber.trim() : undefined,
      accountName: mode === 'instant_bank_transfer' ? accountName.trim() : undefined,
    });
    setSubmitting(false);

    if (res.success) {
      onRefundCompleted(booking.id, res.refundReference || 'REFUNDED');
      onClose();
    } else {
      setError(
        humanizeError(res.error, 'We could not complete your refund right now. Please try again.')
      );
    }
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="claim-refund-title"
      >
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 400, damping: 30 }}
          className="w-full sm:max-w-md bg-white dark:bg-[#16151C] rounded-t-3xl sm:rounded-3xl border border-[#E5DDF2] dark:border-white/10 shadow-2xl overflow-hidden"
        >
          <div className="p-5 sm:p-6 border-b border-[#EFEAF6] dark:border-white/[0.08] flex items-center justify-between gap-3">
            <div>
              <h2
                id="claim-refund-title"
                className="text-lg font-bold text-[#191521] dark:text-white leading-tight"
              >
                Claim Your ₦{refundNgn.toLocaleString()} Escrow Refund
              </h2>
              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                {booking.serviceName} · #{booking.id.slice(0, 8).toUpperCase()}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              aria-label="Close refund dialog"
              className="w-9 h-9 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center text-[#6C757D] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
            {/* Method Selector */}
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode('instant_bank_transfer');
                  setError('');
                }}
                className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${mode === 'instant_bank_transfer'
                  ? 'border-brand-interactive bg-brand-interactive/[0.07] dark:bg-brand-interactive/15'
                  : 'border-[#E5DDF2] dark:border-white/10 hover:border-brand-interactive/40'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#191521] dark:text-white">
                    Instant Bank Transfer (Recommended)
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                    Under 60s
                  </span>
                </div>
                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1 leading-relaxed">
                  Sends your money straight to your PalmPay, OPay, Kuda, Moniepoint, GTBank, or any Nigerian bank account without waiting on slow card reversals.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('original_channel');
                  setError('');
                }}
                className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${mode === 'original_channel'
                  ? 'border-brand-interactive bg-brand-interactive/[0.07] dark:bg-brand-interactive/15'
                  : 'border-[#E5DDF2] dark:border-white/10 hover:border-brand-interactive/40'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#191521] dark:text-white">
                    Original Payment Card Reversal
                  </span>
                  <span className="text-[11px] font-semibold text-[#6E677D] dark:text-[#9690A6]">
                    3–10 working days
                  </span>
                </div>
                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1 leading-relaxed">
                  Sends the refund back to the card you paid with. Virtual debit cards on fintech apps can take 10–15 working days to reflect.
                </p>
              </button>
            </div>

            {mode === 'instant_bank_transfer' && (
              <div className="space-y-3 pt-1">
                <div>
                  <label
                    htmlFor="refund-bank-select"
                    className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] flex items-center gap-1.5 mb-1.5"
                  >
                    <Building className="w-3.5 h-3.5 text-brand-interactive" />
                    <span>Your Nigerian Bank or Wallet</span>
                  </label>
                  <select
                    id="refund-bank-select"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F6F3FB] dark:bg-[#201D29] border border-[#E5DDF2] dark:border-white/10 text-sm font-semibold text-[#191521] dark:text-white outline-none focus:border-brand-interactive"
                  >
                    {SUPPORTED_NIGERIAN_BANKS.map((bank) => (
                      <option key={bank} value={bank}>
                        {bank}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="refund-account-number"
                    className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] flex items-center gap-1.5 mb-1.5"
                  >
                    <CreditCard className="w-3.5 h-3.5 text-brand-interactive" />
                    <span>10-Digit Account Number</span>
                  </label>
                  <input
                    id="refund-account-number"
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="e.g. 8012345678"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F6F3FB] dark:bg-[#201D29] border border-[#E5DDF2] dark:border-white/10 text-sm font-bold tracking-wider tabular-nums text-[#191521] dark:text-white outline-none focus:border-brand-interactive"
                  />
                </div>

                <div>
                  <label
                    htmlFor="refund-account-name"
                    className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] flex items-center gap-1.5 mb-1.5"
                  >
                    <User className="w-3.5 h-3.5 text-brand-interactive" />
                    <span>Account Holder Full Name</span>
                  </label>
                  <input
                    id="refund-account-name"
                    type="text"
                    placeholder="Exact name on your bank account"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F6F3FB] dark:bg-[#201D29] border border-[#E5DDF2] dark:border-white/10 text-sm font-semibold text-[#191521] dark:text-white outline-none focus:border-brand-interactive"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="p-3 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/20 flex items-center gap-2.5 text-[11.5px] text-emerald-800 dark:text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>100% of your ₦{refundNgn.toLocaleString()} protected payment is returned with zero deduction.</span>
            </div>

            <div className="pt-1 flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-xs sm:text-sm font-semibold text-[#191521] dark:text-white cursor-pointer"
              >
                Go Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Sending Refund...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {mode === 'instant_bank_transfer'
                        ? 'Send Refund to My Account'
                        : 'Process Card Reversal'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default ClaimRefundModal;
