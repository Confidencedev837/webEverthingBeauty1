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
  Bookmark,
  User,
  LogOut,
  MapPin,
  Star,
  ArrowUpRight,
  RefreshCw,
  MessageSquare,
  HelpCircle,
  Search,
  X,
  LocateFixed,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  ChevronRight,
  UserCheck,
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
import {
  KineticVisitsIcon,
  KineticMessagesIcon,
  KineticSavedIcon,
  KineticWalletIcon,
  KineticProfileIcon,
  KineticCompletedIcon,
  AnimatedVisitsEmptyScene,
  AnimatedHistoryEmptyScene,
  AnimatedMessagesEmptyScene,
  AnimatedSavedEmptyScene,
  AnimatedFollowingEmptyScene,
} from '../components/customer/CustomerMotionIcons';
import { SERVICE_CATEGORY_VISUALS } from '../components/ServiceCategoryShelf';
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
    renderIcon: (isActive: boolean) => React.ReactNode;
    badge?: number;
  }> = [
      {
        id: 'visits',
        label: 'Visits',
        mobileLabel: 'Visits',
        renderIcon: (isActive) => (
          <KineticVisitsIcon active={isActive} className="w-[19px] h-[19px]" />
        ),
        badge: activeBookings.length > 0 ? activeBookings.length : undefined,
      },
      {
        id: 'messages',
        label: 'Messages',
        mobileLabel: 'Chats',
        renderIcon: (isActive) => (
          <KineticMessagesIcon active={isActive} className="w-[19px] h-[19px]" />
        ),
        badge: unreadMessagesTotal > 0 ? unreadMessagesTotal : undefined,
      },
      {
        id: 'saved',
        label: 'Saved',
        mobileLabel: 'Saved',
        renderIcon: (isActive) => (
          <KineticSavedIcon active={isActive} className="w-[19px] h-[19px]" />
        ),
        badge:
          favoriteServices.length + likedServices.length > 0
            ? favoriteServices.length + likedServices.length
            : undefined,
      },
      {
        id: 'wallet',
        label: 'Wallet',
        mobileLabel: 'Wallet',
        renderIcon: (isActive) => (
          <KineticWalletIcon active={isActive} className="w-[19px] h-[19px]" />
        ),
        badge: claimableRefundBooking ? 1 : undefined,
      },
      {
        id: 'account',
        label: 'Profile',
        mobileLabel: 'Profile',
        renderIcon: (isActive) => (
          <KineticProfileIcon active={isActive} className="w-[19px] h-[19px]" />
        ),
      },
    ];

  const panelVariants = {
    enter: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 0 }
        : { opacity: 0, x: dir * 22, scale: 0.988 },
    center: {
      opacity: 1,
      x: 0,
      scale: 1,
      transition: {
        opacity: { duration: 0.22, ease: 'easeOut' as const },
        x: IOS_PANEL_SPRING,
        scale: IOS_PANEL_SPRING,
      },
    },
    exit: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 0, transition: { duration: 0.14 } }
        : {
            opacity: 0,
            x: dir * -16,
            scale: 0.99,
            transition: { duration: 0.16, ease: 'easeIn' as const },
          },
  };

  const quickRebookCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: Booking[] = [];
    for (const item of completedBookings) {
      if (!item.serviceId || seen.has(item.serviceId)) continue;
      seen.add(item.serviceId);
      list.push(item);
      if (list.length >= 2) break;
    }
    return list;
  }, [completedBookings]);

  const savedVisualPreview = useMemo(() => {
    const combined: Service[] = [];
    const seen = new Set<string>();
    for (const svc of [...favoriteServices, ...likedServices]) {
      if (seen.has(svc.id)) continue;
      seen.add(svc.id);
      combined.push(svc);
      if (combined.length >= 4) break;
    }
    return combined;
  }, [favoriteServices, likedServices]);

  const spotlightCountdown = spotlightBooking
    ? getAppointmentCountdown(spotlightBooking.date, spotlightBooking.time)
    : null;

  return (
    <div className="min-h-screen bg-[#FAF8FD] dark:bg-[#0D0C11] text-[#191521] dark:text-white pt-16 md:pt-20 lg:pt-24 pb-28 lg:pb-16 relative overflow-x-clip">
      {/* Soft Ambient Crown Wash with Subtle Warm Gold Accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-6xl h-72 bg-gradient-to-b from-brand-interactive/[0.09] via-amber-400/[0.05] to-transparent dark:from-brand-interactive/[0.16] dark:via-amber-400/[0.045] blur-3xl"
      />

      {/* MOBILE STICKY 5-TAB MORPHING DOCK (Zero horizontal overflow at 360px, scoped LayoutGroup) */}
      <div className="lg:hidden sticky top-16 md:top-20 z-30 bg-[#FAF8FD]/90 dark:bg-[#0D0C11]/90 backdrop-blur-xl border-b border-[#E7DFF3] dark:border-white/[0.08]">
        <LayoutGroup id="cust-mobile-dock">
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
                  className={`relative min-h-[50px] rounded-2xl flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive ${isActive
                    ? 'text-brand-primary dark:text-white'
                    : 'text-[#6D667B] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white'
                    }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="cust-mobile-nav-pill"
                      transition={IOS_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0.5 rounded-2xl bg-brand-interactive/[0.12] dark:bg-brand-interactive/25 border border-brand-interactive/20 dark:border-brand-accent/25"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center justify-center">
                    <span
                      className={
                        isActive ? 'text-brand-interactive dark:text-brand-accent' : ''
                      }
                    >
                      {dest.renderIcon(isActive)}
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
        </LayoutGroup>
      </div>

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 lg:pt-2">
        {/* MAIN CLEAN WORKSPACE (Single clear navigation dock, zero duplicated rails) */}
        <div className="min-w-0">
          {/* 1. Calm Editorial Header */}
          <header className="pb-5 sm:pb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => navigateSection('account')}
                title="Edit profile photo and details"
                aria-label="Edit profile photo and details"
                className="w-12 h-12 sm:w-14 sm:h-14 aspect-square rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F59E0B] shrink-0 transition-transform hover:scale-[1.03] active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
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
                    : currentUser?.address || savedPinLabel
                      ? `Doorstep ready · ${savedPinLabel || currentUser?.address}`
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
                className="flex-1 sm:flex-none min-h-[44px] px-6 py-2.5 rounded-full bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-[0_8px_22px_-4px_rgba(108,53,166,0.42)] transition-all active:scale-95 whitespace-nowrap"
              >
                <span>Book a Service</span>
                <ArrowUpRight className="w-4 h-4 text-amber-300" />
              </Link>
            </div>
          </header>

          {/* 1B. DESKTOP UNIFIED MORPHING WORKSPACE DOCK (One clear bar replaces old duplicate left rail + top tabs) */}
          <div className="hidden lg:flex items-center justify-between gap-4 mb-6">
            <LayoutGroup id="cust-desktop-dock">
              <nav
                aria-label="Dashboard sections"
                className="inline-flex items-center gap-1 p-1.5 rounded-full bg-white/95 dark:bg-[#16141F]/95 border border-[#E5DCF2] dark:border-white/[0.09] shadow-[0_8px_24px_-12px_rgba(50,16,77,0.16)] dark:shadow-[0_10px_28px_-12px_rgba(0,0,0,0.65)]"
              >
                {navDestinations.map((dest) => {
                  const isActive = activeSection === dest.id;
                  return (
                    <motion.button
                      key={dest.id}
                      type="button"
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                      onClick={() => navigateSection(dest.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative min-h-[44px] px-4 py-2 rounded-full text-[13.5px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive ${isActive
                        ? 'text-white'
                        : 'text-[#5E586B] dark:text-[#A09BAE] hover:text-[#191521] dark:hover:text-white'
                        }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="cust-desktop-dock-pill"
                          transition={IOS_SPRING}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-gradient-to-r from-[#6C35A6] to-[#562688] shadow-[0_6px_16px_-4px_rgba(108,53,166,0.52)]"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center justify-center">
                        {dest.renderIcon(isActive)}
                      </span>
                      <span className="relative z-10">{dest.label}</span>
                      {typeof dest.badge === 'number' && dest.badge > 0 && (
                        <span
                          className={`relative z-10 min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums inline-flex items-center justify-center ${isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-brand-interactive/[0.12] dark:bg-brand-accent/20 text-brand-interactive dark:text-brand-accent'
                            }`}
                        >
                          {dest.badge > 99 ? '99+' : dest.badge}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </nav>
            </LayoutGroup>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setIsSupportOpen(true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/[0.09] text-xs font-semibold text-[#4E475C] dark:text-[#C4BED2] hover:text-brand-interactive hover:border-brand-interactive/40 inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
              >
                <Headphones className="w-4 h-4 text-brand-interactive dark:text-brand-accent" />
                <span>Help &amp; Support</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setIsSignOutModalOpen(true);
                }}
                aria-label="Sign Out"
                title="Sign Out"
                className="min-h-[44px] min-w-[44px] rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/[0.09] text-[#6E677D] dark:text-[#A09BAE] hover:text-rose-600 hover:border-rose-400/40 inline-flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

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

            {/* 3. Expressive Interactive Kinetic Bento Strip (2x2 mobile / 4-col desktop) */}
            <section
              aria-label="Account overview"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-7"
            >
              {[
                {
                  id: 'kpi-upcoming',
                  value: loading ? '—' : String(activeBookings.length),
                  label: 'Upcoming visits',
                  hint:
                    activeBookings.length > 0
                      ? spotlightCountdown || 'Scheduled'
                      : 'Ready to book',
                  isSelected: activeSection === 'visits' && visitsSubTab === 'upcoming',
                  iconWell:
                    'bg-brand-interactive/[0.12] dark:bg-brand-interactive/25 text-brand-interactive dark:text-brand-accent',
                  icon: (
                    <KineticVisitsIcon
                      active={activeSection === 'visits' && visitsSubTab === 'upcoming'}
                      className="w-5 h-5"
                    />
                  ),
                  onClick: () => navigateSection('visits', { visitsSub: 'upcoming' }),
                },
                {
                  id: 'kpi-completed',
                  value: loading ? '—' : String(completedBookings.length),
                  label: 'Completed visits',
                  hint:
                    completedBookings.length > 0
                      ? 'Tap to rebook or rate'
                      : 'Your visit history',
                  isSelected: activeSection === 'visits' && visitsSubTab === 'history',
                  iconWell:
                    'bg-emerald-500/[0.12] dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400',
                  icon: (
                    <KineticCompletedIcon
                      active={activeSection === 'visits' && visitsSubTab === 'history'}
                      className="w-5 h-5"
                    />
                  ),
                  onClick: () => navigateSection('visits', { visitsSub: 'history' }),
                },
                {
                  id: 'kpi-messages',
                  value: loading
                    ? '—'
                    : String(unreadMessagesTotal > 0 ? unreadMessagesTotal : chatThreads.length),
                  label: unreadMessagesTotal > 0 ? 'Unread messages' : 'Conversations',
                  hint:
                    unreadMessagesTotal > 0
                      ? 'Tap to reply now'
                      : 'Direct Beauty Agent chat',
                  isSelected: activeSection === 'messages',
                  iconWell:
                    'bg-violet-500/[0.12] dark:bg-violet-500/20 text-brand-interactive dark:text-brand-accent',
                  icon: (
                    <KineticMessagesIcon
                      active={activeSection === 'messages' || unreadMessagesTotal > 0}
                      className="w-5 h-5"
                    />
                  ),
                  onClick: () => navigateSection('messages'),
                },
                {
                  id: 'kpi-wallet',
                  value: loading ? '—' : `₦${completedValue.toLocaleString()}`,
                  label: 'Escrow & paid',
                  hint: claimableRefundBooking
                    ? 'Refund ready to claim'
                    : 'Protected by Paystack',
                  isSelected: activeSection === 'wallet',
                  iconWell:
                    'bg-amber-500/15 dark:bg-amber-400/20 text-amber-600 dark:text-amber-300',
                  icon: (
                    <KineticWalletIcon
                      active={activeSection === 'wallet' || Boolean(claimableRefundBooking)}
                      className="w-5 h-5"
                    />
                  ),
                  onClick: () => navigateSection('wallet'),
                },
              ].map((tile, idx) => (
                <motion.button
                  key={tile.id}
                  type="button"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.34,
                    delay: idx * 0.04,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                  onClick={tile.onClick}
                  className={`group relative text-left rounded-3xl p-4 sm:p-5 bg-white dark:bg-[#16141F] border transition-all cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive ${
                    tile.isSelected
                      ? 'border-brand-interactive/55 dark:border-brand-accent/55 shadow-[0_12px_28px_-12px_rgba(108,53,166,0.28)]'
                      : 'border-[#E7DFF3] dark:border-white/[0.08] hover:border-brand-interactive/35 shadow-[0_6px_18px_-12px_rgba(50,16,77,0.12)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <span
                      className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105 ${tile.iconWell}`}
                    >
                      {tile.icon}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#A49DB5] group-hover:text-brand-interactive group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                  </div>
                  <div className="text-xl sm:text-2xl font-extrabold tabular-nums leading-none text-[#191521] dark:text-white truncate">
                    {tile.value}
                  </div>
                  <div className="text-xs sm:text-[13px] font-semibold text-[#3C364A] dark:text-[#D5D0E2] mt-1.5 truncate">
                    {tile.label}
                  </div>
                  <div className="text-[11px] font-medium text-[#756E85] dark:text-[#8E88A0] mt-0.5 truncate">
                    {tile.hint}
                  </div>
                </motion.button>
              ))}
            </section>

            {/* 4. MORPHING WORKSPACE CONTENT PANELS */}
            <AnimatePresence mode="wait" initial={false} custom={sectionDirection}>
              <motion.div
                key={activeSection}
                custom={sectionDirection}
                variants={panelVariants}
                initial="enter"
                animate="center"
                exit="exit"
              >
                {/* VIEW 1: VISITS (Upcoming Spotlight + Quick Book + Past Visits + Streamlined Right Column) */}
                {activeSection === 'visits' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
                    <div className="lg:col-span-8 min-w-0 space-y-6">
                      {/* Scoped Segmented Morph Switch: Upcoming | Past Visits */}
                      <div className="flex items-center justify-between gap-3">
                        <LayoutGroup id="cust-visits-subtabs">
                          <div
                            role="tablist"
                            aria-label="Visit timeline"
                            className="inline-flex items-center gap-1 p-1.5 rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/[0.08] shadow-sm"
                          >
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
                                  role="tab"
                                  aria-selected={selected}
                                  onClick={() => navigateSection('visits', { visitsSub: sub.id })}
                                  className={`relative min-h-[40px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive ${selected
                                    ? 'text-white'
                                    : 'text-[#5E586B] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white'
                                    }`}
                                >
                                  {selected && (
                                    <motion.span
                                      layoutId="cust-visits-subtab"
                                      transition={IOS_SPRING}
                                      aria-hidden="true"
                                      className="absolute inset-0 rounded-full bg-brand-interactive shadow-sm"
                                    />
                                  )}
                                  <span className="relative z-10">{sub.label}</span>
                                  <span
                                    className={`relative z-10 text-[11px] font-bold tabular-nums ${selected ? 'text-white/85' : 'opacity-70'
                                      }`}
                                  >
                                    {sub.count}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </LayoutGroup>
                      </div>

                      {loading ? (
                        <div className="space-y-5 animate-pulse">
                          <div className="h-56 rounded-3xl bg-white dark:bg-white/[0.04]" />
                          <div className="h-24 rounded-3xl bg-brand-interactive/[0.04] dark:bg-white/[0.03]" />
                        </div>
                      ) : (
                        <AnimatePresence mode="wait" initial={false}>
                          {visitsSubTab === 'upcoming' ? (
                            <motion.div
                              key="visits-upcoming-panel"
                              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                              className="space-y-7"
                            >
                              {spotlightBooking ? (
                                <>
                                  {/* SINGLE HERO FOCAL SURFACE: Next Appointment with Live Animated Journey */}
                                  <motion.section
                                    initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.985 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    transition={IOS_PANEL_SPRING}
                                    aria-label="Next appointment"
                                    className="relative overflow-hidden rounded-[2rem] bg-white dark:bg-[#16141F] p-5 sm:p-6 shadow-[0_18px_44px_-14px_rgba(50,16,77,0.16)] dark:shadow-[0_20px_48px_-16px_rgba(0,0,0,0.72)] border border-[#E6DCF3] dark:border-white/[0.09]"
                                  >
                                    {/* Subtle Ambient Corner Wash */}
                                    <div
                                      aria-hidden="true"
                                      className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full bg-gradient-to-br from-brand-interactive/15 via-amber-400/[0.12] to-transparent blur-2xl"
                                    />
                                    <span
                                      aria-hidden="true"
                                      className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-amber-400 via-brand-interactive to-brand-accent"
                                    />

                                    {/* Top Status Line */}
                                    <div className="relative flex flex-wrap items-center justify-between gap-2 pb-3">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <StatusLine status={spotlightBooking.status} prefix="Next visit" />
                                        <PaymentStatusTag
                                          paymentStatus={spotlightBooking.paymentStatus}
                                          bookingStatus={spotlightBooking.status}
                                        />
                                      </div>
                                    </div>

                                    {/* High-Prominence Schedule (Date & Time) + Price Header — Equal Typographic Weight */}
                                    <div className="relative pb-4 border-b border-[#EFE9F7] dark:border-white/[0.08] flex items-start justify-between gap-4">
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

                                    {/* Clickable Main Summary -> Morphs into BookingDetailSheet via OriginMorphModal */}
                                    <div
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => {
                                        triggerHaptic(10);
                                        setInspectedBooking({
                                          booking: spotlightBooking,
                                        });
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          setInspectedBooking({
                                            booking: spotlightBooking,
                                          });
                                        }
                                      }}
                                      className="relative pt-4 flex items-start gap-4 group/spotlight cursor-pointer focus-visible:outline-none"
                                    >
                                      {spotlightBooking.serviceImage ? (
                                        <img
                                          src={getOptimizedImageUrl(spotlightBooking.serviceImage, {
                                            width: 260,
                                            quality: 80,
                                          })}
                                          alt={spotlightBooking.serviceName}
                                          className="w-[72px] h-[72px] sm:w-[88px] sm:h-[88px] rounded-2xl object-cover shrink-0 bg-brand-surface dark:bg-[#201D29] shadow-sm group-hover/spotlight:scale-[1.03] transition-transform duration-300"
                                        />
                                      ) : (
                                        <div className="w-[72px] h-[72px] sm:w-[88px] sm:h-[88px] rounded-2xl bg-brand-interactive/[0.12] text-brand-interactive flex items-center justify-center font-bold text-lg shrink-0">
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

                                        {spotlightBooking.arrivedAt &&
                                          spotlightBooking.status === BookingStatus.CONFIRMED && (
                                            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5 pt-0.5">
                                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                              <span>
                                                Beauty Agent arrived · Session in progress
                                              </span>
                                            </p>
                                          )}
                                      </div>
                                    </div>

                                    {/* Animated Spring Journey Progress Tracker */}
                                    <AnimatedJourneyTracker booking={spotlightBooking} />

                                    {/* Clean Google-Style Pill Action Bar (Strict max 2 buttons per horizontal row) */}
                                    <div className="relative mt-5 pt-4 border-t border-[#EFE9F7] dark:border-white/[0.08] space-y-2.5">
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

                                  {/* Additional Upcoming Visits — Clean Rows */}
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
                                </>
                              ) : (
                                <>
                                  {/* Animated Multi-Layer Upcoming Empty Scene */}
                                  <AnimatedEmptyState
                                    scene={<AnimatedVisitsEmptyScene />}
                                    title="Ready for your next look?"
                                    description="Pick a beauty service whenever you are ready and a vetted beauty agent comes right to your doorstep."
                                    actionLabel="Book a Service"
                                    actionTo="/services?all=true"
                                  />

                                  {/* 1-Tap Quick Rebook (only when the customer has completed visits) */}
                                  {quickRebookCandidates.length > 0 && (
                                    <section aria-label="Quick rebook recent visits" className="space-y-3">
                                      <div className="flex items-baseline justify-between gap-2">
                                        <h2 className="text-sm font-bold text-[#191521] dark:text-white">
                                          Book your favorites again
                                        </h2>
                                        <button
                                          type="button"
                                          onClick={() => navigateSection('visits', { visitsSub: 'history' })}
                                          className="text-xs font-semibold text-brand-interactive hover:underline cursor-pointer"
                                        >
                                          See all past visits
                                        </button>
                                      </div>
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        {quickRebookCandidates.map((item) => (
                                          <div
                                            key={item.id}
                                            className="rounded-3xl bg-white dark:bg-[#16141F] border border-[#E7DFF3] dark:border-white/[0.08] p-3.5 flex items-center justify-between gap-3 shadow-sm"
                                          >
                                            <div className="flex items-center gap-3 min-w-0">
                                              <div className="w-14 h-14 rounded-2xl overflow-hidden bg-brand-surface dark:bg-[#201D29] shrink-0">
                                                {item.serviceImage ? (
                                                  <img
                                                    src={getOptimizedImageUrl(item.serviceImage, {
                                                      width: 160,
                                                      quality: 78,
                                                    })}
                                                    alt={item.serviceName}
                                                    className="w-full h-full object-cover"
                                                  />
                                                ) : (
                                                  <div className="w-full h-full flex items-center justify-center text-brand-interactive font-bold">
                                                    {item.serviceName.slice(0, 1).toUpperCase()}
                                                  </div>
                                                )}
                                              </div>
                                              <div className="min-w-0">
                                                <p className="text-sm font-bold text-[#191521] dark:text-white truncate">
                                                  {item.serviceName}
                                                </p>
                                                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                                                  with {item.agentName} · ₦{Math.round(item.price || 0).toLocaleString()}
                                                </p>
                                              </div>
                                            </div>
                                            <Link
                                              to={`/book/${item.serviceId}`}
                                              onClick={() => triggerHaptic(8)}
                                              className="shrink-0 min-h-[40px] px-4 py-2 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-semibold inline-flex items-center justify-center active:scale-95 transition-all"
                                            >
                                              Rebook
                                            </Link>
                                          </div>
                                        ))}
                                      </div>
                                    </section>
                                  )}

                                  {/* Visual Category Quick-Book Launcher (Zero dead voids — Studio Cutout Cards) */}
                                  <section aria-label="Quick book by category" className="space-y-3">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <div>
                                        <h2 className="text-sm sm:text-[15px] font-bold text-[#191521] dark:text-white">
                                          Jump straight into a category
                                        </h2>
                                        <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                                          Tap any category to explore doorstep styles ready near you.
                                        </p>
                                      </div>
                                      <Link
                                        to="/services?all=true"
                                        className="text-xs font-semibold text-brand-interactive hover:underline inline-flex items-center gap-0.5 shrink-0"
                                      >
                                        <span>All services</span>
                                        <ArrowUpRight className="w-3.5 h-3.5" />
                                      </Link>
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                      {SERVICE_CATEGORY_VISUALS.map((card, idx) => (
                                        <motion.button
                                          key={card.id}
                                          type="button"
                                          whileHover={prefersReducedMotion ? undefined : { y: -3 }}
                                          whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                                          transition={IOS_SPRING}
                                          onClick={() => {
                                            triggerHaptic(8);
                                            navigate(
                                              `/services?category=${encodeURIComponent(card.id)}&all=true`
                                            );
                                          }}
                                          className={`group relative text-left overflow-hidden rounded-[1.5rem] h-[112px] sm:h-[118px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive ${card.lightBg} ${card.darkBg} ${
                                            idx === SERVICE_CATEGORY_VISUALS.length - 1
                                              ? 'col-span-2 sm:col-span-2'
                                              : ''
                                          }`}
                                        >
                                          <div className="relative z-10 p-3.5 max-w-[66%] flex flex-col justify-between h-full">
                                            <div>
                                              <span
                                                className={`block text-[14px] sm:text-[15px] font-bold tracking-tight leading-snug ${card.lightText} ${card.darkText}`}
                                              >
                                                {card.shelfTitle}
                                              </span>
                                              <span
                                                className={`block text-[11px] font-medium leading-snug mt-0.5 opacity-80 ${card.lightText} ${card.darkText}`}
                                              >
                                                {card.shelfHint}
                                              </span>
                                            </div>
                                            <span
                                              className={`inline-flex items-center gap-1 text-[11px] font-bold ${card.lightText} ${card.darkText}`}
                                            >
                                              <span>Explore</span>
                                              <ArrowUpRight className="w-3 h-3 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                                            </span>
                                          </div>

                                          <img
                                            src={card.image}
                                            alt={card.shelfTitle}
                                            loading="lazy"
                                            decoding="async"
                                            className={`absolute w-auto object-contain object-bottom pointer-events-none select-none transition-transform duration-300 group-hover:scale-105 ${
                                              card.shelfImageClass.includes('bottom-') ? '' : 'bottom-0'
                                            } ${
                                              card.shelfImageClass.includes('max-w-') ? '' : 'max-w-[54%]'
                                            } ${card.shelfImageClass}`}
                                          />
                                        </motion.button>
                                      ))}
                                    </div>
                                  </section>
                                </>
                              )}
                            </motion.div>
                          ) : (
                            /* Past Visits Sub-View */
                            <motion.div
                              key="visits-history-panel"
                              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                            >
                              {historyBookings.length > 0 ? (
                                <div className="space-y-4">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <LayoutGroup id="cust-history-filters">
                                      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/[0.08] self-start">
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
                                              className={`relative min-h-[36px] px-3.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${selected
                                                ? 'text-white'
                                                : 'text-[#5E586B] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white'
                                                }`}
                                            >
                                              {selected && (
                                                <motion.span
                                                  layoutId="cust-history-filter"
                                                  transition={IOS_SPRING}
                                                  className="absolute inset-0 rounded-full bg-brand-interactive shadow-sm"
                                                  aria-hidden="true"
                                                />
                                              )}
                                              <span className="relative z-10">{opt.label}</span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </LayoutGroup>

                                    {historyBookings.length > 2 && (
                                      <div className="relative w-full sm:w-56">
                                        <Search className="w-3.5 h-3.5 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                        <input
                                          type="text"
                                          value={historyQuery}
                                          onChange={(e) => setHistoryQuery(e.target.value)}
                                          placeholder="Search past visits..."
                                          aria-label="Search past visits"
                                          className="w-full min-h-[40px] pl-9 pr-8 py-1.5 rounded-full bg-white dark:bg-white/[0.05] border border-[#E5DCF2] dark:border-white/10 text-base sm:text-xs font-medium text-[#191521] dark:text-white placeholder:text-[#8C859B] outline-none focus:border-brand-interactive"
                                        />
                                        {historyQuery && (
                                          <button
                                            type="button"
                                            onClick={() => setHistoryQuery('')}
                                            aria-label="Clear search"
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C859B] cursor-pointer"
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
                                <AnimatedEmptyState
                                  scene={<AnimatedHistoryEmptyScene />}
                                  title="No past visits yet"
                                  description="Completed appointments, payment receipts, and one-tap rebooking will appear right here."
                                  actionLabel="Explore Services"
                                  actionTo="/services?all=true"
                                />
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      )}
                    </div>

                    {/* STREAMLINED VISUAL RIGHT COLUMN (Zero duplicate Wallet/Profile shortcuts) */}
                    <aside className="lg:col-span-4 space-y-6 min-w-0">
                      {/* Doorstep Spot Card (Always practical: pin once OR view/update saved spot) */}
                      <section
                        aria-label="Doorstep address"
                        className="rounded-3xl bg-white dark:bg-[#16141F] border border-[#E6DCF3] dark:border-white/[0.08] p-5 space-y-3 shadow-[0_8px_24px_-14px_rgba(50,16,77,0.14)]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                savedPinLabel || currentUser?.address
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-brand-interactive/[0.12] text-brand-interactive dark:text-brand-accent'
                              }`}
                            >
                              {savedPinLabel || currentUser?.address ? (
                                <CheckCircle2 className="w-4 h-4" />
                              ) : (
                                <LocateFixed className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <h2 className="text-sm font-bold text-[#191521] dark:text-white truncate">
                                {savedPinLabel || currentUser?.address
                                  ? 'Your doorstep spot'
                                  : 'Save your doorstep spot'}
                              </h2>
                              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] line-clamp-2 mt-0.5 leading-relaxed">
                                {savedPinLabel ||
                                  currentUser?.address ||
                                  'Tap once so nearby beauty agents sort accurately and find you effortlessly.'}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={pinningLocation}
                            onClick={() => void handlePinLocationInPlace()}
                            className="flex-1 min-h-[42px] px-4 py-2 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 disabled:opacity-65 cursor-pointer"
                          >
                            {pinningLocation ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                <span>Saving Spot...</span>
                              </>
                            ) : (
                              <>
                                <LocateFixed className="w-3.5 h-3.5" />
                                <span>
                                  {savedPinLabel || currentUser?.address
                                    ? 'Update Location'
                                    : 'Pin My Location'}
                                </span>
                              </>
                            )}
                          </button>

                          {(savedPinLabel || currentUser?.address) && (
                            <button
                              type="button"
                              onClick={() => navigateSection('account', { openLocator: true })}
                              className="min-h-[42px] px-4 py-2 rounded-full bg-[#F4EFFB] dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-xs font-semibold text-[#191521] dark:text-white transition-all active:scale-95 cursor-pointer"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      </section>

                      {nearbyAgents.length > 0 && (
                        <section
                          aria-label="Recommended beauty agents"
                          className="rounded-3xl bg-white dark:bg-[#16141F] border border-[#E6DCF3] dark:border-white/[0.08] p-5 shadow-[0_8px_24px_-14px_rgba(50,16,77,0.14)]"
                        >
                          <div className="flex items-baseline justify-between gap-2 mb-1">
                            <h2 className="text-sm font-bold text-[#191521] dark:text-white">
                              {hasVerifiedNearby ? 'Verified beauty agents near you' : 'Beauty agents near you'}
                            </h2>
                            <Link
                              to="/agents?all=true&near=true"
                              className="text-xs font-semibold text-brand-interactive hover:underline inline-flex items-center gap-0.5 shrink-0"
                            >
                              <span>View all</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                          <p className="text-[11px] text-[#6E677D] dark:text-[#9690A6] mb-3">
                            {customerCoords
                              ? 'Sorted by closest distance to your saved area'
                              : 'Pin your spot above to sort by exact distance'}
                          </p>

                          <div className="divide-y divide-[#EFE9F7] dark:divide-white/[0.07]">
                            {nearbyAgents.map(({ agent, distanceLabel }) => (
                              <Link
                                key={agent.id}
                                to={`/${agent.slug || agent.id}`}
                                className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 group focus-visible:outline-none"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-11 h-11 aspect-square rounded-full p-[1.8px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F59E0B] shrink-0 transition-transform duration-200 group-hover:scale-105">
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

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {agent.rating > 0 && (
                                    <span className="inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums text-[#463F54] dark:text-[#C0BBD0]">
                                      <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                                      <span>{agent.rating.toFixed(1)}</span>
                                    </span>
                                  )}
                                  <ChevronRight className="w-4 h-4 text-[#8C859B] group-hover:text-brand-interactive group-hover:translate-x-0.5 transition-all" />
                                </div>
                              </Link>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* Visual Tall-Portrait Saved Looks Lookbook (2-col 3:4 photo tiles) */}
                      <section
                        aria-label="Your saved looks"
                        className="rounded-3xl bg-white dark:bg-[#16141F] border border-[#E6DCF3] dark:border-white/[0.08] p-5 shadow-[0_8px_24px_-14px_rgba(50,16,77,0.14)]"
                      >
                        <div className="flex items-baseline justify-between mb-3">
                          <h2 className="text-sm font-bold text-[#191521] dark:text-white inline-flex items-center gap-1.5">
                            <Bookmark className="w-3.5 h-3.5 text-brand-interactive" />
                            <span>Saved looks</span>
                            {savedVisualPreview.length > 0 && (
                              <span className="text-xs font-semibold text-[#6E677D] dark:text-[#9690A6] tabular-nums">
                                ({favoriteServices.length + likedServices.length})
                              </span>
                            )}
                          </h2>
                          <button
                            type="button"
                            onClick={() =>
                              navigateSection('saved', {
                                savedSub: favoriteServices.length > 0 ? 'favorites' : 'liked',
                              })
                            }
                            className="text-xs font-semibold text-brand-interactive hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <span>View all</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {savedVisualPreview.length > 0 ? (
                          <div className="grid grid-cols-2 gap-2.5">
                            {savedVisualPreview.map((svc) => (
                              <Link
                                key={svc.id}
                                to={`/services/${svc.slug || svc.id}`}
                                className="group relative aspect-[3/4] rounded-2xl overflow-hidden bg-brand-surface dark:bg-[#201D29] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
                              >
                                {svc.image ? (
                                  <img
                                    src={getOptimizedImageUrl(svc.image, { width: 280, quality: 78 })}
                                    alt={svc.name}
                                    loading="lazy"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-brand-interactive">
                                    <Bookmark className="w-5 h-5" />
                                  </div>
                                )}
                                <div
                                  aria-hidden="true"
                                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent"
                                />
                                <div className="absolute inset-x-0 bottom-0 p-2.5 text-white">
                                  <p className="text-xs font-bold leading-snug line-clamp-1 drop-shadow">
                                    {svc.name}
                                  </p>
                                  <p className="text-[11px] font-bold text-emerald-300 tabular-nums drop-shadow mt-0.5">
                                    ₦{Number(svc.price || 0).toLocaleString()}
                                  </p>
                                </div>
                              </Link>
                            ))}
                          </div>
                        ) : (
                          <div className="py-3 text-center space-y-2.5">
                            <p className="text-xs text-[#6E677D] dark:text-[#9690A6] leading-relaxed">
                              Save or heart looks while browsing to build your personal visual shortlist right here.
                            </p>
                            <Link
                              to="/services?all=true"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-interactive hover:underline"
                            >
                              <span>Explore Looks</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        )}
                      </section>

                      {/* Calm Support & Safety Bar (Non-redundant utilities only) */}
                      <section
                        aria-label="Help and safety"
                        className="rounded-3xl bg-white dark:bg-[#16141F] border border-[#E6DCF3] dark:border-white/[0.08] px-5 py-1.5 divide-y divide-[#EFE9F7] dark:divide-white/[0.07]"
                      >
                        <QuickRowLink
                          icon={<Headphones className="w-4 h-4" />}
                          title="Help & Support"
                          subtitle="Fast help with visits, refunds, or payments"
                          onClick={() => setIsSupportOpen(true)}
                        />
                        <QuickRowLink
                          icon={<HelpCircle className="w-4 h-4" />}
                          title="Safety & FAQ"
                          subtitle="Escrow protection, rescheduling, and doorstep care"
                          onClick={() => navigate('/faq')}
                        />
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
                      <AnimatedEmptyState
                        scene={<AnimatedMessagesEmptyScene />}
                        title={chatQuery ? 'No matching conversations' : 'No conversations yet'}
                        description="Have a question before booking? Open any service or beauty agent profile and tap Message Beauty Agent."
                        actionLabel="Browse Beauty Agents"
                        actionTo="/agents?all=true"
                      />
                    )}
                  </section>
                )}

                {/* VIEW 3: SAVED, LIKED & FOLLOWING BEAUTY AGENTS */}
                {activeSection === 'saved' && (
                  <section aria-label="Saved styles and followed beauty agents" className="space-y-6">
                    <LayoutGroup id="cust-saved-subtabs">
                      <div
                        role="tablist"
                        aria-label="Saved collections"
                        className="inline-flex items-center gap-1 p-1.5 rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/[0.08] shadow-sm"
                      >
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
                              role="tab"
                              aria-selected={selected}
                              onClick={() => navigateSection('saved', { savedSub: sub.id })}
                              className={`relative min-h-[40px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive ${selected
                                ? 'text-white'
                                : 'text-[#5E586B] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white'
                                }`}
                            >
                              {selected && (
                                <motion.span
                                  layoutId="cust-saved-subtab"
                                  transition={IOS_SPRING}
                                  aria-hidden="true"
                                  className="absolute inset-0 rounded-full bg-brand-interactive shadow-sm"
                                />
                              )}
                              <span className="relative z-10">{sub.label}</span>
                              <span
                                className={`relative z-10 text-[11px] font-bold tabular-nums ${selected ? 'text-white/85' : 'opacity-70'
                                  }`}
                              >
                                {sub.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </LayoutGroup>

                    <AnimatePresence mode="wait" initial={false}>
                      {savedSubTab === 'favorites' ? (
                        <motion.div
                          key="saved-favorites-panel"
                          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                        >
                          {favoriteServices.length > 0 ? (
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
                            <AnimatedEmptyState
                              scene={<AnimatedSavedEmptyScene variant="saved" />}
                              title="Your saved shortlist is empty"
                              description="Tap the bookmark icon on any service to keep your favorite styles ready here whenever you want to book."
                              actionLabel="Explore Services"
                              actionTo="/services?all=true"
                            />
                          )}
                        </motion.div>
                      ) : savedSubTab === 'liked' ? (
                        <motion.div
                          key="saved-liked-panel"
                          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                        >
                          {likedServices.length > 0 ? (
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
                            <AnimatedEmptyState
                              scene={<AnimatedSavedEmptyScene variant="liked" />}
                              title="No liked looks yet"
                              description="Tap the heart on any style you love and we will keep it organized right here."
                              actionLabel="Explore Services"
                              actionTo="/services?all=true"
                            />
                          )}
                        </motion.div>
                      ) : (
                        <motion.div
                          key="saved-following-panel"
                          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                        >
                          {followedAgents.length > 0 ? (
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
                                    <div className="w-12 h-12 rounded-full aspect-square p-[1.8px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F59E0B] shrink-0">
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
                            <AnimatedEmptyState
                              scene={<AnimatedFollowingEmptyScene />}
                              title="You are not following any beauty agents yet"
                              description="Follow your favorite makeup artists, hairstylists, barbers, and nail techs to message and rebook them in one tap."
                              actionLabel="Browse Beauty Agents"
                              actionTo="/agents?all=true"
                            />
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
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
  );
};

/* -------------------------------------------------------------------------- */
/* Clean Inline Subcomponents                                                 */
/* -------------------------------------------------------------------------- */

const AnimatedJourneyTracker: React.FC<{ booking: Booking }> = ({ booking }) => {
  const prefersReducedMotion = useReducedMotion() ?? false;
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

  let activeIdx = 0;
  for (let i = 1; i < steps.length; i++) {
    if (steps[i].done) activeIdx = i;
    else break;
  }
  const progressRatio = activeIdx / (steps.length - 1);

  return (
    <div className="relative mt-5 pt-4 border-t border-[#EFE9F7] dark:border-white/[0.08]">
      <div className="relative flex items-center justify-between">
        {/* Background track */}
        <div
          aria-hidden="true"
          className="absolute left-3 right-3 top-2.5 h-[3px] rounded-full bg-[#EAE2F5] dark:bg-white/10"
        />
        {/* Spring-animated progress fill */}
        <motion.div
          aria-hidden="true"
          initial={prefersReducedMotion ? false : { scaleX: 0 }}
          animate={{ scaleX: progressRatio }}
          transition={{ type: 'spring', stiffness: 260, damping: 28 }}
          style={{ originX: 0 }}
          className="absolute left-3 right-3 top-2.5 h-[3px] rounded-full bg-gradient-to-r from-[#6C35A6] via-[#8F4CE0] to-[#F59E0B]"
        />

        {steps.map((step, i) => {
          const isCurrent = i === activeIdx;
          return (
            <div key={step.label} className="relative z-10 flex flex-col items-center gap-1.5">
              <div className="relative flex items-center justify-center w-5 h-5">
                {isCurrent && !prefersReducedMotion && (
                  <motion.span
                    aria-hidden="true"
                    animate={{ scale: [1, 1.75, 1], opacity: [0.45, 0, 0.45] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute inset-0 rounded-full bg-brand-interactive/40"
                  />
                )}
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                    step.done
                      ? 'bg-brand-interactive text-white shadow-sm'
                      : 'bg-white dark:bg-[#1E1A2B] border-2 border-[#D7CEE8] dark:border-white/20'
                  }`}
                >
                  {step.done && (
                    <svg viewBox="0 0 16 16" className="w-3 h-3" fill="none" aria-hidden="true">
                      <motion.path
                        d="M3.8 8.3L6.6 11L12.2 5.2"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.45, delay: i * 0.06 }}
                      />
                    </svg>
                  )}
                </span>
              </div>
              <span
                className={`text-[10.5px] sm:text-[11px] font-semibold whitespace-nowrap ${
                  step.done
                    ? 'text-[#191521] dark:text-white'
                    : 'text-[#8F88A0] dark:text-[#6B657A]'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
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
    const isExpiredUnpaid = isUnpaidBookingExpired(booking);
    const isOverduePaid = isPaidBookingOverdue(booking);
    const isActive =
      (booking.status === BookingStatus.PENDING || booking.status === BookingStatus.CONFIRMED) &&
      !isExpiredUnpaid;
    const canClaimRefund = booking.paymentStatus === 'refund_pending';
    const cleanNote = parseCustomerVisibleNotes(booking.notes);
    const rowCountdown = isActive ? formatAppointmentCountdown(booking.date, booking.time) : null;

    return (
      <div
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
    <ChevronRight className="w-4 h-4 text-[#8C859B] shrink-0 group-hover:text-brand-interactive transition-colors" />
  </button>
);

const AnimatedEmptyState: React.FC<{
  scene: React.ReactNode;
  title: string;
  description: string;
  actionLabel: string;
  actionTo: string;
}> = ({ scene, title, description, actionLabel, actionTo }) => (
  <div className="relative overflow-hidden rounded-[2rem] bg-white dark:bg-[#16141F] border border-[#E6DCF3] dark:border-white/[0.08] px-6 py-10 sm:py-12 flex flex-col items-center text-center shadow-[0_12px_34px_-16px_rgba(50,16,77,0.14)]">
    <div className="mb-3">{scene}</div>
    <h3 className="text-lg sm:text-xl font-bold tracking-tight text-[#191521] dark:text-white">
      {title}
    </h3>
    <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] max-w-md mt-1.5 mb-6 leading-relaxed">
      {description}
    </p>
    <Link
      to={actionTo}
      onClick={() => triggerHaptic(8)}
      className="min-h-[46px] px-6 py-2.5 rounded-full bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-[0_10px_24px_-6px_rgba(108,53,166,0.45)] transition-all active:scale-95"
    >
      <span>{actionLabel}</span>
      <ArrowUpRight className="w-4 h-4 text-amber-300" />
    </Link>
  </div>
);

export default CustomerDashboard;
