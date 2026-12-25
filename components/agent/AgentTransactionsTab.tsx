import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ShieldCheck,
  Clock,
  CheckCircle2,
  ArrowUpRight,
  ChevronDown,
  Info,
  Receipt,
  Building2,
  Lock,
} from 'lucide-react';
import { Booking, BookingStatus, PayoutWithdrawalRecord } from '../../types';
import { formatHumanDate, formatHumanDateTime } from '../../services/dateFormatter';
import { getAgentEarningsNgn } from '../../services/platformSettingsService';

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const IOS_SPRING = { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.85 };

function formatCountdown(completedAtIso?: string, nowMs = Date.now()): string {
  if (!completedAtIso) return '2h 00m';
  const unlockAt = new Date(completedAtIso).getTime() + TWO_HOURS_MS;
  const diff = unlockAt - nowMs;
  if (diff <= 0) return 'Ready now';
  const totalSec = Math.ceil(diff / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

type TxFilter = 'all' | 'processing' | 'ready' | 'withdrawn';

interface LedgerRow {
  id: string;
  kind: 'booking' | 'withdrawal';
  filterBucket: 'processing' | 'ready' | 'withdrawn' | 'other';
  title: string;
  subtitle: string;
  amountNgn: number;
  signedPrefix: '+' | '-' | '';
  statusLabel: string;
  statusTone: 'amber' | 'emerald' | 'violet' | 'rose' | 'neutral';
  timestamp: string;
  reference: string;
  countdownText?: string;
  booking?: Booking;
  withdrawal?: PayoutWithdrawalRecord;
}

interface AgentTransactionsTabProps {
  bookings: Booking[];
  withdrawals: PayoutWithdrawalRecord[];
  availableNgn: number;
  coolingNgn: number;
  paidOutNgn: number;
  nowTick: number;
  onGoToPayouts: () => void;
}

export const AgentTransactionsTab: React.FC<AgentTransactionsTabProps> = ({
  bookings,
  withdrawals,
  availableNgn,
  coolingNgn,
  paidOutNgn,
  nowTick,
  onGoToPayouts,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [filter, setFilter] = useState<TxFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showEscrowGuide, setShowEscrowGuide] = useState(false);

  const yourBalanceNgn = availableNgn + coolingNgn;

  const ledgerRows = useMemo<LedgerRow[]>(() => {
    const rows: LedgerRow[] = [];

    for (const b of bookings) {
      // Beauty Agents earn strictly their service fee (never Everything Beauty's platform fee)
      const paidNgn = getAgentEarningsNgn(b);

      const payStatus = b.paymentStatus || 'unpaid';
      // Only real paid/escrow/refunded transactions belong on the official financial ledger
      if (payStatus !== 'paid' && payStatus !== 'refund_pending' && payStatus !== 'refunded') {
        continue;
      }

      const shortRef = `EB-${b.id.slice(0, 8).toUpperCase()}`;

      if (payStatus === 'refund_pending' || payStatus === 'refunded') {
        rows.push({
          id: `bk-${b.id}`,
          kind: 'booking',
          filterBucket: 'other',
          title: b.serviceName,
          subtitle: `${b.customerName} · ${formatHumanDate(b.date)}`,
          amountNgn: paidNgn,
          signedPrefix: '',
          statusLabel: payStatus === 'refunded' ? 'Refunded to customer' : 'Refund unlocked',
          statusTone: 'rose',
          timestamp: b.paidAt || b.createdAt || new Date().toISOString(),
          reference: b.refundReference || b.paymentReference || shortRef,
          booking: b,
        });
        continue;
      }

      if (b.status === BookingStatus.COMPLETED) {
        if (b.payoutStatus === 'paid' || b.payoutStatus === 'processing') {
          rows.push({
            id: `bk-${b.id}`,
            kind: 'booking',
            filterBucket: 'withdrawn',
            title: b.serviceName,
            subtitle: `${b.customerName} · Completed`,
            amountNgn: paidNgn,
            signedPrefix: '+',
            statusLabel: b.payoutStatus === 'paid' ? 'Paid out' : 'Payout sending',
            statusTone: 'emerald',
            timestamp: b.completedAt || b.paidAt || b.createdAt || new Date().toISOString(),
            reference: b.payoutReference || b.paymentReference || shortRef,
            booking: b,
          });
        } else {
          const completedMs = b.completedAt ? new Date(b.completedAt).getTime() : 0;
          const isUnlocked = completedMs > 0 && nowTick - completedMs >= TWO_HOURS_MS;
          const countdown = formatCountdown(b.completedAt, nowTick);

          rows.push({
            id: `bk-${b.id}`,
            kind: 'booking',
            filterBucket: isUnlocked ? 'ready' : 'processing',
            title: b.serviceName,
            subtitle: `${b.customerName} · ${isUnlocked ? 'Cleared from escrow' : 'Escrow 2h clearing'}`,
            amountNgn: paidNgn,
            signedPrefix: '+',
            statusLabel: isUnlocked ? 'Ready to withdraw' : `Unlocks in ${countdown}`,
            statusTone: isUnlocked ? 'emerald' : 'amber',
            timestamp: b.completedAt || b.paidAt || b.createdAt || new Date().toISOString(),
            reference: b.paymentReference || shortRef,
            countdownText: isUnlocked ? undefined : countdown,
            booking: b,
          });
        }
      } else {
        rows.push({
          id: `bk-${b.id}`,
          kind: 'booking',
          filterBucket: 'processing',
          title: b.serviceName,
          subtitle: `${b.customerName} · Held until service finishes`,
          amountNgn: paidNgn,
          signedPrefix: '+',
          statusLabel: b.status === BookingStatus.CONFIRMED ? 'In escrow (booked)' : 'Paid — awaiting reply',
          statusTone: 'violet',
          timestamp: b.paidAt || b.createdAt || new Date().toISOString(),
          reference: b.paymentReference || shortRef,
          booking: b,
        });
      }
    }

    for (const w of withdrawals) {
      const amountNgn = Math.round((w.amountKobo || 0) / 100);
      rows.push({
        id: `wd-${w.id}`,
        kind: 'withdrawal',
        filterBucket: 'withdrawn',
        title: `Bank withdrawal · ${w.bankName}`,
        subtitle: `${w.accountName} · ${w.accountNumberMasked}`,
        amountNgn,
        signedPrefix: '-',
        statusLabel:
          w.status === 'success'
            ? 'Sent to bank'
            : w.status === 'processing'
              ? 'Transfer processing'
              : 'Transfer issue',
        statusTone:
          w.status === 'success' ? 'emerald' : w.status === 'processing' ? 'amber' : 'rose',
        timestamp: w.createdAt,
        reference: w.reference,
        withdrawal: w,
      });
    }

    rows.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return rows;
  }, [bookings, withdrawals, nowTick]);

  const filteredRows = useMemo(() => {
    if (filter === 'all') return ledgerRows;
    return ledgerRows.filter((row) => row.filterBucket === filter);
  }, [ledgerRows, filter]);

  const nextUnlockCountdown = useMemo(() => {
    const cooling = ledgerRows.find((r) => r.kind === 'booking' && r.countdownText);
    return cooling?.countdownText || null;
  }, [ledgerRows]);

  const statusColorClass = (tone: LedgerRow['statusTone']) => {
    switch (tone) {
      case 'amber':
        return 'text-amber-600 dark:text-amber-400';
      case 'emerald':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'violet':
        return 'text-brand-interactive';
      case 'rose':
        return 'text-rose-600 dark:text-rose-400';
      default:
        return 'text-[#6E657A] dark:text-[#9892A8]';
    }
  };

  return (
    <div className="space-y-8">
      {/* Unboxed Top Balance Header with Warm Amber + Emerald Hierarchy */}
      <section className="pb-6 border-b border-[#EFEAF6] dark:border-white/[0.08] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-semibold text-[#6E657A] dark:text-[#9892A8]">
                Your Balance
              </span>
              <button
                type="button"
                onClick={() => setShowEscrowGuide((v) => !v)}
                aria-expanded={showEscrowGuide}
                title="How your balance and 2-hour escrow clearing work"
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
              >
                <Info className="w-3.5 h-3.5" />
                <span>{showEscrowGuide ? 'Hide Guide' : 'Read More'}</span>
              </button>
            </div>
            <p className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-[#191521] dark:text-white mt-1.5">
              ₦{yourBalanceNgn.toLocaleString()}
            </p>
            <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mt-1">
              {coolingNgn > 0 && availableNgn > 0
                ? `₦${availableNgn.toLocaleString()} ready now · ₦${coolingNgn.toLocaleString()} clearing in escrow`
                : coolingNgn > 0
                  ? `₦${coolingNgn.toLocaleString()} clearing in escrow${nextUnlockCountdown ? ` · next unlocks in ${nextUnlockCountdown}` : ''}`
                  : availableNgn > 0
                    ? 'Cleared from escrow and ready to withdraw to your bank'
                    : 'Completed paid bookings show up here immediately once confirmed with the customer code'}
            </p>
          </div>

          {availableNgn > 0 && (
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={onGoToPayouts}
              className="min-h-[44px] px-6 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <span>Withdraw ₦{availableNgn.toLocaleString()}</span>
              <ArrowUpRight className="w-4 h-4 text-amber-300" />
            </motion.button>
          )}
        </div>

        {/* 3-Column Open Metric Strip (No Boxes) */}
        <div className="grid grid-cols-3 gap-4 pt-2">
          <div className="border-l-2 border-amber-400 pl-3">
            <p className="text-[11px] sm:text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">
              Processing (2h)
            </p>
            <p className="text-base sm:text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              ₦{coolingNgn.toLocaleString()}
            </p>
          </div>
          <div className="border-l-2 border-emerald-500 pl-3">
            <p className="text-[11px] sm:text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">
              Ready to Withdraw
            </p>
            <p className="text-base sm:text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              ₦{availableNgn.toLocaleString()}
            </p>
          </div>
          <div className="border-l-2 border-[#D8CFE6] dark:border-white/15 pl-3">
            <p className="text-[11px] sm:text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">
              Withdrawn
            </p>
            <p className="text-base sm:text-xl font-bold tabular-nums text-[#191521] dark:text-white mt-0.5">
              ₦{paidOutNgn.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Morphing Plain-English Escrow Explanation */}
        <AnimatePresence initial={false}>
          {showEscrowGuide && (
            <motion.div
              key="escrow-guide"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={IOS_SPRING}
              className="overflow-hidden"
            >
              <div className="pt-2 border-l-2 border-amber-400 pl-4 space-y-2 text-xs sm:text-[13px] leading-relaxed text-[#4F485C] dark:text-[#B8B2C8]">
                <p className="font-bold text-[#191521] dark:text-white">
                  How your balance and 2-hour escrow clearing work
                </p>
                <p>
                  When a customer books and pays, their payment is held safely in Everything Beauty Escrow so you never worry about no-shows or unpaid work.
                </p>
                <p>
                  The moment you finish the appointment and enter your customer&apos;s 4-digit completion code, the money enters <strong>Your Balance</strong> right away and starts a live 2-hour clearing timer.
                </p>
                <p>
                  Once 2 hours pass, the amount moves automatically to <strong>Ready to Withdraw</strong> so you can transfer it straight into your saved Nigerian bank account from Payouts.
                </p>
                <p className="text-[#6E657A] dark:text-[#9892A8] inline-flex items-center gap-1.5 pt-0.5">
                  <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Every line here mirrors our verified payment ledger and cannot be edited or removed.</span>
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Filter Bar with Smooth Shared-Element Morph */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 border-b border-[#EFEAF6] dark:border-white/[0.08] pb-1">
          {(
            [
              { id: 'all', label: 'All Activity' },
              { id: 'processing', label: 'Processing' },
              { id: 'ready', label: 'Ready' },
              { id: 'withdrawn', label: 'Withdrawn' },
            ] as Array<{ id: TxFilter; label: string }>
          ).map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`relative px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                  active
                    ? 'text-[#191521] dark:text-white'
                    : 'text-[#6E657A] dark:text-[#9892A8] hover:text-[#191521] dark:hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {active && (
                  <motion.span
                    layoutId="agent-tx-filter-underline"
                    transition={IOS_SPRING}
                    className="absolute left-2 right-2 -bottom-1 h-0.5 rounded-full bg-amber-400"
                  />
                )}
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs text-[#7A7288] dark:text-[#8E89A0]">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Official read-only ledger</span>
        </span>
      </div>

      {/* Chronological Unboxed Hairline Ledger — Tap Any Row to Reveal Receipt */}
      {filteredRows.length > 0 ? (
        <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08] border-y border-[#EFEAF6] dark:border-white/[0.08]">
          {filteredRows.map((row) => {
            const isOpen = expandedId === row.id;
            return (
              <div key={row.id} className="py-4 sm:py-5">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : row.id)}
                  className="w-full text-left flex items-start justify-between gap-4 cursor-pointer group"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        row.kind === 'withdrawal'
                          ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                          : row.statusTone === 'amber'
                            ? 'bg-amber-400/18 text-amber-700 dark:text-amber-300'
                            : row.statusTone === 'rose'
                              ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                              : 'bg-brand-interactive/12 text-brand-interactive'
                      }`}
                    >
                      {row.kind === 'withdrawal' ? (
                        <Building2 className="w-4 h-4" />
                      ) : row.statusTone === 'amber' ? (
                        <Clock className="w-4 h-4" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm sm:text-[15px] font-bold text-[#191521] dark:text-white truncate group-hover:text-brand-interactive transition-colors">
                        {row.title}
                      </p>
                      <p className="text-xs text-[#6E657A] dark:text-[#9892A8] truncate mt-0.5">
                        {row.subtitle}
                      </p>
                      <p className={`text-xs font-semibold mt-1 inline-flex items-center gap-1 ${statusColorClass(row.statusTone)}`}>
                        {row.countdownText && <Clock className="w-3 h-3 shrink-0" />}
                        <span>{row.statusLabel}</span>
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <span className="text-sm sm:text-base font-extrabold tabular-nums text-[#191521] dark:text-white">
                      {row.signedPrefix}₦{row.amountNgn.toLocaleString()}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7A7288] dark:text-[#8E89A0]">
                      <span>Receipt</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-brand-interactive' : ''
                        }`}
                      />
                    </span>
                  </div>
                </button>

                {/* Inline Morphing Official Specialist Receipt (Zero Edit/Delete) */}
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      key={`${row.id}-receipt`}
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={IOS_SPRING}
                      className="overflow-hidden"
                    >
                      <div className="mt-4 sm:ml-12 border-l-2 border-amber-400/80 pl-4 py-1 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#EFEAF6] dark:border-white/[0.07]">
                          <span className="inline-flex items-center gap-1.5 font-bold text-[#191521] dark:text-white">
                            <Receipt className="w-3.5 h-3.5 text-amber-500" />
                            <span>
                              {row.kind === 'withdrawal' ? 'Payout Receipt' : 'Escrow Payment Receipt'}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-[#6E657A] dark:text-[#9892A8]">
                            {row.reference}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-[#4F485C] dark:text-[#B8B2C8]">
                          <div>
                            <span className="block text-[11px] text-[#7A7288] dark:text-[#8E89A0]">
                              Date &amp; time
                            </span>
                            <span className="font-semibold text-[#191521] dark:text-white">
                              {formatHumanDateTime(row.timestamp)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[11px] text-[#7A7288] dark:text-[#8E89A0]">
                              Verified amount
                            </span>
                            <span className="font-bold tabular-nums text-[#191521] dark:text-white">
                              ₦{row.amountNgn.toLocaleString()}
                            </span>
                          </div>

                          {row.booking && (
                            <>
                              <div>
                                <span className="block text-[11px] text-[#7A7288] dark:text-[#8E89A0]">
                                  Customer
                                </span>
                                <span className="font-semibold text-[#191521] dark:text-white">
                                  {row.booking.customerName}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[11px] text-[#7A7288] dark:text-[#8E89A0]">
                                  Escrow status
                                </span>
                                <span className={`font-semibold ${statusColorClass(row.statusTone)}`}>
                                  {row.statusLabel}
                                </span>
                              </div>
                              {row.booking.completedAt && (
                                <div className="col-span-2">
                                  <span className="block text-[11px] text-[#7A7288] dark:text-[#8E89A0]">
                                    Completed via 4-digit customer code
                                  </span>
                                  <span className="font-semibold text-[#191521] dark:text-white">
                                    {formatHumanDateTime(row.booking.completedAt)}
                                  </span>
                                </div>
                              )}
                            </>
                          )}

                          {row.withdrawal && (
                            <>
                              <div>
                                <span className="block text-[11px] text-[#7A7288] dark:text-[#8E89A0]">
                                  Destination bank
                                </span>
                                <span className="font-semibold text-[#191521] dark:text-white">
                                  {row.withdrawal.bankName} ({row.withdrawal.accountNumberMasked})
                                </span>
                              </div>
                              <div>
                                <span className="block text-[11px] text-[#7A7288] dark:text-[#8E89A0]">
                                  Bookings covered
                                </span>
                                <span className="font-semibold text-[#191521] dark:text-white">
                                  {row.withdrawal.bookingCount}{' '}
                                  {row.withdrawal.bookingCount === 1 ? 'booking' : 'bookings'}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-14 text-center space-y-2 border-y border-[#EFEAF6] dark:border-white/[0.08]">
          <Receipt className="w-8 h-8 text-amber-500/80 mx-auto" />
          <h3 className="text-base font-bold text-[#191521] dark:text-white">
            No transactions in this view yet
          </h3>
          <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] max-w-sm mx-auto">
            Once customers pay into escrow and you finish appointments with their 4-digit completion code, every receipt appears here automatically.
          </p>
        </div>
      )}
    </div>
  );
};
