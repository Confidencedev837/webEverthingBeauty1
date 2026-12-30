import React, { useEffect, useState, useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import OriginMorphModal from '../motion/OriginMorphModal';
import {
  X,
  Calendar,
  CalendarPlus,
  Clock,
  MapPin,
  Lock,
  ShieldCheck,
  MessageSquare,
  CreditCard,
  Copy,
  Check,
  Star,
  ArrowUpRight,
  RotateCcw,
} from 'lucide-react';
import { Booking, BookingStatus } from '../../types';
import { parseBookingChat } from '../../services/supabaseService';
import { getOptimizedImageUrl } from '../../services/imageOptimizer';
import {
  formatHumanDate,
  formatHumanTime,
  formatHumanDateTime,
  formatAppointmentCountdown,
  isUnpaidBookingExpired,
  isPaidBookingOverdue,
  sanitizeBookingNotesForDisplay,
} from '../../services/dateFormatter';
import {
  splitFeeIntoBreakdown,
} from '../../services/platformSettingsService';

interface BookingDetailSheetProps {
  booking: Booking | null;
  layoutId?: string;
  alreadyReviewed?: boolean;
  isPaying?: boolean;
  onClose: () => void;
  onPayNow: (booking: Booking) => void;
  onClaimRefund: (booking: Booking) => void;
  onOpenChat: (booking: Booking) => void;
  onReschedule: (booking: Booking) => void;
  onRateVisit: (booking: Booking) => void;
  onCancelBooking: (booking: Booking) => void;
}

/** Computes a warm, human countdown string for an active Lagos-time appointment. */
export function getAppointmentCountdown(dateStr?: string, timeStr?: string): string | null {
  return formatAppointmentCountdown(dateStr, timeStr);
}

function getCleanNotes(rawNotes?: string): string {
  if (!rawNotes) return '';
  const { userNotes } = parseBookingChat(rawNotes);
  return sanitizeBookingNotesForDisplay(userNotes.split('|'));
}

function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/** Downloads a standards-compliant .ics calendar invite (Africa/Lagos -> UTC). */
function downloadBookingCalendarInvite(booking: Booking): boolean {
  const dateMatch = (booking.date || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return false;
  const timeMatch = (booking.time || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  let hour = timeMatch ? Number(timeMatch[1]) : 10;
  const minute = timeMatch ? Number(timeMatch[2]) : 0;
  const meridiem = timeMatch?.[3]?.toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;

  // Africa/Lagos is UTC+1 year-round
  const startUtc = new Date(
    Date.UTC(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]), hour - 1, minute)
  );
  let durationMins = 90;
  if (booking.serviceStartedAt && booking.expectedEndAt) {
    const startMs = new Date(booking.serviceStartedAt).getTime();
    const endMs = new Date(booking.expectedEndAt).getTime();
    const diffMins = Math.round((endMs - startMs) / 60000);
    if (Number.isFinite(diffMins) && diffMins >= 15 && diffMins <= 480) {
      durationMins = diffMins;
    }
  }
  const endUtc = new Date(startUtc.getTime() + durationMins * 60 * 1000);
  const code = `#${booking.id.slice(0, 8).toUpperCase()}`;

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Everything Beauty//Doorstep Appointment//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:eb-booking-${booking.id}@everythingbeauty.app`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    `DTSTART:${formatIcsUtc(startUtc)}`,
    `DTEND:${formatIcsUtc(endUtc)}`,
    `SUMMARY:${escapeIcsText(`${booking.serviceName} with ${booking.agentName} — Everything Beauty`)}`,
    booking.address ? `LOCATION:${escapeIcsText(booking.address)}` : '',
    `DESCRIPTION:${escapeIcsText(`Everything Beauty doorstep appointment (${code}). Beauty Agent: ${booking.agentName}.`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([icsLines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `everything-beauty-${booking.id.slice(0, 8)}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

const BookingDetailSheet: React.FC<BookingDetailSheetProps> = ({
  booking,
  layoutId,
  alreadyReviewed = false,
  isPaying = false,
  onClose,
  onPayNow,
  onClaimRefund,
  onOpenChat,
  onReschedule,
  onRateVisit,
  onCancelBooking,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [calendarSaved, setCalendarSaved] = useState<boolean>(false);

  useEffect(() => {
    setCalendarSaved(false);
  }, [booking?.id]);

  useEffect(() => {
    if (!booking) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [booking, onClose]);

  const journeySteps = useMemo(() => {
    if (!booking) return [];
    // Strict monotonic Pay-First sequence: Requested -> Paid -> Confirmed -> Arrived -> Finished.
    // A later stage can never display as checked while an earlier prerequisite (like Paid) is incomplete.
    const isPaid = booking.paymentStatus === 'paid' || booking.paymentStatus === 'refunded';
    const isConfirmed =
      isPaid &&
      (booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED);
    const isArrived =
      isConfirmed &&
      (Boolean(booking.arrivedAt) || booking.status === BookingStatus.COMPLETED);
    const isCompleted = isPaid && booking.status === BookingStatus.COMPLETED;
    return [
      { label: 'Requested', done: true },
      { label: 'Paid', done: isPaid },
      { label: 'Confirmed', done: isConfirmed },
      { label: 'Arrived', done: isArrived },
      { label: 'Finished', done: isCompleted },
    ];
  }, [booking]);

  const journeyCaption = useMemo(() => {
    if (!booking || booking.status === BookingStatus.CANCELLED) return null;
    const isPaid = booking.paymentStatus === 'paid' || booking.paymentStatus === 'refunded';
    if (!isPaid) {
      return `Complete payment below so we can email ${booking.agentName} to accept and confirm your slot.`;
    }
    if (booking.status === BookingStatus.PENDING) {
      return `Paid & held in escrow — we've emailed ${booking.agentName} to accept and confirm your appointment.`;
    }
    if (booking.status === BookingStatus.CONFIRMED && !booking.arrivedAt) {
      return `${booking.agentName} confirmed your slot. They will check in once they arrive.`;
    }
    if (booking.status === BookingStatus.CONFIRMED && booking.arrivedAt) {
      return `${booking.agentName} has arrived and started your session. Share your 4-digit code only once finished.`;
    }
    return 'Session completed. Thank you for booking with Everything Beauty.';
  }, [booking]);

  const isExpiredUnpaid = Boolean(booking && isUnpaidBookingExpired(booking));
  const isOverduePaid = Boolean(booking && isPaidBookingOverdue(booking));
  const isActive = booking
    ? (booking.status === BookingStatus.PENDING || booking.status === BookingStatus.CONFIRMED) &&
      !isExpiredUnpaid
    : false;
  const canPayNow = Boolean(booking && isActive && booking.paymentStatus !== 'paid');
  const canClaimRefund = Boolean(booking && booking.paymentStatus === 'refund_pending');
  const isLateCancelledPaid = Boolean(
    booking && booking.status === BookingStatus.CANCELLED && booking.paymentStatus === 'paid'
  );
  const countdown = booking && isActive ? getAppointmentCountdown(booking.date, booking.time) : null;
  const cleanNotes = booking ? getCleanNotes(booking.notes) : '';

  const totalNgn = booking
    ? typeof booking.amountPaidKobo === 'number' && booking.amountPaidKobo > 0
      ? Math.round(booking.amountPaidKobo / 100)
      : booking.price || 0
    : 0;
  const historicalFeeNgn =
    booking && typeof booking.platformFeeNgn === 'number' && booking.platformFeeNgn > 0
      ? Math.round(booking.platformFeeNgn)
      : 0;
  const historicalServiceNgn =
    booking && typeof booking.servicePriceNgn === 'number' && booking.servicePriceNgn > 0
      ? Math.round(booking.servicePriceNgn)
      : Math.max(0, totalNgn - historicalFeeNgn);
  const hasProtectionBreakdown = historicalFeeNgn > 0 && totalNgn >= historicalFeeNgn;
  const historicalFeeParts = useMemo(
    () => (hasProtectionBreakdown ? splitFeeIntoBreakdown(historicalFeeNgn) : null),
    [hasProtectionBreakdown, historicalFeeNgn]
  );
  const bookingCode = booking ? `#${booking.id.slice(0, 8).toUpperCase()}` : '';

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCode(label);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(8);
      }
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  };

  // Contiguous completed step index (0..4) guarantees the progress line always aligns
  // cleanly to the exact center of the current completed node with zero skipped gaps.
  const highestContiguousIdx = useMemo(() => {
    let idx = 0;
    for (let i = 1; i < journeySteps.length; i++) {
      if (journeySteps[i].done) idx = i;
      else break;
    }
    return idx;
  }, [journeySteps]);
  const progressPct =
    journeySteps.length > 1 ? (highestContiguousIdx / (journeySteps.length - 1)) * 100 : 0;

  return (
    <OriginMorphModal
      isOpen={Boolean(booking)}
      onClose={onClose}
      placement="bottom-sheet"
      estimatedWidth={512}
      estimatedHeight={600}
      targetRadius={28}
      layoutId={layoutId}
      zIndexClass="z-[75]"
      enableSwipeDown
      ariaLabelledBy="booking-detail-sheet-title"
      surfaceClassName="w-full sm:max-w-lg max-h-[90%] bg-white dark:bg-[#15131C] rounded-t-[2rem] sm:rounded-3xl border border-[#E5DBF2] dark:border-white/[0.09] shadow-[0_28px_70px_-14px_rgba(25,12,42,0.42)] flex flex-col overflow-hidden"
    >
      {booking && (
        <>
          {/* Mobile Swipe Handle */}
          <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
            <span className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/20" aria-hidden="true" />
          </div>

          {/* Header */}
          <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-4 border-b border-[#EFE9F7] dark:border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3.5 min-w-0">
              {booking.serviceImage ? (
                <img
                  src={getOptimizedImageUrl(booking.serviceImage, { width: 160, quality: 78 })}
                  alt={booking.serviceName}
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover shrink-0 bg-brand-surface dark:bg-[#211D2C]"
                />
              ) : (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-brand-interactive/12 text-brand-interactive font-bold text-base flex items-center justify-center shrink-0">
                  {booking.serviceName.slice(0, 1).toUpperCase()}
                </div>
              )}

              <div className="min-w-0">
                <h2
                  id="booking-detail-sheet-title"
                  className="text-base sm:text-lg font-bold text-[#191521] dark:text-white leading-snug truncate"
                >
                  {booking.serviceName}
                </h2>
                <div className="flex items-center gap-2 mt-0.5 text-xs text-[#5E586B] dark:text-[#A09BAE]">
                  <span>with</span>
                  <Link
                    to={`/${booking.agentSlug || booking.agentId}`}
                    onClick={onClose}
                    className="font-semibold text-brand-primary dark:text-white hover:text-brand-interactive transition-colors truncate"
                  >
                    {booking.agentName}
                  </Link>
                  {countdown && (
                    <>
                      <span>·</span>
                      <span className="font-semibold text-brand-interactive dark:text-brand-accent shrink-0">
                        {countdown}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close appointment details"
              className="w-10 h-10 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#6C757D] dark:text-[#A09BAE] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div
            data-lenis-prevent
            style={{ WebkitOverflowScrolling: 'touch' }}
            className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-5 sm:px-6 py-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-6 overscroll-contain"
          >
            {/* 1. Live Appointment Journey Timeline (Hidden on cancelled or expired unpaid) */}
            {booking.status !== BookingStatus.CANCELLED && !isExpiredUnpaid ? (
              <div className="space-y-3">
                <div className="relative flex items-center justify-between">
                  <div
                    aria-hidden="true"
                    className="absolute left-3 right-3 top-2.5 h-[2px] bg-[#E8E0F4] dark:bg-white/10 overflow-hidden"
                  >
                    <motion.div
                      initial={false}
                      animate={{ width: `${progressPct}%` }}
                      transition={{ type: 'spring', stiffness: 300, damping: 28 }}
                      className="h-full bg-brand-interactive"
                    />
                  </div>

                  {journeySteps.map((step, idx) => {
                    const isNextPending = idx === highestContiguousIdx + 1;
                    return (
                      <div key={step.label} className="relative z-10 flex flex-col items-center gap-1.5">
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${step.done
                            ? 'bg-brand-interactive text-white shadow-[0_0_0_4px_rgba(108,53,166,0.14)]'
                            : isNextPending
                              ? 'bg-white dark:bg-[#1E1B28] border-2 border-brand-interactive/70'
                              : 'bg-white dark:bg-[#1E1B28] border-2 border-[#D8CEEB] dark:border-white/20'
                            }`}
                        >
                          {step.done && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${step.done
                            ? 'text-[#191521] dark:text-white'
                            : isNextPending
                              ? 'text-brand-interactive dark:text-brand-accent'
                              : 'text-[#8C859B] dark:text-[#736E82]'
                            }`}
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {journeyCaption && (
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] leading-relaxed">
                    {journeyCaption}
                  </p>
                )}
              </div>
            ) : isExpiredUnpaid ? (
              <div className="py-3 px-4 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] text-xs font-medium text-[#5E586B] dark:text-[#A8A3B5]">
                This unpaid appointment expired after its scheduled date passed. Book a fresh time slot whenever you are ready.
              </div>
            ) : (
              <div className="py-3 px-4 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] text-xs font-medium text-[#5E586B] dark:text-[#A8A3B5]">
                This appointment was cancelled.
                {canClaimRefund && ' Your payment is ready for instant bank refund below.'}
                {isLateCancelledPaid &&
                  ' Because it was cancelled within 4 hours of the visit, please reach out to Support if you need a billing review.'}
              </div>
            )}

            {/* 2. Prominent Schedule & Hairline Appointment Facts */}
            <div className="divide-y divide-[#EFE9F7] dark:divide-white/[0.08] border-y border-[#EFE9F7] dark:border-white/[0.08] text-sm">
              <div className="py-3.5 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-xs font-medium text-[#6E677D] dark:text-[#9690A6] inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-brand-interactive" />
                    <span>Scheduled date &amp; time</span>
                  </span>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-base sm:text-lg font-extrabold tracking-tight text-[#191521] dark:text-white tabular-nums">
                    <span>{formatHumanDate(booking.date)}</span>
                    <span aria-hidden="true" className="text-brand-interactive/50">·</span>
                    <span className="inline-flex items-center gap-1 text-brand-primary dark:text-brand-accent">
                      <Clock className="w-4 h-4 text-brand-interactive shrink-0" />
                      <span>{formatHumanTime(booking.time) || 'Time pending'}</span>
                    </span>
                  </div>
                  {isOverduePaid && (
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                      Scheduled time passed · Message your beauty agent in chat
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1 pt-1 shrink-0">
                  {isActive && booking.date && (
                    <button
                      type="button"
                      onClick={() => {
                        if (downloadBookingCalendarInvite(booking)) {
                          setCalendarSaved(true);
                          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                            navigator.vibrate(10);
                          }
                          window.setTimeout(() => setCalendarSaved(false), 2600);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-interactive dark:text-brand-accent hover:underline cursor-pointer"
                    >
                      {calendarSaved ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="text-emerald-600 dark:text-emerald-400">Saved</span>
                        </>
                      ) : (
                        <>
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>Add to Calendar</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {booking.address && (
                <div className="py-3 flex items-start justify-between gap-4">
                  <span className="text-xs font-medium text-[#6E677D] dark:text-[#9690A6] inline-flex items-center gap-2 shrink-0">
                    <MapPin className="w-3.5 h-3.5 text-brand-interactive" />
                    <span>Doorstep</span>
                  </span>
                  <div className="text-right min-w-0">
                    <p className="font-semibold text-[#191521] dark:text-white break-words">
                      {booking.address}
                    </p>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#7D768C] dark:text-[#8E899E] mt-0.5">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>Share gate codes or landmarks in chat</span>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {cleanNotes && (
                <div className="py-3 flex items-start justify-between gap-4">
                  <span className="text-xs font-medium text-[#6E677D] dark:text-[#9690A6] shrink-0">
                    Your note
                  </span>
                  <span className="text-xs sm:text-sm font-medium text-[#191521] dark:text-white text-right break-words">
                    {cleanNotes}
                  </span>
                </div>
              )}

              <div className="py-3 flex items-center justify-between gap-4">
                <span className="text-xs font-medium text-[#6E677D] dark:text-[#9690A6]">
                  Booking code
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(bookingCode, 'booking')}
                  className="inline-flex items-center gap-1.5 text-xs font-bold tabular-nums text-[#191521] dark:text-white hover:text-brand-interactive transition-colors cursor-pointer"
                >
                  <span>{bookingCode}</span>
                  {copiedCode === 'booking' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#8C859B]" />
                  )}
                </button>
              </div>
            </div>

            {/* 3. Payment & Receipt Summary (Hairline ledger, not nested box) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#191521] dark:text-white">
                  Receipt summary
                </h3>
                {booking.paymentStatus === 'paid' ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Paid &amp; Protected</span>
                  </span>
                ) : booking.paymentStatus === 'refunded' ? (
                  <span className="text-xs font-semibold text-brand-interactive dark:text-brand-accent">
                    Refunded to Your Account
                  </span>
                ) : canClaimRefund ? (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Refund Ready
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                    Payment Pending
                  </span>
                )}
              </div>

              <div className="space-y-1.5 text-xs sm:text-sm">
                {hasProtectionBreakdown && historicalFeeParts && (
                  <>
                    <div className="flex justify-between text-[#5E586B] dark:text-[#A09BAE]">
                      <span>{booking.serviceName}</span>
                      <span className="tabular-nums font-medium text-[#191521] dark:text-white">
                        ₦{historicalServiceNgn.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#5E586B] dark:text-[#A09BAE]">
                      <span>Travel &amp; Logistics</span>
                      <span className="tabular-nums font-medium text-[#191521] dark:text-white">
                        ₦{historicalFeeParts.travelFeeNgn.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#5E586B] dark:text-[#A09BAE]">
                      <span>Hygiene &amp; Sanitation</span>
                      <span className="tabular-nums font-medium text-[#191521] dark:text-white">
                        ₦{historicalFeeParts.sanitationFeeNgn.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#5E586B] dark:text-[#A09BAE]">
                      <span>Service &amp; Escrow Protection</span>
                      <span className="tabular-nums font-medium text-[#191521] dark:text-white">
                        ₦{historicalFeeParts.serviceFeeNgn.toLocaleString()}
                      </span>
                    </div>
                  </>
                )}
                <div className="pt-2 border-t border-[#EFE9F7] dark:border-white/[0.08] flex justify-between font-bold text-sm sm:text-base text-[#191521] dark:text-white">
                  <span>Total</span>
                  <span className="tabular-nums text-brand-primary dark:text-white">
                    ₦{totalNgn.toLocaleString()}
                  </span>
                </div>
              </div>

              {(booking.paymentReference || booking.refundReference) && (
                <div className="pt-1 flex items-center justify-between text-xs text-[#6E677D] dark:text-[#9690A6]">
                  <span>{booking.refundReference ? 'Refund receipt' : 'Payment receipt'}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        booking.refundReference || booking.paymentReference || '',
                        'payment'
                      )
                    }
                    className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-[#191521] dark:text-white hover:text-brand-interactive cursor-pointer"
                  >
                    <span className="truncate max-w-[180px]">
                      {booking.refundReference || booking.paymentReference}
                    </span>
                    {copiedCode === 'payment' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#8C859B]" />
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Sticky Bottom Action Dock */}
          <div className="px-5 sm:px-6 py-4 border-t border-[#EFE9F7] dark:border-white/[0.08] bg-[#FAF8FD] dark:bg-[#121018] space-y-2.5 shrink-0">
            {/* Primary High-Priority Financial CTA if needed */}
            {canPayNow && (
              <button
                type="button"
                disabled={isPaying}
                onClick={() => onPayNow(booking)}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              >
                <CreditCard className="w-4 h-4" />
                <span>{isPaying ? 'Opening Paystack...' : `Pay Now · ₦${totalNgn.toLocaleString()}`}</span>
              </button>
            )}

            {canClaimRefund && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onClaimRefund(booking);
                }}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Claim Instant Refund · ₦{totalNgn.toLocaleString()}</span>
              </button>
            )}

            {/* Secondary Action Row (strictly max 2 buttons per horizontal row) */}
            {isActive ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenChat(booking);
                  }}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span className="truncate">Message Beauty Agent</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReschedule(booking);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-white/[0.08] border border-[#E5DBF2] dark:border-white/10 text-xs sm:text-sm font-semibold text-[#191521] dark:text-white hover:border-brand-interactive transition-colors cursor-pointer shrink-0"
                >
                  Reschedule
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {booking.status === BookingStatus.COMPLETED && !alreadyReviewed ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRateVisit(booking);
                      }}
                      className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Star className="w-4 h-4 fill-current" />
                      <span>Rate Visit</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenChat(booking);
                      }}
                      className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>View Chat</span>
                    </button>
                  )}

                  {booking.serviceId && (
                    <Link
                      to={`/book/${booking.serviceId}`}
                      onClick={onClose}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-white/[0.08] border border-[#E5DBF2] dark:border-white/10 text-xs sm:text-sm font-semibold text-[#191521] dark:text-white hover:border-brand-interactive inline-flex items-center justify-center gap-1.5 transition-colors shrink-0"
                    >
                      <span>Book Again</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>

                <div className="pt-0.5 flex items-center justify-between text-xs">
                  <Link
                    to={`/${booking.agentSlug || booking.agentId}`}
                    onClick={onClose}
                    className="font-semibold text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive inline-flex items-center gap-1"
                  >
                    <span>View Beauty Agent Profile</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>

                  {booking.status === BookingStatus.COMPLETED && !alreadyReviewed && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenChat(booking);
                      }}
                      className="font-semibold text-brand-interactive dark:text-brand-accent hover:underline py-1 cursor-pointer"
                    >
                      View Chat
                    </button>
                  )}
                </div>
              </div>
            )}

            {isActive && (
              <div className="pt-0.5 flex items-center justify-between text-xs">
                <Link
                  to={`/${booking.agentSlug || booking.agentId}`}
                  onClick={onClose}
                  className="font-semibold text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive inline-flex items-center gap-1"
                >
                  <span>View Beauty Agent Profile</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCancelBooking(booking);
                  }}
                  className="font-semibold text-rose-600 dark:text-rose-400 hover:underline py-1 cursor-pointer"
                >
                  Cancel Booking
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </OriginMorphModal>
  );
};

export default BookingDetailSheet;
