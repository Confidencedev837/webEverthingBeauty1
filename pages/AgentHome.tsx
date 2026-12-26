import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from 'framer-motion';
import {
  Calendar as CalendarIcon,
  Clock,
  Star,
  ShieldCheck,
  Copy,
  Check,
  Plus,
  ChevronRight,
  AlertCircle,
  MapPin,
  TrendingUp,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Booking, BookingStatus, Service, VerificationStatus } from '../types';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import ConfirmActionModal from '../components/ConfirmActionModal';
import { ServiceRowAnalyticsDrawer } from '../components/agent/ServiceInsightsPanel';
import { buildPublicShareUrl } from '../constants';
import { formatHumanDate, formatHumanTime } from '../services/dateFormatter';
import {
  getBookingsForUser,
  getServicesByAgentId,
  updateBookingStatus,
  getAgentServicesAnalytics,
  ServiceAnalyticsRecord,
} from '../services/supabaseService';
import { getAgentEarningsNgn } from '../services/platformSettingsService';
import { unlockBookingRefundOnDecline } from '../services/paymentService';
import { dispatchBookingStatusUpdate } from '../services/whatsappService';
import { sendBookingStatusEmail } from '../services/emailService';

const SPRING_PRESS = { type: 'spring', stiffness: 520, damping: 24 } as const;

interface SafeCircleAvatarProps {
  src?: string | null;
  name?: string;
  className?: string;
}

