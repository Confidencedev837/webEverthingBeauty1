import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ShieldCheck,
  CreditCard,
  Copy,
  Check,
  RotateCcw,
  ChevronRight,
  Info,
  Lock,
} from 'lucide-react';
import { Booking, BookingStatus, PaymentTransactionRecord } from '../../types';
import { formatHumanDate, isUnpaidBookingExpired } from '../../services/dateFormatter';
import { AnimatedWalletEmptyScene } from './CustomerMotionIcons';

interface CustomerWalletViewProps {
  bookings: Booking[];
  transactions: PaymentTransactionRecord[];
  payingBookingId: string | null;
  onPayNow: (booking: Booking) => void;
  onClaimRefund: (booking: Booking) => void;
  onInspectBooking: (booking: Booking, layoutId?: string) => void;
}

const formatChannel = (channel?: string): string => {
  switch ((channel || '').toLowerCase()) {
    case 'card':
      return 'Debit card';
    case 'bank_transfer':
    case 'dedicated_nuban':
    case 'bank':
      return 'Bank transfer';
    case 'ussd':
      return 'USSD';
    case 'mobile_money':
      return 'Mobile money';
    default:
      return 'Paystack';
  }
};

const CustomerWalletView: React.FC<CustomerWalletViewProps> = ({
  bookings,
  transactions,
  payingBookingId,
  onPayNow,
  onClaimRefund,
  onInspectBooking,
}) => {
  const [copiedRef, setCopiedRef] = useState<string | null>(null);
  const [showProtectionGuide, setShowProtectionGuide] = useState<boolean>(false);
  const prefersReducedMotion = useReducedMotion();

  const bookingMap = useMemo(() => {
    const map = new Map<string, Booking>();
    bookings.forEach((b) => map.set(b.id, b));
    return map;
  }, [bookings]);

  const summary = useMemo(() => {
    let protectedActiveNgn = 0;
    let totalPaidNgn = 0;
    let totalRefundedNgn = 0;
    const countedRefundBookingIds = new Set<string>();

    for (const b of bookings) {
      const paidNgn =
        typeof b.amountPaidKobo === 'number' && b.amountPaidKobo > 0
          ? Math.round(b.amountPaidKobo / 100)
          : Math.round(b.price || 0);

      if (b.paymentStatus === 'paid' && paidNgn > 0) {
        totalPaidNgn += paidNgn;
        if (b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED) {
          protectedActiveNgn += paidNgn;
        }
      } else if (b.paymentStatus === 'refunded' && paidNgn > 0) {
        totalRefundedNgn += paidNgn;
        countedRefundBookingIds.add(b.id);
      }
    }

    // Also include verified refunded transactions for any booking not yet counted above
    for (const tx of transactions) {
      if (tx.status === 'refunded' && tx.amountKobo > 0 && !countedRefundBookingIds.has(tx.bookingId)) {
        totalRefundedNgn += Math.round(tx.amountKobo / 100);
        if (tx.bookingId) countedRefundBookingIds.add(tx.bookingId);
      }
    }

    return { protectedActiveNgn, totalPaidNgn, totalRefundedNgn };
  }, [bookings, transactions]);

  const unpaidActiveBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          (b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED) &&
          b.paymentStatus !== 'paid' &&
          !isUnpaidBookingExpired(b)
      ),
    [bookings]
  );

  const refundReadyBookings = useMemo(
    () => bookings.filter((b) => b.paymentStatus === 'refund_pending'),
    [bookings]
  );

  // Merge verified transactions with bookings that have payment/refund records so receipts always appear
  const receiptRows = useMemo(() => {
    const seenRefs = new Set<string>();
    const items: Array<{
      id: string;
      reference: string;
      booking?: Booking;
      title: string;
      subtitle: string;
      amountNgn: number;
      status: 'paid' | 'refunded' | 'refund_pending' | 'pending' | 'failed';
      dateIso: string;
    }> = [];

    for (const tx of transactions) {
      if (tx.status === 'initialized' && !tx.paidAt) continue;
      seenRefs.add(tx.reference);
      const b = bookingMap.get(tx.bookingId);
      items.push({
        id: tx.id,
        reference: tx.reference,
        booking: b,
        title: b?.serviceName || 'Beauty appointment',
        subtitle: `${b?.agentName ? `with ${b.agentName} · ` : ''}${formatChannel(tx.channel)}`,
        amountNgn: Math.round(tx.amountKobo / 100),
        status:
          tx.status === 'success'
            ? 'paid'
            : tx.status === 'refunded'
              ? 'refunded'
              : tx.status === 'refund_pending'
                ? 'refund_pending'
                : 'failed',
        dateIso: tx.paidAt || tx.createdAt,
      });
    }

    for (const b of bookings) {
      if (
        (b.paymentStatus === 'paid' ||
          b.paymentStatus === 'refunded' ||
          b.paymentStatus === 'refund_pending') &&
        (!b.paymentReference || !seenRefs.has(b.paymentReference))
      ) {
        const ngn =
          typeof b.amountPaidKobo === 'number' && b.amountPaidKobo > 0
            ? Math.round(b.amountPaidKobo / 100)
            : b.price || 0;
        items.push({
          id: `bk-${b.id}`,
          reference: b.refundReference || b.paymentReference || `EB-${b.id.slice(0, 8).toUpperCase()}`,
          booking: b,
          title: b.serviceName,
          subtitle: `with ${b.agentName} · Paystack`,
          amountNgn: ngn,
          status:
            b.paymentStatus === 'refunded'
              ? 'refunded'
              : b.paymentStatus === 'refund_pending'
                ? 'refund_pending'
                : 'paid',
          dateIso: b.paidAt || b.createdAt || new Date().toISOString(),
        });
      }
    }

    return items.sort((a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime());
  }, [transactions, bookings, bookingMap]);

  const handleCopyRef = async (ref: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(ref);
      setCopiedRef(ref);
      setTimeout(() => setCopiedRef(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="max-w-4xl space-y-8">
      {/* 1. Visual Escrow & Financial Summary Card */}
      <section
        aria-label="Payment summary"
        className="rounded-[2rem] bg-white dark:bg-[#16141F] border border-[#E6DCF3] dark:border-white/[0.08] p-5 sm:p-6 space-y-5 shadow-[0_12px_34px_-16px_rgba(50,16,77,0.14)]"
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-4 sm:gap-8">
          <div className="min-w-0 border-l-2 border-amber-400 pl-3.5">
            <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#191521] dark:text-white leading-none truncate">
              ₦{summary.protectedActiveNgn.toLocaleString()}
            </div>
            <p className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5">
              Held safely in escrow
            </p>
          </div>

          <div className="pl-4 sm:pl-6 border-l border-[#E3D9F0] dark:border-[#231F2D] min-w-0">
            <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#191521] dark:text-white leading-none truncate">
              ₦{summary.totalPaidNgn.toLocaleString()}
            </div>
            <p className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5">
              Total paid
            </p>
          </div>

          <div className="col-span-2 sm:col-span-1 pt-3.5 sm:pt-0 border-t sm:border-t-0 sm:border-l sm:pl-6 border-[#E3D9F0] dark:border-[#231F2D] min-w-0">
            <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#191521] dark:text-white leading-none truncate">
              ₦{summary.totalRefundedNgn.toLocaleString()}
            </div>
            <p className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5">
              Refunded to you
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowProtectionGuide((v) => !v)}
            aria-expanded={showProtectionGuide}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
          >
            <Info className="w-3.5 h-3.5" />
            <span>{showProtectionGuide ? 'Hide Escrow Guide' : 'How Escrow & Refunds Work'}</span>
          </button>
          <span className="inline-flex items-center gap-1 text-[11px] text-[#7D768C] dark:text-[#8E899E]">
            <Lock className="w-3 h-3 text-amber-500" />
            <span>Read-only receipts</span>
          </span>
        </div>

        <AnimatePresence initial={false}>
          {showProtectionGuide && (
            <motion.div
              key="cust-escrow-guide"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="overflow-hidden"
            >
              <div className="border-l-2 border-amber-400 pl-4 py-1 space-y-1.5 text-xs leading-relaxed text-[#4F485C] dark:text-[#B8B2C8]">
                <p>
                  Every payment you make is held safely by Everything Beauty Escrow until your beauty session is completely finished.
                </p>
                <p>
                  When your beauty agent finishes, we send a 4-digit completion code to your dashboard and email. Share it only after you are satisfied — never before work begins.
                </p>
                <p>
                  If your beauty agent declines, your full payment unlocks immediately for a fast transfer straight to your PalmPay, OPay, or Nigerian bank account.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* 2. Action Needed: Refunds Ready or Confirmed Unpaid Bookings */}
      {refundReadyBookings.length > 0 && (
        <section aria-label="Refunds ready to claim" className="space-y-2.5">
          <h2 className="text-sm font-bold text-[#191521] dark:text-white">
            Ready to send to your bank
          </h2>
          <div className="divide-y divide-[#E3D9F0] dark:divide-[#231F2D] border-y border-[#E3D9F0] dark:border-[#231F2D]">
            {refundReadyBookings.map((b) => {
              const amt =
                typeof b.amountPaidKobo === 'number' && b.amountPaidKobo > 0
                  ? Math.round(b.amountPaidKobo / 100)
                  : b.price || 0;
              return (
                <div
                  key={b.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#191521] dark:text-white truncate">
                      {b.serviceName} · ₦{amt.toLocaleString()}
                    </p>
                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                      Send straight to your PalmPay, OPay, or any Nigerian bank account in under a minute.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onClaimRefund(b)}
                    className="shrink-0 min-h-[44px] px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Claim Instant Refund</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {unpaidActiveBookings.length > 0 && (
        <section aria-label="Appointments awaiting payment" className="space-y-2.5">
          <h2 className="text-sm font-bold text-[#191521] dark:text-white">
            Open balances
          </h2>
          <div className="divide-y divide-[#E3D9F0] dark:divide-[#231F2D] border-y border-[#E3D9F0] dark:border-[#231F2D]">
            {unpaidActiveBookings.map((b) => (
              <div
                key={b.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#191521] dark:text-white truncate">
                    {b.serviceName} · ₦{(b.price || 0).toLocaleString()}
                  </p>
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                    with {b.agentName} · {formatHumanDate(b.date)}
                    {b.status === BookingStatus.CONFIRMED
                      ? ' · Beauty Agent confirmed, ready to pay'
                      : ' · Pay now or once beauty agent confirms'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={payingBookingId === b.id}
                  onClick={() => onPayNow(b)}
                  className="shrink-0 min-h-[44px] px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>
                    {payingBookingId === b.id
                      ? 'Opening...'
                      : `Pay Now · ₦${Math.round(b.price || 0).toLocaleString()}`}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Unboxed Hairline Receipts Ledger */}
      <section aria-label="Payment receipts" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#191521] dark:text-white">
            Receipts &amp; payment history
          </h2>
          <span className="inline-flex items-center gap-1 text-xs text-[#6E677D] dark:text-[#9690A6]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Protected by Paystack</span>
          </span>
        </div>

        {receiptRows.length > 0 ? (
          <div className="divide-y divide-[#E3D9F0] dark:divide-[#231F2D] border-y border-[#E3D9F0] dark:border-[#231F2D]">
            {receiptRows.map((row) => {
              return (
              <div
                key={row.id}
                className={`py-4 flex items-center justify-between gap-3 ${
                  row.booking
                    ? 'hover:bg-brand-interactive/[0.03] dark:hover:bg-white/[0.02] px-2 -mx-2 rounded-xl transition-colors'
                    : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  {row.booking ? (
                    <button
                      type="button"
                      onClick={() => onInspectBooking(row.booking!)}
                      className="w-full text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-lg"
                    >
                      <p className="text-sm font-bold text-[#191521] dark:text-white group-hover:text-brand-interactive transition-colors truncate">
                        {row.title}
                      </p>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                        {row.subtitle} · {formatHumanDate(row.dateIso)}
                      </p>
                    </button>
                  ) : (
                    <div>
                      <p className="text-sm font-bold text-[#191521] dark:text-white truncate">
                        {row.title}
                      </p>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                        {row.subtitle} · {formatHumanDate(row.dateIso)}
                      </p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={(e) => void handleCopyRef(row.reference, e)}
                    aria-label={`Copy reference ${row.reference}`}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#7D768C] dark:text-[#8E899E] hover:text-brand-interactive cursor-pointer"
                  >
                    <span className="truncate max-w-[190px] tabular-nums">{row.reference}</span>
                    {copiedRef === row.reference ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>

                {row.booking ? (
                  <button
                    type="button"
                    onClick={() => onInspectBooking(row.booking!)}
                    aria-label={`View receipt details for ${row.title}`}
                    className="flex items-center gap-3 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-lg"
                  >
                    <div className="text-right">
                      <div className="text-sm font-bold tabular-nums text-[#191521] dark:text-white">
                        ₦{row.amountNgn.toLocaleString()}
                      </div>
                      <span
                        className={`text-[11px] font-semibold ${
                          row.status === 'paid'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : row.status === 'refunded'
                              ? 'text-brand-interactive dark:text-brand-accent'
                              : row.status === 'refund_pending'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {row.status === 'paid'
                          ? 'Paid'
                          : row.status === 'refunded'
                            ? 'Refunded'
                            : row.status === 'refund_pending'
                              ? 'Refund ready'
                              : 'Not completed'}
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#8C859B]" />
                  </button>
                ) : (
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-sm font-bold tabular-nums text-[#191521] dark:text-white">
                        ₦{row.amountNgn.toLocaleString()}
                      </div>
                      <span
                        className={`text-[11px] font-semibold ${
                          row.status === 'paid'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : row.status === 'refunded'
                              ? 'text-brand-interactive dark:text-brand-accent'
                              : row.status === 'refund_pending'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {row.status === 'paid'
                          ? 'Paid'
                          : row.status === 'refunded'
                            ? 'Refunded'
                            : row.status === 'refund_pending'
                              ? 'Refund ready'
                              : 'Not completed'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-[2rem] bg-white dark:bg-[#16141F] border border-[#E6DCF3] dark:border-white/[0.08] py-10 px-6 text-center shadow-[0_12px_34px_-16px_rgba(50,16,77,0.14)]">
            <div className="mb-3">
              <AnimatedWalletEmptyScene />
            </div>
            <p className="text-base sm:text-lg font-bold text-[#191521] dark:text-white">
              No payment receipts yet
            </p>
            <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] max-w-sm mx-auto mt-1.5 leading-relaxed">
              Every Paystack-protected payment and refund receipt from your beauty visits will appear here automatically.
            </p>
          </div>
        )}
      </section>
    </div>
  );
};

export default CustomerWalletView;
