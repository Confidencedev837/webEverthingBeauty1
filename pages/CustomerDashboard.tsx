import React, { useState, useEffect, useMemo } from 'react';
import {
  motion,
  AnimatePresence,
  LayoutGroup,
  useReducedMotion,
  type Transition,
} from 'framer-motion';
import {
  Calendar,
  Clock,
  Heart,
  Bookmark,
  Compass,
  User,
  LogOut,
  MapPin,
  Star,
  ArrowUpRight,
  RefreshCw,
  Users,
  MessageSquare,
  AlertCircle,
  HelpCircle,
  Search,
  X,
  LocateFixed,
  CheckCircle2,
  Wallet,
  UserPen,
  Lock,
  CreditCard,
  ShieldCheck,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookingStatus,
  BookingPaymentStatus,
  Booking,
  Agent,
  Service,
  ChatThreadSummary,
  ChatContextTarget,
} from '../types';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import {
  getBookingsForUser,
  updateBookingStatus,
  getAgents,
  getFavoriteServices,
  getLikedServices,
  getCached,
  parseBookingChat,
  sendBookingMessage,
  getChatThreadsForUser,
} from '../services/supabaseService';
import {
  launchBookingPaystackCheckout,
  verifyBookingPaystack,
  unlockBookingRefundOnDecline,
} from '../services/paymentService';
import ClaimRefundModal from '../components/customer/ClaimRefundModal';
import { notifySpecialistBookingCancelled } from '../services/emailService';
import BookingChatDrawer from '../components/BookingChatDrawer';
import ServiceCard from '../components/ServiceCard';
import ConfirmActionModal from '../components/ConfirmActionModal';
import CustomerProfileEditor from '../components/customer/CustomerProfileEditor';
import RescheduleBookingModal, {
  isWithinFourHours,
} from '../components/customer/RescheduleBookingModal';
import { getOptimizedImageUrl } from '../services/imageOptimizer';
import {
  getActiveBookingServiceId,
  clearActiveBookingServiceId,
  getBookingDraft,
  clearBookingDraft,
} from '../services/navigationState';

type DashboardView = 'upcoming' | 'history' | 'messages' | 'favorites' | 'liked' | 'account';
type HistoryFilter = 'all' | 'completed' | 'cancelled';

const VALID_VIEWS: readonly DashboardView[] = [
  'upcoming',
  'history',
  'messages',
  'favorites',
  'liked',
  'account',
];

const IOS_SPRING: Transition = {
  type: 'spring',
  stiffness: 430,
  damping: 34,
  mass: 0.78,
};

const IOS_PANEL_SPRING: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 34,
  mass: 0.82,
};

function getFriendlyGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Strips both embedded chat JSON and internal `GPS Pin: (...)` coordinates so customers only see clean human notes. */
function parseCustomerVisibleNotes(rawNotes?: string): string {
  if (!rawNotes) return '';
  const { userNotes } = parseBookingChat(rawNotes);
  return userNotes
    .split('|')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && !/^GPS Pin:/i.test(segment))
    .join(' \u00b7 ');
}

