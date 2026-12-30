import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
  ChevronRight,
  UserCheck,
  Receipt,
  RotateCcw,
  Headphones,
  KeyRound,
  Copy,
  Check,
  ShieldAlert,
  BadgeCheck,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import {
  BookingStatus,
  BookingPaymentStatus,
  Booking,
  Agent,
  Service,
  UserRole,
  VerificationStatus,
  ChatThreadSummary,
  ChatContextTarget,
  PaymentTransactionRecord,
  BookingCompletionCodeRecord,
} from '../types';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import {
  getBookingsForUser,
  updateBookingStatus,
  getAgents,
  getFavoriteServices,
  getLikedServices,
  getMyFollowingIds,
  setFollow,
  getCached,
  parseBookingChat,
  sendBookingMessage,
  getChatThreadsForUser,
  getCustomerReviewedServiceIds,
  getCustomerPaymentTransactions,
  updateAgentProfile,
  migrateGuestFavoritesAndLikes,
} from '../services/supabaseService';
import {
  Coordinates,
  resolveAreaCoordinates,
  getDistanceKmToLocation,
  formatDistanceAndEta,
} from '../services/locationDistance';
import {
  launchBookingPaystackCheckout,
  verifyBookingPaystack,
  getPendingPaystackRefs,
  clearPendingPaystackRef,
  unlockBookingRefundOnDecline,
  getCustomerActiveCompletionCodes,
} from '../services/paymentService';
import { notifySpecialistBookingCancelled } from '../services/emailService';
import { humanizeError } from '../services/errorFormatter';
import { isWithinLaunchCities, OUTSIDE_LAUNCH_AREA_MESSAGE } from '../services/launchLocations';
import {
  formatHumanDate,
  formatHumanTime,
  formatHumanDateTime,
  formatChatListTimestamp,
  formatAppointmentCountdown,
  parseLagosBookingTimestampMs,
  isUnpaidBookingExpired,
  isPaidBookingOverdue,
  sanitizeBookingNotesForDisplay,
} from '../services/dateFormatter';
import BookingChatDrawer from '../components/BookingChatDrawer';
import SupportDeskDrawer from '../components/SupportDeskDrawer';
import SafetySosDrawer from '../components/SafetySosDrawer';
import ServiceCard from '../components/ServiceCard';
import ConfirmActionModal from '../components/ConfirmActionModal';
import CustomerProfileEditor from '../components/customer/CustomerProfileEditor';
import RescheduleBookingModal, {
  isWithinFourHours,
} from '../components/customer/RescheduleBookingModal';
import ClaimRefundModal from '../components/customer/ClaimRefundModal';
import BookingDetailSheet, {
  getAppointmentCountdown,
} from '../components/customer/BookingDetailSheet';
import RateVisitSheet from '../components/customer/RateVisitSheet';
import CustomerWalletView from '../components/customer/CustomerWalletView';
import { getOptimizedImageUrl } from '../services/imageOptimizer';
import {
  getActiveBookingServiceId,
  clearActiveBookingServiceId,
  getBookingDraft,
  clearBookingDraft,
  prepareAuthRedirect,
} from '../services/navigationState';

type PrimarySection = 'visits' | 'messages' | 'saved' | 'wallet' | 'account';
type VisitsSubTab = 'upcoming' | 'history';
type SavedSubTab = 'favorites' | 'liked' | 'following';
type HistoryFilter = 'all' | 'completed' | 'cancelled';

const SECTION_ORDER: readonly PrimarySection[] = [
  'visits',
  'messages',
  'saved',
  'wallet',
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
  damping: 33,
  mass: 0.82,
};

const triggerHaptic = (ms = 8) => {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore browser haptic blocks
    }
  }
};

function getFriendlyGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function parseCustomerVisibleNotes(rawNotes?: string): string {
  if (!rawNotes) return '';
  const { userNotes } = parseBookingChat(rawNotes);
  return sanitizeBookingNotesForDisplay(userNotes.split('|'));
}