const SafeCircleAvatar: React.FC<SafeCircleAvatarProps> = ({
  src,
  name = 'Beauty Agent',
  className = 'w-12 h-12 text-sm',
}) => {
  const [failed, setFailed] = useState(false);
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'S';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className={`rounded-full aspect-square object-cover shrink-0 bg-brand-surface dark:bg-white/10 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`rounded-full aspect-square bg-brand-interactive/12 text-brand-interactive flex items-center justify-center font-bold shrink-0 select-none ${className}`}
    >
      {initials}
    </div>
  );
};

interface SafeServiceThumbProps {
  src?: string | null;
  alt: string;
  fallbackLabel: string;
}

const SafeServiceThumb: React.FC<SafeServiceThumbProps> = ({
  src,
  alt,
  fallbackLabel,
}) => {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        onError={() => setFailed(true)}
        className="w-20 h-16 sm:w-24 sm:h-[72px] rounded-2xl object-cover shrink-0 bg-brand-surface dark:bg-white/10"
      />
    );
  }

  return (
    <div className="w-20 h-16 sm:w-24 sm:h-[72px] rounded-2xl bg-brand-surface dark:bg-white/10 text-brand-interactive flex items-center justify-center text-[11px] font-bold text-center px-2 shrink-0">
      {fallbackLabel}
    </div>
  );
};

function getMaskedArea(rawAddress?: string): string {
  const parts = (rawAddress || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) return parts.slice(-2).join(', ');
  return parts[0] || 'Area shared after you accept';
}

const AgentHome: React.FC = () => {
  const { user, currentUser, profile } = useAuth();
  const { showSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [bookingPendingDecline, setBookingPendingDecline] = useState<Booking | null>(null);
  const [activeSegment, setActiveSegment] = useState<'upcoming' | 'services'>('upcoming');
  const [segmentDir, setSegmentDir] = useState<number>(1);
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [expandedServiceId, setExpandedServiceId] = useState<string | null>(null);
  const [analyticsByService, setAnalyticsByService] = useState<Record<string, ServiceAnalyticsRecord>>({});

  const switchSegment = (next: 'upcoming' | 'services') => {
    if (next === activeSegment) return;
    setSegmentDir(next === 'services' ? 1 : -1);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
    }
    setActiveSegment(next);
  };

  const agentId = user?.id;
  const isVerified = currentUser?.verificationStatus === VerificationStatus.VERIFIED;
  const isPendingVerification =
    currentUser?.verificationStatus === VerificationStatus.PENDING;
  const isRejectedVerification =
    currentUser?.verificationStatus === VerificationStatus.REJECTED;

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      if (!agentId) {
        if (active) setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [bookingsRes, servicesRes] = await Promise.all([
          getBookingsForUser(agentId, 'agent'),
          getServicesByAgentId(agentId),
        ]);

        if (!active) return;
        if (bookingsRes.data) setBookings(bookingsRes.data);
        if (servicesRes.data) {
          const ownServices = servicesRes.data;
          setServices(ownServices);
          if (ownServices.length > 0) {
            void getAgentServicesAnalytics(ownServices.map((s) => s.id)).then((stats) => {
              if (active) setAnalyticsByService(stats);
            });
          }
        }
      } catch {
        if (active) {
          showSnackbar('Could not load your latest updates. Please refresh.', 'error');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadData();
    return () => {
      active = false;
    };
  }, [agentId, showSnackbar]);

  const handleUpdateStatus = async (bookingId: string, newStatus: BookingStatus) => {
    const targetBooking = bookings.find((b) => b.id === bookingId);
    if (newStatus === BookingStatus.CONFIRMED && targetBooking?.paymentStatus !== 'paid') {
      showSnackbar('Wait for customer payment before accepting this booking.', 'info');
      return;
    }

    setUpdatingId(bookingId);
    const wasPaidDecline =
      newStatus === BookingStatus.CANCELLED && targetBooking?.paymentStatus === 'paid';

    const ok = await updateBookingStatus(bookingId, newStatus);
    if (ok) {
      if (wasPaidDecline) {
        void unlockBookingRefundOnDecline(bookingId);
      }
      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId
            ? {
              ...b,
              status: newStatus,
              paymentStatus: wasPaidDecline ? 'refund_pending' : b.paymentStatus,
            }
            : b
        )
      );
      showSnackbar(
        newStatus === BookingStatus.CONFIRMED
          ? 'Booking confirmed.'
          : wasPaidDecline
            ? 'Booking declined. The customer can now claim their full refund right away.'
            : 'Request declined.',
        newStatus === BookingStatus.CANCELLED ? 'info' : 'success'
      );

      if (targetBooking) {
        dispatchBookingStatusUpdate({
          bookingId: targetBooking.id,
          status: newStatus,
          customerName: targetBooking.customerName,
          customerPhone: targetBooking.customerPhone,
          agentName: targetBooking.agentName || currentUser?.name || 'Beauty Agent',
          agentPhone: currentUser?.phone,
          serviceName: targetBooking.serviceName,
          date: targetBooking.date,
          time: targetBooking.time,
          address: targetBooking.address,
        }).catch(() => { });

        void sendBookingStatusEmail({
          bookingId: targetBooking.id,
          status: newStatus,
          customerId: targetBooking.customerId,
          customerName: targetBooking.customerName,
          agentName: targetBooking.agentName || currentUser?.name || 'Beauty Agent',
          serviceName: targetBooking.serviceName,
          date: targetBooking.date,
          time: targetBooking.time,
        });
      }
    } else {
      showSnackbar('Could not update that booking right now. Please try again.', 'error');
    }
    setUpdatingId(null);
    setBookingPendingDecline(null);
  };

  const metrics = useMemo(() => {
    const completedPaid = bookings.filter(
      (b) => b.status === BookingStatus.COMPLETED && b.paymentStatus === 'paid'
    );
    const pending = bookings.filter((b) => b.status === BookingStatus.PENDING);
    const totalEarnings = completedPaid.reduce((acc, curr) => acc + getAgentEarningsNgn(curr), 0);

    const ratedServices = services.filter((s) => Number(s.rating || 0) > 0);
    const avgRating =
      ratedServices.length > 0
        ? ratedServices.reduce((acc, s) => acc + Number(s.rating || 0), 0) /
        ratedServices.length
        : null;

    return {
      totalEarnings,
      pendingCount: pending.length,
      activeServices: services.length,
      avgRating,
    };
  }, [bookings, services]);

  const upcomingBookings = useMemo(
    () =>
      bookings
        .filter(
          (b) =>
            b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED
        )
        .sort((a, b) => {
          const rankOf = (item: Booking): number => {
            if (item.status === BookingStatus.PENDING && item.paymentStatus === 'paid') return 0;
            if (item.status === BookingStatus.CONFIRMED) return 1;
            return 2;
          };
          const ra = rankOf(a);
          const rb = rankOf(b);
          if (ra !== rb) return ra - rb;
          if (ra === 1) {
            const da = a.date ? Date.parse(a.date) : Number.MAX_SAFE_INTEGER;
            const db = b.date ? Date.parse(b.date) : Number.MAX_SAFE_INTEGER;
            if (Number.isFinite(da) && Number.isFinite(db) && da !== db) return da - db;
          }
          const ca = a.createdAt ? Date.parse(a.createdAt) : 0;
          const cb = b.createdAt ? Date.parse(b.createdAt) : 0;
          return (Number.isFinite(cb) ? cb : 0) - (Number.isFinite(ca) ? ca : 0);
        }),
    [bookings]
  );

  const profileUrl = agentId ? buildPublicShareUrl(`/agent/${profile?.slug || agentId}`) : '';

  const handleCopyProfileLink = async () => {
    if (!profileUrl) return;
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
      showSnackbar('Your link is copied and ready to share.', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showSnackbar('Could not copy link right now.', 'error');
    }
  };

  const displayName =
    currentUser?.name || profile?.full_name || user?.user_metadata?.name || 'Beauty Agent';
  const specialtyText = profile?.specialization || 'Beauty Agent';
  const locationText = profile?.location || 'Nigeria';

  return (
    <div className="min-h-screen bg-brand-background dark:bg-[#0D0D0D] text-[#191521] dark:text-white pt-20 sm:pt-24 pb-32 sm:pb-24">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
        {/* 1. Clean Hero & Primary Actions (Strict max 2 buttons on row) */}
        <section className="space-y-6">
          <div className="flex items-start gap-4 sm:gap-5">
            <div className="relative shrink-0">
              <SafeCircleAvatar
                src={currentUser?.avatar || profile?.avatar_url}
                name={displayName}
                className="w-16 h-16 sm:w-20 sm:h-20 text-lg sm:text-xl ring-2 ring-brand-interactive/20"
              />
              {isVerified && (
                <span
                  aria-label="Verified beauty agent"
                  className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-brand-interactive text-white flex items-center justify-center ring-2 ring-brand-background dark:ring-[#0D0D0D]"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1 pt-0.5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#191521] dark:text-white leading-tight truncate">
                Hi, {displayName.split(' ')[0]}
              </h1>
              <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-1">
                {specialtyText} · {locationText}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5">
                <Link
                  to="/agent/dashboard?tab=profile"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-interactive hover:underline"
                >
                  <span>Edit Profile</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/agent/dashboard?tab=insights"
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-300 hover:underline"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>View Insights</span>
                </Link>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
              transition={SPRING_PRESS}
              onClick={() => navigate('/agent/dashboard')}
              className="flex-1 sm:flex-none min-h-[44px] px-7 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            >
              Open Dashboard
            </motion.button>

            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
              transition={SPRING_PRESS}
              onClick={() => void handleCopyProfileLink()}
              className="min-h-[44px] px-5 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-brand-primary dark:text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4 text-brand-interactive" />
              )}
              <span>{copied ? 'Link Copied' : 'Share Link'}</span>
            </motion.button>
          </div>

          {isPendingVerification && (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="flex items-start gap-3 border-l-2 border-amber-500 pl-4 py-1 text-xs sm:text-sm text-[#4B4457] dark:text-[#CFC9DB]"
            >
              <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Your profile is waiting for review. You can keep adding services and updating your photos while we check your details.
              </p>
            </motion.div>
          )}

          {isRejectedVerification && (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="flex items-start justify-between gap-3 border-l-2 border-rose-500 pl-4 py-1 text-xs sm:text-sm text-[#4B4457] dark:text-[#CFC9DB]"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Your safety verification needs an update before your profile goes live. Open your dashboard to resubmit clear ID and selfie photos.
                </p>
              </div>
              <Link
                to="/agent/dashboard"
                className="shrink-0 font-bold text-rose-600 dark:text-rose-400 hover:underline"
              >
                Review
              </Link>
            </motion.div>
          )}
        </section>

        {/* 2. Open Hairline Stats Row (no 4-box card soup, no fake rating, no $ icon) */}
        <section
          aria-label="Your summary"
          className="grid grid-cols-2 sm:grid-cols-4 gap-y-5 gap-x-6 py-6 border-y border-[#EFEAF6] dark:border-white/[0.08]"
        >
          <div>
            <p className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">Earned</p>
            <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums mt-1 text-[#191521] dark:text-white">
              ₦{metrics.totalEarnings.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">Waiting</p>
            <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums mt-1 text-brand-interactive">
              {metrics.pendingCount}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">Services</p>
            <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums mt-1 text-[#191521] dark:text-white">
              {metrics.activeServices}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">Rating</p>
            <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums mt-1 inline-flex items-center gap-1.5 text-[#191521] dark:text-white">
              {metrics.avgRating !== null ? (
                <>
                  <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                  <span>{metrics.avgRating.toFixed(1)}</span>
                </>
              ) : (
                <span>New</span>
              )}
            </p>
          </div>
        </section>

        {/* 3 & 4. iOS Segmented Morph Switcher (Coming Up | Your Services) */}
        <LayoutGroup id="agent-home-segments">
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Home sections"
                className="inline-grid grid-cols-2 gap-1 p-1 rounded-full bg-brand-surface dark:bg-white/[0.07] flex-1 sm:flex-none sm:min-w-[310px]"
              >
                {(
                  [
                    { id: 'upcoming', label: `Coming Up (${upcomingBookings.length})` },
                    { id: 'services', label: `Services (${services.length})` },
                  ] as const
                ).map((seg) => {
                  const active = activeSegment === seg.id;
                  return (
                    <motion.button
                      key={seg.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                      transition={SPRING_PRESS}
                      onClick={() => switchSegment(seg.id)}
                      className={`relative min-h-[42px] px-4 rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer ${active
                          ? 'text-white'
                          : 'text-[#5E586B] dark:text-[#A09BAE] hover:text-[#191521] dark:hover:text-white'
                        }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="agent-home-segment-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.75 }}
                          className="absolute inset-0 rounded-full bg-brand-interactive shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{seg.label}</span>
                    </motion.button>
                  );
                })}
              </div>

              {activeSegment === 'upcoming' && bookings.length > 0 ? (
                <Link
                  to="/agent/dashboard?tab=bookings"
                  className="text-xs sm:text-sm font-bold text-brand-interactive hover:underline inline-flex items-center gap-0.5 shrink-0"
                >
                  <span>See All</span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
              ) : activeSegment === 'services' ? (
                <Link
                  to="/agent/create-service"
                  className="text-xs sm:text-sm font-bold text-brand-interactive hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add</span>
                </Link>
              ) : null}
            </div>

            <AnimatePresence mode="wait" custom={segmentDir}>
              {activeSegment === 'upcoming' ? (
                <motion.div
                  key="segment-upcoming"
                  custom={segmentDir}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: segmentDir * 28, scale: 0.985 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: segmentDir * -22, scale: 0.985 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 30, mass: 0.85 }}
                >
                  {loading ? (
                    <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08] border-t border-[#EFEAF6] dark:border-white/[0.08]">
                      {[0, 1].map((idx) => (
                        <div key={idx} className="py-5 flex items-center gap-4 animate-pulse">
                          <div className="w-12 h-12 rounded-full bg-brand-surface dark:bg-white/10 shrink-0" />
                          <div className="flex-1 space-y-2.5">
                            <div className="h-4 w-1/3 rounded-full bg-brand-surface dark:bg-white/10" />
                            <div className="h-3.5 w-1/2 rounded-full bg-brand-surface dark:bg-white/10" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : upcomingBookings.length > 0 ? (
                    <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08] border-t border-[#EFEAF6] dark:border-white/[0.08]">
                      {upcomingBookings.slice(0, 5).map((booking) => {
                        const isPending = booking.status === BookingStatus.PENDING;
                        const isConfirmed = booking.status === BookingStatus.CONFIRMED;
                        const isUpdating = updatingId === booking.id;
                        const isExpanded = expandedBookingId === booking.id;
                        const whenLabel = [
                          booking.date ? formatHumanDate(booking.date) : 'Flexible date',
                          booking.time ? formatHumanTime(booking.time) : null,
                        ]
                          .filter(Boolean)
                          .join(' · ');

                        return (
                          <motion.div
                            key={booking.id}
                            layout
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="py-5 sm:py-6 space-y-3.5"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedBookingId((prev) => (prev === booking.id ? null : booking.id))
                              }
                              className="w-full flex items-start gap-3.5 sm:gap-4 text-left cursor-pointer"
                            >
                              <SafeCircleAvatar
                                src={booking.customerAvatar}
                                name={booking.customerName}
                                className="w-12 h-12 sm:w-14 sm:h-14 text-sm mt-0.5"
                              />

                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <h3 className="font-bold text-[15px] sm:text-base text-[#191521] dark:text-white truncate">
                                      {booking.customerName}
                                    </h3>
                                    <p className="text-xs sm:text-sm font-semibold text-brand-interactive mt-0.5">
                                      {booking.serviceName}
                                    </p>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className="text-[15px] sm:text-base font-bold tabular-nums text-[#191521] dark:text-white">
                                      ₦{getAgentEarningsNgn(booking).toLocaleString()}
                                    </div>
                                    <span
                                      className={`text-[11px] font-semibold ${isConfirmed
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : booking.paymentStatus === 'paid'
                                            ? 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-amber-600 dark:text-amber-400'
                                        }`}
                                    >
                                      {isConfirmed
                                        ? 'Confirmed'
                                        : booking.paymentStatus === 'paid'
                                          ? 'Paid · Waiting'
                                          : 'Awaiting payment'}
                                    </span>
                                  </div>
                                </div>

                                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-[13px] text-[#5E586B] dark:text-[#A09BAE]">
                                  <span className="inline-flex items-center gap-1.5">
                                    <CalendarIcon className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                                    <span>{whenLabel}</span>
                                  </span>

                                  {booking.address && (
                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                      <MapPin className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                                      <span className="truncate">
                                        {isConfirmed
                                          ? booking.address
                                          : getMaskedArea(booking.address)}
                                      </span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>

                            <AnimatePresence initial={false}>
                              {isExpanded && isPending && booking.address && (
                                <motion.p
                                  key="privacy-note"
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                  className="overflow-hidden text-[12px] text-[#7A7288] dark:text-[#8E89A0] sm:pl-16 md:pl-[72px]"
                                >
                                  Full address and phone number open up once you accept.
                                </motion.p>
                              )}
                            </AnimatePresence>

                            {/* Max 2 buttons per row; Decline separated safely below */}
                            <div className="space-y-1.5 sm:pl-16 md:pl-[72px]">
                              <div className="flex items-center gap-2.5">
                                {isPending ? (
                                  booking.paymentStatus === 'paid' ? (
                                    <motion.button
                                      type="button"
                                      disabled={isUpdating}
                                      whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                                      transition={SPRING_PRESS}
                                      onClick={() =>
                                        void handleUpdateStatus(booking.id, BookingStatus.CONFIRMED)
                                      }
                                      className="flex-1 sm:flex-none min-h-[44px] px-7 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-50 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                                    >
                                      {isUpdating ? 'Accepting...' : 'Accept'}
                                    </motion.button>
                                  ) : (
                                    <span className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-full bg-amber-400/15 text-amber-800 dark:text-amber-300 font-bold text-xs inline-flex items-center justify-center">
                                      Awaiting Customer Payment
                                    </span>
                                  )
                                ) : (
                                  <Link
                                    to="/agent/dashboard?tab=bookings"
                                    className="flex-1 sm:flex-none min-h-[44px] px-6 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center transition-colors"
                                  >
                                    Enter Completion Code
                                  </Link>
                                )}

                                <Link
                                  to="/agent/dashboard?tab=bookings"
                                  className="min-h-[44px] px-5 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-brand-primary dark:text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center shrink-0 transition-colors"
                                >
                                  View Details
                                </Link>
                              </div>

                              {isPending && (
                                <div className="pt-0.5">
                                  <motion.button
                                    type="button"
                                    disabled={isUpdating}
                                    whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                                    transition={SPRING_PRESS}
                                    onClick={() => setBookingPendingDecline(booking)}
                                    className="min-h-[36px] px-1 text-[#7A7288] dark:text-[#9892A8] hover:text-rose-600 dark:hover:text-rose-400 font-semibold text-xs transition-colors cursor-pointer"
                                  >
                                    Decline Request
                                  </motion.button>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-12 text-center border-t border-[#EFEAF6] dark:border-white/[0.08]">
                      <CalendarIcon className="w-9 h-9 text-brand-interactive/35 mx-auto mb-3" />
                      <h3 className="text-base font-bold text-[#191521] dark:text-white">
                        No upcoming bookings yet
                      </h3>
                      <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] max-w-sm mx-auto mt-1">
                        When someone books one of your services, it will appear right here.
                      </p>
                    </div>
                  )}
                </motion.div>
              ) : (
                <motion.div
                  key="segment-services"
                  custom={segmentDir}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: segmentDir * 28, scale: 0.985 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: segmentDir * -22, scale: 0.985 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 30, mass: 0.85 }}
                >
                  {loading ? (
                    <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08] border-t border-[#EFEAF6] dark:border-white/[0.08]">
                      {[0, 1].map((idx) => (
                        <div key={idx} className="py-4 flex items-center gap-4 animate-pulse">
                          <div className="w-20 h-16 rounded-2xl bg-brand-surface dark:bg-white/10 shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-4 w-2/5 rounded-full bg-brand-surface dark:bg-white/10" />
                            <div className="h-3.5 w-1/4 rounded-full bg-brand-surface dark:bg-white/10" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : services.length > 0 ? (
                    <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08] border-t border-[#EFEAF6] dark:border-white/[0.08]">
                      {services.map((service) => {
                        const isExpanded = expandedServiceId === service.id;
                        const stats = analyticsByService[service.id];
                        const bookingCount = bookings.filter(
                          (b) => b.serviceId === service.id && b.status !== BookingStatus.CANCELLED
                        ).length;
                        const rowMetrics = {
                          views: stats?.views ?? 0,
                          likes: stats?.likes ?? 0,
                          saves: stats?.saves ?? 0,
                          bookings: bookingCount,
                        };

                        return (
                          <motion.div
                            key={service.id}
                            layout
                            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                            onClick={() => {
                              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                                navigator.vibrate(8);
                              }
                              setExpandedServiceId((prev) => (prev === service.id ? null : service.id));
                            }}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setExpandedServiceId((prev) => (prev === service.id ? null : service.id));
                              }
                            }}
                            aria-expanded={isExpanded}
                            className="py-4 px-2 -mx-2 rounded-2xl hover:bg-brand-interactive/[0.03] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-3.5 sm:gap-4">
                              <SafeServiceThumb
                                src={service.image}
                                alt={service.name}
                                fallbackLabel={service.category || 'Service'}
                              />

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <h3 className="font-bold text-sm sm:text-base text-[#191521] dark:text-white truncate">
                                    {service.name}
                                  </h3>
                                  <motion.span
                                    animate={{ rotate: isExpanded ? 90 : 0 }}
                                    transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                                    className="text-amber-500 shrink-0"
                                    aria-hidden="true"
                                  >
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </motion.span>
                                </div>
                                <p className="text-xs text-[#6E657A] dark:text-[#9892A8] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span>{service.category}</span>
                                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                                    <TrendingUp className="w-3 h-3" />
                                    {isExpanded ? 'Hide graph' : `${rowMetrics.views} views · ${rowMetrics.saves} saves`}
                                  </span>
                                </p>
                                <p className="text-sm font-bold tabular-nums text-[#191521] dark:text-white mt-1">
                                  ₦{Number(service.price || 0).toLocaleString()}
                                </p>
                              </div>

                              <Link
                                to="/agent/dashboard?tab=services"
                                onClick={(e) => e.stopPropagation()}
                                className="min-h-[40px] px-4 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-brand-primary dark:text-white text-xs font-bold inline-flex items-center justify-center shrink-0 transition-colors"
                              >
                                Manage
                              </Link>
                            </div>

                            <AnimatePresence initial={false}>
                              {isExpanded && (
                                <ServiceRowAnalyticsDrawer
                                  service={service}
                                  metrics={rowMetrics}
                                  onEdit={() => navigate('/agent/dashboard?tab=services')}
                                  onShare={() => {
                                    const url = buildPublicShareUrl(`/services/${service.slug || service.id}`);
                                    void navigator.clipboard.writeText(url).then(() => {
                                      showSnackbar('Service link copied and ready to share.', 'success');
                                    });
                                  }}
                                />
                              )}
                            </AnimatePresence>
                          </motion.div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-12 text-center border-t border-[#EFEAF6] dark:border-white/[0.08]">
                      <h3 className="text-base font-bold text-[#191521] dark:text-white">
                        No services added yet
                      </h3>
                      <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] max-w-sm mx-auto mt-1 mb-5">
                        Add your first service with clear photos and pricing so customers can book you.
                      </p>
                      <Link
                        to="/agent/create-service"
                        className="min-h-[44px] px-6 py-2.5 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add Your First Service</span>
                      </Link>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </LayoutGroup>
      </div>

      {/* Custom Confirmation Modal: Decline Request */}
      <ConfirmActionModal
        isOpen={Boolean(bookingPendingDecline)}
        question="Are you sure you want to decline this booking?"
        description={
          bookingPendingDecline?.paymentStatus === 'paid'
            ? 'The customer will be able to get their payment back right away.'
            : bookingPendingDecline
              ? `${bookingPendingDecline.customerName} will be notified that you declined this request.`
              : undefined
        }
        cancelLabel="Go Back"
        confirmLabel="Yes, Decline"
        tone="danger"
        isLoading={Boolean(bookingPendingDecline && updatingId === bookingPendingDecline.id)}
        onClose={() => setBookingPendingDecline(null)}
        onConfirm={() => {
          if (bookingPendingDecline) {
            void handleUpdateStatus(bookingPendingDecline.id, BookingStatus.CANCELLED);
          }
        }}
      />

      {/* Sleek Circular Floating Action Button */}
      <div data-eb-fab="true" className="fixed bottom-24 right-4 sm:bottom-8 sm:right-8 z-40">
        <div className="relative group">
          <div
            role="tooltip"
            className="absolute right-full top-1/2 -translate-y-1/2 mr-3 px-3.5 py-1.5 rounded-full bg-brand-primary/95 dark:bg-[#1A1A1A]/95 backdrop-blur-xl border border-white/20 text-white text-xs font-bold shadow-xl opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all duration-200 pointer-events-none whitespace-nowrap hidden sm:flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5 text-brand-accent" />
            <span>Add a Service</span>
          </div>

          <motion.button
            type="button"
            onClick={() => navigate('/agent/create-service')}
            whileHover={prefersReducedMotion ? undefined : { scale: 1.07, y: -2 }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
            transition={SPRING_PRESS}
            aria-label="Add a Service"
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#7B3DB8] text-white shadow-[0_10px_25px_rgba(108,53,166,0.38)] hover:shadow-[0_14px_32px_rgba(108,53,166,0.5)] border border-white/20 flex items-center justify-center cursor-pointer transition-shadow"
          >
            <Plus className="w-6 h-6 stroke-[2.4] transition-transform duration-300 group-hover:rotate-90" />
          </motion.button>
        </div>
      </div>
    </div>
  );
};

export default AgentHome;