function getStatusPresentation(status: BookingStatus): {
  label: string;
  dotClass: string;
  textClass: string;
} {
  switch (status) {
    case BookingStatus.CONFIRMED:
      return {
        label: 'All set \u00b7 Confirmed',
        dotClass: 'bg-emerald-500',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case BookingStatus.PENDING:
      return {
        label: 'Waiting for specialist confirmation',
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
    case BookingStatus.COMPLETED:
      return {
        label: 'Completed',
        dotClass: 'bg-brand-interactive',
        textClass: 'text-brand-interactive dark:text-brand-accent',
      };
    case BookingStatus.CANCELLED:
      return {
        label: 'Cancelled',
        dotClass: 'bg-[#9AA0A6]',
        textClass: 'text-[#6C757D] dark:text-[#8E8E96]',
      };
  }
}

const CustomerDashboard: React.FC = () => {
  const { user, currentUser, signOut, loading: authLoading } = useAuth();
  const { showSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const initialTabParam = searchParams.get('tab') as DashboardView | null;
  const [activeView, setActiveView] = useState<DashboardView>(
    initialTabParam && VALID_VIEWS.includes(initialTabParam) ? initialTabParam : 'upcoming'
  );
  const [viewDirection, setViewDirection] = useState<number>(1);
  const [autoOpenLocator, setAutoOpenLocator] = useState<boolean>(false);

  const cachedAgents = useMemo(() => getCached<Agent[]>('agents:all'), []);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [featuredAgents, setFeaturedAgents] = useState<Agent[]>(() =>
    cachedAgents ? cachedAgents.slice(0, 4) : []
  );
  const [favoriteServices, setFavoriteServices] = useState<Service[]>([]);
  const [likedServices, setLikedServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Dangerous action & reschedule modal states
  const [bookingPendingCancel, setBookingPendingCancel] = useState<Booking | null>(null);
  const [cancellingBooking, setCancellingBooking] = useState<boolean>(false);
  const [bookingToReschedule, setBookingToReschedule] = useState<Booking | null>(null);
  const [isSignOutModalOpen, setIsSignOutModalOpen] = useState<boolean>(false);
  const [signingOut, setSigningOut] = useState<boolean>(false);

  const [activeChatBooking, setActiveChatBooking] = useState<Booking | null>(null);
  const [activeChatTarget, setActiveChatTarget] = useState<ChatContextTarget | null>(null);
  const [chatThreads, setChatThreads] = useState<ChatThreadSummary[]>([]);
  const [payingBookingId, setPayingBookingId] = useState<string | null>(null);
  const [refundModalBooking, setRefundModalBooking] = useState<Booking | null>(null);

  // History filtering
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [historyQuery, setHistoryQuery] = useState<string>('');

  // Unfinished booking draft awareness
  const [draftServiceId, setDraftServiceId] = useState<string | null>(() =>
    getActiveBookingServiceId()
  );

  const selectView = (next: DashboardView, openLocator = false) => {
    setAutoOpenLocator(openLocator);
    if (next !== activeView) {
      const prevIdx = VALID_VIEWS.indexOf(activeView);
      const nextIdx = VALID_VIEWS.indexOf(next);
      setViewDirection(nextIdx >= prevIdx ? 1 : -1);
      setActiveView(next);
    }

    const nextParams = new URLSearchParams(searchParams);
    if (next === 'upcoming') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', next);
    }
    setSearchParams(nextParams, { replace: true });
  };

  const fetchDashboardData = async (isManualRefresh = false) => {
    if (!user) return;
    if (isManualRefresh) {
      setRefreshing(true);
    } else if (bookings.length === 0) {
      setLoading(true);
    }
    setLoadError(null);

    try {
      const [bookingsRes, agentsRes, favsRes, likesRes, threadsRes] = await Promise.all([
        getBookingsForUser(user.id, 'customer', isManualRefresh),
        getAgents(),
        getFavoriteServices(user.id),
        getLikedServices(user.id),
        getChatThreadsForUser(user.id, 'customer'),
      ]);

      if (bookingsRes.error) {
        setLoadError(bookingsRes.error);
      } else if (bookingsRes.data) {
        setBookings(bookingsRes.data);
      }

      if (agentsRes.data) {
        setFeaturedAgents(agentsRes.data.slice(0, 4));
      }
      setFavoriteServices(favsRes || []);
      setLikedServices(likesRes || []);
      if (threadsRes.data) {
        setChatThreads(threadsRes.data);
      }

      if (isManualRefresh) {
        showSnackbar('Everything is up to date.', 'info');
      }
    } catch {
      setLoadError(
        'We could not refresh your dashboard right now. Please check your internet connection.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
      return;
    }
    if (user) {
      void fetchDashboardData(false);
    }

    const onFavsUpdated = () => {
      if (user) {
        getFavoriteServices(user.id).then(setFavoriteServices);
      }
    };
    const onLikesUpdated = () => {
      if (user) {
        getLikedServices(user.id).then(setLikedServices);
      }
    };

    const onChatUpdated = () => {
      if (user) {
        getChatThreadsForUser(user.id, 'customer').then((r) => {
          if (r.data) setChatThreads(r.data);
        });
      }
    };

    window.addEventListener('eb:favorites-updated', onFavsUpdated);
    window.addEventListener('eb:likes-updated', onLikesUpdated);
    window.addEventListener('eb:chat-updated', onChatUpdated);
    return () => {
      window.removeEventListener('eb:favorites-updated', onFavsUpdated);
      window.removeEventListener('eb:likes-updated', onLikesUpdated);
      window.removeEventListener('eb:chat-updated', onChatUpdated);
    };
  }, [user, authLoading]);

  // Verify Paystack redirect callback (?reference=... or ?trxref=...) if user returned straight to dashboard
  useEffect(() => {
    const refParam = searchParams.get('reference') || searchParams.get('trxref');
    const winParams = new URLSearchParams(window.location.search);
    const rootRef = winParams.get('reference') || winParams.get('trxref');
    const finalRef = (refParam || rootRef || '').trim();
    const bidParam = searchParams.get('bookingId') || winParams.get('bookingId') || undefined;

    if (!finalRef || !user) return;

    void verifyBookingPaystack({ reference: finalRef, bookingId: bidParam }).then((res) => {
      if (res.success) {
        showSnackbar('Payment verified via Paystack and locked in escrow!', 'success');
        void fetchDashboardData(true);
        const cleaned = new URLSearchParams(searchParams);
        cleaned.delete('reference');
        cleaned.delete('trxref');
        cleaned.delete('bookingId');
        setSearchParams(cleaned, { replace: true });
      }
    });
  }, [searchParams, user]);

  const handlePayBookingNow = async (booking: Booking) => {
    if (payingBookingId) return;
    setPayingBookingId(booking.id);
    const callbackUrl = `${window.location.origin}/#/customer/dashboard?bookingId=${booking.id}`;
    const res = await launchBookingPaystackCheckout({
      bookingId: booking.id,
      callbackUrl,
    });

    if (res.outcome === 'paid') {
      setBookings((prev) =>
        prev.map((b) =>
          b.id === booking.id
            ? { ...b, paymentStatus: 'paid', paymentReference: res.reference }
            : b
        )
      );
      showSnackbar('Payment verified via Paystack! Funds are safely held in escrow.', 'success');
      setPayingBookingId(null);
      return;
    }

    if (res.outcome === 'redirecting') {
      return;
    }

    setPayingBookingId(null);
    if (res.outcome === 'error') {
      showSnackbar(res.message, 'error');
    }
  };

  const unreadMessagesTotal = useMemo(
    () => chatThreads.reduce((sum, t) => sum + (t.unreadCount || 0), 0),
    [chatThreads]
  );

  const handleConfirmCancelBooking = async () => {
    if (!bookingPendingCancel) return;
    const target = bookingPendingCancel;
    setCancellingBooking(true);
    const ok = await updateBookingStatus(target.id, BookingStatus.CANCELLED);
    setCancellingBooking(false);
    setBookingPendingCancel(null);

    if (ok) {
      const eligibleForFreeRefund =
        target.paymentStatus === 'paid' && !isWithinFourHours(target.date, target.time);
      if (eligibleForFreeRefund) {
        void unlockBookingRefundOnDecline(target.id);
      }

      setBookings((prev) =>
        prev.map((b) =>
          b.id === target.id
            ? {
                ...b,
                status: BookingStatus.CANCELLED,
                paymentStatus: eligibleForFreeRefund ? 'refund_pending' : b.paymentStatus,
              }
            : b
        )
      );

      // Notify specialist immediately via monitored chat audit entry + email alert
      void sendBookingMessage(
        target.id,
        user?.id || currentUser?.id || '',
        currentUser?.name || 'Customer',
        'CUSTOMER',
        `Booking cancelled by customer (${target.serviceName}, originally ${target.date} at ${target.time}).`
      );
      void notifySpecialistBookingCancelled({
        bookingId: target.id,
        agentId: target.agentId,
        agentName: target.agentName,
        customerName: currentUser?.name || 'Customer',
        serviceName: target.serviceName,
        date: target.date,
        time: target.time,
      });

      showSnackbar(
        `Your booking for "${target.serviceName}" has been cancelled and ${target.agentName} has been notified.`,
        'info'
      );
    } else {
      showSnackbar('We could not cancel that booking right now. Please try again.', 'error');
    }
  };

  const handleBookingRescheduled = (bookingId: string, newDate: string, newTime: string) => {
    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId
          ? { ...b, date: newDate, time: newTime, status: BookingStatus.PENDING }
          : b
      )
    );
  };

  const handleConfirmLogout = async () => {
    setSigningOut(true);
    await signOut();
    setSigningOut(false);
    setIsSignOutModalOpen(false);
    navigate('/auth');
  };

  const handleDismissDraft = () => {
    if (draftServiceId) {
      clearBookingDraft(draftServiceId);
    }
    clearActiveBookingServiceId();
    setDraftServiceId(null);
  };

  const activeBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED
      ),
    [bookings]
  );

  const historyBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.status === BookingStatus.COMPLETED || b.status === BookingStatus.CANCELLED
      ),
    [bookings]
  );

  const completedBookings = useMemo(
    () => historyBookings.filter((b) => b.status === BookingStatus.COMPLETED),
    [historyBookings]
  );

  const completedValue = useMemo(
    () => completedBookings.reduce((sum, item) => sum + (item.price || 0), 0),
    [completedBookings]
  );

  const spotlightBooking = useMemo(() => {
    if (activeBookings.length === 0) return null;
    const confirmed = activeBookings.find((b) => b.status === BookingStatus.CONFIRMED);
    return confirmed || activeBookings[0];
  }, [activeBookings]);

  const remainingActiveBookings = useMemo(() => {
    if (!spotlightBooking) return [];
    return activeBookings.filter((b) => b.id !== spotlightBooking.id);
  }, [activeBookings, spotlightBooking]);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return historyBookings.filter((item) => {
      if (historyFilter === 'completed' && item.status !== BookingStatus.COMPLETED) {
        return false;
      }
      if (historyFilter === 'cancelled' && item.status !== BookingStatus.CANCELLED) {
        return false;
      }
      if (!q) return true;
      return (
        item.serviceName.toLowerCase().includes(q) ||
        item.agentName.toLowerCase().includes(q) ||
        (item.address || '').toLowerCase().includes(q)
      );
    });
  }, [historyBookings, historyFilter, historyQuery]);

  const activeDraft = useMemo(
    () => (draftServiceId ? getBookingDraft(draftServiceId) : null),
    [draftServiceId]
  );

  const firstName = useMemo(() => {
    const raw = currentUser?.name?.trim() || 'friend';
    return raw.split(' ')[0];
  }, [currentUser?.name]);

  const greeting = useMemo(() => getFriendlyGreeting(), []);

  if (authLoading || (!user && loading)) {
    return (
      <div className="min-h-screen bg-[#F7F3FC] dark:bg-[#0D0C10] pt-24 pb-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto space-y-8 animate-pulse">
          <div className="h-9 w-72 rounded-xl bg-brand-interactive/10 dark:bg-white/[0.06]" />
          <div className="h-20 w-full rounded-xl bg-brand-interactive/[0.06] dark:bg-white/[0.04]" />
          <div className="h-52 w-full rounded-2xl bg-white/80 dark:bg-white/[0.04]" />
        </div>
      </div>
    );
  }

  // Every tab carries a clear Lucide icon so phones and tablets always retain visual cues
  const tabs: Array<{
    id: DashboardView;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    {
      id: 'upcoming',
      label: 'Upcoming',
      icon: <Calendar className="w-4 h-4 shrink-0" />,
      count: activeBookings.length,
    },
    {
      id: 'history',
      label: 'Past Visits',
      icon: <Clock className="w-4 h-4 shrink-0" />,
      count: historyBookings.length,
    },
    {
      id: 'messages',
      label: 'Messages',
      icon: <MessageSquare className="w-4 h-4 shrink-0" />,
      count: unreadMessagesTotal > 0 ? unreadMessagesTotal : chatThreads.length,
    },
    {
      id: 'favorites',
      label: 'Saved',
      icon: <Bookmark className="w-4 h-4 shrink-0" />,
      count: favoriteServices.length,
    },
    {
      id: 'liked',
      label: 'Liked',
      icon: <Heart className="w-4 h-4 shrink-0" />,
      count: likedServices.length,
    },
    {
      id: 'account',
      label: 'Edit Profile',
      icon: <UserPen className="w-4 h-4 shrink-0" />,
    },
  ];

  const isSplitWorkspace = activeView === 'upcoming' || activeView === 'history';

  const panelVariants = {
    enter: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 1, x: 0, scale: 1 }
        : { opacity: 0, x: dir * 22, scale: 0.992 },
    center: { opacity: 1, x: 0, scale: 1 },
    exit: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 0, x: 0, scale: 1 }
        : { opacity: 0, x: dir * -18, scale: 0.992 },
  };

  return (
    <LayoutGroup id="customer-dashboard">
      <div className="min-h-screen bg-[#F7F3FC] dark:bg-[#0D0C10] text-[#191521] dark:text-white pt-20 md:pt-24 pb-28 md:pb-16 relative overflow-x-clip">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-6xl h-72 bg-gradient-to-b from-brand-interactive/[0.08] via-brand-accent/[0.04] to-transparent dark:from-brand-interactive/[0.14] dark:via-transparent blur-3xl"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-start gap-8">
          {/* Desktop Slim Icon Rail with Gliding Active Highlight & Strictly Circular Avatar Ring */}
          <aside
            aria-label="Dashboard workspace navigation"
            className="hidden lg:flex flex-col justify-between sticky top-24 h-[calc(100vh-7.5rem)] w-14 shrink-0 py-3 px-2 rounded-2xl bg-gradient-to-b from-[#2A0E44] to-[#1A082B] dark:from-[#181322] dark:to-[#121018] text-white/70 shadow-[0_14px_34px_-10px_rgba(50,16,77,0.35)] border border-white/10 dark:border-white/[0.07]"
          >
            <div className="flex flex-col items-center gap-1.5">
              <RailIconButton
                icon={<Calendar className="w-[18px] h-[18px]" />}
                label="Upcoming & past visits"
                active={activeView === 'upcoming' || activeView === 'history'}
                onClick={() => selectView('upcoming')}
              />
              <RailIconButton
                icon={<MessageSquare className="w-[18px] h-[18px]" />}
                label="Specialist messages"
                active={activeView === 'messages'}
                onClick={() => selectView('messages')}
              />
              <RailIconButton
                icon={<Bookmark className="w-[18px] h-[18px]" />}
                label="Saved services"
                active={activeView === 'favorites'}
                onClick={() => selectView('favorites')}
              />
              <RailIconButton
                icon={<Heart className="w-[18px] h-[18px]" />}
                label="Liked services"
                active={activeView === 'liked'}
                onClick={() => selectView('liked')}
              />
              <RailIconButton
                icon={<UserPen className="w-[18px] h-[18px]" />}
                label="Edit profile"
                active={activeView === 'account'}
                onClick={() => selectView('account')}
              />

              <div className="w-6 h-px bg-white/15 my-1.5" role="separator" />

              <RailIconButton
                icon={<Compass className="w-[18px] h-[18px]" />}
                label="Explore services"
                onClick={() => navigate('/services?all=true')}
              />
              <RailIconButton
                icon={<Users className="w-[18px] h-[18px]" />}
                label="Browse specialists"
                onClick={() => navigate('/agents?all=true')}
              />
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <RailIconButton
                icon={<HelpCircle className="w-[18px] h-[18px]" />}
                label="Help and FAQ"
                onClick={() => navigate('/faq')}
              />
              <RailIconButton
                icon={<LogOut className="w-[18px] h-[18px]" />}
                label="Sign out"
                onClick={() => setIsSignOutModalOpen(true)}
              />

              {/* 100% Circular Profile Picture Ring (Never squircle) */}
              <button
                type="button"
                onClick={() => navigate('/customer/profile')}
                title="Edit your profile"
                aria-label="Edit your profile"
                className="mt-1 w-9 h-9 aspect-square rounded-full p-[1.5px] bg-gradient-to-tr from-[#A78BCE] via-[#6C35A6] to-[#F43F5E] transition-transform active:scale-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
              >
                <span className="w-full h-full aspect-square rounded-full overflow-hidden bg-[#1A082B] flex items-center justify-center">
                  {currentUser?.avatar ? (
                    <img
                      src={currentUser.avatar}
                      alt={currentUser.name || 'Profile'}
                      className="w-full h-full aspect-square rounded-full object-cover"
                    />
                  ) : (
                    <span className="text-white text-xs font-bold">
                      {firstName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </span>
              </button>
            </div>
          </aside>

          {/* Main Workspace Canvas */}
          <div className="flex-1 min-w-0">
            {/* 1. Friendly Editorial Header with Strictly Circular Profile Ring */}
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                {/* Circular Customer Avatar Ring (Taps directly to Edit Profile page) */}
                <Link
                  to="/customer/profile"
                  title="Edit your profile photo and bio"
                  aria-label="Edit your profile"
                  className="shrink-0 w-12 h-12 sm:w-14 sm:h-14 aspect-square rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-[0_6px_18px_-4px_rgba(108,53,166,0.4)] transition-transform hover:scale-105 active:scale-95"
                >
                  <span className="w-full h-full aspect-square rounded-full bg-white dark:bg-[#14121C] p-[1.5px] block">
                    {currentUser?.avatar ? (
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name || 'Your profile'}
                        className="w-full h-full aspect-square rounded-full object-cover"
                      />
                    ) : (
                      <span className="w-full h-full aspect-square rounded-full bg-brand-interactive/12 text-brand-interactive dark:text-brand-accent font-bold text-base flex items-center justify-center">
                        {firstName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </span>
                </Link>

                <div className="min-w-0">
                  <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-bold tracking-tight leading-tight text-[#191521] dark:text-white">
                    {greeting},{' '}
                    <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
                      {firstName}
                    </span>
                  </h1>
                  <p className="text-sm text-[#5E586B] dark:text-[#A8A3B5] mt-1 max-w-xl leading-relaxed">
                    {spotlightBooking
                      ? spotlightBooking.status === BookingStatus.CONFIRMED
                        ? `You're all set — ${spotlightBooking.agentName} is confirmed and ready for your session.`
                        : `We've sent your request to ${spotlightBooking.agentName}. We'll let you know right away once it's confirmed.`
                      : "Everything looks good here. Whenever you're ready for a fresh look, a verified specialist can come right to you."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                  onClick={() => void fetchDashboardData(true)}
                  disabled={refreshing}
                  title="Refresh your bookings"
                  aria-label="Refresh your bookings"
                  className="w-11 h-11 rounded-xl flex items-center justify-center text-[#5E586B] dark:text-[#A8A3B5] hover:text-brand-interactive dark:hover:text-white hover:bg-brand-interactive/10 dark:hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
                >
                  <RefreshCw className={`w-[18px] h-[18px] ${refreshing ? 'animate-spin' : ''}`} />
                </motion.button>

                <Link
                  to="/customer/profile"
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#171421] border border-[#E0D4F0] dark:border-[#2C253A] hover:border-brand-interactive text-xs sm:text-sm font-semibold text-[#191521] dark:text-white inline-flex items-center gap-1.5 transition-all active:scale-95"
                >
                  <UserPen className="w-4 h-4 text-brand-interactive" />
                  <span>Edit Profile</span>
                </Link>

                <Link
                  to="/services?all=true"
                  className="min-h-[44px] px-4 sm:px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-[0_8px_22px_-4px_rgba(108,53,166,0.45)] transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2"
                >
                  <span>Book a Service</span>
                  <ArrowUpRight className="w-4 h-4" />
                </Link>
              </div>
            </header>

            {/* Unfinished Booking Continuity Strip */}
            <AnimatePresence initial={false}>
              {draftServiceId && (
                <motion.div
                  key="unfinished-draft-strip"
                  layout
                  initial={prefersReducedMotion ? false : { opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={IOS_SPRING}
                  className="overflow-hidden mb-6"
                >
                  <div className="py-3.5 px-4 rounded-xl bg-gradient-to-r from-brand-interactive/[0.12] via-brand-interactive/[0.08] to-brand-accent/[0.12] dark:from-brand-interactive/25 dark:to-[#221633] border border-brand-interactive/20 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm text-[#191521] dark:text-white">
                      <span className="font-semibold text-brand-primary dark:text-brand-accent">
                        Pick up where you left off.
                      </span>{' '}
                      <span className="text-[#5E586B] dark:text-[#C5C0D2]">
                        {activeDraft?.date
                          ? `We saved your draft for ${activeDraft.date}${
                              activeDraft.time ? ` at ${activeDraft.time}` : ''
                            }.`
                          : 'Your unfinished booking details are still saved.'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <Link
                        to={`/book/${draftServiceId}`}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-all active:scale-95"
                      >
                        <span>Continue Booking</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={handleDismissDraft}
                        className="min-h-[36px] px-2 text-xs font-semibold text-[#5E586B] dark:text-[#A8A3B5] hover:text-[#191521] dark:hover:text-white cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* 2. Open Architectural Metric Strip with Visible Mobile & Desktop Icons */}
            <section
              aria-label="Your activity summary"
              className="py-5 border-y border-[#E3D9F0] dark:border-[#231F2D] grid grid-cols-2 sm:grid-cols-4 gap-y-5 sm:gap-y-0 sm:divide-x sm:divide-[#E3D9F0] sm:dark:divide-[#231F2D]"
            >
              <button
                type="button"
                onClick={() => selectView('upcoming')}
                className="pr-4 sm:pr-6 text-left group cursor-pointer focus-visible:outline-none"
              >
                <div className="flex items-baseline gap-2.5">
                  <span className="text-2xl sm:text-[30px] font-bold tracking-tight tabular-nums text-brand-interactive dark:text-brand-accent leading-none">
                    {loading ? '-' : activeBookings.length}
                  </span>
                  {activeBookings.length > 0 && (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5 inline-flex items-center gap-1.5 group-hover:text-brand-interactive transition-colors">
                  <Calendar className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                  <span>Upcoming visits</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => selectView('history')}
                className="pl-4 sm:px-6 border-l border-[#E3D9F0] dark:border-[#231F2D] sm:border-l-0 text-left group cursor-pointer focus-visible:outline-none"
              >
                <div className="text-2xl sm:text-[30px] font-bold tracking-tight tabular-nums text-[#220D36] dark:text-white group-hover:text-brand-interactive transition-colors leading-none">
                  {loading ? '-' : completedBookings.length}
                </div>
                <div className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5 inline-flex items-center gap-1.5 group-hover:text-brand-interactive transition-colors">
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                  <span>Completed visits</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => selectView('favorites')}
                className="pr-4 sm:px-6 text-left group cursor-pointer focus-visible:outline-none"
              >
                <div className="text-2xl sm:text-[30px] font-bold tracking-tight tabular-nums text-[#220D36] dark:text-white group-hover:text-brand-interactive transition-colors leading-none">
                  {loading ? '-' : favoriteServices.length}
                </div>
                <div className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5 inline-flex items-center gap-1.5 group-hover:text-brand-interactive transition-colors">
                  <Bookmark className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                  <span>Saved for later</span>
                </div>
              </button>

              <div className="pl-4 sm:pl-6 border-l border-[#E3D9F0] dark:border-[#231F2D] sm:border-l-0">
                <div className="text-2xl sm:text-[30px] font-bold tracking-tight tabular-nums text-[#220D36] dark:text-white leading-none truncate">
                  {loading ? '-' : `₦${completedValue.toLocaleString()}`}
                </div>
                <div className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5 inline-flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                  <span>Total spent</span>
                </div>
              </div>
            </section>

            {/* 3. Morphing Segmented View Bar with Icons Visible on Both Mobile and Desktop */}
            <nav
              aria-label="Dashboard sections"
              className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-6 pb-6"
            >
              {tabs.map((tab) => {
                const isActive = activeView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => selectView(tab.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive ${
                      isActive
                        ? 'text-white'
                        : 'text-[#5E586B] dark:text-[#A09BAE] hover:text-[#191521] dark:hover:text-white hover:bg-brand-interactive/[0.06] dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="cust-dashboard-active-tab"
                        transition={IOS_SPRING}
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#6C35A6] to-[#4E217D] shadow-[0_6px_18px_-4px_rgba(108,53,166,0.48)]"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`relative z-10 inline-flex items-center ${
                        isActive ? 'text-white' : 'text-brand-interactive dark:text-brand-accent'
                      }`}
                    >
                      {tab.icon}
                    </span>
                    <span className="relative z-10">{tab.label}</span>
                    {typeof tab.count === 'number' && (
                      <span
                        className={`relative z-10 text-xs tabular-nums ${
                          isActive ? 'text-white/80' : 'text-[#8C859B] dark:text-[#736E82]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Error Banner with Retry */}
            {loadError && (
              <div
                role="alert"
                className="mb-6 py-3.5 px-4 rounded-xl bg-rose-500/10 text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4 text-sm"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{loadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchDashboardData(true)}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            )}

            {/* Instant Escrow Refund Claim Banner (visible on any tab if a declined/cancelled paid booking awaits refund) */}
            {(() => {
              const claimable = bookings.find(
                (b) =>
                  b.paymentStatus === 'refund_pending' ||
                  (b.status === BookingStatus.CANCELLED && b.paymentStatus === 'paid')
              );
              if (!claimable) return null;
              const refundAmt =
                typeof claimable.amountPaidKobo === 'number' && claimable.amountPaidKobo > 0
                  ? Math.round(claimable.amountPaidKobo / 100)
                  : claimable.price || 0;
              return (
                <div className="mb-6 p-4 rounded-2xl bg-emerald-500/[0.09] border border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm text-[#191521] dark:text-white">
                      <strong className="font-bold">
                        ₦{refundAmt.toLocaleString()} escrow refund ready
                      </strong>{' '}
                      for <span className="font-semibold">{claimable.serviceName}</span>. Send it straight to your PalmPay, OPay, or Nigerian bank account in under 60 seconds.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRefundModalBooking(claimable)}
                    className="shrink-0 min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Claim Instant Refund</span>
                  </button>
                </div>
              );
            })()}

            {/* 4. DIRECTIONALLY MORPHING WORKSPACE PANELS */}
            <AnimatePresence mode="wait" initial={false} custom={viewDirection}>
              <motion.div
                key={activeView}
                custom={viewDirection}
                variants={panelVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={IOS_PANEL_SPRING}
              >
                {isSplitWorkspace ? (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
                    {/* Main Column */}
                    <div className="lg:col-span-8 min-w-0">
                      {loading ? (
                        <div className="space-y-6 animate-pulse">
                          <div className="h-48 rounded-2xl bg-white/90 dark:bg-white/[0.05]" />
                          <div className="space-y-4 pt-2">
                            <div className="h-16 rounded-xl bg-brand-interactive/[0.05] dark:bg-white/[0.03]" />
                            <div className="h-16 rounded-xl bg-brand-interactive/[0.05] dark:bg-white/[0.03]" />
                          </div>
                        </div>
                      ) : activeView === 'upcoming' ? (
                        <div className="space-y-8">
                          {spotlightBooking ? (
                            <>
                              {/* Focal Surface: Warm Editorial Next Session Spotlight */}
                              <motion.section
                                layout
                                transition={IOS_SPRING}
                                aria-label="Next appointment"
                                className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-white via-[#FDFBFF] to-[#F2E8FC] dark:from-[#181322] dark:via-[#14131B] dark:to-[#211630] p-5 sm:p-6 shadow-[0_12px_34px_-10px_rgba(108,53,166,0.16)] dark:shadow-[0_14px_36px_-12px_rgba(0,0,0,0.65)] border border-[#E2D4F4] dark:border-[#2D2240]"
                              >
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-brand-interactive to-brand-accent"
                                />

                                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E7DCF5] dark:border-white/[0.08]">
                                  <div className="flex flex-wrap items-center gap-2.5">
                                    <StatusLine status={spotlightBooking.status} prefix="Next visit" />
                                    <PaymentStatusPill
                                      paymentStatus={spotlightBooking.paymentStatus}
                                      bookingStatus={spotlightBooking.status}
                                    />
                                  </div>
                                  <div className="text-lg sm:text-xl font-bold tabular-nums text-brand-primary dark:text-white">
                                    ₦{(spotlightBooking.price || 0).toLocaleString()}
                                  </div>
                                </div>

                                <div className="pt-4 flex flex-col sm:flex-row gap-4 sm:items-start">
                                  {spotlightBooking.serviceImage ? (
                                    <img
                                      src={getOptimizedImageUrl(spotlightBooking.serviceImage, {
                                        width: 240,
                                        quality: 78,
                                      })}
                                      alt={spotlightBooking.serviceName}
                                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover shrink-0 bg-brand-surface dark:bg-[#201D29]"
                                    />
                                  ) : (
                                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-brand-interactive/12 text-brand-interactive flex items-center justify-center font-bold text-base shrink-0">
                                      {spotlightBooking.serviceName.slice(0, 1).toUpperCase()}
                                    </div>
                                  )}

                                  <div className="flex-1 min-w-0 space-y-2">
                                    <div>
                                      <Link
                                        to={`/services/${spotlightBooking.serviceId}`}
                                        className="text-lg sm:text-xl font-bold text-[#191521] dark:text-white hover:text-brand-interactive transition-colors leading-snug block"
                                      >
                                        {spotlightBooking.serviceName}
                                      </Link>
                                      <p className="text-sm text-[#5E586B] dark:text-[#A8A3B5] mt-0.5">
                                        with{' '}
                                        <Link
                                          to={`/agent/${spotlightBooking.agentId}`}
                                          className="font-semibold text-brand-primary dark:text-white hover:text-brand-interactive transition-colors"
                                        >
                                          {spotlightBooking.agentName}
                                        </Link>
                                      </p>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-[13px] font-medium text-[#463F54] dark:text-[#C0BBD0] pt-0.5">
                                      <span className="inline-flex items-center gap-1.5">
                                        <Calendar className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                                        <span>{spotlightBooking.date || 'Date to be confirmed'}</span>
                                      </span>
                                      <span className="inline-flex items-center gap-1.5">
                                        <Clock className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                                        <span>{spotlightBooking.time || 'Flexible time'}</span>
                                      </span>
                                      {spotlightBooking.address && (
                                        <span
                                          className="inline-flex items-center gap-1.5 min-w-0"
                                          title="Booking address is locked for specialist safety"
                                        >
                                          <MapPin className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                                          <span className="truncate max-w-[240px] sm:max-w-md">
                                            {spotlightBooking.address}
                                          </span>
                                          <Lock
                                            className="w-3 h-3 text-[#8C859B] shrink-0"
                                            aria-label="Address locked for specialist safety"
                                          />
                                        </span>
                                      )}
                                    </div>

                                    {(() => {
                                      const cleanSpotlightNote = parseCustomerVisibleNotes(
                                        spotlightBooking.notes
                                      );
                                      return cleanSpotlightNote ? (
                                        <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] leading-relaxed pt-0.5 line-clamp-2">
                                          Arrival &amp; style note: {cleanSpotlightNote}
                                        </p>
                                      ) : null;
                                    })()}

                                    <p className="text-[11.5px] text-[#6E677D] dark:text-[#9690A6] leading-relaxed pt-0.5">
                                      Address is locked for specialist safety.{' '}
                                      <button
                                        type="button"
                                        onClick={() => setActiveChatBooking(spotlightBooking)}
                                        className="font-semibold text-brand-interactive dark:text-brand-accent hover:underline cursor-pointer"
                                      >
                                        Send gate code in monitored chat
                                      </button>{' '}
                                      or cancel and rebook if your location changed.
                                    </p>
                                  </div>
                                </div>

                                <div className="mt-5 pt-4 border-t border-[#E7DCF5] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                                  <div className="flex flex-wrap items-center gap-2.5">
                                    {spotlightBooking.paymentStatus !== 'paid' && (
                                      <button
                                        type="button"
                                        onClick={() => void handlePayBookingNow(spotlightBooking)}
                                        disabled={payingBookingId === spotlightBooking.id}
                                        className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-[0_6px_16px_-3px_rgba(16,185,129,0.42)] transition-all active:scale-[0.97] disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                      >
                                        {payingBookingId === spotlightBooking.id ? (
                                          <>
                                            <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                            <span>Opening Paystack...</span>
                                          </>
                                        ) : (
                                          <>
                                            <CreditCard className="w-4 h-4" />
                                            <span>Pay Now · ₦{(spotlightBooking.price || 0).toLocaleString()}</span>
                                          </>
                                        )}
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => setActiveChatBooking(spotlightBooking)}
                                      className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-[0_6px_16px_-3px_rgba(108,53,166,0.4)] transition-all active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
                                    >
                                      <MessageSquare className="w-4 h-4" />
                                      <span>Message Your Specialist</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => setBookingToReschedule(spotlightBooking)}
                                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-brand-interactive/10 hover:bg-brand-interactive/15 text-xs sm:text-sm font-semibold text-brand-primary dark:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                      <Calendar className="w-3.5 h-3.5 text-brand-interactive" />
                                      <span>Reschedule</span>
                                    </button>

                                    <Link
                                      to={`/agent/${spotlightBooking.agentId}`}
                                      className="min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-brand-primary dark:text-white hover:bg-brand-interactive/10 dark:hover:bg-white/[0.07] inline-flex items-center gap-1.5 transition-colors"
                                    >
                                      <span>View Profile</span>
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                    </Link>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => setBookingPendingCancel(spotlightBooking)}
                                    className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                  >
                                    Cancel Booking
                                  </button>
                                </div>
                              </motion.section>

                              {/* Additional Upcoming Visits */}
                              {remainingActiveBookings.length > 0 && (
                                <section aria-label="More upcoming visits">
                                  <h2 className="text-base font-bold text-[#191521] dark:text-white mb-3">
                                    Also coming up ({remainingActiveBookings.length})
                                  </h2>
                                  <div className="divide-y divide-[#E3D9F0] dark:divide-[#231F2D] border-y border-[#E3D9F0] dark:border-[#231F2D]">
                                    {remainingActiveBookings.map((booking) => (
                                      <BookingLedgerRow
                                        key={booking.id}
                                        booking={booking}
                                        isPaying={payingBookingId === booking.id}
                                        onPayNow={() => void handlePayBookingNow(booking)}
                                        onOpenChat={() => setActiveChatBooking(booking)}
                                        onRequestReschedule={() => setBookingToReschedule(booking)}
                                        onRequestCancel={() => setBookingPendingCancel(booking)}
                                      />
                                    ))}
                                  </div>
                                </section>
                              )}
                            </>
                          ) : (
                            <OpenEmptyState
                              icon={<Calendar className="w-5 h-5" />}
                              title="Nothing scheduled right now"
                              description="Whenever you're ready for hair, makeup, nails, or skincare, pick a service and a verified specialist will come right to you."
                              actionLabel="Find a Service"
                              actionTo="/services?all=true"
                            />
                          )}
                        </div>
                      ) : (
                        /* Past Visits View */
                        <div>
                          {historyBookings.length > 0 ? (
                            <>
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
                                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-brand-interactive/[0.06] dark:bg-white/[0.05] self-start">
                                  {(
                                    [
                                      { id: 'all', label: 'All visits' },
                                      { id: 'completed', label: 'Completed' },
                                      { id: 'cancelled', label: 'Cancelled' },
                                    ] as const
                                  ).map((opt) => {
                                    const selected = historyFilter === opt.id;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setHistoryFilter(opt.id)}
                                        className={`relative min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                          selected
                                            ? 'text-brand-primary dark:text-white'
                                            : 'text-[#5E586B] dark:text-[#9E9AA8] hover:text-[#191521] dark:hover:text-white'
                                        }`}
                                      >
                                        {selected && (
                                          <motion.span
                                            layoutId="cust-history-filter-active"
                                            transition={IOS_SPRING}
                                            className="absolute inset-0 rounded-lg bg-white dark:bg-[#241E30] shadow-xs"
                                            aria-hidden="true"
                                          />
                                        )}
                                        <span className="relative z-10">{opt.label}</span>
                                      </button>
                                    );
                                  })}
                                </div>

                                {historyBookings.length > 2 && (
                                  <div className="relative w-full sm:w-60">
                                    <Search className="w-3.5 h-3.5 text-[#8C859B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    <input
                                      type="text"
                                      value={historyQuery}
                                      onChange={(e) => setHistoryQuery(e.target.value)}
                                      placeholder="Search service or specialist..."
                                      aria-label="Search past visits"
                                      className="w-full min-h-[38px] pl-8 pr-8 py-1.5 rounded-xl bg-white/80 dark:bg-white/[0.05] border border-[#E3D9F0] dark:border-white/[0.08] text-xs font-medium text-[#191521] dark:text-white placeholder:text-[#8C859B] focus:outline-none focus:ring-2 focus:ring-brand-interactive"
                                    />
                                    {historyQuery && (
                                      <button
                                        type="button"
                                        onClick={() => setHistoryQuery('')}
                                        aria-label="Clear search"
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C859B] hover:text-[#191521] dark:hover:text-white cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>

                              {filteredHistory.length > 0 ? (
                                <div className="divide-y divide-[#E3D9F0] dark:divide-[#231F2D] border-y border-[#E3D9F0] dark:border-[#231F2D]">
                                  {filteredHistory.map((booking) => (
                                    <BookingLedgerRow
                                      key={booking.id}
                                      booking={booking}
                                      onClaimRefund={() => setRefundModalBooking(booking)}
                                      onOpenChat={() => setActiveChatBooking(booking)}
                                      onRequestReschedule={() => setBookingToReschedule(booking)}
                                      onRequestCancel={() => setBookingPendingCancel(booking)}
                                    />
                                  ))}
                                </div>
                              ) : (
                                <div className="py-12 border-y border-[#E3D9F0] dark:border-[#231F2D] text-sm text-[#5E586B] dark:text-[#A09BAE]">
                                  No past visits matched that search.
                                </div>
                              )}
                            </>
                          ) : (
                            <OpenEmptyState
                              icon={<Clock className="w-5 h-5" />}
                              title="No past visits yet"
                              description="Once you complete your first appointment, your history and one-tap rebooking options will live right here."
                              actionLabel="Browse Services"
                              actionTo="/services?all=true"
                            />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Right Rail */}
                    <aside className="lg:col-span-4 space-y-8 min-w-0">
                      {!currentUser?.address && (
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-brand-interactive/[0.11] to-brand-accent/[0.14] dark:from-[#221533] dark:to-[#191224] border border-brand-interactive/20 space-y-2.5">
                          <div className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-xl bg-brand-interactive text-white flex items-center justify-center shrink-0">
                              <LocateFixed className="w-4 h-4" />
                            </span>
                            <h2 className="text-sm font-bold text-[#191521] dark:text-white">
                              Save your doorstep spot once
                            </h2>
                          </div>
                          <p className="text-xs text-[#544D63] dark:text-[#B9B3C9] leading-relaxed">
                            Pin your exact location with Google Maps and add your gate or landmark note so specialists can reach you smoothly.
                          </p>
                          <button
                            type="button"
                            onClick={() => selectView('account', true)}
                            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                          >
                            <span>Pin My Location</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {featuredAgents.length > 0 && (
                        <section aria-label="Recommended specialists">
                          <div className="flex items-baseline justify-between mb-3">
                            <h2 className="text-base font-bold text-[#191521] dark:text-white">
                              Specialists near you
                            </h2>
                            <Link
                              to="/agents?all=true"
                              className="text-xs font-semibold text-brand-interactive hover:underline inline-flex items-center gap-0.5"
                            >
                              <span>See all</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                          </div>

                          <div className="divide-y divide-[#E3D9F0] dark:divide-[#231F2D] border-y border-[#E3D9F0] dark:border-[#231F2D]">
                            {featuredAgents.map((agent) => (
                              <Link
                                key={agent.id}
                                to={`/agent/${agent.id}`}
                                className="py-3.5 flex items-center justify-between gap-3 group focus-visible:outline-none"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  {/* Strictly Circular Specialist Avatar Ring */}
                                  <div className="w-10 h-10 aspect-square rounded-full p-[1.5px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shrink-0">
                                    <div className="w-full h-full aspect-square rounded-full bg-white dark:bg-[#14121C] p-[1px]">
                                      {agent.image ? (
                                        <img
                                          src={getOptimizedImageUrl(agent.image, {
                                            width: 120,
                                            quality: 75,
                                          })}
                                          alt={agent.name}
                                          className="w-full h-full aspect-square rounded-full object-cover"
                                        />
                                      ) : (
                                        <div className="w-full h-full aspect-square rounded-full bg-brand-interactive/12 text-brand-interactive flex items-center justify-center">
                                          <User className="w-4 h-4" />
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-[#191521] dark:text-white truncate group-hover:text-brand-interactive transition-colors">
                                      {agent.name}
                                    </p>
                                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                                      {[agent.specialty, agent.location]
                                        .filter(Boolean)
                                        .join(' \u00b7 ')}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 shrink-0">
                                  {agent.rating > 0 && (
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-[#463F54] dark:text-[#C0BBD0]">
                                      <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                                      <span>{agent.rating.toFixed(1)}</span>
                                    </span>
                                  )}
                                  <ArrowUpRight className="w-4 h-4 text-[#8C859B] group-hover:text-brand-interactive group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                                </div>
                              </Link>
                            ))}
                          </div>
                        </section>
                      )}

                      <section aria-label="Helpful links">
                        <h2 className="text-base font-bold text-[#191521] dark:text-white mb-3">
                          Helpful shortcuts
                        </h2>
                        <div className="divide-y divide-[#E3D9F0] dark:divide-[#231F2D] border-y border-[#E3D9F0] dark:border-[#231F2D]">
                          <QuickRowLink
                            icon={<UserPen className="w-4 h-4" />}
                            title="Edit your profile & bio"
                            subtitle={
                              currentUser?.bio
                                ? currentUser.bio
                                : 'Add your photo, bio, and visit preferences'
                            }
                            onClick={() => navigate('/customer/profile')}
                          />
                          <QuickRowLink
                            icon={<MapPin className="w-4 h-4" />}
                            title="Doorstep location & phone"
                            subtitle={
                              currentUser?.address
                                ? currentUser.address
                                : 'Pin your spot with Google for easy arrival'
                            }
                            onClick={() => selectView('account', true)}
                          />
                          <QuickRowLink
                            icon={<HelpCircle className="w-4 h-4" />}
                            title="Need a hand?"
                            subtitle="Answers on rescheduling, safety, and home visits"
                            onClick={() => navigate('/faq')}
                          />
                        </div>
                      </section>
                    </aside>
                  </div>
                ) : activeView === 'messages' ? (
                  <section aria-label="Permanent specialist conversations" className="max-w-4xl">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-[#191521] dark:text-white">
                          Your Specialist Conversations
                        </h2>
                        <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                          Pre-booking questions and booking chats stay saved permanently in one thread as platform evidence.
                        </p>
                      </div>
                    </div>

                    {chatThreads.length > 0 ? (
                      <div className="divide-y divide-[#E3D9F0] dark:divide-[#231F2D] border-y border-[#E3D9F0] dark:border-[#231F2D]">
                        {chatThreads.map((thread) => {
                          const linkedBooking = thread.lastBookingId
                            ? bookings.find((b) => b.id === thread.lastBookingId)
                            : undefined;
                          return (
                            <button
                              key={thread.id}
                              type="button"
                              onClick={() =>
                                setActiveChatTarget({
                                  threadId: thread.id,
                                  booking: linkedBooking || null,
                                  customerId: thread.customerId,
                                  customerName: thread.customerName,
                                  customerAvatar: thread.customerAvatar,
                                  agentId: thread.agentId,
                                  agentName: thread.agentName,
                                  agentAvatar: thread.agentAvatar,
                                  serviceId: thread.lastServiceId,
                                  serviceName: thread.lastServiceName,
                                })
                              }
                              className="w-full py-4 flex items-center justify-between gap-4 text-left hover:bg-brand-interactive/[0.04] dark:hover:bg-white/[0.03] px-2 -mx-2 rounded-xl transition-colors cursor-pointer"
                            >
                              <div className="flex items-center gap-3.5 min-w-0">
                                <div className="w-12 h-12 rounded-full aspect-square p-[1.5px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shrink-0">
                                  <div className="w-full h-full rounded-full aspect-square bg-white dark:bg-[#14121C] overflow-hidden flex items-center justify-center">
                                    {thread.agentAvatar ? (
                                      <img
                                        src={thread.agentAvatar}
                                        alt={thread.agentName}
                                        className="w-full h-full rounded-full aspect-square object-cover"
                                      />
                                    ) : (
                                      <User className="w-5 h-5 text-brand-interactive" />
                                    )}
                                  </div>
                                </div>

                                <div className="min-w-0">
                                  <div className="flex items-center flex-wrap gap-2">
                                    <span className="text-sm sm:text-base font-bold text-[#191521] dark:text-white truncate">
                                      {thread.agentName}
                                    </span>
                                    {thread.lastServiceName && (
                                      <span className="text-xs font-semibold text-brand-interactive truncate max-w-[180px]">
                                        · {thread.lastServiceName}
                                      </span>
                                    )}
                                    {thread.unreadCount > 0 && (
                                      <span className="px-2 py-0.5 rounded-full bg-brand-interactive text-white text-[11px] font-bold tabular-nums">
                                        {thread.unreadCount} new
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs sm:text-[13px] text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5 max-w-xl">
                                    {thread.lastMessagePreview}
                                  </p>
                                </div>
                              </div>

                              <div className="text-right shrink-0 space-y-1">
                                <span className="text-[11px] text-[#8C859B] block">
                                  {new Date(thread.lastMessageAt).toLocaleDateString('en-NG', {
                                    month: 'short',
                                    day: 'numeric',
                                  })}
                                </span>
                                <span className="text-xs font-semibold text-brand-interactive inline-flex items-center gap-1">
                                  <span>Open</span>
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <OpenEmptyState
                        icon={<MessageSquare className="w-5 h-5" />}
                        title="No conversations yet"
                        description="Have a question before booking? Open any service or specialist profile and tap Message Specialist to start a permanent thread."
                        actionLabel="Browse Specialists"
                        actionTo="/agents?all=true"
                      />
                    )}
                  </section>
                ) : activeView === 'favorites' ? (
                  <section aria-label="Saved services">
                    {loading ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {[1, 2, 3].map((i) => (
                          <div
                            key={i}
                            className="h-96 rounded-3xl bg-white/80 dark:bg-white/[0.04] animate-pulse"
                          />
                        ))}
                      </div>
                    ) : favoriteServices.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {favoriteServices.map((service, idx) => (
                          <ServiceCard key={service.id} service={service} index={idx} />
                        ))}
                      </div>
                    ) : (
                      <OpenEmptyState
                        icon={<Bookmark className="w-5 h-5" />}
                        title="Your shortlist is empty"
                        description="Tap the bookmark icon on any service you love to keep it handy here whenever you're ready to book."
                        actionLabel="Explore Services"
                        actionTo="/services?all=true"
                      />
                    )}
                  </section>
                ) : activeView === 'liked' ? (
                  <section aria-label="Liked services">
                    {loading ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {[1, 2, 3].map((i) => (
                          <div
                            key={i}
                            className="h-96 rounded-3xl bg-white/80 dark:bg-white/[0.04] animate-pulse"
                          />
                        ))}
                      </div>
                    ) : likedServices.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {likedServices.map((service, idx) => (
                          <ServiceCard key={service.id} service={service} index={idx} />
                        ))}
                      </div>
                    ) : (
                      <OpenEmptyState
                        icon={<Heart className="w-5 h-5" />}
                        title="No liked styles yet"
                        description="Tap the heart on any look that catches your eye and we'll keep it right here so you never lose track of it."
                        actionLabel="Browse Services"
                        actionTo="/services?all=true"
                      />
                    )}
                  </section>
                ) : (
                  /* EDIT PROFILE TAB (Shared CustomerProfileEditor with circular ring, bio, and Google location) */
                  <CustomerProfileEditor
                    defaultOpenLocationFinder={autoOpenLocator}
                    onRequestSignOut={() => setIsSignOutModalOpen(true)}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Custom Dangerous-Action Modal: Cancel Booking (with 4-hour late notice) */}
        <ConfirmActionModal
          isOpen={Boolean(bookingPendingCancel)}
          question="Are you sure you want to cancel this booking?"
          description={
            bookingPendingCancel
              ? isWithinFourHours(bookingPendingCancel.date, bookingPendingCancel.time)
                ? `This appointment starts in less than 4 hours. Cancelling now will immediately alert ${bookingPendingCancel.agentName} by email and chat.`
                : `This will cancel your "${bookingPendingCancel.serviceName}" appointment and notify ${bookingPendingCancel.agentName} right away.`
              : undefined
          }
          cancelLabel="Go Back"
          confirmLabel="Yes, Cancel"
          tone="danger"
          isLoading={cancellingBooking}
          onClose={() => setBookingPendingCancel(null)}
          onConfirm={() => void handleConfirmCancelBooking()}
        />

        {/* Reschedule Date & Time Modal (Address remains strictly locked) */}
        <RescheduleBookingModal
          booking={bookingToReschedule}
          customerId={user?.id || currentUser?.id || ''}
          customerName={currentUser?.name || 'Customer'}
          onClose={() => setBookingToReschedule(null)}
          onRescheduled={handleBookingRescheduled}
        />

        {/* Custom Dangerous-Action Modal: Sign Out */}
        <ConfirmActionModal
          isOpen={isSignOutModalOpen}
          question="Are you sure you want to sign out?"
          description="You can sign right back in anytime to view your appointments and saved styles."
          cancelLabel="Go Back"
          confirmLabel="Yes, Sign Out"
          tone="danger"
          isLoading={signingOut}
          onClose={() => setIsSignOutModalOpen(false)}
          onConfirm={() => void handleConfirmLogout()}
        />

        {/* Instant NIBSS Bank Refund Modal (PalmPay / OPay / Any Nigerian Bank) */}
        <ClaimRefundModal
          booking={refundModalBooking}
          defaultAccountName={currentUser?.name || ''}
          onClose={() => setRefundModalBooking(null)}
          onRefundCompleted={(bookingId, refundRef) => {
            setBookings((prev) =>
              prev.map((b) =>
                b.id === bookingId
                  ? { ...b, paymentStatus: 'refunded', refundReference: refundRef }
                  : b
              )
            );
            showSnackbar(
              `Refund sent! Reference: ${refundRef}. Check your bank or wallet balance.`,
              'success'
            );
          }}
        />

        {/* In-App Monitored Chat Drawer (Supports both Booking cards and Unified Thread targets) */}
        <BookingChatDrawer
          booking={activeChatBooking}
          target={activeChatTarget}
          isOpen={Boolean(activeChatBooking || activeChatTarget)}
          onClose={() => {
            setActiveChatBooking(null);
            setActiveChatTarget(null);
          }}
          currentUserId={user?.id || currentUser?.id || ''}
          currentUserName={currentUser?.name || 'Customer'}
          currentUserRole="CUSTOMER"
        />
      </div>
    </LayoutGroup>
  );
};

/* -------------------------------------------------------------------------- */
/* Reusable Subcomponents                                                     */
/* -------------------------------------------------------------------------- */

const RailIconButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
}> = ({ icon, label, active = false, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent ${
      active ? 'text-white' : 'text-white/60 hover:text-white hover:bg-white/[0.08]'
    }`}
  >
    {active && (
      <motion.span
        layoutId="cust-dash-rail-active"
        transition={IOS_SPRING}
        className="absolute inset-0 rounded-xl bg-brand-interactive shadow-[0_4px_12px_rgba(108,53,166,0.5)]"
        aria-hidden="true"
      />
    )}
    <span className="relative z-10">{icon}</span>
  </button>
);

const StatusLine: React.FC<{ status: BookingStatus; prefix?: string }> = ({
  status,
  prefix,
}) => {
  const meta = getStatusPresentation(status);
  return (
    <span className="inline-flex items-center gap-2 text-xs font-semibold">
      <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden="true" />
      <span className={meta.textClass}>
        {prefix ? `${prefix} \u00b7 ${meta.label}` : meta.label}
      </span>
    </span>
  );
};

const PaymentStatusPill: React.FC<{
  paymentStatus?: BookingPaymentStatus;
  bookingStatus: BookingStatus;
}> = ({ paymentStatus, bookingStatus }) => {
  if (
    paymentStatus === 'refund_pending' ||
    (bookingStatus === BookingStatus.CANCELLED && paymentStatus === 'paid')
  ) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
        <span>Refund Ready · Claim to Bank</span>
      </span>
    );
  }
  if (paymentStatus === 'refunded') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-brand-interactive/10 text-brand-interactive text-[11px] font-semibold">
        <span>Refunded to Your Account</span>
      </span>
    );
  }
  if (paymentStatus === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold">
        <ShieldCheck className="w-3 h-3 shrink-0" />
        <span>Paid in Escrow</span>
      </span>
    );
  }
  if (bookingStatus === BookingStatus.CANCELLED) {
    return null;
  }
  if (bookingStatus === BookingStatus.CONFIRMED) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
        <span>Confirmed · Ready for Payment</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-black/[0.05] dark:bg-white/[0.08] text-[#5E586B] dark:text-[#B0ABC0] text-[11px] font-semibold">
      <span>Pay Now or After Confirmation</span>
    </span>
  );
};

const BookingLedgerRow: React.FC<{
  booking: Booking;
  isPaying?: boolean;
  onPayNow?: () => void;
  onClaimRefund?: () => void;
  onOpenChat: () => void;
  onRequestReschedule: () => void;
  onRequestCancel: () => void;
}> = ({
  booking,
  isPaying = false,
  onPayNow,
  onClaimRefund,
  onOpenChat,
  onRequestReschedule,
  onRequestCancel,
}) => {
  const isActive =
    booking.status === BookingStatus.PENDING ||
    booking.status === BookingStatus.CONFIRMED;
  const canClaimRefund =
    booking.paymentStatus === 'refund_pending' ||
    (booking.status === BookingStatus.CANCELLED && booking.paymentStatus === 'paid');

  return (
    <div className="py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3.5 min-w-0">
        {booking.serviceImage ? (
          <img
            src={getOptimizedImageUrl(booking.serviceImage, { width: 160, quality: 75 })}
            alt={booking.serviceName}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover shrink-0 bg-brand-surface dark:bg-[#201D29]"
          />
        ) : (
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-brand-interactive/12 text-brand-interactive font-bold text-sm flex items-center justify-center shrink-0">
            {booking.serviceName.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Link
              to={`/services/${booking.serviceId}`}
              className="text-[15px] sm:text-base font-bold text-[#191521] dark:text-white hover:text-brand-interactive transition-colors truncate"
            >
              {booking.serviceName}
            </Link>
            <StatusLine status={booking.status} />
            <PaymentStatusPill
              paymentStatus={booking.paymentStatus}
              bookingStatus={booking.status}
            />
          </div>

          <p className="text-xs sm:text-[13px] text-[#5E586B] dark:text-[#A09BAE] truncate">
            with{' '}
            <Link
              to={`/agent/${booking.agentId}`}
              className="font-semibold text-[#191521] dark:text-white hover:text-brand-interactive transition-colors"
            >
              {booking.agentName}
            </Link>
            {' \u00b7 '}
            <span>{booking.date || 'Date to be confirmed'}</span>
            {booking.time ? ` \u00b7 ${booking.time}` : ''}
          </p>

          {booking.address && (
            <p className="text-xs text-[#6E677D] dark:text-[#8E899E] inline-flex items-center gap-1.5 max-w-md">
              <span className="truncate">{booking.address}</span>
              {isActive && (
                <Lock
                  className="w-3 h-3 text-[#8C859B] shrink-0"
                  aria-label="Address locked for specialist safety"
                />
              )}
            </p>
          )}
          {(() => {
            const cleanRowNote = parseCustomerVisibleNotes(booking.notes);
            return cleanRowNote ? (
              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate max-w-md">
                Note: {cleanRowNote}
              </p>
            ) : null;
          })()}
        </div>
      </div>

      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2.5 shrink-0 pl-[62px] sm:pl-0">
        <div className="text-[15px] font-bold tabular-nums text-brand-primary dark:text-white">
          ₦{(booking.price || 0).toLocaleString()}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isActive && (
            <>
              {booking.paymentStatus !== 'paid' && onPayNow && (
                <button
                  type="button"
                  onClick={onPayNow}
                  disabled={isPaying}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>{isPaying ? 'Opening...' : 'Pay Now'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenChat}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-brand-interactive/10 text-brand-interactive hover:bg-brand-interactive hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Message</span>
              </button>
              <button
                type="button"
                onClick={onRequestReschedule}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-black/[0.05] dark:bg-white/[0.07] hover:bg-brand-interactive hover:text-white text-xs font-semibold text-[#191521] dark:text-white transition-colors cursor-pointer"
              >
                Reschedule
              </button>
              <button
                type="button"
                onClick={onRequestCancel}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </>
          )}

          {!isActive && (
            <>
              {canClaimRefund && onClaimRefund && (
                <button
                  type="button"
                  onClick={onClaimRefund}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Claim Instant Refund</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenChat}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-black/[0.05] dark:bg-white/[0.07] hover:bg-brand-interactive hover:text-white text-xs font-semibold text-[#191521] dark:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Chat Record</span>
              </button>
            </>
          )}

          {booking.status === BookingStatus.COMPLETED && (
            <>
              <Link
                to={`/services/${booking.serviceId}`}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-brand-interactive/12 text-brand-interactive hover:bg-brand-interactive hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Star className="w-3.5 h-3.5" />
                <span>Leave a Review</span>
              </Link>
              <Link
                to={`/book/${booking.serviceId}`}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-black/[0.05] dark:bg-white/[0.07] hover:bg-brand-interactive hover:text-white text-xs font-semibold text-[#191521] dark:text-white inline-flex items-center transition-colors"
              >
                Book Again
              </Link>
            </>
          )}

          {booking.status === BookingStatus.CANCELLED && (
            <Link
              to={`/book/${booking.serviceId}`}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-brand-interactive/10 text-brand-interactive hover:bg-brand-interactive hover:text-white text-xs font-semibold inline-flex items-center transition-colors"
            >
              Book Again
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};

const QuickRowLink: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
}> = ({ icon, title, subtitle, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full py-3.5 flex items-center justify-between gap-3 text-left group cursor-pointer focus-visible:outline-none"
  >
    <div className="flex items-center gap-3 min-w-0">
      <span className="w-9 h-9 rounded-xl bg-brand-interactive/10 dark:bg-brand-interactive/20 text-brand-interactive dark:text-brand-accent flex items-center justify-center shrink-0 group-hover:bg-brand-interactive group-hover:text-white transition-colors">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#191521] dark:text-white truncate group-hover:text-brand-interactive transition-colors">
          {title}
        </p>
        <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
          {subtitle}
        </p>
      </div>
    </div>
    <ArrowUpRight className="w-4 h-4 text-[#8C859B] shrink-0 group-hover:text-brand-interactive group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
  </button>
);

const OpenEmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel: string;
  actionTo: string;
}> = ({ icon, title, description, actionLabel, actionTo }) => (
  <div className="py-14 border-y border-[#E3D9F0] dark:border-[#231F2D] flex flex-col items-start sm:items-center sm:text-center">
    <div className="w-11 h-11 rounded-xl bg-brand-interactive/12 text-brand-interactive flex items-center justify-center mb-4">
      {icon}
    </div>
    <h3 className="text-base sm:text-lg font-bold text-[#191521] dark:text-white">
      {title}
    </h3>
    <p className="text-sm text-[#5E586B] dark:text-[#A8A3B5] max-w-md mt-1 mb-5 leading-relaxed">
      {description}
    </p>
    <Link
      to={actionTo}
      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-[0_8px_20px_-4px_rgba(108,53,166,0.42)] transition-all active:scale-[0.97]"
    >
      <span>{actionLabel}</span>
      <ArrowUpRight className="w-4 h-4" />
    </Link>
  </div>
);

export default CustomerDashboard;
