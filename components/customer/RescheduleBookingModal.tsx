import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Calendar, Clock, Lock, X, AlertCircle } from 'lucide-react';
import { Booking, AgentAvailability } from '../../types';
import {
  getAgentAvailability,
  getBookedSlots,
  rescheduleBooking,
  sendBookingMessage,
} from '../../services/supabaseService';
import { notifySpecialistBookingRescheduled } from '../../services/emailService';
import { useSnackbar } from '../Snackbar';

const TIME_SLOTS = [
  '08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM',
  '12:00 PM', '01:00 PM', '02:00 PM', '03:00 PM',
  '04:00 PM', '05:00 PM', '06:00 PM', '07:00 PM',
] as const;

const SAME_DAY_LEAD_MINUTES = 60;

function getLagosTodayInfo(): { dateISO: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const dateISO = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  return { dateISO, minutes: hour * 60 + minute };
}

function addDaysISO(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function weekdayLong(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  });
}

function shortDayParts(isoDate: string): { dow: string; day: string; month: string } {
  const d = new Date(`${isoDate}T00:00:00Z`);
  return {
    dow: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
    day: String(d.getUTCDate()),
    month: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
  };
}

function slotToMinutes(slot: string): number {
  const m = slot.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return 0;
  let hour = Number(m[1]) % 12;
  if (m[3].toUpperCase() === 'PM') hour += 12;
  return hour * 60 + Number(m[2]);
}

export function isWithinFourHours(dateStr?: string, timeStr?: string): boolean {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const now = getLagosTodayInfo();
  if (dateStr > now.dateISO) {
    // Check edge case where booking is early tomorrow morning within 4h of midnight
    const tomorrow = addDaysISO(now.dateISO, 1);
    if (dateStr !== tomorrow) return false;
    const slotMins = timeStr ? slotToMinutes(timeStr) : 9 * 60;
    const diffMins = 24 * 60 - now.minutes + slotMins;
    return diffMins >= 0 && diffMins < 240;
  }
  if (dateStr < now.dateISO) return true;
  const slotMins = timeStr ? slotToMinutes(timeStr) : 12 * 60;
  return slotMins - now.minutes < 240;
}

export interface RescheduleBookingModalProps {
  booking: Booking | null;
  customerId: string;
  customerName: string;
  onClose: () => void;
  onRescheduled: (bookingId: string, newDate: string, newTime: string) => void;
}

