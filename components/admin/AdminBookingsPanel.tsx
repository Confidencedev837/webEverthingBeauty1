import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Search,
  X,
  ChevronDown,
  Clock,
  MapPin,
  Loader2,
  Download,
  SlidersHorizontal,
  MessageSquare,
  Banknote,
  ShieldAlert,
} from 'lucide-react';
import { BookingLifecycleEvent, ChatContextTarget } from '../../types';
import {
  AdminBookingRecord,
  adminUpdateBookingStatus,
  exportRowsToCsv,
} from '../../services/adminOpsService';
import { formatVenueTypeLabel } from '../../services/safetyService';
import { formatHumanDateTime, formatAdminPostTime } from '../../services/dateFormatter';
import OriginMorphModal from '../motion/OriginMorphModal';
import { useSnackbar } from '../Snackbar';

type BookingFilter =
  | 'active'
  | 'all'
  | 'pending'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'paid'
  | 'flagged';

interface AdminBookingsPanelProps {
  bookings: AdminBookingRecord[];
  expandedBookingId: string | null;
  lifecycleByBooking: Record<string, BookingLifecycleEvent[]>;
  loadingTimelineId: string | null;
  onToggleBookingTimeline: (bookingId: string) => void;
  onOpenChat: (target: ChatContextTarget) => void;
  onOpenSendMoneyForUser: (userId: string, fallbackName: string, role: 'customer' | 'agent') => void;
  onRefresh: () => void;
}

const STATUS_OVERRIDE_PRESETS = [
  'Customer requested cancellation after beauty agent was unable to attend.',
  'Verified service completion directly with both customer and beauty agent.',
  'Payment confirmed and booking re-confirmed manually after support review.',
  'Resolved scheduling dispute between customer and beauty agent.',
] as const;