function getStatusPresentation(status: BookingStatus): {
  label: string;
  dotClass: string;
  textClass: string;
} {
  switch (status) {
    case BookingStatus.CONFIRMED:
      return {
        label: 'Confirmed',
        dotClass: 'bg-emerald-500',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case BookingStatus.PENDING:
      return {
        label: 'Awaiting confirmation',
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

/** Resolves both new 5-section tabs and legacy deep links (?tab=history, ?tab=favorites, ?tab=liked). */
function resolveInitialRouteState(tabParam: string | null): {
  section: PrimarySection;
  visitsSub: VisitsSubTab;
  savedSub: SavedSubTab;
} {
  switch (tabParam) {
    case 'history':
      return { section: 'visits', visitsSub: 'history', savedSub: 'favorites' };
    case 'messages':
      return { section: 'messages', visitsSub: 'upcoming', savedSub: 'favorites' };
    case 'favorites':
    case 'saved':
      return { section: 'saved', visitsSub: 'upcoming', savedSub: 'favorites' };
    case 'liked':
      return { section: 'saved', visitsSub: 'upcoming', savedSub: 'liked' };
    case 'following':
      return { section: 'saved', visitsSub: 'upcoming', savedSub: 'following' };
    case 'wallet':
    case 'receipts':
      return { section: 'wallet', visitsSub: 'upcoming', savedSub: 'favorites' };
    case 'account':
    case 'profile':
      return { section: 'account', visitsSub: 'upcoming', savedSub: 'favorites' };
    case 'upcoming':
    case 'visits':
    default:
      return { section: 'visits', visitsSub: 'upcoming', savedSub: 'favorites' };
  }
}

const CustomerDashboard: React.FC = () => {
  const { user, profile, role, currentUser, signOut, refreshProfile, loading: authLoading } = useAuth();
  const { showSnackbar, dismissSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const initialRoute = useMemo(
    () => resolveInitialRouteState(searchParams.get('tab')),
    []
  );
  const [activeSection, setActiveSection] = useState<PrimarySection>(initialRoute.section);
  const [visitsSubTab, setVisitsSubTab] = useState<VisitsSubTab>(initialRoute.visitsSub);
  const [savedSubTab, setSavedSubTab] = useState<SavedSubTab>(initialRoute.savedSub);
  const [sectionDirection, setSectionDirection] = useState<number>(1);
  const [autoOpenLocator, setAutoOpenLocator] = useState<boolean>(false);

  // Real Supabase data state
  const cachedAgents = useMemo(() => getCached<Agent[]>('agents:all'), []);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [allAgents, setAllAgents] = useState<Agent[]>(() => cachedAgents || []);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [favoriteServices, setFavoriteServices] = useState<Service[]>([]);
  const [likedServices, setLikedServices] = useState<Service[]>([]);
  const [chatThreads, setChatThreads] = useState<ChatThreadSummary[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransactionRecord[]>([]);
  const [completionCodesByBooking, setCompletionCodesByBooking] = useState<
    Record<string, BookingCompletionCodeRecord>
  >({});
  const [copiedPinBookingId, setCopiedPinBookingId] = useState<string | null>(null);
  const [reviewedServiceIds, setReviewedServiceIds] = useState<string[]>([]);
  const [unfollowingId, setUnfollowingId] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Interactive sheets & modals
  const [inspectedBooking, setInspectedBooking] = useState<{
    booking: Booking;
    layoutId?: string;
  } | null>(null);
  const [bookingToRate, setBookingToRate] = useState<Booking | null>(null);
  const [bookingPendingCancel, setBookingPendingCancel] = useState<Booking | null>(null);
  const [cancellingBooking, setCancellingBooking] = useState<boolean>(false);
  const [bookingToReschedule, setBookingToReschedule] = useState<Booking | null>(null);
  const [safetySosBooking, setSafetySosBooking] = useState<Booking | null>(null);
  const [isSignOutModalOpen, setIsSignOutModalOpen] = useState<boolean>(false);
  const [signingOut, setSigningOut] = useState<boolean>(false);
  const [activeChatBooking, setActiveChatBooking] = useState<Booking | null>(null);
  const [activeChatTarget, setActiveChatTarget] = useState<ChatContextTarget | null>(null);
  const [payingBookingId, setPayingBookingId] = useState<string | null>(null);
  const [refundModalBooking, setRefundModalBooking] = useState<Booking | null>(null);
  const [isSupportOpen, setIsSupportOpen] = useState<boolean>(false);
  const [pinningLocation, setPinningLocation] = useState<boolean>(false);
  const [savedPinLabel, setSavedPinLabel] = useState<string>('');
  const [livePinCoords, setLivePinCoords] = useState<Coordinates | null>(null);

  // Search & filters
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [historyQuery, setHistoryQuery] = useState<string>('');
  const [chatQuery, setChatQuery] = useState<string>('');

  // Unfinished booking continuity
  const [draftServiceId, setDraftServiceId] = useState<string | null>(() =>
    getActiveBookingServiceId()
  );

  // Periodic minute tick so live countdowns stay accurate while open
  const [, setClockTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setClockTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  const navigateSection = useCallback(
    (
      next: PrimarySection,
      opts?: { visitsSub?: VisitsSubTab; savedSub?: SavedSubTab; openLocator?: boolean }
    ) => {
      triggerHaptic(8);
      setAutoOpenLocator(Boolean(opts?.openLocator));
      if (opts?.visitsSub) setVisitsSubTab(opts.visitsSub);
      if (opts?.savedSub) setSavedSubTab(opts.savedSub);

      if (next !== activeSection) {
        const prevIdx = SECTION_ORDER.indexOf(activeSection);
        const nextIdx = SECTION_ORDER.indexOf(next);
        setSectionDirection(nextIdx >= prevIdx ? 1 : -1);
        setActiveSection(next);
      }

      const nextParams = new URLSearchParams(searchParams);
      if (next === 'visits' && (opts?.visitsSub || visitsSubTab) === 'upcoming') {
        nextParams.delete('tab');
      } else if (next === 'visits' && opts?.visitsSub === 'history') {
        nextParams.set('tab', 'history');
      } else if (next === 'saved' && opts?.savedSub) {
        nextParams.set('tab', opts.savedSub);
      } else {
        nextParams.set('tab', next);
      }
      setSearchParams(nextParams, { replace: true });
    },
    [activeSection, visitsSubTab, searchParams, setSearchParams]
  );

  const fetchDashboardData = useCallback(
    async (isManualRefresh = false) => {
      if (!user) return;
      if (isManualRefresh) {
        triggerHaptic(10);
        setRefreshing(true);
      } else if (bookings.length === 0) {
        setLoading(true);
      }
      dismissSnackbar('customer-dashboard-load');

      try {
        // Carry over any looks the user favorited or liked before signing in
        await migrateGuestFavoritesAndLikes(user.id);

        const [
          bookingsRes,
          agentsRes,
          favsRes,
          likesRes,
          threadsRes,
          followingRes,
          reviewedRes,
          txRes,
          codesMap,
        ] = await Promise.all([
          getBookingsForUser(user.id, 'customer', isManualRefresh),
          getAgents(),
          getFavoriteServices(user.id),
          getLikedServices(user.id),
          getChatThreadsForUser(user.id, 'customer'),
          getMyFollowingIds(user.id, isManualRefresh),
          getCustomerReviewedServiceIds(user.id),
          getCustomerPaymentTransactions(user.id),
          getCustomerActiveCompletionCodes(user.id),
        ]);

        if (bookingsRes?.error) {
          showSnackbar(
            humanizeError(
              bookingsRes.error,
              'We could not refresh your visits right now. Tap refresh to try again.'
            ),
            'error',
            { key: 'customer-dashboard-load' }
          );
        } else if (Array.isArray(bookingsRes?.data)) {
          setBookings(bookingsRes.data);
          dismissSnackbar('customer-dashboard-load');
        }

        if (Array.isArray(agentsRes?.data)) setAllAgents(agentsRes.data);
        setFavoriteServices(favsRes || []);
        setLikedServices(likesRes || []);
        if (Array.isArray(threadsRes?.data)) setChatThreads(threadsRes.data);
        setFollowingIds(followingRes || []);
        setReviewedServiceIds(reviewedRes || []);
        setTransactions(txRes || []);
        setCompletionCodesByBooking(codesMap || {});

        if (isManualRefresh && !bookingsRes?.error) {
          showSnackbar('Everything is up to date.', 'info');
        }
      } catch (err) {
        showSnackbar(
          humanizeError(
            err,
            'Your internet connection looks weak right now. Check your connection and try again.'
          ),
          'error',
          { key: 'customer-dashboard-load' }
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, bookings.length, showSnackbar, dismissSnackbar]
  );

  // Directly pin the user's current doorstep location & save to Supabase without leaving this screen
  const handlePinLocationInPlace = async () => {
    if (!user || pinningLocation) return;
    triggerHaptic(10);

    if (!navigator.geolocation) {
      showSnackbar(
        'Location is not available on this device. You can add your address anytime in Edit Profile.',
        'error',
        { key: 'customer-pin-location' }
      );
      return;
    }

    setPinningLocation(true);
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0,
        });
      });

      const lat = Number(position.coords.latitude.toFixed(6));
      const lng = Number(position.coords.longitude.toFixed(6));

      // Strictly allow doorstep pinning inside Lagos and Ibadan only
      if (!isWithinLaunchCities(lat, lng)) {
        showSnackbar(OUTSIDE_LAUNCH_AREA_MESSAGE, 'error', { key: 'customer-pin-location' });
        return;
      }

      let resolvedAddress = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 5500);
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
          { signal: controller.signal }
        );
        window.clearTimeout(timer);

        if (res.ok) {
          const data = (await res.json()) as {
            display_name?: string;
            address?: Record<string, string | undefined>;
          };
          const addr = data.address || {};
          const parts = [
            addr.house_number && addr.road
              ? `${addr.house_number} ${addr.road}`
              : addr.road || addr.pedestrian,
            addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district,
            addr.city || addr.town || addr.state,
          ].filter(Boolean);

          if (parts.length > 0) {
            resolvedAddress = parts.join(', ');
          } else if (data.display_name) {
            resolvedAddress = data.display_name
              .replace(/,\s*Nigeria$/i, '')
              .split(',')
              .slice(0, 4)
              .map((s) => s.trim())
              .filter(Boolean)
              .join(', ');
          }
        }
      } catch {
        // Keep coordinate pin if reverse lookup is slow or offline
      }

      const saveRes = await updateAgentProfile(user.id, { location: resolvedAddress });
      if (!saveRes.success) {
        showSnackbar('Could not save your location right now. Please try again.', 'error', {
          key: 'customer-pin-location',
        });
        return;
      }

      setSavedPinLabel(resolvedAddress);
      setLivePinCoords({ lat, lng });
      await refreshProfile();
      showSnackbar('Your doorstep location is saved.', 'success');
    } catch {
      showSnackbar(
        'Please allow location access on your phone or browser so we can save your doorstep spot.',
        'error',
        { key: 'customer-pin-location' }
      );
    } finally {
      setPinningLocation(false);
    }
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate(prepareAuthRedirect(`${location.pathname}${location.search}${location.hash}`), {
        replace: true,
      });
      return;
    }

    // Strict role guard: agents and admins must never land on the customer dashboard
    const resolvedUserType = String(profile?.user_type || '').toLowerCase();
    if (!authLoading && user && (resolvedUserType === 'agent' || role === UserRole.AGENT)) {
      navigate('/agent/dashboard', { replace: true });
      return;
    }
    if (!authLoading && user && (resolvedUserType === 'admin' || role === UserRole.ADMIN)) {
      navigate('/admin/dashboard', { replace: true });
      return;
    }

    if (user) {
      void fetchDashboardData(false);
    }

    const onFavsUpdated = () => {
      if (user) void getFavoriteServices(user.id).then(setFavoriteServices);
    };
    const onLikesUpdated = () => {
      if (user) void getLikedServices(user.id).then(setLikedServices);
    };
    const onChatUpdated = () => {
      if (user) {
        void getChatThreadsForUser(user.id, 'customer').then((r) => {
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
  }, [authLoading, user, profile?.user_type, role, navigate]);

  // Auto-reconcile any unpaid active bookings that have a Paystack reference (covers back-button, closed tabs, or delayed bank transfers)
  const reconcilingRefsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user) return;

    const reconcilePendingPayments = async () => {
      const pendingFromStorage = getPendingPaystackRefs();
      const candidates: Array<{ bookingId: string; reference: string }> = [];
      const seenRefs = new Set<string>();

      for (const b of bookings) {
        const isActiveUnpaid =
          (b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED) &&
          b.paymentStatus !== 'paid' &&
          b.paymentStatus !== 'refunded' &&
          b.paymentStatus !== 'refund_pending';
        if (!isActiveUnpaid) continue;

        const stored = pendingFromStorage.find((item) => item.bookingId === b.id);
        const ref = (b.paymentReference || stored?.reference || '').trim();
        if (ref && !seenRefs.has(ref) && !reconcilingRefsRef.current.has(ref)) {
          seenRefs.add(ref);
          candidates.push({ bookingId: b.id, reference: ref });
        }
      }

      if (candidates.length === 0) return;

      let confirmedAny = false;
      for (const item of candidates) {
        reconcilingRefsRef.current.add(item.reference);
        try {
          const res = await verifyBookingPaystack({
            reference: item.reference,
            bookingId: item.bookingId,
          });
          if (res.success) {
            confirmedAny = true;
            setBookings((prev) =>
              prev.map((b) =>
                b.id === item.bookingId
                  ? {
                      ...b,
                      paymentStatus: 'paid',
                      paymentReference: res.reference || item.reference,
                      amountPaidKobo: res.amountKobo ?? b.amountPaidKobo,
                      paidAt: res.paidAt || new Date().toISOString(),
                    }
                  : b
              )
            );
          } else if (res.status && ['abandoned', 'failed'].includes(res.status.toLowerCase())) {
            clearPendingPaystackRef(item.reference, item.bookingId);
          }
        } finally {
          reconcilingRefsRef.current.delete(item.reference);
        }
      }

      if (confirmedAny) {
        showSnackbar('Payment confirmed in escrow! Your beauty agent has been emailed to confirm your slot.', 'success');
        void fetchDashboardData(true);
      }
    };

    void reconcilePendingPayments();

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void reconcilePendingPayments();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [user, bookings.length]);

  // Verify Paystack redirect callback (?reference=... or ?trxref=...) cleanly on return
  useEffect(() => {
    const refParam = searchParams.get('reference') || searchParams.get('trxref');
    const winParams = new URLSearchParams(window.location.search);
    const rootRef = winParams.get('reference') || winParams.get('trxref');
    const finalRef = (refParam || rootRef || '').trim();
    const bidParam = searchParams.get('bookingId') || winParams.get('bookingId') || undefined;

    if (!finalRef || !user) return;

    void verifyBookingPaystack({ reference: finalRef, bookingId: bidParam }).then((res) => {
      if (res.success) {
        showSnackbar('Payment confirmed in escrow! Your beauty agent has been emailed to confirm your slot.', 'success');
        void fetchDashboardData(true);
        const cleaned = new URLSearchParams(searchParams);
        cleaned.delete('reference');
        cleaned.delete('trxref');
        cleaned.delete('bookingId');
        setSearchParams(cleaned, { replace: true });
      }
    });
  }, [searchParams, user]);

  // Auto-poll active 4-digit completion codes while customer has a confirmed paid appointment
  useEffect(() => {
    if (!user) return;
    const hasConfirmedPaid = bookings.some(
      (b) => b.status === BookingStatus.CONFIRMED && b.paymentStatus === 'paid'
    );
    if (!hasConfirmedPaid) return;

    const refreshCodes = () => {
      void getCustomerActiveCompletionCodes(user.id).then(setCompletionCodesByBooking);
    };
    const intervalId = window.setInterval(refreshCodes, 20_000);
    window.addEventListener('focus', refreshCodes);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshCodes);
    };
  }, [user, bookings]);

  const handleCopyCompletionCode = async (bookingId: string, code: string) => {
    triggerHaptic(8);
    try {
      await navigator.clipboard.writeText(code);
      setCopiedPinBookingId(bookingId);
      showSnackbar('4-digit code copied. Only share it after your service is finished.', 'info');
      window.setTimeout(() => setCopiedPinBookingId(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  // Sync active tab when navigating via external deep links (e.g. Navbar dropdown ?tab=... or plain /dashboard)
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const resolved = resolveInitialRouteState(tabParam);
    setActiveSection((prev) => {
      if (prev !== resolved.section) {
        const prevIdx = SECTION_ORDER.indexOf(prev);
        const nextIdx = SECTION_ORDER.indexOf(resolved.section);
        setSectionDirection(nextIdx >= prevIdx ? 1 : -1);
      }
      return resolved.section;
    });
    if (!tabParam || tabParam === 'history' || tabParam === 'upcoming') {
      setVisitsSubTab(resolved.visitsSub);
    }
    if (tabParam === 'favorites' || tabParam === 'saved' || tabParam === 'liked' || tabParam === 'following') {
      setSavedSubTab(resolved.savedSub);
    }
  }, [searchParams]);

  // Keep inspectedBooking synced when bookings update (e.g. after paying or rescheduling)
  useEffect(() => {
    if (!inspectedBooking) return;
    const latest = bookings.find((b) => b.id === inspectedBooking.booking.id);
    if (latest && latest !== inspectedBooking.booking) {
      setInspectedBooking((prev) => (prev ? { ...prev, booking: latest } : null));
    }
  }, [bookings, inspectedBooking]);

  const handlePayBookingNow = async (booking: Booking) => {
    if (payingBookingId) return;
    triggerHaptic(12);
    setPayingBookingId(booking.id);
    const callbackUrl = `${window.location.origin}/dashboard?bookingId=${booking.id}`;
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
      showSnackbar('Payment confirmed! Your money is safely protected until completion.', 'success');
      setPayingBookingId(null);
      void fetchDashboardData(false);
      return;
    }

    if (res.outcome === 'redirecting') return;

    setPayingBookingId(null);
    if (res.outcome === 'error') {
      showSnackbar(res.message, 'error');
    }
  };

  const handleConfirmCancelBooking = async () => {
    if (!bookingPendingCancel) return;
    const target = bookingPendingCancel;
    setCancellingBooking(true);
    const ok = await updateBookingStatus(target.id, BookingStatus.CANCELLED);
    setCancellingBooking(false);
    setBookingPendingCancel(null);

    if (ok) {
      triggerHaptic(14);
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
        eligibleForFreeRefund
          ? `Booking cancelled. Your refund for "${target.serviceName}" is ready to send to your bank.`
          : `Booking for "${target.serviceName}" cancelled and ${target.agentName} has been notified.`,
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

  const handleUnfollowSpecialist = async (agent: Agent) => {
    if (!user || unfollowingId) return;
    triggerHaptic(10);
    setUnfollowingId(agent.id);
    const previous = followingIds;
    setFollowingIds((prev) => prev.filter((id) => id !== agent.id));

    const res = await setFollow(user.id, agent.id, false);
    setUnfollowingId(null);

    if (!res.success) {
      setFollowingIds(previous);
      showSnackbar('We could not update your following list right now.', 'error');
      return;
    }
    showSnackbar(`Unfollowed ${agent.name}.`, 'info');
  };

  const handleConfirmLogout = async () => {
    setSigningOut(true);
    await signOut();
    setSigningOut(false);
    setIsSignOutModalOpen(false);
    navigate('/auth');
  };

  const handleDismissDraft = () => {
    if (draftServiceId) clearBookingDraft(draftServiceId);
    clearActiveBookingServiceId();
    setDraftServiceId(null);
  };

  // Derived data memos (sorted chronologically by soonest appointment date & time; past unpaid bookings auto-expire out of Upcoming)
  const activeBookings = useMemo(() => {
    const toScheduleEpoch = (b: Booking): number =>
      parseLagosBookingTimestampMs(b.date, b.time) ?? Number.MAX_SAFE_INTEGER;
    return bookings
      .filter(
        (b) =>
          (b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED) &&
          !isUnpaidBookingExpired(b)
      )
      .sort((a, b) => toScheduleEpoch(a) - toScheduleEpoch(b));
  }, [bookings]);

  const historyBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.status === BookingStatus.COMPLETED ||
          b.status === BookingStatus.CANCELLED ||
          isUnpaidBookingExpired(b)
      ),
    [bookings]
  );

  const completedBookings = useMemo(
    () => historyBookings.filter((b) => b.status === BookingStatus.COMPLETED),
    [historyBookings]
  );

  const completedValue = useMemo(
    () =>
      bookings.reduce((sum, item) => {
        if (item.paymentStatus !== 'paid') return sum;
        const paidNgn =
          typeof item.amountPaidKobo === 'number' && item.amountPaidKobo > 0
            ? Math.round(item.amountPaidKobo / 100)
            : Math.round(item.price || 0);
        return sum + paidNgn;
      }, 0),
    [bookings]
  );

  const activePinEntries = useMemo(() => {
    return activeBookings
      .filter((b) => b.status === BookingStatus.CONFIRMED && Boolean(completionCodesByBooking[b.id]))
      .map((b) => ({ booking: b, pin: completionCodesByBooking[b.id] }));
  }, [activeBookings, completionCodesByBooking]);

  const spotlightBooking = useMemo(() => {
    if (activeBookings.length === 0) return null;
    const soonestConfirmedPaid = activeBookings.find(
      (b) => b.status === BookingStatus.CONFIRMED && b.paymentStatus === 'paid'
    );
    return soonestConfirmedPaid || activeBookings[0];
  }, [activeBookings]);

  const remainingActiveBookings = useMemo(() => {
    if (!spotlightBooking) return [];
    return activeBookings.filter((b) => b.id !== spotlightBooking.id);
  }, [activeBookings, spotlightBooking]);

  const claimableRefundBooking = useMemo(
    () => bookings.find((b) => b.paymentStatus === 'refund_pending') || null,
    [bookings]
  );

  const unreviewedCompletedBooking = useMemo(
    () =>
      completedBookings.find(
        (b) => b.serviceId && !reviewedServiceIds.includes(b.serviceId)
      ) || null,
    [completedBookings, reviewedServiceIds]
  );

  const unreadMessagesTotal = useMemo(
    () => chatThreads.reduce((sum, t) => sum + (t.unreadCount || 0), 0),
    [chatThreads]
  );

  const latestUnreadThread = useMemo(
    () => chatThreads.find((t) => (t.unreadCount || 0) > 0) || null,
    [chatThreads]
  );

  const customerCoords = useMemo<Coordinates | null>(() => {
    if (livePinCoords) return livePinCoords;
    return resolveAreaCoordinates(currentUser?.address || savedPinLabel || undefined);
  }, [livePinCoords, currentUser?.address, savedPinLabel]);

  // Real proximity-sorted Beauty Agents: prioritizes VERIFIED agents when available;
  // falls back to active nearby agents with an honest non-"Verified" heading until agents are approved.
  const { nearbyAgents, hasVerifiedNearby } = useMemo(() => {
    const verified = allAgents.filter(
      (a) => a.verificationStatus === VerificationStatus.VERIFIED
    );
    const useVerifiedOnly = verified.length > 0;
    const pool = useVerifiedOnly ? verified : allAgents;

    const list = pool
      .map((agent) => {
        const distanceKm = customerCoords
          ? getDistanceKmToLocation(customerCoords, agent.location)
          : null;
        return {
          agent,
          distanceKm,
          distanceLabel: distanceKm !== null ? formatDistanceAndEta(distanceKm) : null,
        };
      })
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null && Math.abs(a.distanceKm - b.distanceKm) > 0.2) {
          return a.distanceKm - b.distanceKm;
        }
        if (a.distanceKm !== null && b.distanceKm === null) return -1;
        if (a.distanceKm === null && b.distanceKm !== null) return 1;
        return (b.agent.rating || 0) - (a.agent.rating || 0);
      })
      .slice(0, 4);

    return { nearbyAgents: list, hasVerifiedNearby: useVerifiedOnly };
  }, [allAgents, customerCoords]);

  const followedAgents = useMemo(() => {
    if (followingIds.length === 0) return [];
    const set = new Set(followingIds);
    return allAgents.filter((a) => set.has(a.id));
  }, [allAgents, followingIds]);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return historyBookings.filter((item) => {
      if (historyFilter === 'completed' && item.status !== BookingStatus.COMPLETED) return false;
      if (
        historyFilter === 'cancelled' &&
        item.status !== BookingStatus.CANCELLED &&
        !isUnpaidBookingExpired(item)
      ) {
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

  const filteredThreads = useMemo(() => {
    const q = chatQuery.trim().toLowerCase();
    if (!q) return chatThreads;
    return chatThreads.filter(
      (t) =>
        t.agentName.toLowerCase().includes(q) ||
        (t.lastServiceName || '').toLowerCase().includes(q) ||
        t.lastMessagePreview.toLowerCase().includes(q)
    );
  }, [chatThreads, chatQuery]);

  const activeDraft = useMemo(
    () => (draftServiceId ? getBookingDraft(draftServiceId) : null),
    [draftServiceId]
  );

  const firstName = useMemo(() => {
    const raw = currentUser?.name?.trim() || 'friend';
    return raw.split(' ')[0];
  }, [currentUser?.name]);

  const greeting = useMemo(() => getFriendlyGreeting(), []);

  const openThreadDrawer = (thread: ChatThreadSummary) => {
    const linkedBooking = thread.lastBookingId
      ? bookings.find((b) => b.id === thread.lastBookingId)
      : undefined;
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
    });
  };

  if (authLoading || (!user && loading)) {
    return (
      <div className="min-h-screen bg-[#FAF8FD] dark:bg-[#0D0C11] pt-24 pb-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto space-y-6 animate-pulse">
          <div className="h-10 w-64 rounded-xl bg-brand-interactive/10 dark:bg-white/[0.06]" />
          <div className="grid grid-cols-4 gap-4 py-4 border-y border-black/5 dark:border-white/5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 rounded-xl bg-brand-interactive/[0.06] dark:bg-white/[0.04]" />
            ))}
          </div>
          <div className="h-56 w-full rounded-3xl bg-white dark:bg-white/[0.04]" />
        </div>
      </div>
    );
  }

  const navDestinations: Array<{
    id: PrimarySection;
    label: string;
    mobileLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
      {
        id: 'visits',
        label: 'Visits',
        mobileLabel: 'Visits',
        icon: <Calendar className="w-[18px] h-[18px]" />,
        badge: activeBookings.length > 0 ? activeBookings.length : undefined,
      },
      {
        id: 'messages',
        label: 'Messages',
        mobileLabel: 'Chats',
        icon: <MessageSquare className="w-[18px] h-[18px]" />,
        badge: unreadMessagesTotal > 0 ? unreadMessagesTotal : undefined,
      },
      {
        id: 'saved',
        label: 'Saved & Following',
        mobileLabel: 'Saved',
        icon: <Bookmark className="w-[18px] h-[18px]" />,
      },
      {
        id: 'wallet',
        label: 'Wallet & Transactions',
        mobileLabel: 'Wallet',
        icon: <Wallet className="w-[18px] h-[18px]" />,
        badge: claimableRefundBooking ? 1 : undefined,
      },
      {
        id: 'account',
        label: 'Edit Profile',
        mobileLabel: 'Profile',
        icon: <UserPen className="w-[18px] h-[18px]" />,
      },
    ];

  const panelVariants = {
    enter: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 1, x: 0 }
        : { opacity: 0, x: dir * 20 },
    center: { opacity: 1, x: 0 },
    exit: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 0, x: 0 }
        : { opacity: 0, x: dir * -16 },
  };

  const spotlightCountdown = spotlightBooking
    ? getAppointmentCountdown(spotlightBooking.date, spotlightBooking.time)
    : null;

  return (
    <LayoutGroup id="customer-dashboard-v2">
      <div className="min-h-screen bg-[#FAF8FD] dark:bg-[#0D0C11] text-[#191521] dark:text-white pt-16 md:pt-20 lg:pt-24 pb-28 lg:pb-16 relative overflow-x-clip">
        {/* Soft Ambient Crown Wash with Subtle Warm Gold Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-6xl h-64 bg-gradient-to-b from-brand-interactive/[0.08] via-amber-400/[0.045] to-transparent dark:from-brand-interactive/[0.14] dark:via-amber-400/[0.04] blur-3xl"
        />

        {/* MOBILE STICKY 5-COLUMN WORKSPACE DOCK (Zero horizontal overflow at 360px, zero collision with Navbar bottom bar) */}
        <div className="lg:hidden sticky top-16 md:top-20 z-30 bg-[#FAF8FD]/90 dark:bg-[#0D0C11]/90 backdrop-blur-xl border-b border-[#E7DFF3] dark:border-white/[0.08]">
          <nav
            aria-label="Dashboard workspace sections"
            className="grid grid-cols-5 max-w-xl mx-auto px-2 py-1.5"
          >
            {navDestinations.map((dest) => {
              const isActive = activeSection === dest.id;
              return (
                <motion.button
                  key={dest.id}
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                  transition={IOS_SPRING}
                  onClick={() => navigateSection(dest.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive ${isActive
                    ? 'text-brand-primary dark:text-white'
                    : 'text-[#6D667B] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white'
                    }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="cust-mobile-nav-pill"
                      transition={IOS_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0.5 rounded-xl bg-brand-interactive/[0.12] dark:bg-brand-interactive/25"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center justify-center">
                    <span
                      className={
                        isActive ? 'text-brand-interactive dark:text-brand-accent' : ''
                      }
                    >
                      {dest.icon}
                    </span>
                    {typeof dest.badge === 'number' && dest.badge > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-brand-interactive text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums shadow-sm">
                        {dest.badge > 9 ? '9+' : dest.badge}
                      </span>
                    )}
                  </span>
                  <span className="relative z-10 text-[10.5px] font-semibold leading-none tracking-tight">
                    {dest.mobileLabel}
                  </span>
                </motion.button>
              );
            })}
          </nav>
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 lg:pt-0 flex items-start gap-8">
          {/* DESKTOP SLIM VERTICAL RAIL */}
          <aside
            aria-label="Dashboard navigation"
            className="hidden lg:flex flex-col justify-between sticky top-24 h-[calc(100vh-7.5rem)] w-14 shrink-0 py-3 px-2 rounded-2xl bg-gradient-to-b from-[#2A0E44] to-[#1A082B] dark:from-[#181322] dark:to-[#121018] text-white/70 shadow-[0_14px_34px_-10px_rgba(50,16,77,0.35)] border border-white/10"
          >
            <div className="flex flex-col items-center gap-1.5">
              {navDestinations.map((dest) => (
                <RailIconButton
                  key={dest.id}
                  icon={dest.icon}
                  label={dest.label}
                  badge={dest.badge}
                  active={activeSection === dest.id}
                  onClick={() => navigateSection(dest.id)}
                />
              ))}

              <div className="w-6 h-px bg-white/15 my-1.5" role="separator" />

              <RailIconButton
                icon={<Compass className="w-[18px] h-[18px]" />}
                label="Explore Services"
                onClick={() => navigate('/services?all=true')}
              />
              <RailIconButton
                icon={<Users className="w-[18px] h-[18px]" />}
                label="Browse Beauty Agents"
                onClick={() => navigate('/agents?all=true')}
              />
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <RailIconButton
                icon={<HelpCircle className="w-[18px] h-[18px]" />}
                label="Help & FAQ"
                onClick={() => navigate('/faq')}
              />
              <RailIconButton
                icon={<LogOut className="w-[18px] h-[18px]" />}
                label="Sign Out"
                onClick={() => setIsSignOutModalOpen(true)}
              />

              <button
                type="button"
                onClick={() => navigateSection('account')}
                title="Edit your profile"
                aria-label="Edit your profile"
                className="mt-1 w-9 h-9 aspect-square rounded-full p-[1.5px] bg-gradient-to-tr from-[#A78BCE] via-[#6C35A6] to-[#F59E0B] transition-transform active:scale-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <span className="w-full h-full aspect-square rounded-full overflow-hidden bg-[#1A082B] flex items-center justify-center">
                  {currentUser?.avatar ? (
                    <img
                      src={currentUser.avatar}
                      alt={currentUser.name || 'Profile'}
                      className="w-full h-full aspect-square rounded-full object-cover"
                    />
                  ) : (
                    <span className="text-[11px] font-bold text-white">
                      {firstName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </span>
              </button>
            </div>
          </aside>

          {/* MAIN UNBOXED EDITORIAL WORKSPACE */}
          <div className="flex-1 min-w-0">
            {/* 1. Calm Editorial Header */}
            <header className="pb-5 sm:pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <button
                  type="button"
                  onClick={() => navigateSection('account')}
                  title="Edit profile photo and details"
                  aria-label="Edit profile photo and details"
                  className="w-12 h-12 sm:w-14 sm:h-14 aspect-square rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F59E0B] shrink-0 transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <span className="w-full h-full aspect-square rounded-full bg-white dark:bg-[#14121C] p-[1.5px] flex items-center justify-center">
                    {currentUser?.avatar ? (
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name || 'Your profile'}
                        className="w-full h-full aspect-square rounded-full object-cover"
                      />
                    ) : (
                      <span className="w-full h-full aspect-square rounded-full bg-brand-interactive/12 text-brand-interactive flex items-center justify-center font-bold text-base">
                        {firstName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </span>
                </button>

                <div className="min-w-0">
                  <h1 className="text-2xl sm:text-[32px] font-bold tracking-tight leading-tight text-[#191521] dark:text-white truncate">
                    {greeting},{' '}
                    <span className="font-editorial font-normal text-brand-primary dark:text-brand-accent">
                      {firstName}
                    </span>
                  </h1>
                  <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-0.5 truncate">
                    {spotlightBooking
                      ? `${spotlightBooking.serviceName} with ${spotlightBooking.agentName}${spotlightCountdown ? ` · ${spotlightCountdown}` : ''
                      }`
                      : currentUser?.address
                        ? `Doorstep ready · ${currentUser.address}`
                        : 'Your doorstep beauty visits, messages, and receipts in one place.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => void fetchDashboardData(true)}
                  disabled={refreshing}
                  aria-label="Refresh dashboard"
                  title="Refresh"
                  className="min-h-[44px] min-w-[44px] rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                </button>

                <Link
                  to="/services?all=true"
                  onClick={() => triggerHaptic(8)}
                  className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 rounded-full bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-[0_8px_20px_-4px_rgba(108,53,166,0.42)] transition-all active:scale-95 whitespace-nowrap"
                >
                  <span>Book a Service</span>
                  <ArrowUpRight className="w-4 h-4 text-amber-300" />
                </Link>
              </div>
            </header>

            {/* 2. Unboxed Contextual Action Strips (Only appear when genuinely actionable) */}
            <AnimatePresence initial={false}>
              {activePinEntries.map(({ booking, pin }) => (
                <motion.div
                  key={`pin-strip-${booking.id}`}
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -10, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={IOS_SPRING}
                  className="mb-4 py-4 px-4 sm:px-5 rounded-2xl bg-amber-400/[0.11] dark:bg-amber-400/[0.09] border border-amber-400/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>Your 4-digit completion code for {booking.serviceName}</span>
                    </div>
                    <p className="text-xs text-[#4C4558] dark:text-[#C4BED2] leading-relaxed max-w-xl">
                      Only share this code with <strong className="font-semibold text-[#191521] dark:text-white">{booking.agentName}</strong> once your service is completely finished. Never share it before work starts.
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div
                      aria-label={`Completion code ${pin.code.split('').join(' ')}`}
                      className="px-4 py-2 rounded-xl bg-white dark:bg-[#16141F] border border-amber-400/45 text-2xl font-extrabold tracking-[0.26em] pl-5 tabular-nums text-[#32104D] dark:text-amber-300 shadow-sm"
                    >
                      {pin.code}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyCompletionCode(booking.id, pin.code)}
                      className="min-h-[42px] px-3.5 rounded-full bg-[#32104D] dark:bg-amber-400 text-white dark:text-[#191521] text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
                    >
                      {copiedPinBookingId === booking.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </motion.div>
              ))}

              {claimableRefundBooking && (
                <motion.div
                  key="refund-strip"
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-4 py-3.5 px-4 rounded-2xl bg-emerald-500/[0.09] border border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <p className="text-xs sm:text-sm text-[#191521] dark:text-white leading-snug">
                      <strong className="font-bold">
                        ₦
                        {(typeof claimableRefundBooking.amountPaidKobo === 'number' &&
                          claimableRefundBooking.amountPaidKobo > 0
                          ? Math.round(claimableRefundBooking.amountPaidKobo / 100)
                          : claimableRefundBooking.price || 0
                        ).toLocaleString()}{' '}
                        refund ready
                      </strong>{' '}
                      for {claimableRefundBooking.serviceName}. Send straight to your PalmPay, OPay, or bank account.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      setRefundModalBooking(claimableRefundBooking);
                    }}
                    className="shrink-0 min-h-[40px] px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Claim Instant Refund</span>
                  </button>
                </motion.div>
              )}

              {latestUnreadThread && activeSection !== 'messages' && (
                <motion.div
                  key="unread-chat-strip"
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-4 py-3 px-4 rounded-2xl bg-brand-interactive/[0.08] border border-brand-interactive/20 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {latestUnreadThread.agentAvatar ? (
                      <img
                        src={latestUnreadThread.agentAvatar}
                        alt={latestUnreadThread.agentName}
                        className="w-8 h-8 rounded-full aspect-square object-cover shrink-0"
                      />
                    ) : (
                      <span className="w-8 h-8 rounded-full aspect-square bg-brand-interactive text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {latestUnreadThread.agentName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#191521] dark:text-white truncate">
                        New message from {latestUnreadThread.agentName}
                      </p>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate">
                        {latestUnreadThread.lastMessagePreview}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      openThreadDrawer(latestUnreadThread);
                    }}
                    className="shrink-0 min-h-[38px] px-4 py-1.5 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-semibold cursor-pointer active:scale-95 transition-all"
                  >
                    Reply
                  </button>
                </motion.div>
              )}

              {draftServiceId && activeDraft && (
                <motion.div
                  key="draft-strip"
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-4 py-3 border-y border-[#E5DCF2] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0 text-xs sm:text-sm">
                    <Clock className="w-4 h-4 text-brand-interactive shrink-0" />
                    <span className="text-[#191521] dark:text-white font-medium truncate">
                      You have an unfinished booking
                      {activeDraft.date ? ` for ${formatHumanDate(activeDraft.date)}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/book/${draftServiceId}`}
                      onClick={() => triggerHaptic(8)}
                      className="min-h-[38px] px-4 py-1.5 rounded-full bg-brand-interactive text-white text-xs font-semibold inline-flex items-center gap-1 active:scale-95 transition-transform"
                    >
                      <span>Resume Booking</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={handleDismissDraft}
                      className="min-h-[36px] px-2.5 text-xs font-semibold text-[#6E677D] hover:text-rose-600 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </motion.div>
              )}

              {unreviewedCompletedBooking && activeSection === 'visits' && (
                <motion.div
                  key="rate-visit-strip"
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-4 py-3 px-4 rounded-2xl bg-amber-500/[0.08] border border-amber-500/20 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Star className="w-4 h-4 text-amber-500 fill-amber-400 shrink-0" />
                    <p className="text-xs sm:text-sm text-[#191521] dark:text-white truncate">
                      How was your <strong className="font-semibold">{unreviewedCompletedBooking.serviceName}</strong> with{' '}
                      {unreviewedCompletedBooking.agentName}?
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setBookingToRate(unreviewedCompletedBooking);
                    }}
                    className="shrink-0 min-h-[38px] px-4 py-1.5 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer active:scale-95 transition-all"
                  >
                    Rate Visit
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* 3. Unboxed Hairline Metric Bar (Zero Cards, 2x2 mobile / 4-col desktop) */}
            <section
              aria-label="Account overview"
              className="grid grid-cols-2 sm:grid-cols-4 gap-y-4 py-4 sm:py-5 border-y border-[#E5DCF2] dark:border-white/[0.08] mb-6"
            >
              <button
                type="button"
                onClick={() => navigateSection('visits', { visitsSub: 'upcoming' })}
                className="pr-4 sm:pr-6 text-left group cursor-pointer active:scale-[0.98] transition-transform focus-visible:outline-none"
              >
                <div className="text-2xl sm:text-[28px] font-bold tabular-nums leading-none text-[#191521] dark:text-white group-hover:text-brand-interactive transition-colors">
                  {loading ? '—' : activeBookings.length}
                </div>
                <div className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5 inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                  <span>Upcoming visits</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigateSection('visits', { visitsSub: 'history' })}
                className="pl-4 sm:px-6 border-l border-[#E5DCF2] dark:border-white/[0.08] text-left group cursor-pointer active:scale-[0.98] transition-transform focus-visible:outline-none"
              >
                <div className="text-2xl sm:text-[28px] font-bold tabular-nums leading-none text-[#191521] dark:text-white group-hover:text-brand-interactive transition-colors">
                  {loading ? '—' : completedBookings.length}
                </div>
                <div className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Completed</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigateSection('messages')}
                className="pr-4 sm:px-6 pt-3.5 sm:pt-0 border-t sm:border-t-0 sm:border-l border-[#E5DCF2] dark:border-white/[0.08] text-left group cursor-pointer active:scale-[0.98] transition-transform focus-visible:outline-none"
              >
                <div className="text-2xl sm:text-[28px] font-bold tabular-nums leading-none text-[#191521] dark:text-white group-hover:text-brand-interactive transition-colors">
                  {loading ? '—' : unreadMessagesTotal > 0 ? unreadMessagesTotal : chatThreads.length}
                </div>
                <div className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5 inline-flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                  <span>
                    {unreadMessagesTotal > 0 ? 'Unread messages' : 'Conversations'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigateSection('wallet')}
                className="pl-4 sm:pl-6 pt-3.5 sm:pt-0 border-t sm:border-t-0 border-l border-[#E5DCF2] dark:border-white/[0.08] text-left group cursor-pointer active:scale-[0.98] transition-transform focus-visible:outline-none"
              >
                <div className="text-2xl sm:text-[28px] font-bold tabular-nums leading-none text-[#191521] dark:text-white group-hover:text-brand-interactive transition-colors truncate">
                  {loading ? '—' : `₦${completedValue.toLocaleString()}`}
                </div>
                <div className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE] mt-1.5 inline-flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Total paid</span>
                </div>
              </button>
            </section>

            {/* Desktop Clean Hairline Section Tabs (Hidden on mobile because Mobile Sticky 5-Icon Dock handles it) */}
            <nav
              aria-label="Workspace sections"
              className="hidden lg:flex items-center gap-6 border-b border-[#E5DCF2] dark:border-white/[0.08] mb-7"
            >
              {navDestinations.map((dest) => {
                const isActive = activeSection === dest.id;
                return (
                  <button
                    key={dest.id}
                    type="button"
                    onClick={() => navigateSection(dest.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative pb-3.5 text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none ${isActive
                      ? 'text-brand-primary dark:text-white'
                      : 'text-[#6D667B] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white'
                      }`}
                  >
                    <span className={isActive ? 'text-brand-interactive dark:text-brand-accent' : ''}>
                      {dest.icon}
                    </span>
                    <span>{dest.label}</span>
                    {typeof dest.badge === 'number' && dest.badge > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-brand-interactive text-white text-[10px] font-bold tabular-nums leading-none">
                        {dest.badge}
                      </span>
                    )}
                    {isActive && (
                      <motion.span
                        layoutId="cust-desktop-tab-underline"
                        transition={IOS_SPRING}
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-[-1px] h-[2.5px] rounded-full bg-gradient-to-r from-brand-interactive via-brand-interactive to-amber-400"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* 4. MORPHING WORKSPACE CONTENT PANELS */}
            <AnimatePresence mode="wait" initial={false} custom={sectionDirection}>
              <motion.div
                key={activeSection}
                custom={sectionDirection}
                variants={panelVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={IOS_PANEL_SPRING}
              >
                {/* VIEW 1: VISITS (Upcoming Spotlight + Past Visits + Unboxed Right Rail) */}
                {activeSection === 'visits' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
                    <div className="lg:col-span-8 min-w-0 space-y-6">
                      {/* Sub-tab Segmented Switch: Upcoming | Past Visits */}
                      <div className="flex items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-brand-interactive/[0.06] dark:bg-white/[0.05]">
                          {(
                            [
                              { id: 'upcoming', label: 'Upcoming', count: activeBookings.length },
                              { id: 'history', label: 'Past Visits', count: historyBookings.length },
                            ] as const
                          ).map((sub) => {
                            const selected = visitsSubTab === sub.id;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => navigateSection('visits', { visitsSub: sub.id })}
                                className={`relative min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${selected
                                  ? 'text-brand-primary dark:text-white'
                                  : 'text-[#5E586B] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white'
                                  }`}
                              >
                                {selected && (
                                  <motion.span
                                    layoutId="cust-visits-subtab"
                                    transition={IOS_SPRING}
                                    aria-hidden="true"
                                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#231F30] shadow-sm"
                                  />
                                )}
                                <span className="relative z-10">{sub.label}</span>
                                <span className="relative z-10 text-[11px] tabular-nums opacity-70">
                                  {sub.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {loading ? (
                        <div className="space-y-5 animate-pulse">
                          <div className="h-52 rounded-2xl bg-white dark:bg-white/[0.04]" />
                          <div className="h-20 rounded-xl bg-brand-interactive/[0.04] dark:bg-white/[0.03]" />
                        </div>
                      ) : visitsSubTab === 'upcoming' ? (
                        spotlightBooking ? (
                          <div className="space-y-8">
                            {/* SINGLE HERO FOCAL SURFACE: Next Appointment with Live Journey & Shared-Element Morph */}
                            <motion.section
                              layoutId={
                                prefersReducedMotion
                                  ? undefined
                                  : `booking-surface-${spotlightBooking.id}`
                              }
                              transition={IOS_SPRING}
                              aria-label="Next appointment"
                              className="relative overflow-hidden rounded-3xl bg-white dark:bg-[#16141F] p-5 sm:p-6 shadow-[0_14px_38px_-12px_rgba(50,16,77,0.14)] dark:shadow-[0_16px_40px_-14px_rgba(0,0,0,0.65)] border border-[#E6DCF3] dark:border-white/[0.08]"
                            >
                              <span
                                aria-hidden="true"
                                className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-400 via-brand-interactive to-brand-accent"
                              />

                              {/* Top Status Line */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <StatusLine status={spotlightBooking.status} prefix="Next visit" />
                                  <PaymentStatusTag
                                    paymentStatus={spotlightBooking.paymentStatus}
                                    bookingStatus={spotlightBooking.status}
                                  />
                                </div>
                              </div>

                              {/* High-Prominence Schedule (Date & Time) + Price Header — Equal Typographic Weight */}
                              <div className="pb-4 border-b border-[#EFE9F7] dark:border-white/[0.08] flex items-start justify-between gap-4">
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-base sm:text-xl font-extrabold tracking-tight text-[#191521] dark:text-white tabular-nums leading-snug">
                                    <span className="inline-flex items-center gap-1.5">
                                      <Calendar className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-brand-interactive shrink-0" />
                                      <span>{formatHumanDate(spotlightBooking.date)}</span>
                                    </span>
                                    <span aria-hidden="true" className="text-brand-interactive/45">·</span>
                                    <span className="inline-flex items-center gap-1.5 text-brand-primary dark:text-brand-accent">
                                      <Clock className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-brand-interactive shrink-0" />
                                      <span>{formatHumanTime(spotlightBooking.time) || 'Time pending'}</span>
                                    </span>
                                  </div>
                                  {isPaidBookingOverdue(spotlightBooking) ? (
                                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                                      Scheduled time passed · Message your beauty agent in chat
                                    </p>
                                  ) : spotlightCountdown ? (
                                    <p className="text-xs font-semibold text-brand-interactive dark:text-brand-accent">
                                      {spotlightCountdown}
                                    </p>
                                  ) : null}
                                </div>

                                <div className="text-right shrink-0">
                                  <span className="text-lg sm:text-xl font-extrabold tabular-nums text-brand-primary dark:text-white block leading-snug">
                                    ₦{Math.round(spotlightBooking.price || 0).toLocaleString()}
                                  </span>
                                  <span className="text-[11px] font-medium text-[#6E677D] dark:text-[#9690A6] block">
                                    {spotlightBooking.paymentStatus === 'paid' ? 'Paid & protected' : 'Total due'}
                                  </span>
                                </div>
                              </div>

                              {/* Clickable Main Summary -> Morphs into BookingDetailSheet */}
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => {
                                  triggerHaptic(10);
                                  setInspectedBooking({
                                    booking: spotlightBooking,
                                    layoutId: `booking-surface-${spotlightBooking.id}`,
                                  });
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setInspectedBooking({
                                      booking: spotlightBooking,
                                      layoutId: `booking-surface-${spotlightBooking.id}`,
                                    });
                                  }
                                }}
                                className="pt-4 flex items-start gap-4 group/spotlight cursor-pointer focus-visible:outline-none"
                              >
                                {spotlightBooking.serviceImage ? (
                                  <img
                                    src={getOptimizedImageUrl(spotlightBooking.serviceImage, {
                                      width: 240,
                                      quality: 78,
                                    })}
                                    alt={spotlightBooking.serviceName}
                                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover shrink-0 bg-brand-surface dark:bg-[#201D29]"
                                  />
                                ) : (
                                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-brand-interactive/12 text-brand-interactive flex items-center justify-center font-bold text-lg shrink-0">
                                    {spotlightBooking.serviceName.slice(0, 1).toUpperCase()}
                                  </div>
                                )}

                                <div className="flex-1 min-w-0 space-y-2">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <h2 className="text-base sm:text-lg font-bold text-[#191521] dark:text-white group-hover/spotlight:text-brand-interactive transition-colors leading-snug truncate">
                                        {spotlightBooking.serviceName}
                                      </h2>
                                      <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                                        with{' '}
                                        <span className="font-semibold text-[#191521] dark:text-white">
                                          {spotlightBooking.agentName}
                                        </span>
                                      </p>
                                    </div>
                                    <ChevronRight className="w-5 h-5 text-[#9A93AA] group-hover/spotlight:text-brand-interactive group-hover/spotlight:translate-x-0.5 transition-all shrink-0 mt-1" />
                                  </div>

                                  {spotlightBooking.address && (
                                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#463F54] dark:text-[#C0BBD0] min-w-0">
                                      <MapPin className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                                      <span className="truncate">
                                        {spotlightBooking.address}
                                      </span>
                                    </div>
                                  )}

                                  {/* Compact Inline Journey Dots */}
                                  <CompactJourneyStrip booking={spotlightBooking} />

                                  {spotlightBooking.arrivedAt &&
                                    spotlightBooking.status === BookingStatus.CONFIRMED && (
                                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5 pt-1">
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                        <span>
                                          Beauty Agent arrived · Session in progress
                                        </span>
                                      </p>
                                    )}
                                </div>
                              </div>

                              {/* Clean Google-Style Pill Action Bar (Strict max 2 buttons per horizontal row) */}
                              <div className="mt-5 pt-4 border-t border-[#EFE9F7] dark:border-white/[0.08] space-y-2.5">
                                {spotlightBooking.paymentStatus !== 'paid' && (
                                  <button
                                    type="button"
                                    onClick={() => void handlePayBookingNow(spotlightBooking)}
                                    disabled={payingBookingId === spotlightBooking.id}
                                    className="w-full min-h-[46px] px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
                                  >
                                    <CreditCard className="w-4 h-4" />
                                    <span>
                                      {payingBookingId === spotlightBooking.id
                                        ? 'Opening Paystack...'
                                        : `Pay Now · ₦${Math.round(spotlightBooking.price || 0).toLocaleString()}`}
                                    </span>
                                  </button>
                                )}

                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic(8);
                                        setActiveChatBooking(spotlightBooking);
                                      }}
                                      className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                                    >
                                      <MessageSquare className="w-4 h-4" />
                                      <span>Message</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic(8);
                                        showSnackbar('Coming soon — message your beauty agent in chat if you need to adjust your time.', 'info');
                                      }}
                                      className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-full bg-[#F4EFFB] dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-xs sm:text-sm font-semibold text-[#191521] dark:text-white inline-flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                                    >
                                      Reschedule
                                    </button>
                                  </div>

                                  <div className="flex items-center justify-between sm:justify-end gap-3">
                                    {spotlightBooking.status === BookingStatus.CONFIRMED &&
                                      spotlightBooking.paymentStatus === 'paid' && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            triggerHaptic(10);
                                            setSafetySosBooking(spotlightBooking);
                                          }}
                                          className="min-h-[40px] px-3 py-1.5 rounded-full text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                                        >
                                          <ShieldAlert className="w-3.5 h-3.5" />
                                          <span>Safety Shield</span>
                                        </button>
                                      )}

                                    <button
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic(10);
                                        setInspectedBooking({
                                          booking: spotlightBooking,
                                          layoutId: `booking-surface-${spotlightBooking.id}`,
                                        });
                                      }}
                                      className="min-h-[40px] px-3 py-1.5 rounded-full text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-400/15 inline-flex items-center justify-center sm:justify-start gap-1 transition-all active:scale-95 cursor-pointer"
                                    >
                                      <span>Details &amp; Receipt</span>
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </motion.section>

                            {/* Additional Upcoming Visits — Unboxed Hairline Rows */}
                            {remainingActiveBookings.length > 0 && (
                              <section aria-label="More upcoming visits">
                                <h2 className="text-sm font-bold text-[#191521] dark:text-white mb-2">
                                  Also coming up ({remainingActiveBookings.length})
                                </h2>
                                <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                                  {remainingActiveBookings.map((booking) => (
                                    <BookingLedgerRow
                                      key={booking.id}
                                      booking={booking}
                                      isPaying={payingBookingId === booking.id}
                                      onInspect={() =>
                                        setInspectedBooking({
                                          booking,
                                          layoutId: `booking-row-${booking.id}`,
                                        })
                                      }
                                      onPayNow={() => void handlePayBookingNow(booking)}
                                      onOpenChat={() => setActiveChatBooking(booking)}
                                      onRequestReschedule={() =>
                                        showSnackbar('Coming soon — message your beauty agent in chat if you need to adjust your time.', 'info')
                                      }
                                      onRequestCancel={() => setBookingPendingCancel(booking)}
                                      onOpenSafetyShield={() => setSafetySosBooking(booking)}
                                    />
                                  ))}
                                </div>
                              </section>
                            )}
                          </div>
                        ) : (
                          <OpenEmptyState
                            icon={<Calendar className="w-5 h-5" />}
                            title="Nothing scheduled right now"
                            description="Whenever you are ready for hair, makeup, nails, or skincare, pick a look and a verified beauty agent comes right to your doorstep."
                            actionLabel="Explore Services"
                            actionTo="/services?all=true"
                          />
                        )
                      ) : /* Past Visits Sub-View */
                        historyBookings.length > 0 ? (
                          <div className="space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-brand-interactive/[0.06] dark:bg-white/[0.05] self-start">
                                {(
                                  [
                                    { id: 'all', label: 'All' },
                                    { id: 'completed', label: 'Completed' },
                                    { id: 'cancelled', label: 'Cancelled' },
                                  ] as const
                                ).map((opt) => {
                                  const selected = historyFilter === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic(8);
                                        setHistoryFilter(opt.id);
                                      }}
                                      className={`relative min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${selected
                                        ? 'text-brand-primary dark:text-white'
                                        : 'text-[#5E586B] dark:text-[#9690A6]'
                                        }`}
                                    >
                                      {selected && (
                                        <motion.span
                                          layoutId="cust-history-filter"
                                          transition={IOS_SPRING}
                                          className="absolute inset-0 rounded-lg bg-white dark:bg-[#231F30] shadow-sm"
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span className="relative z-10">{opt.label}</span>
                                    </button>
                                  );
                                })}
                              </div>

                              {historyBookings.length > 2 && (
                                <div className="relative w-full sm:w-56">
                                  <Search className="w-3.5 h-3.5 text-[#8C859B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <input
                                    type="text"
                                    value={historyQuery}
                                    onChange={(e) => setHistoryQuery(e.target.value)}
                                    placeholder="Search past visits..."
                                    aria-label="Search past visits"
                                    className="w-full min-h-[38px] pl-8 pr-8 py-1.5 rounded-xl bg-white dark:bg-white/[0.05] border border-[#E5DCF2] dark:border-white/10 text-xs font-medium text-[#191521] dark:text-white placeholder:text-[#8C859B] outline-none focus:border-brand-interactive"
                                  />
                                  {historyQuery && (
                                    <button
                                      type="button"
                                      onClick={() => setHistoryQuery('')}
                                      aria-label="Clear search"
                                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C859B] cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            {filteredHistory.length > 0 ? (
                              <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                                {filteredHistory.map((booking) => (
                                  <BookingLedgerRow
                                    key={booking.id}
                                    booking={booking}
                                    alreadyReviewed={reviewedServiceIds.includes(booking.serviceId)}
                                    onInspect={() =>
                                      setInspectedBooking({
                                        booking,
                                        layoutId: `booking-row-${booking.id}`,
                                      })
                                    }
                                    onClaimRefund={() => setRefundModalBooking(booking)}
                                    onRateVisit={() => setBookingToRate(booking)}
                                    onOpenChat={() => setActiveChatBooking(booking)}
                                    onRequestReschedule={() => setBookingToReschedule(booking)}
                                    onRequestCancel={() => setBookingPendingCancel(booking)}
                                  />
                                ))}
                              </div>
                            ) : (
                              <div className="py-10 border-y border-[#E5DCF2] dark:border-white/[0.08] text-sm text-[#5E586B] dark:text-[#A09BAE]">
                                No past visits matched that filter.
                              </div>
                            )}
                          </div>
                        ) : (
                          <OpenEmptyState
                            icon={<Clock className="w-5 h-5" />}
                            title="No past visits yet"
                            description="Completed and cancelled visits, receipts, and one-tap rebooking will live right here."
                            actionLabel="Browse Services"
                            actionTo="/services?all=true"
                          />
                        )}
                    </div>

                    {/* UNBOXED RIGHT RAIL */}
                    <aside className="lg:col-span-4 space-y-8 min-w-0">
                      {!currentUser?.address && (
                        <div className="pb-6 border-b border-[#E5DCF2] dark:border-white/[0.08] space-y-2.5">
                          <div className="flex items-center gap-2 text-sm font-bold text-[#191521] dark:text-white">
                            {savedPinLabel ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            ) : (
                              <LocateFixed className="w-4 h-4 text-brand-interactive shrink-0" />
                            )}
                            <span>
                              {savedPinLabel ? 'Doorstep spot saved' : 'Save your doorstep spot once'}
                            </span>
                          </div>
                          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] leading-relaxed">
                            {savedPinLabel
                              ? `Saved: ${savedPinLabel}. Every future beauty agent can now find you smoothly.`
                              : 'Tap once to detect and save your current location so future beauty agents find you smoothly.'}
                          </p>
                          <button
                            type="button"
                            disabled={pinningLocation}
                            onClick={() => void handlePinLocationInPlace()}
                            className="min-h-[40px] px-4 py-2 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-65 cursor-pointer"
                          >
                            {pinningLocation ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                <span>Saving Your Spot...</span>
                              </>
                            ) : (
                              <>
                                <LocateFixed className="w-3.5 h-3.5" />
                                <span>{savedPinLabel ? 'Update Location' : 'Pin My Location'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {nearbyAgents.length > 0 && (
                        <section aria-label="Recommended beauty agents">
                          <div className="flex items-baseline justify-between mb-1.5">
                            <h2 className="text-sm font-bold text-[#191521] dark:text-white">
                              {hasVerifiedNearby ? 'Verified beauty agents near you' : 'Beauty agents near you'}
                            </h2>
                            <Link
                              to="/agents?all=true&near=true"
                              className="text-xs font-semibold text-brand-interactive hover:underline inline-flex items-center gap-0.5"
                            >
                              <span>View all</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                          <p className="text-[11px] text-[#6E677D] dark:text-[#9690A6] mb-2.5">
                            {customerCoords
                              ? 'Sorted by closest distance to your saved area'
                              : 'Pin your location above to sort by exact distance'}
                          </p>

                          <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                            {nearbyAgents.map(({ agent, distanceLabel }) => (
                              <Link
                                key={agent.id}
                                to={`/${agent.slug || agent.id}`}
                                className="py-3 flex items-center justify-between gap-3 group focus-visible:outline-none"
                              >
                                <div className="flex items-center gap-3 min-w-0">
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
                                    <p className="text-sm font-semibold text-[#191521] dark:text-white truncate group-hover:text-brand-interactive transition-colors inline-flex items-center gap-1 max-w-full">
                                      <span className="truncate">{agent.name}</span>
                                      {agent.verificationStatus === VerificationStatus.VERIFIED && (
                                        <BadgeCheck
                                          className="w-3.5 h-3.5 text-[#1D9BF0] shrink-0"
                                          aria-label="Verified Beauty Agent"
                                        />
                                      )}
                                    </p>
                                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate">
                                      {[agent.specialty, distanceLabel || agent.location]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {agent.rating > 0 && (
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-[#463F54] dark:text-[#C0BBD0]">
                                      <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                                      <span>{agent.rating.toFixed(1)}</span>
                                    </span>
                                  )}
                                  <ChevronRight className="w-4 h-4 text-[#8C859B] group-hover:text-brand-interactive transition-colors" />
                                </div>
                              </Link>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* Saved & Favorited Looks Quick Access right from Overview */}
                      <section aria-label="Your saved looks">
                        <div className="flex items-baseline justify-between mb-2.5">
                          <h2 className="text-sm font-bold text-[#191521] dark:text-white inline-flex items-center gap-1.5">
                            <Bookmark className="w-3.5 h-3.5 text-brand-interactive" />
                            <span>Saved looks</span>
                            {(favoriteServices.length > 0 || likedServices.length > 0) && (
                              <span className="text-xs font-semibold text-[#6E677D] dark:text-[#9690A6] tabular-nums">
                                ({favoriteServices.length + likedServices.length})
                              </span>
                            )}
                          </h2>
                          <button
                            type="button"
                            onClick={() => navigateSection('saved', { savedSub: favoriteServices.length > 0 ? 'favorites' : 'liked' })}
                            className="text-xs font-semibold text-brand-interactive hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <span>View all</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {favoriteServices.length > 0 || likedServices.length > 0 ? (
                          <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                            {(favoriteServices.length > 0 ? favoriteServices : likedServices)
                              .slice(0, 3)
                              .map((svc) => (
                                <Link
                                  key={svc.id}
                                  to={`/services/${svc.slug || svc.id}`}
                                  className="py-2.5 flex items-center justify-between gap-3 group focus-visible:outline-none"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-brand-interactive/10 shrink-0">
                                      {svc.image ? (
                                        <img
                                          src={getOptimizedImageUrl(svc.image, { width: 120, quality: 75 })}
                                          alt={svc.name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center text-brand-interactive">
                                          <Bookmark className="w-4 h-4" />
                                        </div>
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs sm:text-sm font-semibold text-[#191521] dark:text-white truncate group-hover:text-brand-interactive transition-colors">
                                        {svc.name}
                                      </p>
                                      <p className="text-[11px] text-[#5E586B] dark:text-[#A09BAE] truncate tabular-nums">
                                        ₦{Number(svc.price || 0).toLocaleString()}
                                        {svc.agentName ? ` · ${svc.agentName}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                  <ChevronRight className="w-4 h-4 text-[#8C859B] group-hover:text-brand-interactive shrink-0 transition-colors" />
                                </Link>
                              ))}
                          </div>
                        ) : (
                          <p className="text-xs text-[#6E677D] dark:text-[#9690A6] py-2 border-y border-[#E5DCF2] dark:border-white/[0.08] leading-relaxed">
                            Tap the bookmark or heart icon on any service to keep your favorite styles handy here.
                          </p>
                        )}
                      </section>

                      <section aria-label="Quick actions">
                        <h2 className="text-sm font-bold text-[#191521] dark:text-white mb-2.5">
                          Quick shortcuts
                        </h2>
                        <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                          <QuickRowLink
                            icon={<Receipt className="w-4 h-4" />}
                            title="Receipts & refunds"
                            subtitle="View payment records or claim a refund"
                            onClick={() => navigateSection('wallet')}
                          />
                          <QuickRowLink
                            icon={<UserPen className="w-4 h-4" />}
                            title="Profile & doorstep spot"
                            subtitle={currentUser?.address || 'Add your photo, bio, and address'}
                            onClick={() => navigateSection('account')}
                          />
                          <QuickRowLink
                            icon={<Headphones className="w-4 h-4" />}
                            title="Help & Support"
                            subtitle="Get quick help with visits, refunds, or payments"
                            onClick={() => setIsSupportOpen(true)}
                          />
                          <QuickRowLink
                            icon={<HelpCircle className="w-4 h-4" />}
                            title="Help & safety FAQ"
                            subtitle="Rescheduling, refunds, and doorstep safety"
                            onClick={() => navigate('/faq')}
                          />
                        </div>
                      </section>
                    </aside>
                  </div>
                )}

                {/* VIEW 2: WHATSAPP-STYLE MESSAGES INBOX */}
                {activeSection === 'messages' && (
                  <section aria-label="Your beauty agent conversations" className="max-w-4xl space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-[#191521] dark:text-white">
                          Messages
                        </h2>
                        <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                          Chat directly with your Beauty Agents.
                        </p>
                      </div>

                      {chatThreads.length > 2 && (
                        <div className="relative w-full sm:w-60">
                          <Search className="w-3.5 h-3.5 text-[#8C859B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={chatQuery}
                            onChange={(e) => setChatQuery(e.target.value)}
                            placeholder="Search beauty agents or messages..."
                            aria-label="Search conversations"
                            className="w-full min-h-[40px] pl-8 pr-8 py-1.5 rounded-xl bg-white dark:bg-white/[0.05] border border-[#E5DCF2] dark:border-white/10 text-xs font-medium text-[#191521] dark:text-white placeholder:text-[#8C859B] outline-none focus:border-brand-interactive"
                          />
                          {chatQuery && (
                            <button
                              type="button"
                              onClick={() => setChatQuery('')}
                              aria-label="Clear search"
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C859B] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {filteredThreads.length > 0 ? (
                      <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                        {filteredThreads.map((thread) => (
                          <button
                            key={thread.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic(8);
                              openThreadDrawer(thread);
                            }}
                            className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-brand-interactive/[0.04] dark:hover:bg-white/[0.03] px-2.5 -mx-2.5 rounded-2xl transition-all active:scale-[0.99] cursor-pointer"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="relative w-12 h-12 rounded-full aspect-square p-[1.5px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shrink-0">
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
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[15px] font-bold text-[#191521] dark:text-white truncate">
                                    {thread.agentName}
                                  </span>
                                  {thread.lastServiceName && (
                                    <span className="text-xs font-medium text-brand-interactive dark:text-brand-accent truncate max-w-[150px]">
                                      · {thread.lastServiceName}
                                    </span>
                                  )}
                                </div>
                                <p
                                  className={`text-xs sm:text-[13px] truncate mt-0.5 max-w-xl ${thread.unreadCount > 0
                                      ? 'font-semibold text-[#191521] dark:text-white'
                                      : 'text-[#5E586B] dark:text-[#A09BAE]'
                                    }`}
                                >
                                  {thread.lastMessagePreview}
                                </p>
                              </div>
                            </div>

                            <div className="text-right shrink-0 flex flex-col items-end gap-1.5">
                              <span
                                className={`text-[11px] font-medium tabular-nums ${thread.unreadCount > 0
                                    ? 'text-brand-interactive dark:text-brand-accent font-semibold'
                                    : 'text-[#8C859B]'
                                  }`}
                              >
                                {formatChatListTimestamp(thread.lastMessageAt)}
                              </span>
                              {thread.unreadCount > 0 ? (
                                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand-interactive text-white text-[10.5px] font-bold flex items-center justify-center tabular-nums">
                                  {thread.unreadCount > 9 ? '9+' : thread.unreadCount}
                                </span>
                              ) : (
                                <ChevronRight className="w-4 h-4 text-[#8C859B]/70" />
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <OpenEmptyState
                        icon={<MessageSquare className="w-5 h-5" />}
                        title={chatQuery ? 'No matching conversations' : 'No conversations yet'}
                        description="Have a question before booking? Open any service or beauty agent profile and tap Message Beauty Agent."
                        actionLabel="Browse Beauty Agents"
                        actionTo="/agents?all=true"
                      />
                    )}
                  </section>
                )}

                {/* VIEW 3: SAVED, LIKED & FOLLOWING SPECIALISTS */}
                {activeSection === 'saved' && (
                  <section aria-label="Saved styles and followed beauty agents" className="space-y-6">
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-brand-interactive/[0.06] dark:bg-white/[0.05]">
                      {(
                        [
                          { id: 'favorites', label: 'Saved', count: favoriteServices.length },
                          { id: 'liked', label: 'Liked', count: likedServices.length },
                          { id: 'following', label: 'Following', count: followedAgents.length },
                        ] as const
                      ).map((sub) => {
                        const selected = savedSubTab === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => navigateSection('saved', { savedSub: sub.id })}
                            className={`relative min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${selected
                              ? 'text-brand-primary dark:text-white'
                              : 'text-[#5E586B] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white'
                              }`}
                          >
                            {selected && (
                              <motion.span
                                layoutId="cust-saved-subtab"
                                transition={IOS_SPRING}
                                aria-hidden="true"
                                className="absolute inset-0 rounded-lg bg-white dark:bg-[#231F30] shadow-sm"
                              />
                            )}
                            <span className="relative z-10">{sub.label}</span>
                            <span className="relative z-10 text-[11px] tabular-nums opacity-70">
                              {sub.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {savedSubTab === 'favorites' ? (
                      favoriteServices.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                          {favoriteServices.map((service, idx) => (
                            <ServiceCard
                              key={service.id}
                              service={service}
                              index={idx}
                              onBook={(svc) => navigate(`/book/${svc.id}`)}
                            />
                          ))}
                        </div>
                      ) : (
                        <OpenEmptyState
                          icon={<Bookmark className="w-5 h-5" />}
                          title="Your saved shortlist is empty"
                          description="Tap the bookmark icon on any service to keep it ready here whenever you want to book."
                          actionLabel="Explore Services"
                          actionTo="/services?all=true"
                        />
                      )
                    ) : savedSubTab === 'liked' ? (
                      likedServices.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                          {likedServices.map((service, idx) => (
                            <ServiceCard
                              key={service.id}
                              service={service}
                              index={idx}
                              onBook={(svc) => navigate(`/book/${svc.id}`)}
                            />
                          ))}
                        </div>
                      ) : (
                        <OpenEmptyState
                          icon={<Heart className="w-5 h-5" />}
                          title="No liked looks yet"
                          description="Tap the heart on any style you love and we will keep it organized right here."
                          actionLabel="Explore Services"
                          actionTo="/services?all=true"
                        />
                      )
                    ) : followedAgents.length > 0 ? (
                      <div className="max-w-4xl divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                        {followedAgents.map((agent) => (
                          <div
                            key={agent.id}
                            className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                          >
                            <Link
                              to={`/${agent.slug || agent.id}`}
                              className="flex items-center gap-3.5 min-w-0 group"
                            >
                              <div className="w-12 h-12 rounded-full aspect-square p-[1.5px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shrink-0">
                                <div className="w-full h-full rounded-full aspect-square bg-white dark:bg-[#14121C] overflow-hidden flex items-center justify-center">
                                  {agent.image ? (
                                    <img
                                      src={agent.image}
                                      alt={agent.name}
                                      className="w-full h-full rounded-full aspect-square object-cover"
                                    />
                                  ) : (
                                    <User className="w-5 h-5 text-brand-interactive" />
                                  )}
                                </div>
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm sm:text-base font-bold text-[#191521] dark:text-white group-hover:text-brand-interactive transition-colors truncate">
                                  {agent.name}
                                </p>
                                <div className="flex items-center flex-wrap gap-x-1.5 text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                                  <span className="truncate">
                                    {[agent.specialty, agent.location].filter(Boolean).join(' · ')}
                                  </span>
                                  {agent.rating > 0 && (
                                    <span className="inline-flex items-center gap-0.5 font-semibold text-[#463F54] dark:text-[#C0BBD0] shrink-0">
                                      <span>·</span>
                                      <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
                                      <span className="tabular-nums">{agent.rating.toFixed(1)}</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </Link>

                            <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic(8);
                                    setActiveChatTarget({
                                      agentId: agent.id,
                                      agentName: agent.name,
                                      agentAvatar: agent.image,
                                      customerId: user?.id,
                                      customerName: currentUser?.name || 'Customer',
                                      customerAvatar: currentUser?.avatar,
                                    });
                                  }}
                                  className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[38px] px-4 py-1.5 rounded-full bg-brand-interactive text-white hover:bg-[#5B2B8E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span>Message</span>
                                </button>

                                <Link
                                  to={`/${agent.slug || agent.id}`}
                                  onClick={() => triggerHaptic(8)}
                                  className="min-h-[44px] sm:min-h-[38px] px-4 py-1.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-xs font-semibold text-[#191521] dark:text-white inline-flex items-center justify-center transition-all active:scale-95"
                                >
                                  View Profile
                                </Link>
                              </div>

                              <button
                                type="button"
                                disabled={unfollowingId === agent.id}
                                onClick={() => void handleUnfollowSpecialist(agent)}
                                className="self-start sm:self-end text-[11px] font-semibold text-[#6E677D] dark:text-[#9690A6] hover:text-rose-600 inline-flex items-center gap-1 py-0.5 transition-colors cursor-pointer"
                                title={`Unfollow ${agent.name}`}
                              >
                                <UserCheck className="w-3 h-3" />
                                <span>Following · Tap to unfollow</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <OpenEmptyState
                        icon={<Users className="w-5 h-5" />}
                        title="You are not following any beauty agents yet"
                        description="Follow your favorite makeup artists, hairstylists, and nail techs to message and rebook them in one tap."
                        actionLabel="Browse Beauty Agents"
                        actionTo="/agents?all=true"
                      />
                    )}
                  </section>
                )}

                {/* VIEW 4: RECEIPTS, WALLET & REFUNDS */}
                {activeSection === 'wallet' && (
                  <CustomerWalletView
                    bookings={bookings}
                    transactions={transactions}
                    payingBookingId={payingBookingId}
                    onPayNow={(b) => void handlePayBookingNow(b)}
                    onClaimRefund={(b) => setRefundModalBooking(b)}
                    onInspectBooking={(b, receiptLayoutId) =>
                      setInspectedBooking({ booking: b, layoutId: receiptLayoutId })
                    }
                  />
                )}

                {/* VIEW 5: PROFILE & DOORSTEP ADDRESS */}
                {activeSection === 'account' && (
                  <CustomerProfileEditor
                    defaultOpenLocationFinder={autoOpenLocator}
                    onRequestSignOut={() => setIsSignOutModalOpen(true)}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* SHARED-ELEMENT MORPHING BOOKING DETAIL & RECEIPT SHEET */}
        <BookingDetailSheet
          booking={inspectedBooking?.booking || null}
          layoutId={inspectedBooking?.layoutId}
          alreadyReviewed={
            inspectedBooking
              ? reviewedServiceIds.includes(inspectedBooking.booking.serviceId)
              : false
          }
          isPaying={
            inspectedBooking ? payingBookingId === inspectedBooking.booking.id : false
          }
          onClose={() => setInspectedBooking(null)}
          onPayNow={(b) => void handlePayBookingNow(b)}
          onClaimRefund={(b) => setRefundModalBooking(b)}
          onOpenChat={(b) => setActiveChatBooking(b)}
          onReschedule={() =>
            showSnackbar('Coming soon — message your beauty agent in chat if you need to adjust your time.', 'info')
          }
          onRateVisit={(b) => setBookingToRate(b)}
          onCancelBooking={(b) => setBookingPendingCancel(b)}
        />

        {/* INLINE TACTILE REVIEW SHEET */}
        <RateVisitSheet
          booking={bookingToRate}
          customerId={user?.id || currentUser?.id || ''}
          onClose={() => setBookingToRate(null)}
          onSubmitted={(serviceId) => {
            setReviewedServiceIds((prev) =>
              prev.includes(serviceId) ? prev : [...prev, serviceId]
            );
            showSnackbar('Thank you! Your review has been shared.', 'success');
          }}
        />

        {/* CUSTOM CONFIRMATION MODAL: CANCEL BOOKING */}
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

        {/* RESCHEDULE DATE & TIME MODAL */}
        <RescheduleBookingModal
          booking={bookingToReschedule}
          customerId={user?.id || currentUser?.id || ''}
          customerName={currentUser?.name || 'Customer'}
          onClose={() => setBookingToReschedule(null)}
          onRescheduled={handleBookingRescheduled}
        />

        {/* CUSTOM CONFIRMATION MODAL: SIGN OUT */}
        <ConfirmActionModal
          isOpen={isSignOutModalOpen}
          question="Are you sure you want to sign out?"
          description="You can sign right back in anytime to view your appointments, messages, and saved styles."
          cancelLabel="Go Back"
          confirmLabel="Yes, Sign Out"
          tone="danger"
          isLoading={signingOut}
          onClose={() => setIsSignOutModalOpen(false)}
          onConfirm={() => void handleConfirmLogout()}
        />

        {/* INSTANT BANK REFUND MODAL */}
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
              `Refund sent! Check your bank or wallet balance (Ref: ${refundRef}).`,
              'success'
            );
          }}
        />

        {/* WHATSAPP-STYLE IN-APP CHAT DRAWER */}
        <BookingChatDrawer
          booking={activeChatBooking}
          target={activeChatTarget}
          isOpen={Boolean(activeChatBooking || activeChatTarget)}
          onClose={() => {
            setActiveChatBooking(null);
            setActiveChatTarget(null);
            if (user) {
              void getChatThreadsForUser(user.id, 'customer').then((r) => {
                if (r.data) setChatThreads(r.data);
              });
            }
          }}
          currentUserId={user?.id || currentUser?.id || ''}
          currentUserName={currentUser?.name || 'Customer'}
          currentUserRole="CUSTOMER"
        />

        {/* TWO-WAY EMERGENCY SAFETY SHIELD */}
        {(user?.id || currentUser?.id) && (
          <SafetySosDrawer
            isOpen={Boolean(safetySosBooking)}
            onClose={() => setSafetySosBooking(null)}
            booking={safetySosBooking}
            userId={user?.id || currentUser?.id || ''}
            viewerRole="customer"
            trustedContact={{
              name: currentUser?.emergencyContactName,
              phone: currentUser?.emergencyContactPhone,
              relationship: currentUser?.emergencyContactRelationship,
            }}
            onTrustedContactSaved={refreshProfile}
          />
        )}

        {/* CUSTOMER SUPPORT DESK */}
        <SupportDeskDrawer
          isOpen={isSupportOpen}
          onClose={() => setIsSupportOpen(false)}
          userId={user?.id || currentUser?.id}
          userName={currentUser?.name || 'Customer'}
          userEmail={currentUser?.email || user?.email || undefined}
          userRole="CUSTOMER"
          bookings={bookings}
        />
      </div>
    </LayoutGroup>
  );
};

/* -------------------------------------------------------------------------- */
/* Clean Inline Subcomponents                                                 */
/* -------------------------------------------------------------------------- */

const RailIconButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  badge?: number;
  onClick: () => void;
}> = ({ icon, label, active = false, badge, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent ${active ? 'text-white' : 'text-white/60 hover:text-white hover:bg-white/[0.08]'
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
    {typeof badge === 'number' && badge > 0 && (
      <span className="absolute -top-0.5 -right-0.5 z-20 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums">
        {badge > 9 ? '9+' : badge}
      </span>
    )}
  </button>
);

const CompactJourneyStrip: React.FC<{ booking: Booking }> = ({ booking }) => {
  // Strict monotonic Pay-First order: Requested -> Paid -> Confirmed -> Arrived -> Finished
  const isPaid = booking.paymentStatus === 'paid' || booking.paymentStatus === 'refunded';
  const isConfirmed =
    isPaid &&
    (booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED);
  const isArrived =
    isConfirmed &&
    (Boolean(booking.arrivedAt) || booking.status === BookingStatus.COMPLETED);
  const isCompleted = isPaid && booking.status === BookingStatus.COMPLETED;
  const steps = [
    { label: 'Requested', done: true },
    { label: 'Paid', done: isPaid },
    { label: 'Confirmed', done: isConfirmed },
    { label: 'Arrived', done: isArrived },
    { label: 'Finished', done: isCompleted },
  ];

  return (
    <div className="pt-2 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar">
      {steps.map((step, i) => (
        <React.Fragment key={step.label}>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${step.done
              ? 'text-[#191521] dark:text-white'
              : 'text-[#9A93AA] dark:text-[#6B657A]'
              }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${step.done ? 'bg-brand-interactive' : 'bg-[#D7CEE8] dark:bg-white/20'
                }`}
            />
            <span>{step.label}</span>
          </span>
          {i < steps.length - 1 && (
            <span
              aria-hidden="true"
              className={`h-[1.5px] w-3 sm:w-5 rounded-full shrink-0 ${steps[i + 1].done ? 'bg-brand-interactive/60' : 'bg-[#E5DCF2] dark:bg-white/10'
                }`}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  );
};

const StatusLine: React.FC<{ status: BookingStatus; prefix?: string; expired?: boolean }> = ({
  status,
  prefix,
  expired = false,
}) => {
  const meta = expired
    ? {
        label: 'Expired',
        dotClass: 'bg-[#9AA0A6]',
        textClass: 'text-[#6C757D] dark:text-[#8E8E96]',
      }
    : getStatusPresentation(status);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
      <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden="true" />
      <span className={meta.textClass}>
        {prefix ? `${prefix} · ${meta.label}` : meta.label}
      </span>
    </span>
  );
};

const PaymentStatusTag: React.FC<{
  paymentStatus?: BookingPaymentStatus;
  bookingStatus: BookingStatus;
}> = ({ paymentStatus, bookingStatus }) => {
  if (paymentStatus === 'refund_pending') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        <span>· Refund Ready</span>
      </span>
    );
  }
  if (paymentStatus === 'refunded') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-interactive dark:text-brand-accent">
        <span>· Refunded</span>
      </span>
    );
  }
  if (bookingStatus === BookingStatus.CANCELLED && paymentStatus === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6E677D] dark:text-[#9690A6]">
        <span>· Cancelled late</span>
      </span>
    );
  }
  if (paymentStatus === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        <span>Paid &amp; Protected</span>
      </span>
    );
  }
  if (bookingStatus === BookingStatus.CANCELLED) return null;
  if (bookingStatus === BookingStatus.CONFIRMED) {
    return (
      <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
        · Ready for Payment
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
      · Payment Needed
    </span>
  );
};

const BookingLedgerRow: React.FC<{
  booking: Booking;
  isPaying?: boolean;
  alreadyReviewed?: boolean;
  onInspect: () => void;
  onPayNow?: () => void;
  onClaimRefund?: () => void;
  onRateVisit?: () => void;
  onOpenChat: () => void;
  onRequestReschedule: () => void;
  onRequestCancel: () => void;
  onOpenSafetyShield?: () => void;
}> = ({
  booking,
  isPaying = false,
  alreadyReviewed = false,
  onInspect,
  onPayNow,
  onClaimRefund,
  onRateVisit,
  onOpenChat,
  onRequestReschedule,
  onRequestCancel,
  onOpenSafetyShield,
}) => {
    const prefersReducedMotion = useReducedMotion();
    const isExpiredUnpaid = isUnpaidBookingExpired(booking);
    const isOverduePaid = isPaidBookingOverdue(booking);
    const isActive =
      (booking.status === BookingStatus.PENDING || booking.status === BookingStatus.CONFIRMED) &&
      !isExpiredUnpaid;
    const canClaimRefund = booking.paymentStatus === 'refund_pending';
    const cleanNote = parseCustomerVisibleNotes(booking.notes);
    const rowCountdown = isActive ? formatAppointmentCountdown(booking.date, booking.time) : null;

    return (
      <motion.div
        layoutId={prefersReducedMotion ? undefined : `booking-row-${booking.id}`}
        className={`py-5 space-y-3.5 ${isExpiredUnpaid ? 'opacity-80' : ''}`}
      >
        {/* Top Row: Consistent 4:3 Media + Clear Title, Prominent Date/Time & Price */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onInspect();
          }}
          className="w-full flex items-start gap-3.5 sm:gap-4 text-left group cursor-pointer focus-visible:outline-none"
        >
          <div className="w-28 sm:w-36 aspect-[4/3] rounded-2xl overflow-hidden shrink-0 bg-brand-surface dark:bg-[#201D29]">
            {booking.serviceImage ? (
              <img
                src={getOptimizedImageUrl(booking.serviceImage, { width: 320, quality: 78 })}
                alt={booking.serviceName}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            ) : (
              <div className="w-full h-full bg-brand-interactive/12 text-brand-interactive font-bold text-lg flex items-center justify-center">
                {booking.serviceName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[15px] sm:text-base font-bold text-[#191521] dark:text-white group-hover:text-brand-interactive transition-colors leading-snug line-clamp-2">
                {booking.serviceName}
              </h3>
              {/* Keep price inside Pay Now button when unpaid & active so it never sits stranded above the button */}
              {!(isActive && booking.paymentStatus !== 'paid' && onPayNow) && (
                <span className="text-[15px] sm:text-base font-extrabold tabular-nums text-brand-primary dark:text-white shrink-0">
                  ₦{Math.round(booking.price || 0).toLocaleString()}
                </span>
              )}
            </div>

            {/* Prominent Date & Time Row matching Price visual weight */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm sm:text-[15px] font-extrabold tracking-tight text-[#191521] dark:text-white tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                <span>{formatHumanDate(booking.date)}</span>
              </span>
              {booking.time && (
                <>
                  <span aria-hidden="true" className="text-brand-interactive/45">·</span>
                  <span className="inline-flex items-center gap-1 text-brand-primary dark:text-brand-accent">
                    <Clock className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                    <span>{formatHumanTime(booking.time)}</span>
                  </span>
                </>
              )}
              {rowCountdown && (
                <span className="text-xs font-semibold text-brand-interactive dark:text-brand-accent">
                  · {rowCountdown}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <StatusLine status={booking.status} expired={isExpiredUnpaid} />
              {!isExpiredUnpaid && (
                <PaymentStatusTag
                  paymentStatus={booking.paymentStatus}
                  bookingStatus={booking.status}
                />
              )}
              {isExpiredUnpaid && (
                <span className="text-xs font-medium text-[#6E677D] dark:text-[#9690A6]">
                  · Unpaid
                </span>
              )}
            </div>

            <p className="text-xs sm:text-[13px] text-[#5E586B] dark:text-[#A09BAE] leading-snug">
              with <span className="font-semibold text-[#191521] dark:text-white">{booking.agentName}</span>
            </p>

            {isOverduePaid && (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                Scheduled time passed · Message your beauty agent in chat
              </p>
            )}

            {booking.arrivedAt && booking.status === BookingStatus.CONFIRMED && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Beauty Agent arrived · In progress</span>
              </p>
            )}

            {cleanNote && (
              <p className="text-xs text-[#6E677D] dark:text-[#8E899E] truncate">
                {cleanNote}
              </p>
            )}
          </div>
        </button>

        {/* Full-Width Mobile-First Action Rows (Max 2 buttons per row; secondary links cleanly below) */}
        {isActive && (
          <div className="space-y-2 sm:pl-[160px]">
            <div className="flex items-center gap-2">
              {booking.paymentStatus !== 'paid' && onPayNow ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    onPayNow();
                  }}
                  disabled={isPaying}
                  className="flex-1 sm:flex-none min-h-[40px] px-4 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 disabled:opacity-60 cursor-pointer shadow-sm"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>
                    {isPaying
                      ? 'Opening...'
                      : `Pay Now · ₦${Math.round(booking.price || 0).toLocaleString()}`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onOpenChat();
                  }}
                  className="flex-1 sm:flex-none min-h-[40px] px-4 py-1.5 rounded-full bg-brand-interactive/10 text-brand-interactive hover:bg-brand-interactive hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Chat</span>
                </button>
              )}

              {booking.paymentStatus !== 'paid' && onPayNow ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onOpenChat();
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-full bg-brand-interactive/10 text-brand-interactive hover:bg-brand-interactive hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Chat</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onRequestReschedule();
                  }}
                  className="flex-1 sm:flex-none min-h-[40px] px-4 py-1.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-xs font-semibold text-[#191521] dark:text-white hover:bg-brand-interactive hover:text-white inline-flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                >
                  Reschedule
                </button>
              )}
            </div>

            <div className="flex items-center gap-4 pt-0.5 text-xs">
              {booking.status === BookingStatus.CONFIRMED &&
                booking.paymentStatus === 'paid' &&
                onOpenSafetyShield && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      onOpenSafetyShield();
                    }}
                    className="min-h-[34px] font-semibold text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Safety Shield</span>
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onRequestCancel();
                }}
                className="min-h-[34px] font-semibold text-[#6E677D] hover:text-rose-600 transition-colors cursor-pointer"
              >
                Cancel Visit
              </button>
            </div>
          </div>
        )}

        {!isActive && (
          <div className="space-y-2 sm:pl-[160px]">
            {/* Primary Past-Visit Action Row (strictly max 2 buttons per horizontal row) */}
            <div className="flex items-center gap-2">
              {canClaimRefund && onClaimRefund ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    onClaimRefund();
                  }}
                  className="flex-1 sm:flex-none min-h-[40px] px-4 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-sm"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Claim Refund</span>
                </button>
              ) : booking.status === BookingStatus.COMPLETED && !alreadyReviewed && onRateVisit ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onRateVisit();
                  }}
                  className="flex-1 sm:flex-none min-h-[40px] px-4 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500 hover:text-white text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                >
                  <Star className="w-3.5 h-3.5 fill-current" />
                  <span>Rate Visit</span>
                </button>
              ) : booking.serviceId ? (
                <Link
                  to={`/book/${booking.serviceId}`}
                  onClick={() => triggerHaptic(8)}
                  className="flex-1 sm:flex-none min-h-[40px] px-4 py-1.5 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-semibold inline-flex items-center justify-center transition-all active:scale-95"
                >
                  Book Again
                </Link>
              ) : null}

              {(canClaimRefund || (booking.status === BookingStatus.COMPLETED && !alreadyReviewed && onRateVisit)) &&
              booking.serviceId ? (
                <Link
                  to={`/book/${booking.serviceId}`}
                  onClick={() => triggerHaptic(8)}
                  className="min-h-[40px] px-4 py-1.5 rounded-full bg-brand-interactive/10 text-brand-interactive hover:bg-brand-interactive hover:text-white text-xs font-semibold inline-flex items-center justify-center transition-all active:scale-95"
                >
                  Book Again
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onOpenChat();
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-xs font-semibold text-[#191521] dark:text-white hover:bg-brand-interactive hover:text-white inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Chat</span>
                </button>
              )}
            </div>

            {/* Quiet Secondary Row for Chat / Reviewed state */}
            <div className="flex items-center gap-4 pt-0.5 text-xs">
              {(canClaimRefund || (booking.status === BookingStatus.COMPLETED && !alreadyReviewed && onRateVisit)) &&
                booking.serviceId && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      onOpenChat();
                    }}
                    className="min-h-[32px] font-semibold text-[#6E677D] dark:text-[#9690A6] hover:text-brand-interactive inline-flex items-center gap-1 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>View Chat</span>
                  </button>
                )}

              {booking.status === BookingStatus.COMPLETED && alreadyReviewed && (
                <span className="min-h-[32px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Reviewed</span>
                </span>
              )}
            </div>
          </div>
        )}
      </motion.div>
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
    <ChevronRight className="w-4 h-4 text-[#8C859B] shrink-0 group-hover:text-brand-interactive transition-colors" />
  </button>
);

const OpenEmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel: string;
  actionTo: string;
}> = ({ icon, title, description, actionLabel, actionTo }) => (
  <div className="py-14 border-y border-[#E5DCF2] dark:border-white/[0.08] flex flex-col items-start sm:items-center sm:text-center">
    <div className="w-11 h-11 rounded-full aspect-square bg-brand-interactive/12 text-brand-interactive flex items-center justify-center mb-4">
      {icon}
    </div>
    <h3 className="text-base sm:text-lg font-bold text-[#191521] dark:text-white">
      {title}
    </h3>
    <p className="text-sm text-[#5E586B] dark:text-[#A09BAE] max-w-md mt-1 mb-5 leading-relaxed">
      {description}
    </p>
    <Link
      to={actionTo}
      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-[0_8px_20px_-4px_rgba(108,53,166,0.42)] transition-all active:scale-95"
    >
      <span>{actionLabel}</span>
      <ArrowUpRight className="w-4 h-4" />
    </Link>
  </div>
);

export default CustomerDashboard;