const RescheduleBookingModal: React.FC<RescheduleBookingModalProps> = ({
  booking,
  customerId,
  customerName,
  onClose,
  onRescheduled,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { showSnackbar } = useSnackbar();

  const lagosNow = useMemo(() => getLagosTodayInfo(), []);
  const upcomingDates = useMemo(
    () => Array.from({ length: 14 }, (_, i) => addDaysISO(lagosNow.dateISO, i)),
    [lagosNow.dateISO]
  );

  const [selectedDate, setSelectedDate] = useState<string>(lagosNow.dateISO);
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [availability, setAvailability] = useState<AgentAvailability | null>(null);
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!booking) return;
    const initialDate =
      booking.date && booking.date >= lagosNow.dateISO ? booking.date : lagosNow.dateISO;
    setSelectedDate(initialDate);
    setSelectedTime('');
    getAgentAvailability(booking.agentId).then((avail) => setAvailability(avail));
  }, [booking?.id, booking?.agentId, booking?.date, lagosNow.dateISO]);

  useEffect(() => {
    if (!booking || !selectedDate) return;
    let active = true;
    setLoadingSlots(true);
    getBookedSlots(booking.agentId, selectedDate)
      .then((slots) => {
        if (active) setBookedSlots(slots);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [booking?.id, booking?.agentId, selectedDate]);

  useEffect(() => {
    if (!booking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [booking, submitting, onClose]);

  const isSelectedDayOff = useMemo(() => {
    if (!availability || !availability.days || availability.days.length === 0) return false;
    return !availability.days.includes(weekdayLong(selectedDate));
  }, [availability, selectedDate]);

  const isSlotDisabled = (slot: string): boolean => {
    if (isSelectedDayOff) return true;
    const isSameAsOriginal =
      booking?.date === selectedDate && booking?.time === slot;
    if (isSameAsOriginal) return true;
    if (bookedSlots.includes(slot)) return true;
    if (selectedDate === lagosNow.dateISO) {
      return slotToMinutes(slot) < lagosNow.minutes + SAME_DAY_LEAD_MINUTES;
    }
    return false;
  };

  const lateNotice = booking ? isWithinFourHours(booking.date, booking.time) : false;

  const handleConfirmReschedule = async () => {
    if (!booking || !selectedDate || !selectedTime) return;
    setSubmitting(true);

    const res = await rescheduleBooking({
      bookingId: booking.id,
      customerId,
      agentId: booking.agentId,
      newDate: selectedDate,
      newTime: selectedTime,
    });

    setSubmitting(false);

    if (!res.success) {
      showSnackbar(res.error || 'Could not reschedule right now.', 'error');
      return;
    }

    // Log audit entry inside monitored booking chat & email specialist asynchronously
    void sendBookingMessage(
      booking.id,
      customerId,
      customerName || 'Customer',
      'CUSTOMER',
      `Reschedule requested: moved from ${booking.date} at ${booking.time} to ${selectedDate} at ${selectedTime} (same booked address).`
    );

    void notifySpecialistBookingRescheduled({
      bookingId: booking.id,
      agentId: booking.agentId,
      agentName: booking.agentName,
      customerName: customerName || 'Customer',
      serviceName: booking.serviceName,
      newDate: selectedDate,
      newTime: selectedTime,
    });

    onRescheduled(booking.id, selectedDate, selectedTime);
    showSnackbar(
      `Rescheduled to ${selectedDate} at ${selectedTime}. ${booking.agentName} has been notified to confirm.`,
      'success'
    );
    onClose();
  };

  return (
    <AnimatePresence>
      {booking && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reschedule-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              if (!submitting) onClose();
            }}
            className="absolute inset-0 bg-black/55 backdrop-blur-sm"
          />

          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.94, y: 14 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.95, y: 10 }
            }
            transition={{ type: 'spring', stiffness: 430, damping: 32, mass: 0.78 }}
            className="relative z-10 w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#171421] border border-[#E6DCF2] dark:border-[#2E2740] p-5 sm:p-6 shadow-[0_24px_60px_-12px_rgba(25,12,42,0.35)]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#EDE5F7] dark:border-white/[0.08]">
              <div className="min-w-0">
                <h2
                  id="reschedule-modal-title"
                  className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
                >
                  Pick a new date &amp; time
                </h2>
                <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A8A3B5] mt-0.5 truncate">
                  {booking.serviceName} with {booking.agentName}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                aria-label="Close reschedule window"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[#5E586B] dark:text-[#A8A3B5] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-5 space-y-5">
              {/* Late Reschedule Notice (within 4 hours) */}
              {lateNotice && (
                <div className="p-3 rounded-xl bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs leading-relaxed flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    This visit is less than 4 hours away. Please also send {booking.agentName} a quick message in chat in case they are already preparing to leave.
                  </span>
                </div>
              )}

              {/* Date Picker Strip */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#463F54] dark:text-[#C5C0D2]">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-brand-interactive" />
                    <span>Choose a new day</span>
                  </span>
                  <span className="text-[#6E677D] dark:text-[#9690A6] font-normal">
                    Current: {booking.date} · {booking.time}
                  </span>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {upcomingDates.map((iso) => {
                    const parts = shortDayParts(iso);
                    const dayOff =
                      availability?.days &&
                      availability.days.length > 0 &&
                      !availability.days.includes(weekdayLong(iso));
                    const isSelected = selectedDate === iso;

                    return (
                      <button
                        key={iso}
                        type="button"
                        disabled={dayOff}
                        onClick={() => {
                          setSelectedDate(iso);
                          setSelectedTime('');
                        }}
                        className={`shrink-0 w-16 py-2.5 px-2 rounded-xl border text-center transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          isSelected
                            ? 'bg-gradient-to-b from-[#6C35A6] to-[#562688] text-white border-transparent shadow-md'
                            : 'bg-[#F7F3FC] dark:bg-[#1E1A2A] border-[#E3D9F0] dark:border-[#2E2740] text-[#191521] dark:text-white hover:border-brand-interactive'
                        }`}
                      >
                        <div
                          className={`text-[11px] font-medium ${
                            isSelected ? 'text-white/80' : 'text-[#5E586B] dark:text-[#A09BAE]'
                          }`}
                        >
                          {parts.dow}
                        </div>
                        <div className="text-base font-bold tabular-nums leading-tight mt-0.5">
                          {parts.day}
                        </div>
                        <div
                          className={`text-[10px] ${
                            isSelected ? 'text-white/75' : 'text-[#6E677D] dark:text-[#8E899E]'
                          }`}
                        >
                          {parts.month}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time Slots Grid */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#463F54] dark:text-[#C5C0D2]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-brand-interactive" />
                    <span>Open times on {selectedDate}</span>
                  </span>
                  {loadingSlots && (
                    <span className="text-[11px] font-normal text-[#6E677D]">
                      Checking slots...
                    </span>
                  )}
                </div>

                {isSelectedDayOff ? (
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] py-3">
                    {booking.agentName} is off on {weekdayLong(selectedDate)}s. Please pick another day above.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {TIME_SLOTS.map((slot) => {
                      const disabled = isSlotDisabled(slot);
                      const isPicked = selectedTime === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={disabled}
                          onClick={() => setSelectedTime(slot)}
                          className={`min-h-[40px] px-2 py-2 rounded-xl text-xs font-semibold tabular-nums border transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                            isPicked
                              ? 'bg-brand-interactive text-white border-transparent shadow-sm'
                              : 'bg-white dark:bg-[#1E1A2A] border-[#E3D9F0] dark:border-[#2E2740] text-[#191521] dark:text-white hover:border-brand-interactive'
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Locked Address Reassurance */}
              {booking.address && (
                <div className="py-2.5 px-3.5 rounded-xl bg-[#F7F3FC] dark:bg-[#1E1A2A] text-xs text-[#5E586B] dark:text-[#A8A3B5] flex items-start gap-2 leading-relaxed">
                  <Lock className="w-3.5 h-3.5 text-brand-interactive shrink-0 mt-0.5" />
                  <span>
                    Doorstep location remains locked at <strong className="text-[#191521] dark:text-white">{booking.address}</strong>. {booking.agentName} will receive your new time to re-confirm.
                  </span>
                </div>
              )}
            </div>

            {/* Footer Buttons: Go Back (left), Confirm New Time (right) */}
            <div className="pt-4 border-t border-[#EDE5F7] dark:border-white/[0.08] grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#F2ECF9] dark:bg-white/[0.08] hover:bg-[#E7DDF4] dark:hover:bg-white/[0.13] text-sm font-semibold text-[#191521] dark:text-white transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50"
              >
                Go Back
              </button>
              <button
                type="button"
                disabled={submitting || !selectedTime}
                onClick={() => void handleConfirmReschedule()}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-sm font-semibold shadow-[0_8px_20px_-4px_rgba(108,53,166,0.45)] transition-all active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed"
              >
                {submitting ? 'Updating...' : 'Confirm New Time'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default RescheduleBookingModal;