const AdminBookingsPanel: React.FC<AdminBookingsPanelProps> = ({
  bookings,
  expandedBookingId,
  lifecycleByBooking,
  loadingTimelineId,
  onToggleBookingTimeline,
  onOpenChat,
  onOpenSendMoneyForUser,
  onRefresh,
}) => {
  const { showSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion() ?? false;

  const [filter, setFilter] = useState<BookingFilter>('active');
  const [query, setQuery] = useState('');

  // Status override modal state
  const [bookingToManage, setBookingToManage] = useState<AdminBookingRecord | null>(null);
  const [nextStatus, setNextStatus] = useState<'pending' | 'confirmed' | 'completed' | 'cancelled'>('confirmed');
  const [overrideReason, setOverrideReason] = useState('');
  const [unlockRefund, setUnlockRefund] = useState(true);
  const [notifyParties, setNotifyParties] = useState(true);
  const [savingStatus, setSavingStatus] = useState(false);

  const counts = useMemo(() => {
    const pending = bookings.filter((b) => b.status === 'pending').length;
    const confirmed = bookings.filter((b) => b.status === 'confirmed').length;
    return {
      active: pending + confirmed,
      all: bookings.length,
      pending,
      confirmed,
      completed: bookings.filter((b) => b.status === 'completed').length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
      paid: bookings.filter((b) => b.paymentStatus === 'paid' || b.paymentStatus === 'refund_pending').length,
      flagged: bookings.filter((b) => Boolean(b.unsafeFlaggedAt)).length,
    };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bookings.filter((b) => {
      if (filter === 'active' && b.status !== 'pending' && b.status !== 'confirmed') return false;
      if (filter === 'pending' && b.status !== 'pending') return false;
      if (filter === 'confirmed' && b.status !== 'confirmed') return false;
      if (filter === 'completed' && b.status !== 'completed') return false;
      if (filter === 'cancelled' && b.status !== 'cancelled') return false;
      if (filter === 'paid' && b.paymentStatus !== 'paid' && b.paymentStatus !== 'refund_pending') return false;
      if (filter === 'flagged' && !b.unsafeFlaggedAt) return false;
      if (!q) return true;
      return (
        b.shortCode.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q) ||
        b.serviceName.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        b.agentName.toLowerCase().includes(q) ||
        (b.paymentReference || '').toLowerCase().includes(q) ||
        (b.bookingCity || '').toLowerCase().includes(q)
      );
    });
  }, [bookings, filter, query]);

  const openManageModal = (booking: AdminBookingRecord) => {
    setBookingToManage(booking);
    const current = booking.status;
    if (current === 'pending') setNextStatus('confirmed');
    else if (current === 'confirmed') setNextStatus('completed');
    else setNextStatus('cancelled');
    setOverrideReason('');
    setUnlockRefund(booking.paymentStatus === 'paid');
    setNotifyParties(true);
  };

  const handleConfirmOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingToManage) return;
    const trimmed = overrideReason.trim();
    if (trimmed.length < 6) {
      showSnackbar('Enter a clear reason (at least 6 characters) before saving.', 'error', {
        key: 'admin-booking-error',
      });
      return;
    }

    setSavingStatus(true);
    const res = await adminUpdateBookingStatus({
      bookingId: bookingToManage.id,
      nextStatus,
      reason: trimmed,
      unlockRefund: nextStatus === 'cancelled' && bookingToManage.paymentStatus === 'paid' && unlockRefund,
      notifyParties,
    });
    setSavingStatus(false);

    if (!res.success) {
      showSnackbar(res.error || 'Could not update booking status right now.', 'error', {
        key: 'admin-booking-error',
      });
      return;
    }

    const code = bookingToManage.shortCode;
    setBookingToManage(null);
    setOverrideReason('');
    showSnackbar(`Booking ${code} updated to ${nextStatus}.`, 'success');
    onRefresh();
  };

  const handleExportCsv = () => {
    if (filteredBookings.length === 0) {
      showSnackbar('No bookings in the current view to export.', 'info');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    exportRowsToCsv(
      `everything-beauty-bookings-${today}.csv`,
      [
        'Booking Code',
        'Service',
        'Customer',
        'Beauty Agent',
        'Scheduled Date',
        'Scheduled Time',
        'Status',
        'Payment Status',
        'Payout Status',
        'Total (NGN)',
        'Platform Fee (NGN)',
        'City',
        'Payment Reference',
        'Created At',
      ],
      filteredBookings.map((b) => [
        b.shortCode,
        b.serviceName,
        b.customerName,
        b.agentName,
        b.date,
        b.time,
        b.status,
        b.paymentStatus,
        b.payoutStatus,
        b.amountNgn,
        b.platformFeeNgn || 0,
        b.bookingCity || '',
        b.paymentReference || '',
        b.createdAt,
      ])
    );
    showSnackbar(`Exported ${filteredBookings.length} booking rows to CSV.`, 'success');
  };

  const filterTabs: Array<{ id: BookingFilter; label: string; count: number }> = [
    { id: 'active', label: 'Active', count: counts.active },
    { id: 'all', label: 'All Live', count: counts.all },
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'confirmed', label: 'Confirmed', count: counts.confirmed },
    { id: 'completed', label: 'Completed', count: counts.completed },
    { id: 'cancelled', label: 'Cancelled', count: counts.cancelled },
    { id: 'paid', label: 'Paid', count: counts.paid },
    ...(counts.flagged > 0 ? [{ id: 'flagged' as const, label: 'Safety Flagged', count: counts.flagged }] : []),
  ];

  return (
    <div className="space-y-6 min-w-0 overflow-x-clip">
      {/* Filter Underlines + Search + CSV Export */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-black/[0.08] dark:border-white/[0.09] sm:border-b-0">
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`relative pb-2.5 text-xs sm:text-[13px] whitespace-nowrap inline-flex items-baseline gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'font-bold text-[#191521] dark:text-white'
                      : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="text-[11px] font-semibold tabular-nums opacity-70">
                    {tab.count}
                  </span>
                  {active && (
                    <motion.span
                      layoutId="admin-bookings-filter-underline"
                      transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 32 }}
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="self-start sm:self-auto shrink-0 min-h-[42px] px-4 rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 hover:border-brand-interactive/50 text-xs font-bold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
          >
            <Download className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="relative w-full sm:max-w-md">
          <Search className="w-4 h-4 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search EB-code, customer, beauty agent, or Paystack ref..."
            className="w-full min-h-[44px] pl-10 pr-9 rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-base sm:text-sm outline-none focus:border-brand-interactive"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear booking search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C859B] hover:text-[#191521] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Unboxed Bookings Ledger */}
      <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
        {filteredBookings.length > 0 ? (
          filteredBookings.map((b) => {
            const isExpanded = expandedBookingId === b.id;
            const events = lifecycleByBooking[b.id] || [];
            const statusTone =
              b.status === 'completed'
                ? 'text-emerald-600 dark:text-emerald-400'
                : b.status === 'confirmed'
                  ? 'text-brand-interactive dark:text-brand-accent'
                  : b.status === 'cancelled'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-600 dark:text-amber-400';

            return (
              <div key={b.id} className="py-4 space-y-3 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleBookingTimeline(b.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer group"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-bold tabular-nums text-brand-interactive dark:text-brand-accent">
                        {b.shortCode}
                      </span>
                      <span className="font-bold text-[#191521] dark:text-white break-words [overflow-wrap:anywhere]">
                        {b.serviceName}
                      </span>
                      <span className={`text-xs font-bold capitalize ${statusTone}`}>
                        · {b.status}
                      </span>
                      <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE]">
                        · {b.paymentStatus.replace(/_/g, ' ')}
                      </span>
                      {b.unsafeFlaggedAt && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 dark:text-rose-400">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Safety flagged</span>
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1 break-words [overflow-wrap:anywhere]">
                      {b.customerName} with {b.agentName} · {formatHumanDateTime(b.date, b.time)}
                      {b.addressType ? ` · ${formatVenueTypeLabel(b.addressType)}` : ''}
                      {b.bookingCity ? ` (${b.bookingCity})` : ''}
                    </p>
                    <p className="text-[11px] text-[#8C859B] mt-0.5">
                      Created {formatAdminPostTime(b.createdAt)}
                      {b.address ? ` · ${b.address}` : ''}
                    </p>
                  </button>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <div className="sm:text-right">
                      <div className="text-base font-bold tabular-nums text-[#191521] dark:text-white">
                        ₦{b.amountNgn.toLocaleString()}
                      </div>
                      {typeof b.platformFeeNgn === 'number' && b.platformFeeNgn > 0 && (
                        <div className="text-[11px] font-semibold text-brand-interactive dark:text-brand-accent tabular-nums">
                          Fee: ₦{b.platformFeeNgn.toLocaleString()}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleBookingTimeline(b.id)}
                      className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{isExpanded ? 'Hide Timeline' : 'Timeline'}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180 text-brand-interactive' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                {/* Action Row: Max 2 compact rounded-full buttons + quiet secondary links */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openManageModal(b)}
                      className="min-h-[38px] px-4 rounded-full bg-brand-interactive hover:bg-[#5B2A90] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Manage Status</span>
                    </button>

                    {b.customerId && b.agentId && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenChat({
                            customerId: b.customerId,
                            customerName: b.customerName,
                            customerAvatar: b.customerAvatar,
                            agentId: b.agentId as string,
                            agentSlug: b.agentSlug,
                            agentName: b.agentName,
                            agentAvatar: b.agentAvatar,
                            serviceId: b.serviceId,
                            serviceName: b.serviceName,
                            servicePrice: b.amountNgn,
                          })
                        }
                        className="min-h-[38px] px-4 rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 hover:border-brand-interactive/50 text-xs font-bold text-[#191521] dark:text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                        <span>View Chat</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    {b.customerId && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenSendMoneyForUser(b.customerId as string, b.customerName, 'customer')
                        }
                        className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        <span>Refund Customer</span>
                      </button>
                    )}
                    {b.agentId && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenSendMoneyForUser(b.agentId as string, b.agentName, 'agent')
                        }
                        className="font-semibold text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        <span>Pay Beauty Agent</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Expandable Visit Lifecycle Timeline */}
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2 pb-1 pl-3 border-l-2 border-brand-interactive/35 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#5E586B] dark:text-[#A09BAE]">
                          {typeof b.servicePriceNgn === 'number' && (
                            <span>
                              Service:{' '}
                              <strong className="text-[#191521] dark:text-white">
                                ₦{b.servicePriceNgn.toLocaleString()}
                              </strong>
                            </span>
                          )}
                          {typeof b.platformFeeNgn === 'number' && (
                            <span>
                              Commission:{' '}
                              <strong className="text-brand-interactive dark:text-brand-accent">
                                ₦{b.platformFeeNgn.toLocaleString()}
                              </strong>
                            </span>
                          )}
                          {b.paymentReference && (
                            <span className="font-mono text-[11px]">Ref: {b.paymentReference}</span>
                          )}
                        </div>

                        {loadingTimelineId === b.id ? (
                          <div className="inline-flex items-center gap-2 text-[#6E677D]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Loading visit timeline...</span>
                          </div>
                        ) : events.length > 0 ? (
                          <ol className="space-y-1.5">
                            {events.map((ev) => {
                              const noteText =
                                typeof ev.details?.notes === 'string'
                                  ? ev.details.notes
                                  : typeof ev.details?.reason === 'string'
                                    ? ev.details.reason
                                    : '';
                              return (
                                <li key={ev.id} className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <span className="font-semibold text-[#191521] dark:text-white">
                                      {ev.eventType.replace(/_/g, ' ')}
                                    </span>
                                    {noteText && (
                                      <span className="text-[#5E586B] dark:text-[#A09BAE]">
                                        {' — '}
                                        {noteText}
                                      </span>
                                    )}
                                    {typeof ev.lat === 'number' && typeof ev.lng === 'number' && (
                                      <a
                                        href={`https://maps.google.com/?q=${ev.lat},${ev.lng}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="ml-2 text-brand-interactive font-semibold hover:underline inline-flex items-center gap-0.5"
                                      >
                                        <MapPin className="w-3 h-3" />
                                        <span>GPS</span>
                                      </a>
                                    )}
                                  </div>
                                  <span className="text-[11px] text-[#8C859B] tabular-nums shrink-0">
                                    {new Date(ev.createdAt).toLocaleString('en-NG', {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: 'numeric',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </li>
                              );
                            })}
                          </ol>
                        ) : (
                          <p className="text-[#6E677D] dark:text-[#9690A6] flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              Booked {new Date(b.createdAt).toLocaleString('en-NG')}
                              {b.arrivedAt ? ` · Arrived ${new Date(b.arrivedAt).toLocaleString('en-NG')}` : ''}
                              {b.completedAt ? ` · Completed ${new Date(b.completedAt).toLocaleString('en-NG')}` : ''}
                            </span>
                          </p>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })
        ) : (
          <div className="py-12 text-center text-sm text-[#5E586B] dark:text-[#A09BAE]">
            No bookings matched that filter.
          </div>
        )}
      </div>

      {/* Manage Booking Status Modal (iOS Safari Safe Sheet) */}
      <OriginMorphModal
        isOpen={Boolean(bookingToManage)}
        onClose={() => {
          if (!savingStatus) setBookingToManage(null);
        }}
        placement="bottom-sheet"
        estimatedWidth={520}
        estimatedHeight={520}
        targetRadius={28}
        zIndexClass="z-[125]"
        disableBackdropClose={savingStatus}
        ariaLabelledBy="admin-manage-booking-heading"
        surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
      >
        {bookingToManage && (
          <form onSubmit={(e) => void handleConfirmOverride(e)} className="flex flex-col flex-1 min-h-0" noValidate>
            <div className="shrink-0 px-6 pt-5 pb-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="admin-manage-booking-heading"
                  className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
                >
                  Manage {bookingToManage.shortCode}
                </h3>
                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5 truncate">
                  {bookingToManage.serviceName} · {bookingToManage.customerName} &amp; {bookingToManage.agentName}
                </p>
              </div>
              <button
                type="button"
                disabled={savingStatus}
                onClick={() => setBookingToManage(null)}
                aria-label="Close booking status dialog"
                className="w-9 h-9 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#5E586B] dark:text-[#A09BAE] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              data-lenis-prevent
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-6 py-5 space-y-5"
            >
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  New booking status
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'pending', label: 'Pending' },
                      { id: 'confirmed', label: 'Confirmed' },
                      { id: 'completed', label: 'Completed' },
                      { id: 'cancelled', label: 'Cancelled' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setNextStatus(opt.id)}
                      className={`min-h-[42px] px-4 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                        nextStatus === opt.id
                          ? opt.id === 'cancelled'
                            ? 'bg-rose-600 text-white'
                            : 'bg-brand-interactive text-white'
                          : 'bg-[#F4F2F8] dark:bg-[#201F2B] text-[#4C4757] dark:text-[#C4BFD0]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {nextStatus === 'cancelled' && bookingToManage.paymentStatus === 'paid' && (
                <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={unlockRefund}
                    onChange={(e) => setUnlockRefund(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-brand-interactive shrink-0"
                  />
                  <span className="text-xs text-[#191521] dark:text-white leading-relaxed">
                    Unlock customer refund immediately (marks payment as refund pending so {bookingToManage.customerName} can claim ₦{bookingToManage.amountNgn.toLocaleString()} right away).
                  </span>
                </label>
              )}

              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  Quick audit notes
                </span>
                <div className="space-y-1.5">
                  {STATUS_OVERRIDE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setOverrideReason(preset)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs transition-colors cursor-pointer border ${
                        overrideReason.trim() === preset
                          ? 'border-brand-interactive bg-brand-interactive/10 font-semibold text-[#191521] dark:text-white'
                          : 'border-transparent bg-[#F4F2F8] dark:bg-[#201F2B] text-[#4C4757] dark:text-[#C4BFD0]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-booking-override-reason"
                  className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
                >
                  Reason (saved to booking timeline) <span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="admin-booking-override-reason"
                  rows={3}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Write a clear explanation of this change..."
                  className="w-full px-3.5 py-3 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive resize-none"
                />
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyParties}
                  onChange={(e) => setNotifyParties(e.target.checked)}
                  className="w-4 h-4 accent-brand-interactive shrink-0"
                />
                <span className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE]">
                  Email both customer and beauty agent about this update
                </span>
              </label>
            </div>

            <div className="shrink-0 px-6 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5">
              <button
                type="button"
                disabled={savingStatus}
                onClick={() => setBookingToManage(null)}
                className="flex-1 min-h-[46px] px-4 rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-[#191521] dark:text-white text-sm font-bold active:scale-95 transition-all cursor-pointer"
              >
                Go Back
              </button>
              <button
                type="submit"
                disabled={savingStatus}
                className={`flex-1 min-h-[46px] px-4 rounded-full text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60 ${
                  nextStatus === 'cancelled'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-brand-interactive hover:bg-[#5B2A90]'
                }`}
              >
                {savingStatus ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Yes, Save Status</span>
                )}
              </button>
            </div>
          </form>
        )}
      </OriginMorphModal>
    </div>
  );
};

export default AdminBookingsPanel;
