import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence, LayoutGroup, useScroll, useTransform, useSpring, useReducedMotion } from 'framer-motion';

export const STAT_BOX_SPRING_CONFIG = {
  stiffness: 500,
  damping: 32,
  mass: 0.08
} as const;

export const STAT_BOX_SCALE_INPUT: number[] = [0, 0.55, 1];

export const STAT_BOX_SCALE_OUTPUT: number[] = [0.8, 1, 0.92];

export const STAT_BOX_OPACITY_INPUT: number[] = [0, 0.2, 0.85, 1];

export const STAT_BOX_OPACITY_OUTPUT: number[] = [0.35, 1, 1, 0.5];

export const STAT_BOX_SCROLL_OFFSET: ['start end', 'end start'] = ['start end', 'end start'];
import {
  House,
  Briefcase,
  Calendar,
  TrendingUp,
  Star,
  User,
  Settings,
  LogOut,
  ShieldCheck,
  Clock,
  FileText,
  Upload,
  Plus,
  CheckCircle,
  XCircle,
  Trash2,
  ChevronRight,
  DollarSign,
  Image as ImageIcon,
  Menu,
  X,
  RefreshCw,
  AlertCircle,
  Pencil,
  MapPin,
  Share2,
  Lock,
  Unlock,
  MessageSquare,
  HelpCircle,
  Headphones,
  Check,
  Building,
  CreditCard,
  Phone,
  ArrowRight,
  ExternalLink,
  Navigation,
  Smile,
  Coins,
  Palette,
  Receipt,
  ShieldAlert,
  AlertTriangle
} from 'lucide-react';
import {
  UserRole,
  VerificationStatus,
  BookingStatus,
  Service,
  Booking,
  Review,
  AgentAvailability,
  AgentBankDetails,
  ChatThreadSummary,
  ChatContextTarget,
  PayoutWithdrawalRecord,
  SpecialistVerificationRecord
} from '../types';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  getBookingsForUser,
  getServices,
  getServicesByAgentId,
  updateBookingStatus,
  getAgentAvailability,
  updateAgentAvailability,
  getAgentBankDetails,
  updateAgentBankDetails,
  getReviewsForAgent,
  getChatThreadsForUser,
  getAgentWithdrawals,
  parseBookingChat,
  getAgentServicesAnalytics,
  ServiceAnalyticsRecord,
  AgentBankSecurityStatus
} from '../services/supabaseService';
import {
  ServiceRowAnalyticsDrawer,
  AgentInsightsTab,
} from '../components/agent/ServiceInsightsPanel';
import { CompletionPinFlow } from '../components/agent/CompletionPinFlow';
import { AgentTransactionsTab } from '../components/agent/AgentTransactionsTab';
import {
  requestAgentWithdrawal,
  unlockBookingRefundOnDecline
} from '../services/paymentService';
import { getAgentEarningsNgn } from '../services/platformSettingsService';
import ConfirmActionModal from '../components/ConfirmActionModal';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import CreateServiceModal from '../components/agent/CreateServiceModal';
import ServiceShareModal from '../components/agent/ServiceShareModal';
import AgentProfileEditor from '../components/agent/AgentProfileEditor';
import EditServiceModal from '../components/agent/EditServiceModal';
import BookingChatDrawer from '../components/BookingChatDrawer';
import SupportDeskDrawer from '../components/SupportDeskDrawer';
import SafetySosDrawer from '../components/SafetySosDrawer';
import SpecialistSafetyVerification from '../components/agent/SpecialistSafetyVerification';
import AgentSafetyNotice from '../components/agent/AgentSafetyNotice';
import {
  dismissAgentSafetyNotice,
  isAgentSafetyNoticeHidden,
} from '../services/safetyNoticePreference';
import {
  buildEmergencyContactShareUrl,
  confirmSpecialistArrival,
  dispatchSafetySos,
  formatVenueTypeLabel,
  getSpecialistVerification
} from '../services/safetyService';
import { useSnackbar } from '../components/Snackbar';
import { humanizeError } from '../services/errorFormatter';
import { prepareAuthRedirect } from '../services/navigationState';
import {
  formatHumanDate,
  formatHumanTime,
  formatChatListTimestamp,
  formatAppointmentCountdown,
  parseLagosBookingTimestampMs,
  isUnpaidBookingExpired,
  isPaidBookingOverdue,
  sanitizeBookingNotesForDisplay,
} from '../services/dateFormatter';
import { dispatchBookingStatusUpdate, getWhatsAppUrl } from '../services/whatsappService';
import { sendBookingStatusEmail } from '../services/emailService';

const DAYS_OF_WEEK = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
];

const NIGERIAN_BANKS = [
  'PalmPay',
  'OPay Digital Services',
  'Moniepoint Microfinance Bank',
  'Kuda Bank',
  'Access Bank',
  'Guaranty Trust Bank (GTBank)',
  'Zenith Bank',
  'First Bank of Nigeria',
  'United Bank for Africa (UBA)',
  'Stanbic IBTC Bank',
  'Fidelity Bank',
  'First City Monument Bank (FCMB)',
  'Sterling Bank',
  'Wema Bank / ALAT',
  'Union Bank of Nigeria',
  'Polaris Bank',
  'Providus Bank'
];

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

function formatUnlockRemaining(completedAt?: string, nowMs: number = Date.now()): string {
  if (!completedAt) return '2h hold';
  const unlockAt = new Date(completedAt).getTime() + TWO_HOURS_MS;
  const diffMs = unlockAt - nowMs;
  if (diffMs <= 0) return 'Unlocked';
  const totalMins = Math.ceil(diffMs / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return hrs > 0 ? `${hrs}h ${mins}m left` : `${mins}m left`;
}

const springTransition = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 25
};

interface SkewedBounceTypewriterProps {
  text: string;
  trailingNode?: React.ReactNode;
  triggerKey?: string | number;
}

const SkewedBounceTypewriter: React.FC<SkewedBounceTypewriterProps> = ({ text, trailingNode, triggerKey }) => {
  const words = useMemo(() => text.split(' '), [text]);

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.034,
        delayChildren: 0.06,
      },
    },
  };

  const charVariants = {
    hidden: {
      opacity: 0,
      y: 16,
      scale: 0.35,
      skewX: -18,
      rotate: -5,
    },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      skewX: 0,
      rotate: 0,
      transition: {
        type: 'spring' as const,
        stiffness: 460,
        damping: 18,
        mass: 0.5,
      },
    },
  };

  return (
    <motion.span
      key={triggerKey ?? text}
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="inline-flex flex-wrap items-baseline gap-x-[0.28em]"
    >
      {words.map((word, wIdx) => (
        <span key={wIdx} className="inline-flex items-baseline whitespace-nowrap">
          {word.split('').map((char: string, cIdx: number) => (
            <motion.span
              key={`${wIdx}-${cIdx}`}
              variants={charVariants}
              className="inline-block transform-gpu will-change-transform origin-bottom"
            >
              {char}
            </motion.span>
          ))}
        </span>
      ))}
      {trailingNode && (
        <motion.span
          variants={charVariants}
          className="inline-flex items-center self-center transform-gpu will-change-transform ml-1"
        >
          {trailingNode}
        </motion.span>
      )}
    </motion.span>
  );
};

const AgentDashboard: React.FC = () => {
  const { user, currentUser, role, signOut, refreshProfile, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { showSnackbar } = useSnackbar();
  const checkinBookingIdParam = searchParams.get('checkin') || '';
  const [safetySosBooking, setSafetySosBooking] = useState<Booking | null>(null);
  const [isKycModalOpen, setIsKycModalOpen] = useState(false);
  const [specialistVerification, setSpecialistVerification] = useState<SpecialistVerificationRecord | null>(null);
  const [dismissedNoticeForUserId, setDismissedNoticeForUserId] = useState<string | null>(null);

  const showSafetyNotice =
    !authLoading &&
    role === UserRole.AGENT &&
    Boolean(user?.id) &&
    dismissedNoticeForUserId !== user?.id &&
    !isAgentSafetyNoticeHidden(user);

  const handleDismissSafetyNotice = useCallback(() => {
    if (!user?.id) return;
    setDismissedNoticeForUserId(user.id);
    void dismissAgentSafetyNotice(user.id);
  }, [user?.id]);

  // Navigation tab
  type AgentTabId = 'overview' | 'bookings' | 'insights' | 'messages' | 'availability' | 'services' | 'transactions' | 'payouts' | 'reviews' | 'profile';
  const TAB_ORDER: readonly AgentTabId[] = [
    'overview',
    'bookings',
    'insights',
    'messages',
    'availability',
    'services',
    'transactions',
    'payouts',
    'reviews',
    'profile',
  ];

  const [view, setView] = useState<AgentTabId>(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'profile') return 'profile';
    if (tabParam === 'bookings') return 'bookings';
    if (tabParam === 'insights') return 'insights';
    if (tabParam === 'messages') return 'messages';
    if (tabParam === 'availability') return 'availability';
    if (tabParam === 'transactions') return 'transactions';
    if (tabParam === 'payouts') return 'payouts';
    if (tabParam === 'services') return 'services';
    if (tabParam === 'reviews') return 'reviews';
    return 'overview';
  });
  const [analyticsByService, setAnalyticsByService] = useState<Record<string, ServiceAnalyticsRecord>>({});
  const [expandedServiceId, setExpandedServiceId] = useState<string | null>(null);
  const [tabDirection, setTabDirection] = useState<number>(1);
  const prefersReducedMotion = useReducedMotion();

  const switchView = (next: AgentTabId) => {
    if (next === view) {
      setIsMobileMenuOpen(false);
      return;
    }
    const prevIdx = TAB_ORDER.indexOf(view);
    const nextIdx = TAB_ORDER.indexOf(next);
    setTabDirection(nextIdx >= prevIdx ? 1 : -1);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
    }
    setView(next);
    setIsMobileMenuOpen(false);
  };

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // 4 Rotating motivating prompts on Overview tab cycling every 4 seconds with playful animated matching icons
  const displayName = currentUser?.name || user?.user_metadata?.name || 'there';

  const overviewPrompts = useMemo(() => [
    {
      text: `Welcome back, ${displayName}`,
      trailingNode: (
        <motion.span
          animate={{ rotate: [0, 16, -10, 16, 0] }}
          transition={{ repeat: Infinity, duration: 2, repeatDelay: 1 }}
          className="inline-block origin-bottom-right"
        >
          <Smile className="w-6 h-6 sm:w-8 sm:h-8 inline text-brand-interactive fill-brand-interactive/20 drop-shadow-sm ml-1" />
        </motion.span>
      )
    },
    {
      text: 'Ready to start earning today?',
      trailingNode: (
        <motion.span
          animate={{ scale: [1, 1.25, 0.95, 1.15, 1], y: [0, -3, 0] }}
          transition={{ repeat: Infinity, duration: 1.8, repeatDelay: 0.8 }}
          className="inline-block"
        >
          <Coins className="w-6 h-6 sm:w-8 sm:h-8 inline text-amber-400 fill-amber-400/25 drop-shadow-sm ml-1" />
        </motion.span>
      )
    },
    {
      text: 'Update your services to attract customers',
      trailingNode: (
        <motion.span
          animate={{ rotate: [0, -10, 10, 0], scale: [1, 1.12, 1] }}
          transition={{ repeat: Infinity, duration: 2.2, repeatDelay: 0.8 }}
          className="inline-block"
        >
          <Palette className="w-6 h-6 sm:w-8 sm:h-8 inline text-rose-400 fill-rose-400/25 drop-shadow-sm ml-1" />
        </motion.span>
      )
    },
    {
      text: 'Set your active times to get booked',
      trailingNode: (
        <motion.span
          animate={{ rotate: [0, 20, 0], scale: [1, 1.15, 1] }}
          transition={{ repeat: Infinity, duration: 2.2, repeatDelay: 0.8 }}
          className="inline-block"
        >
          <Clock className="w-6 h-6 sm:w-8 sm:h-8 inline text-emerald-400 fill-emerald-400/25 drop-shadow-sm ml-1" />
        </motion.span>
      )
    },
  ], [displayName]);

  const [promptIdx, setPromptIdx] = useState(0);

  useEffect(() => {
    if (view !== 'overview') return;
    const timer = setInterval(() => {
      setPromptIdx((prev) => (prev + 1) % overviewPrompts.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [view, overviewPrompts.length]);

  // Modals state
  const [isCreateServiceOpen, setIsCreateServiceOpen] = useState(false);
  const [createdServiceForShare, setCreatedServiceForShare] = useState<Partial<Service> | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [redirectOnShareClose, setRedirectOnShareClose] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);

  // Chat Drawer state
  const [activeChatBooking, setActiveChatBooking] = useState<Booking | null>(null);
  const [activeChatTarget, setActiveChatTarget] = useState<ChatContextTarget | null>(null);
  const [isSupportOpen, setIsSupportOpen] = useState<boolean>(false);
  const [chatThreads, setChatThreads] = useState<ChatThreadSummary[]>([]);

  // Core Data State (100% live Supabase)
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [bookingFilter, setBookingFilter] = useState<'ALL' | BookingStatus>('ALL');
  const [showDeclinedInAll, setShowDeclinedInAll] = useState(false);

  // Availability state (daylight-only safety window: 8:00 AM – 6:00 PM)
  const [availability, setAvailability] = useState<AgentAvailability>({
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    startTime: '08:00 AM',
    endTime: '06:00 PM',
    bufferMinutes: 30,
    isEmergencyOff: false
  });
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [togglingPause, setTogglingPause] = useState(false);

  // Bank security & details state
  const [bankStatus, setBankStatus] = useState<AgentBankSecurityStatus>({
    details: null,
    isLocked: true,
    daysRemaining: 20,
    daysElapsed: 0,
    createdAt: new Date().toISOString(),
    unlockDate: '20 days after signup',
    isUpdateCooldownActive: false,
    cooldownDaysRemaining: 0,
    lastBankUpdateAt: null,
    nextUpdateDate: null,
    canEditBankDetails: false
  });
  const [bankForm, setBankForm] = useState<AgentBankDetails>({
    bankName: NIGERIAN_BANKS[0],
    accountNumber: '',
    accountName: ''
  });
  const [savingBank, setSavingBank] = useState(false);
  const [withdrawals, setWithdrawals] = useState<PayoutWithdrawalRecord[]>([]);
  const [isWithdrawConfirmOpen, setIsWithdrawConfirmOpen] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  const [loading, setLoading] = useState(true);
  const agentId = user?.id;
  const serviceIdsRef = useRef<string[]>([]);
  const realtimeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    serviceIdsRef.current = services.map((s) => s.id);
  }, [services]);

  // Sync tab from query param if changed (including ?checkin=<bookingId> from live visit check-in email)
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (searchParams.get('checkin')) {
      setView('bookings');
      return;
    }
    if (tabParam && ['overview', 'bookings', 'insights', 'messages', 'availability', 'services', 'transactions', 'payouts', 'reviews', 'profile'].includes(tabParam)) {
      setView(tabParam as AgentTabId);
    }
  }, [searchParams]);

  // Ultra-fast progressive loading: loads core overview instantly, then streams secondary settings
  const loadData = async () => {
    if (!agentId) return;

    try {
      // 1. FAST CORE DATA (Only this agent's bookings and services)
      const [bookingsRes, myServicesRes, threadsRes] = await Promise.all([
        getBookingsForUser(agentId, 'agent', false),
        getServicesByAgentId(agentId, false),
        getChatThreadsForUser(agentId, 'agent')
      ]);

      if (bookingsRes.data) {
        setBookings(bookingsRes.data);
      }
      if (myServicesRes.data) {
        setServices(myServicesRes.data);
      }
      if (threadsRes.data) {
        setChatThreads(threadsRes.data);
      }

      // Immediately lift loading screen so overview and KPIs appear in milliseconds!
      setLoading(false);

      // 2. SECONDARY PREFERENCES & ANALYTICS IN BACKGROUND (Non-blocking)
      const fetchedServiceIds = (myServicesRes.data || []).map((s) => s.id);
      const [availData, bankSec, agentReviews, agentWithdrawals, svcAnalytics, kycRecord] = await Promise.all([
        getAgentAvailability(agentId),
        getAgentBankDetails(agentId, user?.created_at),
        getReviewsForAgent(agentId),
        getAgentWithdrawals(agentId),
        getAgentServicesAnalytics(fetchedServiceIds),
        getSpecialistVerification(agentId),
      ]);

      setSpecialistVerification(kycRecord);
      setAnalyticsByService(svcAnalytics);
      setAvailability(availData);
      setBankStatus(bankSec);
      if (bankSec.details) {
        setBankForm(bankSec.details);
      }
      setReviews(agentReviews);
      setWithdrawals(agentWithdrawals);
    } catch (err) {
      console.error('Error loading agent dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate(prepareAuthRedirect(`${location.pathname}${location.search}${location.hash}`), {
        replace: true,
      });
    } else if (user) {
      loadData();
    }

    const onChatUpdated = () => {
      if (user?.id) {
        getChatThreadsForUser(user.id, 'agent').then((res) => {
          if (res.data) setChatThreads(res.data);
        });
      }
    };
    window.addEventListener('eb:chat-updated', onChatUpdated);
    return () => window.removeEventListener('eb:chat-updated', onChatUpdated);
  }, [user, authLoading]);

  // Live Supabase Realtime subscription so views, likes, saves, and bookings update without reloading
  useEffect(() => {
    if (!agentId) return;

    const refreshLiveAgentMetrics = async () => {
      try {
        const [bookingsRes, myServicesRes] = await Promise.all([
          getBookingsForUser(agentId, 'agent', true),
          getServicesByAgentId(agentId, true),
        ]);
        if (bookingsRes.data) setBookings(bookingsRes.data);
        const latestServices = myServicesRes.data || [];
        if (myServicesRes.data) setServices(latestServices);
        const ids = latestServices.length > 0 ? latestServices.map((s) => s.id) : serviceIdsRef.current;
        if (ids.length > 0) {
          const freshAnalytics = await getAgentServicesAnalytics(ids);
          setAnalyticsByService(freshAnalytics);
        }
      } catch {
        // Keep current rendered metrics on transient network blip
      }
    };

    const scheduleRefresh = () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = window.setTimeout(() => {
        realtimeTimerRef.current = null;
        void refreshLiveAgentMetrics();
      }, 700);
    };

    const channel = supabase
      .channel(`eb-agent-live-${agentId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'services', filter: `agent_id=eq.${agentId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'service_engagement_events', filter: `agent_id=eq.${agentId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings', filter: `agent_id=eq.${agentId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'service_likes' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'favorites' },
        scheduleRefresh
      )
      .subscribe();

    return () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
        realtimeTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [agentId]);

  const unreadChatTotal = useMemo(
    () => chatThreads.reduce((sum, t) => sum + (t.unreadCount || 0), 0),
    [chatThreads]
  );

  // Status transitions
  const handleStatusChange = async (bookingId: string, newStatus: BookingStatus) => {
    const targetBooking = bookings.find(b => b.id === bookingId);
    // Strict Pay-First enforcement: specialists may only confirm a booking once escrow payment is verified
    if (newStatus === BookingStatus.CONFIRMED && targetBooking?.paymentStatus !== 'paid') {
      showSnackbar('Wait for the customer to complete payment before confirming this booking.', 'warning');
      return;
    }
    const nowIso = new Date().toISOString();
    const ok = await updateBookingStatus(bookingId, newStatus);
    if (ok) {
      // If specialist declined a PAID booking, immediately unlock the client's instant escrow refund
      const wasPaidDecline =
        newStatus === BookingStatus.CANCELLED && targetBooking?.paymentStatus === 'paid';
      if (wasPaidDecline) {
        void unlockBookingRefundOnDecline(bookingId);
      }

      setBookings(prev =>
        prev.map(b =>
          b.id === bookingId
            ? {
              ...b,
              status: newStatus,
              completedAt: newStatus === BookingStatus.COMPLETED ? nowIso : b.completedAt,
              paymentStatus: wasPaidDecline ? 'refund_pending' : b.paymentStatus,
            }
            : b
        )
      );

      if (newStatus === BookingStatus.COMPLETED) {
        showSnackbar(
          targetBooking?.paymentStatus === 'paid'
            ? 'All done. Your money will be ready to withdraw in 2 hours.'
            : 'Marked as done.',
          'success'
        );
      } else if (wasPaidDecline) {
        showSnackbar(
          'Booking declined. The customer can now get their money back right away.',
          'info'
        );
      } else if (newStatus === BookingStatus.CONFIRMED) {
        showSnackbar('Booking confirmed.', 'success');
      } else if (newStatus === BookingStatus.CANCELLED) {
        showSnackbar('Booking declined.', 'info');
      } else {
        showSnackbar('Booking updated.', 'success');
      }

      // Dispatch real-time WhatsApp alert to client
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
          address: targetBooking.address
        }).catch(() => { });

        void sendBookingStatusEmail({
          bookingId: targetBooking.id,
          status: newStatus,
          customerId: targetBooking.customerId,
          customerName: targetBooking.customerName,
          agentName: targetBooking.agentName || currentUser?.name || 'Beauty Agent',
          serviceName: targetBooking.serviceName,
          date: targetBooking.date,
          time: targetBooking.time
        });
      }
    } else {
      showSnackbar('Could not update that booking right now. Please try again.', 'error');
    }
  };

  // Called immediately after specialist confirms authenticated live arrival + service start
  const handleConfirmArrival = async (bookingId: string) => {
    const quickGps = await new Promise<{ lat?: number; lng?: number }>((resolve) => {
      if (!navigator.geolocation) {
        resolve({});
        return;
      }
      let done = false;
      const t = setTimeout(() => {
        if (!done) {
          done = true;
          resolve({});
        }
      }, 3000);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!done) {
            done = true;
            clearTimeout(t);
            resolve({
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
            });
          }
        },
        () => {
          if (!done) {
            done = true;
            clearTimeout(t);
            resolve({});
          }
        },
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 3000 }
      );
    });

    const res = await confirmSpecialistArrival(
      bookingId,
      typeof quickGps.lat === 'number' && typeof quickGps.lng === 'number'
        ? { lat: quickGps.lat, lng: quickGps.lng }
        : null
    );
    if (!res.success) {
      showSnackbar(res.error || 'Could not record arrival right now. Please try again.', 'error');
      return false;
    }

    const arrivedIso = res.arrived_at || new Date().toISOString();
    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId
          ? {
            ...b,
            arrivedAt: arrivedIso,
            serviceStartedAt: arrivedIso,
            expectedEndAt: res.expected_end_at || b.expectedEndAt,
          }
          : b
      )
    );
    showSnackbar('Arrival recorded — your session is now live and protected.', 'success');
    return true;
  };

  // Zero-penalty safety decline or unsafe arrival abort
  const handleUnsafeBookingAction = async (bookingId: string, mode: 'unsafe_decline' | 'unsafe_arrival') => {
    const targetBooking = bookings.find((b) => b.id === bookingId);
    const res = await dispatchSafetySos({
      bookingId,
      mode,
      notes:
        mode === 'unsafe_arrival'
          ? 'Beauty Agent flagged an unsafe arrival environment and stepped away.'
          : 'Beauty Agent declined booking due to safety concerns (zero penalty).',
    });

    if (!res.success) {
      showSnackbar(res.error || 'Could not report safety concern right now. Call 112 if in danger.', 'error');
      return;
    }

    if (mode === 'unsafe_decline') {
      await handleStatusChange(bookingId, BookingStatus.CANCELLED);
      showSnackbar('Declined safely with zero penalty. Our safety team has been notified.', 'info');
    } else {
      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId ? { ...b, unsafeFlaggedAt: new Date().toISOString() } : b
        )
      );
      showSnackbar(
        targetBooking
          ? `Safety alert sent for ${targetBooking.customerName}'s visit. Please move to a safe public area.`
          : 'Safety alert sent to our team. Please move to a safe public area.',
        'info'
      );
    }
  };

  // Called immediately after the 4-digit client completion code verifies in Postgres
  const handleCompletionVerified = (bookingId: string, completedAtIso: string) => {
    const targetBooking = bookings.find(b => b.id === bookingId);
    setBookings(prev =>
      prev.map(b =>
        b.id === bookingId
          ? {
            ...b,
            status: BookingStatus.COMPLETED,
            completedAt: completedAtIso,
          }
          : b
      )
    );
    setNowTick(Date.now());

    if (targetBooking) {
      void sendBookingStatusEmail({
        bookingId: targetBooking.id,
        status: BookingStatus.COMPLETED,
        customerId: targetBooking.customerId,
        customerName: targetBooking.customerName,
        agentName: targetBooking.agentName || currentUser?.name || 'Beauty Agent',
        serviceName: targetBooking.serviceName,
        date: targetBooking.date,
        time: targetBooking.time,
      });
    }
  };

  // Toggle single day of the week
  const toggleDay = (day: string) => {
    setAvailability(prev => {
      const exists = prev.days.includes(day);
      const newDays = exists ? prev.days.filter(d => d !== day) : [...prev.days, day];
      return { ...prev, days: newDays };
    });
  };

  // Save Working Schedule
  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentId) return;
    setSavingSchedule(true);
    const ok = await updateAgentAvailability(agentId, availability);
    setSavingSchedule(false);
    if (ok) {
      showSnackbar('Working hours & calendar updated', 'success');
    } else {
      showSnackbar('Failed to save schedule changes', 'error');
    }
  };

  // Immediately persist "Pause Today" / "Resume Bookings" toggle to database
  const handleTogglePauseToday = async () => {
    if (!agentId || togglingPause) return;
    const previous = availability;
    const nextAvail: AgentAvailability = {
      ...availability,
      isEmergencyOff: !availability.isEmergencyOff,
    };
    setAvailability(nextAvail);
    setTogglingPause(true);
    const ok = await updateAgentAvailability(agentId, nextAvail);
    setTogglingPause(false);
    if (ok) {
      showSnackbar(
        nextAvail.isEmergencyOff
          ? 'Bookings paused for today. You can resume anytime.'
          : 'You are back open for bookings today.',
        nextAvail.isEmergencyOff ? 'info' : 'success'
      );
    } else {
      setAvailability(previous);
      showSnackbar('Could not update your availability right now. Please try again.', 'error');
    }
  };

  // Save Bank Details (enforces 20-day new-account hold + 14-day update cooldown)
  const handleSaveBankDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentId) return;

    if (bankStatus.isLocked) {
      showSnackbar(`You can add your bank details in ${bankStatus.daysRemaining} more day${bankStatus.daysRemaining === 1 ? '' : 's'}.`, 'info');
      return;
    }

    if (bankStatus.isUpdateCooldownActive) {
      showSnackbar(
        `You can update your bank account again on ${bankStatus.nextUpdateDate}.`,
        'info'
      );
      return;
    }

    if (!bankForm.accountNumber || bankForm.accountNumber.trim().length !== 10) {
      showSnackbar('Please enter your exact 10-digit bank account number.', 'error');
      return;
    }

    if (!bankForm.accountName || bankForm.accountName.trim().length < 3) {
      showSnackbar('Please enter your full verified Account Holder Name.', 'error');
      return;
    }

    setSavingBank(true);

    const res = await updateAgentBankDetails(agentId, bankForm, user?.created_at);
    setSavingBank(false);

    if (res.success) {
      showSnackbar('Bank payout account saved.', 'success');
      const updated = await getAgentBankDetails(agentId, user?.created_at);
      setBankStatus(updated);
    } else {
      showSnackbar(
        humanizeError(res.error, 'Could not save your bank details right now. Please try again.'),
        'error'
      );
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  // Metrics
  // Priority sort so urgent/active jobs always rise to the top and expired/declined stay at the bottom:
  // 0 = Paid waiting request, 1 = Confirmed visit (soonest first), 2 = Unpaid waiting (future), 3 = Completed, 4 = Expired/Declined/Cancelled
  const sortBookingsByPriority = useCallback((list: Booking[]): Booking[] => {
    const rankOf = (b: Booking): number => {
      if (isUnpaidBookingExpired(b)) return 4;
      if (b.status === BookingStatus.PENDING && b.paymentStatus === 'paid') return 0;
      if (b.status === BookingStatus.CONFIRMED) return 1;
      if (b.status === BookingStatus.PENDING) return 2;
      if (b.status === BookingStatus.COMPLETED) return 3;
      return 4;
    };
    const dateStamp = (b: Booking): number =>
      parseLagosBookingTimestampMs(b.date, b.time) ?? Number.MAX_SAFE_INTEGER;
    const createdStamp = (b: Booking): number => {
      const parsed = b.createdAt ? Date.parse(b.createdAt) : NaN;
      return Number.isFinite(parsed) ? parsed : 0;
    };

    return [...list].sort((a, b) => {
      const ra = rankOf(a);
      const rb = rankOf(b);
      if (ra !== rb) return ra - rb;
      // For confirmed upcoming visits, show the soonest appointment date first
      if (ra === 1) {
        const diffDate = dateStamp(a) - dateStamp(b);
        if (diffDate !== 0) return diffDate;
      }
      return createdStamp(b) - createdStamp(a);
    });
  }, []);

  const sortedBookings = useMemo(() => sortBookingsByPriority(bookings), [bookings, sortBookingsByPriority]);
  const pendingBookings = useMemo(
    () => sortedBookings.filter(b => b.status === BookingStatus.PENDING && !isUnpaidBookingExpired(b)),
    [sortedBookings]
  );
  const confirmedBookings = useMemo(
    () => sortedBookings.filter(b => b.status === BookingStatus.CONFIRMED && !isUnpaidBookingExpired(b)),
    [sortedBookings]
  );
  const completedBookings = useMemo(
    () => sortedBookings.filter(b => b.status === BookingStatus.COMPLETED),
    [sortedBookings]
  );
  const cancelledBookings = useMemo(
    () => sortedBookings.filter(b => b.status === BookingStatus.CANCELLED || isUnpaidBookingExpired(b)),
    [sortedBookings]
  );
  const activePriorityBookings = useMemo(
    () => [...pendingBookings, ...confirmedBookings],
    [pendingBookings, confirmedBookings]
  );

  // 2-hour post-completion escrow & withdrawal buckets (strictly verified paid bookings only)
  const payoutBuckets = useMemo(() => {
    let availableNgn = 0;
    let availableCount = 0;
    let coolingNgn = 0;
    const coolingItems: Array<{ id: string; serviceName: string; price: number; remaining: string }> = [];
    let paidOutNgn = 0;

    for (const b of completedBookings) {
      if (b.paymentStatus !== 'paid') continue;
      // Beauty Agents earn strictly their service fee (never Everything Beauty's platform fee)
      const amtNgn = getAgentEarningsNgn(b);

      if (b.payoutStatus === 'paid' || b.payoutStatus === 'processing') {
        paidOutNgn += amtNgn;
        continue;
      }

      const completedMs = b.completedAt ? new Date(b.completedAt).getTime() : 0;
      if (completedMs > 0 && nowTick - completedMs >= TWO_HOURS_MS) {
        availableNgn += amtNgn;
        availableCount += 1;
      } else if (completedMs > 0) {
        coolingNgn += amtNgn;
        coolingItems.push({
          id: b.id,
          serviceName: b.serviceName,
          price: amtNgn,
          remaining: formatUnlockRemaining(b.completedAt, nowTick),
        });
      }
    }

    return { availableNgn, availableCount, coolingNgn, coolingItems, paidOutNgn };
  }, [completedBookings, nowTick]);

  // Real verified balance (completed & paid escrow clearing + ready to withdraw; never includes unpaid bookings)
  const yourBalanceNgn = payoutBuckets.coolingNgn + payoutBuckets.availableNgn;

  const handleConfirmWithdrawal = async () => {
    setWithdrawing(true);
    const res = await requestAgentWithdrawal();
    setWithdrawing(false);
    setIsWithdrawConfirmOpen(false);

    if (res.success) {
      showSnackbar(
        `Withdrawal of ₦${(res.amountNgn || payoutBuckets.availableNgn).toLocaleString()} sent to ${res.bankName || bankForm.bankName} (${res.maskedAccount || ''})!`,
        'success'
      );
      void loadData();
    } else {
      showSnackbar(res.error || 'Could not process withdrawal right now.', 'error');
    }
  };

  const averageRating = useMemo(() => {
    if (reviews.length > 0) {
      const sum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
      return (sum / reviews.length).toFixed(1);
    }
    const rated = services.filter((s) => (s.rating || 0) > 0);
    if (rated.length === 0) return '0.0';
    return (rated.reduce((sum, s) => sum + (s.rating || 0), 0) / rated.length).toFixed(1);
  }, [reviews, services]);

  // Real post performance totals across the beauty agent's services (counts only real paid/confirmed/completed bookings)
  const postStatsSummary = useMemo(() => {
    const totalViews = services.reduce(
      (sum, s) => sum + Math.max(Number(analyticsByService[s.id]?.views || 0), Number(s.viewsCount || 0)),
      0
    );
    const totalLikes = services.reduce((sum, s) => sum + Number(analyticsByService[s.id]?.likes || 0), 0);
    const totalSaves = services.reduce((sum, s) => sum + Number(analyticsByService[s.id]?.saves || 0), 0);
    const paidBookings = bookings.filter(
      (b) =>
        b.status !== BookingStatus.CANCELLED &&
        (b.paymentStatus === 'paid' || b.status === BookingStatus.CONFIRMED || b.status === BookingStatus.COMPLETED)
    ).length;

    const totalHits = totalViews + totalLikes + totalSaves + paidBookings;
    const milestones = [10, 25, 50, 100, 250, 500, 1000];
    const nextGoal = milestones.find((m) => totalHits < m) || Math.ceil((totalHits + 250) / 250) * 250;
    // Endowed baseline progress (24% minimum when they have at least 1 service) so it rewards showing up
    const rawPct = Math.round((totalHits / nextGoal) * 100);
    const ringPct = Math.min(96, Math.max(services.length > 0 ? 24 : 12, rawPct));

    const encourager =
      paidBookings > 0
        ? `${paidBookings} paid ${paidBookings === 1 ? 'booking' : 'bookings'} from your posts — keep sharing your link.`
        : totalSaves > 0
          ? `${totalSaves} ${totalSaves === 1 ? 'customer saved' : 'customers saved'} your work — bookings follow saves fast.`
          : totalViews + totalLikes > 0
            ? 'People nearby are noticing your work. One fresh photo keeps the streak alive.'
            : 'Post a clear photo with 3 hashtags to start bringing nearby customers in.';

    return { totalViews, totalLikes, totalSaves, paidBookings, totalHits, nextGoal, ringPct, encourager };
  }, [services, analyticsByService, bookings]);

  const filteredBookings =
    bookingFilter === 'ALL'
      ? sortedBookings
      : bookingFilter === BookingStatus.PENDING
        ? pendingBookings
        : bookingFilter === BookingStatus.CONFIRMED
          ? confirmedBookings
          : bookingFilter === BookingStatus.COMPLETED
            ? completedBookings
            : cancelledBookings;

  if (authLoading || (!user && loading)) {
    return (
      <div className="min-h-screen bg-brand-surface dark:bg-[#0D0D0D] flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-brand-interactive/30 border-t-brand-interactive rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-surface dark:bg-[#0D0D0D] flex pt-20">
      {/* Sidebar Navigation */}
      <AnimatePresence>
        {(isMobileMenuOpen || window.innerWidth >= 1024) && (
          <motion.aside
            initial={{ x: -300, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -300, opacity: 0 }}
            transition={springTransition}
            className={`
              fixed lg:sticky top-0 lg:top-20 left-0 h-full lg:h-[calc(100vh-80px)] z-50 lg:z-auto
              w-80 bg-brand-background dark:bg-[#111111] border-r border-[#E9ECEF] dark:border-[#2D2D2D] p-6 sm:p-8 
              lg:flex flex-col shadow-2xl lg:shadow-none overflow-y-auto
              ${isMobileMenuOpen ? 'flex' : 'hidden lg:flex'}
            `}
          >
            {/* Mobile Header in Menu */}
            <div className="lg:hidden flex justify-between items-center mb-6">
              <span className="font-serif font-black text-xl text-[#1A1A1A] dark:text-white">Actions</span>
              <button
                onClick={() => setIsMobileMenuOpen(false)}
                className="p-2 text-[#6C757D] hover:text-[#1A1A1A] dark:hover:text-white cursor-pointer"
                aria-label="Close actions menu"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Specialist Profile Card in Sidebar - Round Circular Avatar */}
            <div className="flex items-center space-x-4 mb-8 p-3.5 rounded-2xl bg-brand-surface dark:bg-white/5 border border-[#E9ECEF] dark:border-white/5">
              {currentUser?.avatar ? (
                <SafeCircleAvatar
                  src={currentUser.avatar}
                  name={currentUser.name || 'Beauty Agent'}
                  className="w-14 h-14 text-base ring-2 ring-brand-interactive/20 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-full aspect-square bg-brand-interactive/10 text-brand-interactive flex items-center justify-center font-bold text-lg shadow-md ring-2 ring-brand-interactive/20 shrink-0">
                  <User className="w-7 h-7" />
                </div>
              )}
              <div className="overflow-hidden">
                <div className="font-bold text-sm sm:text-base leading-tight truncate text-[#1A1A1A] dark:text-white">
                  {currentUser?.name || 'Beauty Agent'}
                </div>
                <div
                  className={`flex items-center text-[11px] font-bold mt-1 ${currentUser?.verificationStatus === VerificationStatus.VERIFIED
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : currentUser?.verificationStatus === VerificationStatus.REJECTED
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 mr-1 shrink-0" />
                  <span>
                    {currentUser?.verificationStatus === VerificationStatus.VERIFIED
                      ? 'Verified Beauty Agent'
                      : currentUser?.verificationStatus === VerificationStatus.REJECTED
                        ? 'Verification Declined'
                        : 'Pending Verification'}
                  </span>
                </div>
              </div>
            </div>

            {/* Navigation links */}
            <nav className="flex-grow space-y-1.5">
              <SidebarItem
                icon={<House />}
                label="Overview"
                badge={pendingBookings.length > 0 ? `${pendingBookings.length}` : undefined}
                active={view === 'overview'}
                onClick={() => switchView('overview')}
              />
              <SidebarItem
                icon={<Calendar />}
                label="Bookings"
                badge={bookings.length > 0 ? `${bookings.length}` : undefined}
                active={view === 'bookings'}
                onClick={() => switchView('bookings')}
              />
              <SidebarItem
                icon={<TrendingUp />}
                label="Insights"
                badge="Live"
                badgeColor={view === 'insights' ? 'bg-amber-400 text-[#191521]' : 'bg-amber-400/20 text-amber-800 dark:text-amber-300'}
                active={view === 'insights'}
                onClick={() => switchView('insights')}
              />
              <SidebarItem
                icon={<MessageSquare />}
                label="Messages"
                badge={
                  unreadChatTotal > 0
                    ? `${unreadChatTotal} new`
                    : chatThreads.length > 0
                      ? `${chatThreads.length}`
                      : undefined
                }
                badgeColor={unreadChatTotal > 0 ? 'bg-rose-500 text-white' : undefined}
                active={view === 'messages'}
                onClick={() => switchView('messages')}
              />
              <SidebarItem
                icon={<Clock />}
                label="Your Hours"
                active={view === 'availability'}
                onClick={() => switchView('availability')}
              />
              <SidebarItem
                icon={<Briefcase />}
                label="Services"
                badge={services.length > 0 ? `${services.length}` : undefined}
                active={view === 'services'}
                onClick={() => switchView('services')}
              />
              <SidebarItem
                icon={<Receipt />}
                label="Transactions"
                badge={payoutBuckets.coolingItems.length > 0 ? '2h clearing' : undefined}
                badgeColor={view === 'transactions' ? 'bg-amber-400 text-[#191521]' : 'bg-amber-400/20 text-amber-800 dark:text-amber-300'}
                active={view === 'transactions'}
                onClick={() => switchView('transactions')}
              />
              <SidebarItem
                icon={<CreditCard />}
                label="Payouts & Bank"
                badge={bankStatus.isLocked ? `${bankStatus.daysRemaining}d` : 'Ready'}
                badgeColor={bankStatus.isLocked ? 'bg-amber-500/10 text-amber-500' : 'bg-green-500/10 text-green-500'}
                active={view === 'payouts'}
                onClick={() => switchView('payouts')}
              />
              <SidebarItem
                icon={<Star />}
                label="Reviews"
                badge={reviews.length > 0 ? `${reviews.length}` : undefined}
                active={view === 'reviews'}
                onClick={() => switchView('reviews')}
              />
              <SidebarItem
                icon={<Pencil />}
                label="Edit Profile"
                active={view === 'profile'}
                onClick={() => switchView('profile')}
              />
            </nav>

            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={handleLogout}
              className="flex items-center space-x-3 p-3.5 text-brand-interactive font-black text-xs hover:bg-brand-interactive/5 rounded-2xl transition-all mt-6"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out</span>
            </motion.button>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <main className="flex-grow p-4 sm:p-8 lg:p-12 pb-32 sm:pb-16 overflow-y-auto w-full">
        {showSafetyNotice && (
          <AgentSafetyNotice onDismiss={handleDismissSafetyNotice} />
        )}

        {/* Top Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 sm:mb-10">
          <div className="flex items-center justify-between gap-3 w-full sm:w-auto">
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1A1A1A] dark:text-white leading-tight">
                {view === 'overview' && (
                  <SkewedBounceTypewriter
                    text={overviewPrompts[promptIdx].text}
                    trailingNode={overviewPrompts[promptIdx].trailingNode}
                    triggerKey={`overview-${promptIdx}-${location.key}`}
                  />
                )}
                {view === 'bookings' && 'Your Bookings'}
                {view === 'insights' && 'Your Progress & Insights'}
                {view === 'messages' && 'Your Messages'}
                {view === 'availability' && 'When You Are Available'}
                {view === 'services' && 'Your Services'}
                {view === 'transactions' && 'Transactions'}
                {view === 'payouts' && 'Payouts & Bank'}
                {view === 'reviews' && 'Customer Reviews'}
                {view === 'profile' && 'Edit Profile'}
              </h1>
              {view !== 'overview' && (
                <p className="text-xs sm:text-sm text-[#6C757D] font-medium hidden sm:block mt-1">
                  Welcome back, {currentUser?.name || user?.user_metadata?.name || ''}
                </p>
              )}
            </div>

            {/* Mobile Menu Toggle - Fixed in document flow next to header on small screens */}
            <motion.button
              whileTap={{ scale: 0.92 }}
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden shrink-0 p-3 bg-brand-background dark:bg-[#1A1A1A] rounded-2xl shadow-md border border-[#E9ECEF] dark:border-[#2D2D2D] text-[#1A1A1A] dark:text-white cursor-pointer active:scale-95"
              aria-label="Toggle navigation menu"
              title="Open Navigation Menu"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </motion.button>
          </div>

          <div className="flex items-center space-x-3 self-start sm:self-auto">
            {/* Quick emergency status indicator - Neumorphic Glass Effect */}
            <button
              type="button"
              onClick={() => setView('availability')}
              title="Click to view & edit appointment schedule"
              className={`px-4 sm:px-5 py-2.5 rounded-2xl text-xs font-black flex items-center space-x-2.5 transition-all duration-300 backdrop-blur-2xl cursor-pointer select-none active:scale-95 hover:scale-[1.02] ${availability.isEmergencyOff
                ? 'bg-rose-500/[0.08] dark:bg-rose-500/[0.14] text-rose-600 dark:text-rose-400 border border-rose-500/30 dark:border-rose-400/25 shadow-[inset_0_1px_2px_rgba(255,255,255,0.7),0_8px_20px_-4px_rgba(244,63,94,0.22),0_2px_6px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),inset_0_-1px_2px_rgba(0,0,0,0.5),0_10px_24px_-4px_rgba(0,0,0,0.5)]'
                : 'bg-emerald-500/[0.08] dark:bg-emerald-500/[0.14] text-emerald-600 dark:text-emerald-400 border border-emerald-500/35 dark:border-emerald-400/25 shadow-[inset_0_1px_2px_rgba(255,255,255,0.8),0_8px_20px_-4px_rgba(16,185,129,0.24),0_2px_6px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),inset_0_-1px_2px_rgba(0,0,0,0.5),0_10px_24px_-4px_rgba(0,0,0,0.5)]'
                }`}
            >
              <span className="relative flex h-2 w-2 items-center justify-center shrink-0">
                <span
                  className={`inline-flex rounded-full h-2 w-2 ${availability.isEmergencyOff
                    ? 'bg-rose-500'
                    : 'bg-emerald-500'
                    }`}
                />
              </span>
              <span className="tracking-tight">
                {availability.isEmergencyOff ? 'Away Today' : 'Open for Bookings'}
              </span>
            </button>

            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              onClick={() => setIsSupportOpen(true)}
              className="min-h-[42px] px-4 py-2 rounded-full bg-brand-interactive/10 hover:bg-brand-interactive text-brand-interactive hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Open Beauty Agent Support"
            >
              <Headphones className="w-4 h-4" />
              <span>Support</span>
            </motion.button>
          </div>
        </header>

        {/* Mobile / Tablet Sticky Morphing Pill Tab Bar (iOS spring glide) */}
        <LayoutGroup id="agent-dashboard-tabs">
          <div className="lg:hidden -mx-4 px-4 pb-3 mb-6 overflow-x-auto no-scrollbar border-b border-[#EFEAF6] dark:border-white/[0.08]">
            <div className="inline-flex items-center gap-1.5 min-w-max">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'bookings', label: 'Bookings', count: pendingBookings.length },
                  { id: 'insights', label: 'Insights' },
                  { id: 'messages', label: 'Messages', count: unreadChatTotal },
                  { id: 'availability', label: 'Hours' },
                  { id: 'services', label: 'Services' },
                  { id: 'transactions', label: 'Transactions' },
                  { id: 'payouts', label: 'Payouts' },
                  { id: 'reviews', label: 'Reviews' },
                  { id: 'profile', label: 'Profile' },
                ] as Array<{ id: AgentTabId; label: string; count?: number }>
              ).map((tab) => {
                const active = view === tab.id;
                return (
                  <motion.button
                    key={tab.id}
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                    onClick={() => switchView(tab.id)}
                    className={`relative min-h-[40px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${active
                      ? 'text-white'
                      : 'text-[#5E586B] dark:text-[#A09BAE] hover:text-[#191521] dark:hover:text-white'
                      }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="agent-mobile-tab-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.75 }}
                        className="absolute inset-0 rounded-full bg-brand-interactive shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                    {tab.count && tab.count > 0 ? (
                      <span
                        className={`relative z-10 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold inline-flex items-center justify-center tabular-nums ${active
                          ? 'bg-white/25 text-white'
                          : 'bg-rose-500 text-white'
                          }`}
                      >
                        {tab.count}
                      </span>
                    ) : null}
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* View Switcher Content */}
          {loading && bookings.length === 0 && services.length === 0 ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 py-6 border-y border-[#EFEAF6] dark:border-white/[0.08]">
                {[1, 2, 3, 4].map(i => (
                  <div key={i} className="space-y-2 animate-pulse">
                    <div className="h-3 w-16 rounded-full bg-brand-surface dark:bg-white/10" />
                    <div className="h-7 w-24 rounded-full bg-brand-surface dark:bg-white/10" />
                  </div>
                ))}
              </div>
              <div className="h-44 rounded-3xl bg-brand-surface/70 dark:bg-white/[0.05] animate-pulse" />
            </div>
          ) : (
            <AnimatePresence mode="wait" custom={tabDirection}>
              <motion.div
                key={view}
                custom={tabDirection}
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: tabDirection * 28, scale: 0.985 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: tabDirection * -22, scale: 0.985 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30, mass: 0.85 }}
              >
                {/* TAB 1: OVERVIEW */}
                {view === 'overview' && (
                  <div className="space-y-10">
                    {/* Calm Specialist Safety Verification Strip (non-intrusive hairline banner) */}
                    {(!specialistVerification ||
                      specialistVerification.status === 'rejected' ||
                      !currentUser?.emergencyContactPhone) && (
                        <div className="py-4 px-1 border-b border-[#EFEAF6] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                              <ShieldCheck className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#191521] dark:text-white leading-snug">
                                {specialistVerification?.status === 'rejected'
                                  ? 'Safety verification needs an update'
                                  : currentUser?.verificationStatus === VerificationStatus.VERIFIED
                                    ? 'Add your private safety ID & emergency contact'
                                    : 'Verify your ID & safety details to accept bookings'}
                              </p>
                              <p className="text-xs text-[#6E657A] dark:text-[#9892A8] mt-0.5 leading-relaxed">
                                {specialistVerification?.status === 'rejected' && specialistVerification.adminNotes
                                  ? specialistVerification.adminNotes
                                  : 'Private Government ID, live selfie, emergency contact, and guarantor keep both you and customers safe.'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsKycModalOpen(true)}
                            className="shrink-0 min-h-[40px] px-4 rounded-full bg-brand-interactive text-white text-xs font-bold hover:bg-[#5B2A90] active:scale-95 transition-all cursor-pointer self-start sm:self-center"
                          >
                            {specialistVerification?.status === 'rejected' ? 'Resubmit ID' : 'Verify Safety Info'}
                          </button>
                        </div>
                      )}

                    {specialistVerification?.status === 'submitted' && currentUser?.emergencyContactPhone && (
                      <div className="py-3.5 px-1 border-b border-[#EFEAF6] dark:border-white/[0.08] flex items-center justify-between gap-3 text-xs">
                        <span className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold">
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>Safety verification submitted · Emergency contact active</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsKycModalOpen(true)}
                          className="text-brand-interactive font-semibold hover:underline shrink-0 cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    )}

                    {/* Open Hairline Summary Row (clean, card-free hierarchy) */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-5 gap-x-6 py-6 border-y border-[#EFEAF6] dark:border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => switchView('transactions')}
                        className="text-left group cursor-pointer"
                        title="View Your Balance, 2-hour clearing timer, and receipts"
                      >
                        <p className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8] inline-flex items-center gap-1.5">
                          <span>Your Balance</span>
                          <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 group-hover:underline">
                            Details
                          </span>
                        </p>
                        <p className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums mt-1 text-[#191521] dark:text-white group-hover:text-brand-interactive transition-colors">
                          ₦{yourBalanceNgn.toLocaleString()}
                        </p>
                        <p className="text-[11px] mt-0.5 leading-snug">
                          {payoutBuckets.coolingNgn > 0 ? (
                            <span className="font-semibold text-amber-600 dark:text-amber-400">
                              ₦{payoutBuckets.coolingNgn.toLocaleString()} clearing ·{' '}
                              {payoutBuckets.coolingItems[0]?.remaining || '2h escrow'}
                            </span>
                          ) : payoutBuckets.availableNgn > 0 ? (
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              Ready to withdraw to your bank
                            </span>
                          ) : (
                            <span className="text-[#7A7288] dark:text-[#8E89A0]">
                              Verified escrow balance
                            </span>
                          )}
                        </p>
                      </button>
                      <div>
                        <p className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">Rating</p>
                        <p className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums mt-1 inline-flex items-center gap-1.5 text-[#191521] dark:text-white">
                          {Number(averageRating) > 0 ? (
                            <>
                              <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
                              <span>{averageRating}</span>
                            </>
                          ) : (
                            <span>New</span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#7A7288] dark:text-[#8E89A0] mt-0.5">
                          {reviews.length === 1 ? '1 customer review' : `${reviews.length} customer reviews`}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">Waiting</p>
                        <p className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums mt-1 text-brand-interactive">
                          {pendingBookings.length}
                        </p>
                        <p className="text-[11px] text-[#7A7288] dark:text-[#8E89A0] mt-0.5">
                          Needs your reply
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8]">Services</p>
                        <p className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums mt-1 text-[#191521] dark:text-white">
                          {services.length}
                        </p>
                        <p className="text-[11px] text-[#7A7288] dark:text-[#8E89A0] mt-0.5">
                          Open for booking
                        </p>
                      </div>
                    </div>

                    {/* IMPORTANT FIRST: Active Requests & Confirmed Visits appear ABOVE growth promos whenever present */}
                    {activePriorityBookings.length > 0 && (
                      <section>
                        <div className="flex justify-between items-end gap-3 mb-4 pb-3 border-b border-[#EFEAF6] dark:border-white/[0.08]">
                          <div>
                            <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[#191521] dark:text-white">
                              {pendingBookings.length > 0 ? 'Needs Your Reply' : 'Coming Up'}
                            </h3>
                            <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#A09BAE] mt-0.5">
                              {pendingBookings.length > 0
                                ? `${pendingBookings.length} waiting ${pendingBookings.length === 1 ? 'request' : 'requests'}${confirmedBookings.length > 0 ? ` · ${confirmedBookings.length} confirmed` : ''}`
                                : `${confirmedBookings.length} confirmed ${confirmedBookings.length === 1 ? 'visit' : 'visits'} on your schedule`}
                            </p>
                          </div>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                            onClick={() => switchView('bookings')}
                            className="min-h-[40px] px-3.5 rounded-full text-brand-interactive font-bold text-xs sm:text-sm hover:bg-brand-interactive/10 flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                          >
                            <span>See All ({bookings.length})</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </motion.button>
                        </div>

                        <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                          {activePriorityBookings.slice(0, 5).map(b => (
                            <BookingCard
                              key={b.id}
                              booking={b}
                              highlighted={Boolean(checkinBookingIdParam && b.id === checkinBookingIdParam)}
                              emergencyContact={{
                                name: currentUser?.emergencyContactName,
                                phone: currentUser?.emergencyContactPhone,
                              }}
                              onStatusChange={handleStatusChange}
                              onConfirmArrival={handleConfirmArrival}
                              onUnsafeAction={handleUnsafeBookingAction}
                              onCompletedWithPin={handleCompletionVerified}
                              onOpenChat={() => setActiveChatBooking(b)}
                              onOpenSafetyShield={() => setSafetySosBooking(b)}
                              onOpenSafetySetup={() => setIsKycModalOpen(true)}
                            />
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Quick Action + Rewarding Post Stats Summary Ring (clean 2-column split, zero card-in-card nesting) */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                      <div className="lg:col-span-7 p-6 sm:p-8 bg-gradient-to-br from-[#32104D] via-[#5B2692] to-[#3A145A] rounded-[2.2rem] text-white shadow-xl relative overflow-hidden flex flex-col justify-between">
                        <div className="pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full bg-amber-400/20 blur-2xl" />
                        <div className="relative z-10">
                          <p className="text-xs font-bold text-amber-300 mb-1.5">
                            Keep your momentum going
                          </p>
                          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mb-2">
                            Grow Your Bookings
                          </h2>
                          <p className="text-xs sm:text-sm text-white/85 leading-relaxed mb-6 max-w-lg">
                            Add 3 to 5 hashtags on your services so nearby customers find you faster, keep your hours updated, and check how your posts are performing.
                          </p>
                        </div>
                        <div className="relative z-10 flex flex-wrap gap-3">
                          <motion.button
                            whileTap={{ scale: 0.94 }}
                            transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                            onClick={() => setIsCreateServiceOpen(true)}
                            className="min-h-[44px] px-6 py-2.5 bg-amber-400 hover:bg-amber-300 text-[#191521] rounded-full font-bold text-xs sm:text-sm shadow-lg transition-colors flex items-center space-x-2 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Add a Service</span>
                          </motion.button>
                          <motion.button
                            whileTap={{ scale: 0.94 }}
                            transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                            onClick={() => switchView('insights')}
                            className="min-h-[44px] px-6 py-2.5 bg-white/15 hover:bg-white/25 text-white rounded-full font-semibold text-xs sm:text-sm backdrop-blur-md transition-colors flex items-center space-x-2 border border-white/25 cursor-pointer"
                          >
                            <TrendingUp className="w-4 h-4 text-amber-300" />
                            <span>View Insights</span>
                          </motion.button>
                        </div>
                      </div>

                      {/* Rewarding Post Performance Summary Card with Animated Progress Ring */}
                      <motion.button
                        type="button"
                        onClick={() => switchView('insights')}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                        className="lg:col-span-5 text-left p-6 sm:p-7 rounded-[2.2rem] bg-gradient-to-br from-[#F0FDF4] via-white to-[#FEFCE8] dark:from-[#0E1E17] dark:via-[#14171A] dark:to-[#1C1A12] border border-emerald-500/20 dark:border-emerald-400/20 shadow-sm hover:border-emerald-500/40 transition-colors flex flex-col justify-between gap-5 cursor-pointer group"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div className="min-w-0 space-y-1">
                            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                              Post momentum
                            </p>
                            <h3 className="text-lg sm:text-xl font-bold tracking-tight text-[#191521] dark:text-white leading-snug">
                              Your posts are moving
                            </h3>
                            <p className="text-xs text-[#5E586B] dark:text-[#A8A3B5] leading-relaxed">
                              {postStatsSummary.encourager}
                            </p>
                          </div>

                          {/* Animated SVG Progress Ring */}
                          <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                            <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                              <defs>
                                <linearGradient id="eb-post-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                                  <stop offset="0%" stopColor="#10B981" />
                                  <stop offset="55%" stopColor="#34D399" />
                                  <stop offset="100%" stopColor="#F59E0B" />
                                </linearGradient>
                              </defs>
                              <circle
                                cx="40"
                                cy="40"
                                r="32"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="6.5"
                                className="text-emerald-950/10 dark:text-white/10"
                              />
                              <motion.circle
                                cx="40"
                                cy="40"
                                r="32"
                                fill="none"
                                stroke="url(#eb-post-ring-grad)"
                                strokeWidth="6.5"
                                strokeLinecap="round"
                                strokeDasharray={2 * Math.PI * 32}
                                initial={{ strokeDashoffset: 2 * Math.PI * 32 }}
                                animate={{
                                  strokeDashoffset:
                                    2 * Math.PI * 32 * (1 - postStatsSummary.ringPct / 100),
                                }}
                                transition={
                                  prefersReducedMotion
                                    ? { duration: 0.1 }
                                    : { type: 'spring', stiffness: 75, damping: 16, delay: 0.1 }
                                }
                              />
                            </svg>
                            <motion.div
                              initial={prefersReducedMotion ? false : { scale: 0.72, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ type: 'spring', stiffness: 420, damping: 18, delay: 0.18 }}
                              className="absolute inset-0 flex flex-col items-center justify-center text-center"
                            >
                              <span className="text-xl font-black tracking-tight tabular-nums text-[#191521] dark:text-white leading-none">
                                {postStatsSummary.totalHits}
                              </span>
                              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                                hits
                              </span>
                            </motion.div>
                          </div>
                        </div>

                        {/* Bare typographic metrics row (no boxed cards inside card) */}
                        <div className="pt-4 border-t border-emerald-950/10 dark:border-white/10 flex items-end justify-between gap-2">
                          <div className="grid grid-cols-4 gap-3 flex-1">
                            {[
                              { label: 'Views', val: postStatsSummary.totalViews },
                              { label: 'Likes', val: postStatsSummary.totalLikes },
                              { label: 'Saves', val: postStatsSummary.totalSaves },
                              { label: 'Booked', val: postStatsSummary.paidBookings },
                            ].map((m, i) => (
                              <div key={m.label}>
                                <motion.p
                                  initial={prefersReducedMotion ? false : { y: 6, opacity: 0 }}
                                  animate={{ y: 0, opacity: 1 }}
                                  transition={{ type: 'spring', stiffness: 420, damping: 20, delay: 0.12 + i * 0.04 }}
                                  className="text-base sm:text-lg font-extrabold tabular-nums text-[#191521] dark:text-white leading-none"
                                >
                                  {m.val}
                                </motion.p>
                                <p className="text-[11px] font-medium text-[#6E657A] dark:text-[#9892A8] mt-1">
                                  {m.label}
                                </p>
                              </div>
                            ))}
                          </div>
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5 shrink-0">
                            <span>Insights</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </motion.button>
                    </div>

                    {/* Calm Empty Requests Strip when no active bookings exist */}
                    {activePriorityBookings.length === 0 && (
                      <section>
                        <div className="flex justify-between items-end gap-3 mb-4 pb-3 border-b border-[#EFEAF6] dark:border-white/[0.08]">
                          <div>
                            <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[#191521] dark:text-white">
                              Active Requests
                            </h3>
                            <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#A09BAE] mt-0.5">
                              Paid requests and confirmed visits will appear at the top here
                            </p>
                          </div>
                          {bookings.length > 0 && (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                              onClick={() => switchView('bookings')}
                              className="min-h-[40px] px-3.5 rounded-full text-brand-interactive font-bold text-xs sm:text-sm hover:bg-brand-interactive/10 flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                            >
                              <span>History ({bookings.length})</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </motion.button>
                          )}
                        </div>

                        <div className="py-12 text-center text-[#6C757D]">
                          <Calendar className="w-9 h-9 opacity-30 mx-auto mb-3" />
                          <h4 className="font-bold text-base sm:text-lg mb-1 text-[#191521] dark:text-white">No Active Requests Yet</h4>
                          <p className="text-xs sm:text-sm max-w-sm mx-auto">
                            As soon as someone books and pays for one of your services, it will show up right at the top.
                          </p>
                        </div>
                      </section>
                    )}
                  </div>
                )}

                {/* TAB 2: YOUR BOOKINGS (Priority Grouped: Waiting -> Confirmed -> Completed -> Declined collapsed at bottom) */}
                {view === 'bookings' && (
                  <div className="space-y-5">
                    {/* Unboxed Animated-Underline Filter Tabs (Zero Cramped Pills) */}
                    <div className="flex items-center gap-5 sm:gap-6 border-b border-[#EFEAF6] dark:border-white/[0.09] overflow-x-auto no-scrollbar">
                      {(['ALL', BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.COMPLETED, BookingStatus.CANCELLED] as const).map(f => {
                        const active = bookingFilter === f;
                        const count =
                          f === 'ALL'
                            ? bookings.length
                            : f === BookingStatus.PENDING
                              ? pendingBookings.length
                              : f === BookingStatus.CONFIRMED
                                ? confirmedBookings.length
                                : f === BookingStatus.COMPLETED
                                  ? completedBookings.length
                                  : cancelledBookings.length;
                        const label =
                          f === 'ALL'
                            ? 'All'
                            : f === BookingStatus.PENDING
                              ? 'Waiting'
                              : f === BookingStatus.CONFIRMED
                                ? 'Confirmed'
                                : f === BookingStatus.COMPLETED
                                  ? 'Done'
                                  : 'Declined';
                        return (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setBookingFilter(f)}
                            className={`relative pb-3 text-xs sm:text-sm whitespace-nowrap inline-flex items-baseline gap-1.5 transition-colors cursor-pointer ${active
                              ? 'font-bold text-[#191521] dark:text-white'
                              : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
                              }`}
                          >
                            <span>{label}</span>
                            <span
                              className={`text-[11px] font-semibold tabular-nums ${f === BookingStatus.PENDING && count > 0
                                ? 'text-brand-interactive dark:text-brand-accent'
                                : 'opacity-65'
                                }`}
                            >
                              {count}
                            </span>
                            {active && (
                              <motion.span
                                layoutId="agent-booking-filter-underline"
                                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                                className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Bookings List: Priority-grouped in ALL view so important jobs stay up and declined stay tucked down */}
                    {bookingFilter === 'ALL' ? (
                      bookings.length > 0 ? (
                        <div className="space-y-8">
                          {pendingBookings.length > 0 && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between pb-2 border-b border-[#EFEAF6] dark:border-white/[0.08]">
                                <h4 className="text-sm font-bold text-[#191521] dark:text-white">
                                  Waiting for Your Reply ({pendingBookings.length})
                                </h4>
                                <span className="text-[11px] font-semibold text-brand-interactive dark:text-brand-accent">
                                  Priority
                                </span>
                              </div>
                              <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                                {pendingBookings.map(b => (
                                  <BookingCard
                                    key={b.id}
                                    booking={b}
                                    highlighted={Boolean(checkinBookingIdParam && b.id === checkinBookingIdParam)}
                                    emergencyContact={{
                                      name: currentUser?.emergencyContactName,
                                      phone: currentUser?.emergencyContactPhone,
                                    }}
                                    onStatusChange={handleStatusChange}
                                    onConfirmArrival={handleConfirmArrival}
                                    onUnsafeAction={handleUnsafeBookingAction}
                                    onCompletedWithPin={handleCompletionVerified}
                                    onOpenChat={() => setActiveChatBooking(b)}
                                    onOpenSafetyShield={() => setSafetySosBooking(b)}
                                    onOpenSafetySetup={() => setIsKycModalOpen(true)}
                                  />
                                ))}
                              </div>
                            </div>
                          )}

                          {confirmedBookings.length > 0 && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between pb-2 border-b border-[#EFEAF6] dark:border-white/[0.08]">
                                <h4 className="text-sm font-bold text-[#191521] dark:text-white">
                                  Confirmed &amp; Coming Up ({confirmedBookings.length})
                                </h4>
                                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  Active
                                </span>
                              </div>
                              <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                                {confirmedBookings.map(b => (
                                  <BookingCard
                                    key={b.id}
                                    booking={b}
                                    highlighted={Boolean(checkinBookingIdParam && b.id === checkinBookingIdParam)}
                                    emergencyContact={{
                                      name: currentUser?.emergencyContactName,
                                      phone: currentUser?.emergencyContactPhone,
                                    }}
                                    onStatusChange={handleStatusChange}
                                    onConfirmArrival={handleConfirmArrival}
                                    onUnsafeAction={handleUnsafeBookingAction}
                                    onCompletedWithPin={handleCompletionVerified}
                                    onOpenChat={() => setActiveChatBooking(b)}
                                    onOpenSafetyShield={() => setSafetySosBooking(b)}
                                    onOpenSafetySetup={() => setIsKycModalOpen(true)}
                                  />
                                ))}
                              </div>
                            </div>
                          )}

                          {completedBookings.length > 0 && (
                            <div className="space-y-1">
                              <div className="pb-2 border-b border-[#EFEAF6] dark:border-white/[0.08]">
                                <h4 className="text-sm font-bold text-[#5E586B] dark:text-[#A09BAE]">
                                  Completed Visits ({completedBookings.length})
                                </h4>
                              </div>
                              <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                                {completedBookings.map(b => (
                                  <BookingCard
                                    key={b.id}
                                    booking={b}
                                    highlighted={Boolean(checkinBookingIdParam && b.id === checkinBookingIdParam)}
                                    emergencyContact={{
                                      name: currentUser?.emergencyContactName,
                                      phone: currentUser?.emergencyContactPhone,
                                    }}
                                    onStatusChange={handleStatusChange}
                                    onConfirmArrival={handleConfirmArrival}
                                    onUnsafeAction={handleUnsafeBookingAction}
                                    onCompletedWithPin={handleCompletionVerified}
                                    onOpenChat={() => setActiveChatBooking(b)}
                                    onOpenSafetyShield={() => setSafetySosBooking(b)}
                                    onOpenSafetySetup={() => setIsKycModalOpen(true)}
                                  />
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Declined / Cancelled always pushed cleanly to the very bottom (collapsed by default) */}
                          {cancelledBookings.length > 0 && (
                            <div className="pt-2 border-t border-[#EFEAF6] dark:border-white/[0.08]">
                              <button
                                type="button"
                                onClick={() => setShowDeclinedInAll((prev) => !prev)}
                                aria-expanded={showDeclinedInAll}
                                className="w-full py-2.5 flex items-center justify-between gap-2 text-left text-xs sm:text-sm font-semibold text-[#7A7288] dark:text-[#9690A6] hover:text-[#191521] dark:hover:text-white transition-colors cursor-pointer"
                              >
                                <span>
                                  Declined &amp; Cancelled ({cancelledBookings.length})
                                </span>
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-brand-interactive dark:text-brand-accent">
                                  <span>{showDeclinedInAll ? 'Hide' : 'Show'}</span>
                                  <ChevronRight
                                    className={`w-4 h-4 transition-transform duration-200 ${showDeclinedInAll ? 'rotate-90' : ''}`}
                                  />
                                </span>
                              </button>

                              <AnimatePresence initial={false}>
                                {showDeclinedInAll && (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    className="overflow-hidden"
                                  >
                                    <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08] mt-1">
                                      {cancelledBookings.map(b => (
                                        <BookingCard
                                          key={b.id}
                                          booking={b}
                                          highlighted={Boolean(checkinBookingIdParam && b.id === checkinBookingIdParam)}
                                          emergencyContact={{
                                            name: currentUser?.emergencyContactName,
                                            phone: currentUser?.emergencyContactPhone,
                                          }}
                                          onStatusChange={handleStatusChange}
                                          onConfirmArrival={handleConfirmArrival}
                                          onUnsafeAction={handleUnsafeBookingAction}
                                          onCompletedWithPin={handleCompletionVerified}
                                          onOpenChat={() => setActiveChatBooking(b)}
                                          onOpenSafetyShield={() => setSafetySosBooking(b)}
                                          onOpenSafetySetup={() => setIsKycModalOpen(true)}
                                        />
                                      ))}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="py-16 text-center text-[#6C757D]">
                          <AnimatedCalendarEmptyState />
                          <h4 className="font-bold text-base sm:text-lg mb-1 text-[#191521] dark:text-white">No bookings yet</h4>
                          <p className="text-xs sm:text-sm max-w-sm mx-auto text-[#6C757D] dark:text-[#A0AEC0]">
                            When customers book your services, their requests will show up here.
                          </p>
                        </div>
                      )
                    ) : (
                      <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                        {filteredBookings.length > 0 ? (
                          filteredBookings.map(b => (
                            <BookingCard
                              key={b.id}
                              booking={b}
                              highlighted={Boolean(checkinBookingIdParam && b.id === checkinBookingIdParam)}
                              emergencyContact={{
                                name: currentUser?.emergencyContactName,
                                phone: currentUser?.emergencyContactPhone,
                              }}
                              onStatusChange={handleStatusChange}
                              onConfirmArrival={handleConfirmArrival}
                              onUnsafeAction={handleUnsafeBookingAction}
                              onCompletedWithPin={handleCompletionVerified}
                              onOpenChat={() => setActiveChatBooking(b)}
                              onOpenSafetyShield={() => setSafetySosBooking(b)}
                              onOpenSafetySetup={() => setIsKycModalOpen(true)}
                            />
                          ))
                        ) : (
                          <div className="py-16 text-center text-[#6C757D]">
                            <AnimatedCalendarEmptyState />
                            <h4 className="font-bold text-base sm:text-lg mb-1 text-[#191521] dark:text-white">Nothing here yet</h4>
                            <p className="text-xs sm:text-sm max-w-sm mx-auto text-[#6C757D] dark:text-[#A0AEC0]">
                              Try another tab above to see your other bookings.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2B: MESSAGES */}
                {view === 'messages' && (
                  <div className="max-w-3xl space-y-4">
                    <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8]">
                      Quick replies help turn questions into confirmed bookings.
                    </p>

                    {chatThreads.length > 0 ? (
                      <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08] border-t border-[#EFEAF6] dark:border-white/[0.08]">
                        {chatThreads.map((thread) => {
                          const linkedBooking = thread.lastBookingId
                            ? bookings.find((b) => b.id === thread.lastBookingId)
                            : undefined;
                          const statusText =
                            thread.lastBookingStatus === BookingStatus.PENDING
                              ? 'Waiting'
                              : thread.lastBookingStatus === BookingStatus.CONFIRMED
                                ? 'Confirmed'
                                : thread.lastBookingStatus === BookingStatus.COMPLETED
                                  ? 'Done'
                                  : thread.lastBookingStatus === BookingStatus.CANCELLED
                                    ? 'Declined'
                                    : 'Question';

                          return (
                            <motion.button
                              key={thread.id}
                              type="button"
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                              transition={{ type: 'spring', stiffness: 520, damping: 28 }}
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
                              className="w-full py-4 sm:py-5 flex items-center justify-between gap-3.5 text-left hover:bg-brand-interactive/[0.03] px-2 -mx-2 rounded-2xl transition-colors cursor-pointer"
                            >
                              <div className="flex items-center gap-3.5 min-w-0">
                                <SafeCircleAvatar
                                  src={thread.customerAvatar}
                                  name={thread.customerName}
                                  className="w-12 h-12 text-sm"
                                />

                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className="font-bold text-sm sm:text-base text-[#191521] dark:text-white truncate">
                                      {thread.customerName}
                                    </span>
                                    <span className="text-[11px] font-semibold text-brand-interactive">
                                      {statusText}
                                    </span>
                                    {thread.lastBookingPaymentStatus === 'paid' && (
                                      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                        · Paid
                                      </span>
                                    )}
                                    {thread.unreadCount > 0 && (
                                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                                        {thread.unreadCount}
                                      </span>
                                    )}
                                  </div>

                                  {thread.lastServiceName && (
                                    <p className="text-xs font-semibold text-[#5E586B] dark:text-[#B8B2C6] truncate mt-0.5">
                                      {thread.lastServiceName}
                                    </p>
                                  )}
                                  <p className="text-xs sm:text-[13px] text-[#6E657A] dark:text-[#9892A8] truncate mt-0.5 max-w-xl">
                                    {thread.lastMessagePreview}
                                  </p>
                                </div>
                              </div>

                              <div className="text-right shrink-0 space-y-1">
                                <span className="text-[11px] text-[#7A7288] dark:text-[#8E89A0] block">
                                  {formatChatListTimestamp(thread.lastMessageAt)}
                                </span>
                                <span className="text-xs font-bold text-brand-interactive inline-flex items-center gap-1">
                                  <span>Reply</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </span>
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-14 text-center">
                        <MessageSquare className="w-9 h-9 text-brand-interactive/35 mx-auto mb-3" />
                        <h4 className="font-bold text-base text-[#191521] dark:text-white">
                          No messages yet
                        </h4>
                        <p className="text-xs sm:text-sm max-w-sm mx-auto text-[#6E657A] dark:text-[#9892A8] mt-1">
                          When a customer sends you a question or books you, your chat will show up right here.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: YOUR HOURS */}
                {view === 'availability' && (
                  <div className="max-w-2xl divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                    {/* Away Today Toggle Row (no boxed card, no pulse dot) */}
                    <div className="pb-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h3 className="font-bold text-lg sm:text-xl text-[#191521] dark:text-white">
                          {availability.isEmergencyOff ? 'Paused for Today' : 'Open for Bookings Today'}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] leading-relaxed max-w-md mt-1">
                          Take the rest of today off without changing your regular weekly hours.
                        </p>
                      </div>

                      <motion.button
                        type="button"
                        disabled={togglingPause}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                        onClick={() => void handleTogglePauseToday()}
                        className={`min-h-[44px] px-6 rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-60 shrink-0 ${availability.isEmergencyOff
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-brand-surface dark:bg-white/[0.08] text-[#191521] dark:text-white hover:bg-brand-interactive/15'
                          }`}
                      >
                        {togglingPause
                          ? 'Updating...'
                          : availability.isEmergencyOff
                            ? 'Resume Bookings'
                            : 'Pause Today'}
                      </motion.button>
                    </div>

                    {/* Regular Schedule Form — clean open layout */}
                    <form onSubmit={handleSaveSchedule} className="pt-7 space-y-8">
                      <div>
                        <h3 className="font-bold text-lg sm:text-xl text-[#191521] dark:text-white mb-1">
                          Days You Work
                        </h3>
                        <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mb-4">
                          Tap the days you are free to take bookings. Any day you turn off stays closed on your calendar.
                        </p>

                        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                          {DAYS_OF_WEEK.map(day => {
                            const isSelected = availability.days.includes(day);
                            return (
                              <motion.button
                                key={day}
                                type="button"
                                whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                                transition={{ type: 'spring', stiffness: 540, damping: 24 }}
                                onClick={() => toggleDay(day)}
                                className={`min-h-[56px] rounded-2xl text-xs font-bold flex flex-col items-center justify-center transition-colors cursor-pointer ${isSelected
                                  ? 'bg-brand-interactive text-white shadow-sm'
                                  : 'bg-brand-surface dark:bg-white/[0.06] text-[#6E657A] dark:text-[#9892A8]'
                                  }`}
                              >
                                <span>{day.slice(0, 3)}</span>
                                <div className="mt-1">
                                  {isSelected ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5 opacity-35" />}
                                </div>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Operating Hours (Strictly Daylight Safety Window: 8:00 AM – 6:00 PM) */}
                      <div className="space-y-2.5 pt-6 border-t border-[#EFEAF6] dark:border-white/[0.08]">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                          <div>
                            <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-2">
                              Start Time
                            </label>
                            <select
                              value={
                                ['08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM', '12:00 PM'].includes(availability.startTime)
                                  ? availability.startTime
                                  : '08:00 AM'
                              }
                              onChange={(e) => setAvailability(prev => ({ ...prev, startTime: e.target.value }))}
                              className="w-full min-h-[46px] px-4 py-3 bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm font-semibold text-[#191521] dark:text-white outline-none focus:border-brand-interactive transition-colors"
                            >
                              {['08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM', '12:00 PM'].map(t => (
                                <option key={t} value={t}>{t}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-2">
                              Closing Time
                            </label>
                            <select
                              value={
                                ['02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM', '06:00 PM'].includes(availability.endTime)
                                  ? availability.endTime
                                  : '06:00 PM'
                              }
                              onChange={(e) => setAvailability(prev => ({ ...prev, endTime: e.target.value }))}
                              className="w-full min-h-[46px] px-4 py-3 bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm font-semibold text-[#191521] dark:text-white outline-none focus:border-brand-interactive transition-colors"
                            >
                              {['02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM', '06:00 PM'].map(t => (
                                <option key={t} value={t}>{t}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <p className="text-xs text-[#6E657A] dark:text-[#9892A8]">
                          Doorstep appointments run during daylight hours (8:00 AM – 6:00 PM) for safety.
                        </p>
                      </div>

                      {/* Buffer Duration with morphing spring pill */}
                      <div className="pt-6 border-t border-[#EFEAF6] dark:border-white/[0.08]">
                        <label className="block text-sm font-bold text-[#191521] dark:text-white mb-1">
                          Break Between Bookings
                        </label>
                        <p className="text-xs text-[#6E657A] dark:text-[#9892A8] mb-3.5">
                          Give yourself time to travel, clean up, and set up before your next customer.
                        </p>
                        <div className="inline-grid grid-cols-4 gap-1 p-1 rounded-full bg-brand-surface dark:bg-white/[0.06] w-full sm:w-auto">
                          {[15, 30, 45, 60].map(mins => {
                            const active = availability.bufferMinutes === mins;
                            return (
                              <motion.button
                                key={mins}
                                type="button"
                                whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                                onClick={() => setAvailability(prev => ({ ...prev, bufferMinutes: mins }))}
                                className={`relative min-h-[40px] px-4 rounded-full text-xs font-bold transition-colors cursor-pointer ${active
                                  ? 'text-white'
                                  : 'text-[#5E586B] dark:text-[#A09BAE]'
                                  }`}
                              >
                                {active && (
                                  <motion.span
                                    layoutId="agent-buffer-pill"
                                    transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.75 }}
                                    className="absolute inset-0 rounded-full bg-brand-interactive shadow-sm"
                                  />
                                )}
                                <span className="relative z-10">{mins}m</span>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Save Button */}
                      <div className="pt-4">
                        <motion.button
                          type="submit"
                          disabled={savingSchedule}
                          whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                          className="w-full sm:w-auto min-h-[46px] px-8 bg-brand-interactive hover:bg-brand-interactive/90 text-white rounded-full font-bold text-sm disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {savingSchedule ? (
                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          ) : (
                            <>
                              <CheckCircle className="w-4 h-4" />
                              <span>Save Hours</span>
                            </>
                          )}
                        </motion.button>
                      </div>
                    </form>
                  </div>
                )}

                {/* TAB 4: YOUR SERVICES — whole-row tappable to morph open live graph */}
                {view === 'services' && (
                  <div className="max-w-3xl space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-3 border-b border-[#EFEAF6] dark:border-white/[0.08]">
                      <div>
                        <h3 className="text-xl sm:text-2xl font-bold text-[#191521] dark:text-white">
                          Your Services ({services.length})
                        </h3>
                        <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mt-0.5">
                          Tap any service row to see its views, likes, saves, and graph
                        </p>
                      </div>
                      <motion.button
                        type="button"
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                        onClick={() => setIsCreateServiceOpen(true)}
                        className="min-h-[44px] px-6 bg-brand-interactive hover:bg-brand-interactive/90 text-white rounded-full font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 self-start sm:self-auto transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add a Service</span>
                      </motion.button>
                    </div>

                    {services.length > 0 ? (
                      <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                        {services.map(s => {
                          const isExpanded = expandedServiceId === s.id;
                          const stats = analyticsByService[s.id];
                          const bookingCount = bookings.filter(
                            (b) => b.serviceId === s.id && b.status !== BookingStatus.CANCELLED
                          ).length;
                          const rowMetrics = {
                            views: Math.max(stats?.views ?? 0, s.viewsCount ?? 0),
                            likes: stats?.likes ?? 0,
                            saves: stats?.saves ?? 0,
                            bookings: bookingCount,
                          };

                          return (
                            <motion.div
                              key={s.id}
                              layout
                              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                              onClick={() => {
                                if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                                  navigator.vibrate(8);
                                }
                                setExpandedServiceId((prev) => (prev === s.id ? null : s.id));
                              }}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setExpandedServiceId((prev) => (prev === s.id ? null : s.id));
                                }
                              }}
                              aria-expanded={isExpanded}
                              className="py-5 px-2 -mx-2 rounded-2xl hover:bg-brand-interactive/[0.03] transition-colors cursor-pointer"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                                  <SafeServiceThumb
                                    src={s.image}
                                    alt={s.name}
                                    fallbackLabel={s.category || 'Service'}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <h4 className="font-bold text-base text-[#191521] dark:text-white truncate">
                                        {s.name}
                                      </h4>
                                      <motion.span
                                        animate={{ rotate: isExpanded ? 90 : 0 }}
                                        transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                                        className="text-amber-500 shrink-0"
                                        aria-hidden="true"
                                      >
                                        <ChevronRight className="w-4 h-4" />
                                      </motion.span>
                                    </div>
                                    <p className="text-xs text-[#6E657A] dark:text-[#9892A8] mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                      <span>{s.category}</span>
                                      <span className="inline-flex items-center gap-1">
                                        <Clock className="w-3 h-3 text-brand-interactive" />
                                        {s.durationMins || 60} mins
                                      </span>
                                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                                        <TrendingUp className="w-3 h-3" />
                                        {isExpanded ? 'Hide graph' : `${rowMetrics.views} views · ${rowMetrics.saves} saves`}
                                      </span>
                                    </p>
                                    <p className="text-base font-bold tabular-nums text-[#191521] dark:text-white mt-1.5">
                                      ₦{s.price.toLocaleString()}
                                    </p>
                                  </div>
                                </div>

                                <div
                                  className="flex items-center gap-2 shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <motion.button
                                    type="button"
                                    whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingService(s);
                                    }}
                                    className="flex-1 sm:flex-none min-h-[42px] px-5 bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-brand-primary dark:text-white rounded-full font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5 text-brand-interactive" />
                                    <span>Edit</span>
                                  </motion.button>
                                  <motion.button
                                    type="button"
                                    whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setRedirectOnShareClose(false);
                                      setCreatedServiceForShare(s);
                                      setIsShareModalOpen(true);
                                    }}
                                    className="min-h-[42px] min-w-[42px] px-4 bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-[#5E586B] dark:text-[#C5BFD6] rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer"
                                    aria-label={`Share ${s.name}`}
                                  >
                                    <Share2 className="w-4 h-4" />
                                    <span className="hidden sm:inline">Share</span>
                                  </motion.button>
                                </div>
                              </div>

                              <AnimatePresence initial={false}>
                                {isExpanded && (
                                  <ServiceRowAnalyticsDrawer
                                    service={s}
                                    metrics={rowMetrics}
                                    onEdit={() => setEditingService(s)}
                                    onShare={() => {
                                      setRedirectOnShareClose(false);
                                      setCreatedServiceForShare(s);
                                      setIsShareModalOpen(true);
                                    }}
                                  />
                                )}
                              </AnimatePresence>
                            </motion.div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-14 text-center">
                        <AnimatedServicesEmptyState />
                        <h4 className="font-bold text-lg mb-1 text-[#191521] dark:text-white">No services added yet</h4>
                        <p className="text-xs sm:text-sm mb-6 max-w-sm mx-auto text-[#6E657A] dark:text-[#9892A8]">
                          Add the services you offer with prices and timing so customers can start booking you.
                        </p>
                        <motion.button
                          type="button"
                          whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                          onClick={() => setIsCreateServiceOpen(true)}
                          className="min-h-[44px] px-7 bg-brand-interactive hover:bg-brand-interactive/90 text-white rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                        >
                          Add Your First Service
                        </motion.button>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4B: TRANSACTIONS — immutable specialist escrow & payout ledger */}
                {view === 'transactions' && (
                  <div className="max-w-3xl">
                    <AgentTransactionsTab
                      bookings={bookings}
                      withdrawals={withdrawals}
                      availableNgn={payoutBuckets.availableNgn}
                      coolingNgn={payoutBuckets.coolingNgn}
                      paidOutNgn={payoutBuckets.paidOutNgn}
                      nowTick={nowTick}
                      onGoToPayouts={() => switchView('payouts')}
                    />
                  </div>
                )}

                {/* TAB 5: PAYOUTS & BANK — clean card-free layout */}
                {view === 'payouts' && (
                  <div className="max-w-2xl divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                    {/* Balance & Withdraw Row */}
                    <div className="pb-8 space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <div>
                          <span className="text-xs font-semibold text-brand-interactive block mb-1">
                            Ready to withdraw
                          </span>
                          <div className="text-3xl sm:text-4xl font-bold tracking-tight text-[#191521] dark:text-white tabular-nums">
                            ₦{payoutBuckets.availableNgn.toLocaleString()}
                          </div>
                          <p className="text-xs text-[#6E657A] dark:text-[#9892A8] mt-1">
                            {payoutBuckets.availableCount}{' '}
                            {payoutBuckets.availableCount === 1 ? 'finished booking' : 'finished bookings'} ready to cash out
                          </p>
                        </div>

                        <motion.button
                          type="button"
                          whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                          disabled={
                            payoutBuckets.availableNgn <= 0 ||
                            bankStatus.isLocked ||
                            bankForm.accountNumber.trim().length !== 10 ||
                            withdrawing
                          }
                          onClick={() => setIsWithdrawConfirmOpen(true)}
                          className="min-h-[46px] px-7 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs sm:text-sm font-bold disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                        >
                          Withdraw to Bank
                        </motion.button>
                      </div>

                      <div className="grid grid-cols-2 gap-6 pt-5 border-t border-[#EFEAF6] dark:border-white/[0.08]">
                        <div>
                          <span className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8] block">
                            Clearing soon
                          </span>
                          <div className="text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
                            ₦{payoutBuckets.coolingNgn.toLocaleString()}
                          </div>
                          <p className="text-[11px] text-[#7A7288] dark:text-[#8E89A0] mt-0.5">
                            Ready 2 hours after you mark done
                          </p>
                        </div>

                        <div>
                          <span className="text-xs font-medium text-[#6E657A] dark:text-[#9892A8] block">
                            Sent to bank
                          </span>
                          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
                            ₦{payoutBuckets.paidOutNgn.toLocaleString()}
                          </div>
                          <p className="text-[11px] text-[#7A7288] dark:text-[#8E89A0] mt-0.5">
                            Already paid into your account
                          </p>
                        </div>
                      </div>

                      {payoutBuckets.coolingItems.length > 0 && (
                        <div className="space-y-2 pt-2">
                          <p className="text-xs font-bold text-[#191521] dark:text-white">
                            Clearing shortly
                          </p>
                          <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                            {payoutBuckets.coolingItems.map((item) => (
                              <div
                                key={item.id}
                                className="py-2.5 flex items-center justify-between text-xs"
                              >
                                <span className="font-semibold text-[#191521] dark:text-white truncate">
                                  {item.serviceName} · ₦{item.price.toLocaleString()}
                                </span>
                                <span className="font-bold text-amber-600 dark:text-amber-400 shrink-0 ml-3 tabular-nums">
                                  {item.remaining}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 20-Day Payout Check Note (clean left accent bar, no heavy boxed banner) */}
                    <div className="py-7">
                      {bankStatus.isLocked ? (
                        <div className="border-l-2 border-amber-500 pl-4 space-y-4">
                          <div className="flex items-start gap-3">
                            <Lock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                            <div>
                              <h3 className="font-bold text-base sm:text-lg text-[#191521] dark:text-white">
                                Your Bank Details Open After 20 Days
                              </h3>
                              <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] leading-relaxed mt-1">
                                New accounts wait 20 days before adding a bank account. Once saved, you can update your bank details once every 14 days to keep your money safe.
                              </p>
                            </div>
                          </div>

                          <div className="space-y-2 max-w-md">
                            <div className="flex justify-between text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE]">
                              <span>Day {bankStatus.daysElapsed} of 20</span>
                              <span>{bankStatus.daysRemaining} left</span>
                            </div>
                            <div className="w-full h-2 bg-amber-500/15 rounded-full overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${Math.min(100, Math.max(5, (bankStatus.daysElapsed / 20) * 100))}%` }}
                                transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                                className="h-full bg-amber-500 rounded-full"
                              />
                            </div>
                            <p className="text-[11px] text-[#7A7288] dark:text-[#8E89A0]">
                              Opens around <span className="font-semibold text-[#191521] dark:text-white">{bankStatus.unlockDate}</span>
                            </p>
                          </div>
                        </div>
                      ) : bankStatus.isUpdateCooldownActive ? (
                        <div className="border-l-2 border-amber-500 pl-4 space-y-2">
                          <div className="flex items-start gap-3">
                            <Lock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                            <div>
                              <h3 className="font-bold text-base sm:text-lg text-[#191521] dark:text-white">
                                Bank Account Protected for 14 Days
                              </h3>
                              <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] leading-relaxed mt-1">
                                For your safety, payout bank details can only be updated once every 14 days. This protects your earnings if someone ever tries to access your account without permission.
                              </p>
                              <p className="text-xs font-semibold text-[#191521] dark:text-white mt-2">
                                Next change available on{' '}
                                <span className="text-amber-600 dark:text-amber-400">
                                  {bankStatus.nextUpdateDate}
                                </span>{' '}
                                ({bankStatus.cooldownDaysRemaining} day{bankStatus.cooldownDaysRemaining === 1 ? '' : 's'} left)
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="border-l-2 border-emerald-500 pl-4 flex items-start gap-3">
                          <Unlock className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                          <div>
                            <h3 className="font-bold text-base sm:text-lg text-[#191521] dark:text-white">
                              Ready for Payouts
                            </h3>
                            <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] leading-relaxed mt-0.5">
                              Double-check your account details before saving — to protect your earnings, you can only update your bank account once every 14 days.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Plain-English Payment Protection (Escrow) Guidance */}
                      <div className="mt-6 pt-5 border-t border-[#EFEAF6] dark:border-white/[0.08] border-l-2 border-l-brand-interactive pl-4">
                        <div className="flex items-start gap-3">
                          <ShieldCheck className="w-5 h-5 text-brand-interactive shrink-0 mt-0.5" />
                          <div className="space-y-1.5">
                            <h4 className="font-bold text-sm sm:text-base text-[#191521] dark:text-white">
                              How payment protection works
                            </h4>
                            <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] leading-relaxed">
                              Everything Beauty holds every customer payment safely in escrow until the service is completed. If a customer cancels or you decline a booking, those funds stay held and are refunded fairly according to policy. Once you complete a session, your payout unlocks here 2 hours later so you can withdraw straight to your saved bank account.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bank Details Form — clean open inputs */}
                    <form onSubmit={handleSaveBankDetails} className="py-7 space-y-5">
                      <div>
                        <h3 className="font-bold text-lg sm:text-xl text-[#191521] dark:text-white">
                          Bank Account
                        </h3>
                        <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mt-0.5">
                          Where we send the money from your finished bookings.
                        </p>
                      </div>

                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1.5">
                            Bank Name
                          </label>
                          <select
                            disabled={!bankStatus.canEditBankDetails}
                            value={bankForm.bankName}
                            onChange={(e) => setBankForm(prev => ({ ...prev, bankName: e.target.value }))}
                            className="w-full min-h-[46px] px-4 py-3 bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm font-semibold text-[#191521] dark:text-white outline-none focus:border-brand-interactive disabled:opacity-50 transition-colors"
                          >
                            {NIGERIAN_BANKS.map(b => (
                              <option key={b} value={b}>{b}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1.5">
                            Account Number
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            disabled={!bankStatus.canEditBankDetails}
                            maxLength={10}
                            placeholder="0123456789"
                            value={bankForm.accountNumber}
                            onChange={(e) => setBankForm(prev => ({ ...prev, accountNumber: e.target.value.replace(/\D/g, '') }))}
                            className="w-full min-h-[46px] px-4 py-3 bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm font-bold tracking-wider tabular-nums text-[#191521] dark:text-white outline-none focus:border-brand-interactive disabled:opacity-50 transition-colors"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1.5">
                            Account Name
                          </label>
                          <input
                            type="text"
                            disabled={!bankStatus.canEditBankDetails}
                            placeholder="Name on your bank account"
                            value={bankForm.accountName}
                            onChange={(e) => setBankForm(prev => ({ ...prev, accountName: e.target.value }))}
                            className="w-full min-h-[46px] px-4 py-3 bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm font-semibold text-[#191521] dark:text-white outline-none focus:border-brand-interactive disabled:opacity-50 transition-colors"
                          />
                        </div>
                      </div>

                      <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs text-[#6E657A] dark:text-[#9892A8]">
                          Message support if you need help with your account or payouts.
                        </p>

                        <motion.button
                          type="submit"
                          disabled={!bankStatus.canEditBankDetails || savingBank}
                          whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                          className="w-full sm:w-auto min-h-[46px] px-8 bg-brand-interactive hover:bg-brand-interactive/90 text-white rounded-full font-bold text-sm disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {savingBank ? (
                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          ) : (
                            <>
                              <CheckCircle className="w-4 h-4" />
                              <span>Save Bank Details</span>
                            </>
                          )}
                        </motion.button>
                      </div>
                    </form>

                    {/* Recent Withdrawals */}
                    {withdrawals.length > 0 && (
                      <div className="pt-7 space-y-3">
                        <h3 className="font-bold text-lg text-[#191521] dark:text-white">
                          Recent Withdrawals
                        </h3>
                        <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                          {withdrawals.map((w) => (
                            <div key={w.id} className="py-3.5 flex items-center justify-between gap-3 text-xs">
                              <div>
                                <p className="font-bold text-sm text-[#191521] dark:text-white tabular-nums">
                                  ₦{Math.round(w.amountKobo / 100).toLocaleString()}
                                </p>
                                <p className="text-[#6E657A] dark:text-[#9892A8] mt-0.5">
                                  {w.bankName} ({w.accountNumberMasked}) · {formatHumanDate(w.createdAt)}
                                </p>
                              </div>
                              <span
                                className={`text-xs font-bold ${w.status === 'success'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : w.status === 'failed' || w.status === 'reversed'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                  }`}
                              >
                                {w.status === 'success'
                                  ? 'Sent'
                                  : w.status === 'failed' || w.status === 'reversed'
                                    ? 'Not sent'
                                    : 'Processing'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 6: CLIENT REVIEWS — clean hairline list */}
                {view === 'reviews' && (
                  <div className="max-w-3xl space-y-5">
                    <div className="pb-3 border-b border-[#EFEAF6] dark:border-white/[0.08]">
                      <h3 className="text-xl sm:text-2xl font-bold text-[#191521] dark:text-white">
                        Customer Reviews ({reviews.length})
                      </h3>
                      <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mt-0.5">
                        What customers said after their visit
                      </p>
                    </div>

                    {reviews.length > 0 ? (
                      <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                        {reviews.map(r => (
                          <div key={r.id} className="py-5 space-y-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <SafeCircleAvatar
                                  src={r.userAvatar}
                                  name={r.userName}
                                  className="w-10 h-10 text-xs"
                                />
                                <div className="min-w-0">
                                  <h4 className="font-bold text-sm text-[#191521] dark:text-white truncate">
                                    {r.userName}
                                  </h4>
                                  <span className="text-xs text-brand-interactive font-semibold">
                                    {r.serviceName}
                                  </span>
                                </div>
                              </div>
                              <span className="text-xs text-[#7A7288] dark:text-[#8E89A0] shrink-0">
                                {r.date ? formatHumanDate(r.date) : ''}
                              </span>
                            </div>

                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map(st => (
                                <Star
                                  key={st}
                                  className={`w-3.5 h-3.5 ${st <= r.rating
                                    ? 'text-amber-500 fill-amber-500'
                                    : 'text-gray-300 dark:text-gray-700'
                                    }`}
                                />
                              ))}
                            </div>

                            <p className="text-sm text-[#4B4457] dark:text-[#CFC9DB] leading-relaxed">
                              "{r.text || 'Great visit.'}"
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="py-14 text-center">
                        <AnimatedStarsEmptyState />
                        <h4 className="font-bold text-base sm:text-lg mb-1 text-[#191521] dark:text-white">No reviews yet</h4>
                        <p className="text-xs sm:text-sm max-w-sm mx-auto text-[#6E657A] dark:text-[#9892A8]">
                          Reviews will show up here once customers finish their bookings.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2C: INSIGHTS & PROGRESS */}
                {view === 'insights' && (
                  <AgentInsightsTab
                    services={services}
                    bookings={bookings}
                    analyticsByService={analyticsByService}
                    onEditService={(svc) => setEditingService(svc)}
                    onShareService={(svc) => {
                      setRedirectOnShareClose(false);
                      setCreatedServiceForShare(svc);
                      setIsShareModalOpen(true);
                    }}
                    onAddService={() => setIsCreateServiceOpen(true)}
                  />
                )}

                {/* TAB 7: EDIT PROFILE */}
                {view === 'profile' && (
                  <AgentProfileEditor
                    services={services}
                    onOpenCreateService={() => setIsCreateServiceOpen(true)}
                    onOpenVerification={() => setIsKycModalOpen(true)}
                    isVerificationSubmitted={Boolean(
                      specialistVerification?.idDocumentPath && specialistVerification?.liveSelfiePath
                    )}
                    highlightCompletion={searchParams.get('complete') === '1'}
                    onProfileUpdated={loadData}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </LayoutGroup>

        {/* MODAL 1: Create Service */}
        <CreateServiceModal
          agentId={agentId || ''}
          isOpen={isCreateServiceOpen}
          onClose={() => setIsCreateServiceOpen(false)}
          onSuccess={(newService) => {
            setIsCreateServiceOpen(false);
            setRedirectOnShareClose(true);
            setCreatedServiceForShare(newService);
            setIsShareModalOpen(true);
            loadData();
          }}
        />

        {/* MODAL 2: Edit Service */}
        <EditServiceModal
          service={editingService}
          isOpen={!!editingService}
          onClose={() => setEditingService(null)}
          onUpdated={loadData}
        />

        {/* MODAL 3: Share Service */}
        <ServiceShareModal
          service={createdServiceForShare}
          isOpen={isShareModalOpen}
          onClose={() => {
            const newId = createdServiceForShare?.id;
            const shouldRedirect = redirectOnShareClose;
            setIsShareModalOpen(false);
            setCreatedServiceForShare(null);
            setRedirectOnShareClose(false);
            if (shouldRedirect && newId) {
              navigate(`/services?all=true&highlight=${encodeURIComponent(newId)}`);
            }
          }}
        />

        {/* MODAL 4: Custom Confirmation Popup for Withdrawal */}
        <ConfirmActionModal
          isOpen={isWithdrawConfirmOpen}
          question={`Are you sure you want to withdraw ₦${payoutBuckets.availableNgn.toLocaleString()} to your bank account?`}
          description={`Your payout will be sent by instant bank transfer to ${bankForm.bankName} (${bankForm.accountNumber ? `******${bankForm.accountNumber.slice(-4)}` : 'your saved account'
            }).`}
          cancelLabel="Go Back"
          confirmLabel="Yes, Withdraw"
          tone="brand"
          isLoading={withdrawing}
          onClose={() => setIsWithdrawConfirmOpen(false)}
          onConfirm={() => void handleConfirmWithdrawal()}
        />

        {/* DRAWER: In-App Monitored Permanent Chat */}
        <BookingChatDrawer
          booking={activeChatBooking}
          target={activeChatTarget}
          isOpen={Boolean(activeChatBooking || activeChatTarget)}
          onClose={() => {
            setActiveChatBooking(null);
            setActiveChatTarget(null);
          }}
          currentUserId={agentId || ''}
          currentUserName={currentUser?.name || 'Beauty Agent'}
          currentUserRole="AGENT"
        />

        {/* SPECIALIST SAFETY VERIFICATION FLOW (Private ID + Selfie + Emergency Contact + Guarantor) */}
        {agentId && (
          <SpecialistSafetyVerification
            isOpen={isKycModalOpen}
            onClose={() => setIsKycModalOpen(false)}
            userId={agentId}
            specialistPhone={currentUser?.phone}
            existingDob={currentUser?.dateOfBirth}
            existingEmergencyContact={{
              name: currentUser?.emergencyContactName,
              phone: currentUser?.emergencyContactPhone,
              relationship: currentUser?.emergencyContactRelationship,
            }}
            existingVerification={specialistVerification}
            onSubmitted={async () => {
              await refreshProfile();
              const latest = await getSpecialistVerification(agentId);
              setSpecialistVerification(latest);
            }}
          />
        )}

        {/* TWO-WAY EMERGENCY SAFETY SHIELD DRAWER */}
        {agentId && (
          <SafetySosDrawer
            isOpen={Boolean(safetySosBooking)}
            onClose={() => setSafetySosBooking(null)}
            booking={safetySosBooking}
            userId={agentId}
            viewerRole="agent"
            trustedContact={{
              name: currentUser?.emergencyContactName,
              phone: currentUser?.emergencyContactPhone,
              relationship: currentUser?.emergencyContactRelationship,
            }}
            onTrustedContactSaved={refreshProfile}
            onSosDispatched={() => {
              if (safetySosBooking) {
                setBookings((prev) =>
                  prev.map((b) =>
                    b.id === safetySosBooking.id ? { ...b, unsafeFlaggedAt: new Date().toISOString() } : b
                  )
                );
              }
            }}
          />
        )}

        {/* SPECIALIST SUPPORT DESK */}
        <SupportDeskDrawer
          isOpen={isSupportOpen}
          onClose={() => setIsSupportOpen(false)}
          userId={agentId || undefined}
          userName={currentUser?.name || 'Beauty Agent'}
          userEmail={currentUser?.email || user?.email || undefined}
          userRole="AGENT"
          bookings={bookings}
          verificationStatus={currentUser?.verificationStatus}
        />

        {/* Floating Action Button (FAB) - Add a Service */}
        <div data-eb-fab="true" className="fixed bottom-24 right-4 sm:bottom-8 sm:right-8 z-40">
          <div className="relative group">
            <div
              role="tooltip"
              className="absolute right-full top-1/2 -translate-y-1/2 mr-3 px-3.5 py-1.5 rounded-full bg-brand-primary/95 dark:bg-[#1A1A1A]/95 backdrop-blur-xl border border-white/20 dark:border-white/10 text-white text-xs font-bold shadow-xl opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all duration-200 pointer-events-none whitespace-nowrap hidden sm:flex items-center space-x-1.5 translate-x-2 group-hover:translate-x-0"
            >
              <Plus className="w-3.5 h-3.5 text-brand-accent" />
              <span>Add a Service</span>
            </div>

            <motion.button
              onClick={() => setIsCreateServiceOpen(true)}
              whileHover={{ scale: 1.07, y: -2 }}
              whileTap={{ scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 460, damping: 22 }}
              aria-label="Add a Service"
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#7B3DB8] text-white shadow-[0_10px_25px_rgba(108,53,166,0.38)] hover:shadow-[0_14px_32px_rgba(108,53,166,0.5)] border border-white/20 flex items-center justify-center cursor-pointer transition-shadow"
            >
              <Plus className="w-6 h-6 stroke-[2.4] transition-transform duration-300 group-hover:rotate-90" />
              <span className="sr-only">Add a Service</span>
            </motion.button>
          </div>
        </div>
      </main>
    </div>
  );
};

// --- Sub-components with Spring Bounce & Squircle rules ---

/**
 * Animated Empty State: Bookings
 */
const AnimatedCalendarEmptyState: React.FC = () => (
  <div className="relative w-24 h-24 mx-auto mb-4 flex items-center justify-center select-none pointer-events-none">
    {/* Ambient Glow */}
    <motion.div
      animate={{ scale: [1, 1.3, 1], opacity: [0.15, 0.35, 0.15] }}
      transition={{ repeat: Infinity, duration: 3, ease: 'easeInOut' }}
      className="absolute inset-0 rounded-3xl bg-brand-interactive blur-xl"
    />

    {/* Floating Glassmorphic Base */}
    <motion.div
      animate={{ y: [-4, 4, -4], rotate: [-1.5, 1.5, -1.5] }}
      transition={{ repeat: Infinity, duration: 3.6, ease: 'easeInOut' }}
      className="relative w-20 h-20 rounded-[1.75rem] bg-gradient-to-br from-brand-interactive/15 via-black/40 to-brand-primary/20 dark:from-white/10 dark:to-white/5 border border-brand-interactive/30 dark:border-white/15 backdrop-blur-xl shadow-xl flex items-center justify-center text-brand-interactive"
    >
      <Calendar className="w-9 h-9 text-brand-interactive drop-shadow-md" />

      {/* Floating Mini Status Indicator */}
      <motion.div
        animate={{ scale: [0.9, 1.15, 0.9] }}
        transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
        className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg border-2 border-brand-background dark:border-[#1A1A1A]"
      >
        <Clock className="w-2.5 h-2.5 text-white stroke-[2.5]" />
      </motion.div>
    </motion.div>
  </div>
);

/**
 * Animated Empty State: Services
 */
const AnimatedServicesEmptyState: React.FC = () => (
  <div className="relative w-24 h-24 mx-auto mb-4 flex items-center justify-center select-none pointer-events-none">
    {/* Ambient Glow */}
    <motion.div
      animate={{ scale: [1, 1.3, 1], opacity: [0.2, 0.45, 0.2] }}
      transition={{ repeat: Infinity, duration: 3.2, ease: 'easeInOut' }}
      className="absolute inset-0 rounded-3xl bg-brand-interactive blur-xl"
    />

    {/* Floating Boutique Bag */}
    <motion.div
      animate={{ y: [-5, 5, -5], rotate: [-2, 2, -2] }}
      transition={{ repeat: Infinity, duration: 3.8, ease: 'easeInOut' }}
      className="relative w-20 h-20 rounded-[1.75rem] bg-gradient-to-br from-brand-interactive/20 via-brand-primary/20 to-black/30 dark:from-white/10 dark:to-white/5 border border-brand-interactive/35 dark:border-white/15 backdrop-blur-xl shadow-xl flex items-center justify-center text-brand-interactive"
    >
      <Briefcase className="w-9 h-9 text-brand-interactive drop-shadow-md" />

      {/* Pulsing Plus Pill */}
      <motion.div
        animate={{ scale: [1, 1.25, 1], rotate: [0, 90, 0] }}
        transition={{ repeat: Infinity, duration: 3.5, ease: 'easeInOut' }}
        className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-brand-interactive text-white flex items-center justify-center shadow-lg border-2 border-brand-background dark:border-[#1A1A1A]"
      >
        <Plus className="w-3 h-3 text-white stroke-[3]" />
      </motion.div>
    </motion.div>
  </div>
);

/**
 * Animated Empty State: Reviews
 * Animated stars unfill/fill from the back with energetic bounce on repeat!
 */
const AnimatedStarsEmptyState: React.FC = () => (
  <div className="relative w-28 h-28 mx-auto mb-4 flex items-center justify-center select-none pointer-events-none">
    {/* Background Echo Star 1 - Deep Unfill/Fill Burst */}
    <motion.div
      animate={{
        scale: [0.2, 1.5, 0.2],
        opacity: [0, 0.75, 0],
        rotate: [-35, 30, -35],
      }}
      transition={{
        repeat: Infinity,
        duration: 2.8,
        ease: 'easeInOut',
        times: [0, 0.5, 1],
      }}
      className="absolute inset-0 flex items-center justify-center"
    >
      <Star className="w-20 h-20 text-amber-400 fill-amber-400/20 stroke-[1.5]" />
    </motion.div>

    {/* Background Echo Star 2 - Offset Phase Unfill/Fill Bounce */}
    <motion.div
      animate={{
        scale: [0.35, 1.75, 0.35],
        opacity: [0, 0.55, 0],
        rotate: [25, -35, 25],
      }}
      transition={{
        repeat: Infinity,
        duration: 3.2,
        delay: 0.6,
        ease: 'easeInOut',
        times: [0, 0.5, 1],
      }}
      className="absolute inset-0 flex items-center justify-center"
    >
      <Star className="w-24 h-24 text-amber-500/40 fill-transparent stroke-[1.5]" />
    </motion.div>

    {/* Orbiting Accent Stars */}
    <motion.div
      animate={{
        y: [-6, 6, -6],
        x: [-4, 4, -4],
        scale: [0.75, 1.15, 0.75],
        opacity: [0.5, 1, 0.5],
      }}
      transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
      className="absolute top-1 left-2 text-amber-400"
    >
      <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
    </motion.div>

    <motion.div
      animate={{
        y: [5, -5, 5],
        x: [3, -3, 3],
        scale: [1.15, 0.75, 1.15],
        opacity: [0.5, 0.95, 0.5],
      }}
      transition={{ repeat: Infinity, duration: 2.5, delay: 0.4, ease: 'easeInOut' }}
      className="absolute bottom-2 right-2 text-amber-400"
    >
      <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
    </motion.div>

    {/* Foreground Main Star - Tactile Spring Bounce */}
    <motion.div
      animate={{
        y: [-4, 4, -4],
        scale: [0.96, 1.06, 0.96],
        rotate: [-3, 3, -3],
      }}
      transition={{
        repeat: Infinity,
        duration: 2.4,
        ease: 'easeInOut',
      }}
      className="relative z-10 w-16 h-16 rounded-2xl bg-amber-500/10 dark:bg-amber-400/10 border border-amber-500/35 backdrop-blur-xl flex items-center justify-center shadow-[0_8px_24px_rgba(245,158,11,0.25)]"
    >
      <motion.div
        animate={{
          scale: [1, 1.16, 1],
        }}
        transition={{
          repeat: Infinity,
          duration: 1.4,
          ease: 'easeInOut',
        }}
      >
        <Star className="w-9 h-9 text-amber-400 fill-amber-400 drop-shadow-md" />
      </motion.div>
    </motion.div>
  </div>
);

const SidebarItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  badge?: string;
  badgeColor?: string;
  onClick?: () => void;
}> = ({ icon, label, active, badge, badgeColor, onClick }) => (
  <motion.button
    type="button"
    whileTap={{ scale: 0.96 }}
    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
    onClick={onClick}
    className={`relative w-full flex items-center justify-between py-3.5 px-4 rounded-full font-bold transition-colors text-left cursor-pointer group ${active
      ? 'text-white'
      : 'text-[#5E586B] dark:text-[#A09BAE] hover:bg-brand-surface dark:hover:bg-white/5 hover:text-[#191521] dark:hover:text-white'
      }`}
  >
    {active && (
      <motion.span
        layoutId="agent-sidebar-active-pill"
        transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.75 }}
        className="absolute inset-0 rounded-full bg-brand-interactive shadow-md shadow-brand-interactive/25"
      />
    )}
    <div className="relative z-10 flex items-center space-x-3.5 min-w-0">
      <div className={`w-5 h-5 flex items-center justify-center shrink-0 [&>svg]:w-[18px] [&>svg]:h-[18px] ${active ? 'text-white' : 'text-[#6E657A] group-hover:text-brand-interactive'
        }`}>
        {icon}
      </div>
      <span className="text-sm font-bold tracking-tight truncate leading-tight">
        {label}
      </span>
    </div>
    {badge && (
      <span className={`relative z-10 text-[10px] font-bold px-2.5 py-0.5 rounded-full ml-2 shrink-0 ${badgeColor ? badgeColor : active ? 'bg-white/20 text-white' : 'bg-brand-interactive/10 text-brand-interactive'}`}>
        {badge}
      </span>
    )}
  </motion.button>
);

const SafeServiceThumb: React.FC<{
  src?: string | null;
  alt: string;
  fallbackLabel: string;
}> = ({ src, alt, fallbackLabel }) => {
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

/**
 * ScrollScaleBox
 * Implements a performant, scroll-linked transform scale & opacity effect
 * on individual stat cards with zero React re-renders during scroll.
 */
interface ScrollScaleBoxProps {
  children: React.ReactNode;
  containerRef?: React.RefObject<HTMLElement | null>;
}

export const ScrollScaleBox: React.FC<ScrollScaleBoxProps> = ({ children, containerRef }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = Boolean(useReducedMotion());

  const { scrollYProgress } = useScroll({
    target: wrapperRef,
    offset: STAT_BOX_SCROLL_OFFSET,
    ...(containerRef ? { container: containerRef } : {})
  });

  const smoothProgress = useSpring(scrollYProgress, STAT_BOX_SPRING_CONFIG);

  const scaleTransform = useTransform<number, number>(
    smoothProgress,
    STAT_BOX_SCALE_INPUT,
    STAT_BOX_SCALE_OUTPUT
  );

  const opacityTransform = useTransform<number, number>(
    smoothProgress,
    STAT_BOX_OPACITY_INPUT,
    STAT_BOX_OPACITY_OUTPUT
  );

  // When prefers-reduced-motion is active, render static styles with no animation
  const scale = shouldReduceMotion ? undefined : scaleTransform;
  const opacity = shouldReduceMotion ? undefined : opacityTransform;

  return (
    <div ref={wrapperRef} className="w-full">
      <motion.div
        style={{ scale, opacity }}
        className="will-change-transform w-full"
      >
        {children}
      </motion.div>
    </div>
  );
};

const StatTypewriter: React.FC<{ value: string; delay?: number }> = ({ value, delay = 0 }) => {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    let index = 0;
    setTyped('');

    const startTimeout = setTimeout(() => {
      const interval = setInterval(() => {
        index++;
        if (index <= value.length) {
          setTyped(value.slice(0, index));
        } else {
          clearInterval(interval);
        }
      }, 55);

      return () => clearInterval(interval);
    }, delay * 1000);

    return () => clearTimeout(startTimeout);
  }, [value, delay]);

  return <span>{typed || value.charAt(0)}</span>;
};

const StatSquircle: React.FC<{
  label: string;
  value: string;
  subtext?: string;
  themeColor?: 'green' | 'yellow' | 'red' | 'white';
  hasStar?: boolean;
  typewriterDelay?: number;
}> = ({ label, value, subtext, themeColor = 'white', hasStar, typewriterDelay = 0 }) => {
  const themeStyles = {
    green: {
      card: 'bg-emerald-500/[0.04] dark:bg-emerald-500/[0.07] border-emerald-500/35 dark:border-emerald-500/40 hover:border-emerald-500/65 shadow-[0_8px_30px_rgba(16,185,129,0.06)] dark:shadow-[0_8px_30px_rgba(16,185,129,0.12)]',
      value: 'text-emerald-500 dark:text-emerald-400',
      label: 'text-emerald-700/90 dark:text-emerald-300',
      subtext: 'text-emerald-700/70 dark:text-emerald-300/70',
    },
    yellow: {
      card: 'bg-amber-500/[0.04] dark:bg-amber-500/[0.07] border-amber-500/35 dark:border-amber-500/40 hover:border-amber-500/65 shadow-[0_8px_30px_rgba(245,158,11,0.06)] dark:shadow-[0_8px_30px_rgba(245,158,11,0.12)]',
      value: 'text-amber-500 dark:text-amber-400',
      label: 'text-amber-700/90 dark:text-amber-300',
      subtext: 'text-amber-700/70 dark:text-amber-300/70',
    },
    red: {
      card: 'bg-rose-500/[0.04] dark:bg-rose-500/[0.07] border-rose-500/35 dark:border-rose-500/40 hover:border-rose-500/65 shadow-[0_8px_30px_rgba(244,63,94,0.06)] dark:shadow-[0_8px_30px_rgba(244,63,94,0.12)]',
      value: 'text-rose-500 dark:text-rose-400',
      label: 'text-rose-700/90 dark:text-rose-300',
      subtext: 'text-rose-700/70 dark:text-rose-300/70',
    },
    white: {
      card: 'bg-white/[0.04] dark:bg-white/[0.06] border-[#D1D5DB] dark:border-white/20 hover:border-[#1A1A1A] dark:hover:border-white/50 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.35)]',
      value: 'text-[#1A1A1A] dark:text-white',
      label: 'text-[#6C757D] dark:text-[#A0AEC0]',
      subtext: 'text-[#6C757D] dark:text-[#A0AEC0]',
    }
  }[themeColor];

  return (
    <div
      className={`relative overflow-hidden backdrop-blur-xl p-6 rounded-[2.5rem] border transition-all duration-300 hover:scale-[1.02] hover:-translate-y-0.5 ${themeStyles.card}`}
    >
      <div className={`relative z-10 text-xs font-bold mb-3 ${themeStyles.label}`}>
        {label}
      </div>
      <div className={`relative z-10 text-2xl sm:text-3xl font-serif font-black flex items-center space-x-1.5 ${themeStyles.value}`}>
        <StatTypewriter value={value} delay={typewriterDelay} />
        {hasStar && <Star className="w-5 h-5 fill-amber-400 text-amber-400 inline" />}
      </div>
      {subtext && (
        <div className={`relative z-10 text-xs mt-1.5 font-medium ${themeStyles.subtext}`}>
          {subtext}
        </div>
      )}
    </div>
  );
};

const SafeCircleAvatar: React.FC<{
  src?: string | null;
  name?: string;
  className?: string;
}> = ({ src, name = 'Customer', className = 'w-12 h-12 text-sm' }) => {
  const [failed, setFailed] = useState(false);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || 'C';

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

function extractDispatchNavigation(
  rawNotes?: string,
  rawAddress?: string,
  allowExactDetails = false
): {
  coords: { lat: number; lng: number } | null;
  cleanNotes: string;
  maskedArea: string;
  directionsUrl: string | null;
} {
  const { userNotes: notes } = parseBookingChat(rawNotes || '');
  const gpsMatch = notes.match(/GPS Pin:\s*\(\s*([-+]?\d+(?:\.\d+)?)\s*,\s*([-+]?\d+(?:\.\d+)?)(?:[^)]*)\)/i);
  const coords = gpsMatch
    ? { lat: Number(gpsMatch[1]), lng: Number(gpsMatch[2]) }
    : null;

  const segments = notes
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part && !/^GPS Pin:/i.test(part));

  // Privacy gate: strip landmarks, street hints, and phone numbers until the booking is confirmed.
  const filteredParts = allowExactDetails
    ? segments
    : segments.filter(
      (part) =>
        !/^(gate|landmark|phone|tel|call|whatsapp|address|street)/i.test(part) &&
        !/(\+234|0[7-9]\d{9}|\b\d{10,}\b)/.test(part)
    );

  const cleanNotes = sanitizeBookingNotesForDisplay(filteredParts);

  const addrParts = (rawAddress || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const maskedArea =
    addrParts.length >= 2
      ? addrParts.slice(-2).join(', ')
      : addrParts[0] || 'Area shared after you accept';

  const destination = coords
    ? `${coords.lat},${coords.lng}`
    : rawAddress?.trim()
      ? encodeURIComponent(rawAddress.trim())
      : '';
  const directionsUrl = destination
    ? `https://www.google.com/maps/dir/?api=1&destination=${destination}`
    : null;

  return { coords, cleanNotes, maskedArea, directionsUrl };
}

const BookingCard: React.FC<{
  booking: Booking;
  highlighted?: boolean;
  emergencyContact?: { name?: string; phone?: string };
  onStatusChange: (id: string, status: BookingStatus) => void;
  onConfirmArrival: (id: string) => Promise<boolean>;
  onUnsafeAction: (id: string, mode: 'unsafe_decline' | 'unsafe_arrival') => Promise<void>;
  onCompletedWithPin: (bookingId: string, completedAtIso: string) => void;
  onOpenChat: () => void;
  onOpenSafetyShield: () => void;
  onOpenSafetySetup: () => void;
}> = ({
  booking,
  highlighted = false,
  emergencyContact,
  onStatusChange,
  onConfirmArrival,
  onUnsafeAction,
  onCompletedWithPin,
  onOpenChat,
  onOpenSafetyShield,
  onOpenSafetySetup,
}) => {
    const [updating, setUpdating] = useState(false);
    const [checkingIn, setCheckingIn] = useState(false);
    const [confirmDeclineOpen, setConfirmDeclineOpen] = useState(false);
    const [confirmUnsafeDeclineOpen, setConfirmUnsafeDeclineOpen] = useState(false);
    const [confirmUnsafeArrivalOpen, setConfirmUnsafeArrivalOpen] = useState(false);
    const isExpiredUnpaid = isUnpaidBookingExpired(booking);
    const isOverduePaid = isPaidBookingOverdue(booking);
    const canViewExactDetails =
      !isExpiredUnpaid &&
      (booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED);
    const rowCountdown =
      !isExpiredUnpaid &&
      (booking.status === BookingStatus.PENDING || booking.status === BookingStatus.CONFIRMED)
        ? formatAppointmentCountdown(booking.date, booking.time)
        : null;

    const dispatchInfo = useMemo(
      () => extractDispatchNavigation(booking.notes, booking.address, canViewExactDetails),
      [booking.notes, booking.address, canViewExactDetails]
    );

    const handleAction = async (newStatus: BookingStatus) => {
      setUpdating(true);
      await onStatusChange(booking.id, newStatus);
      setUpdating(false);
      setConfirmDeclineOpen(false);
    };

    const handleArrivalTap = async () => {
      setCheckingIn(true);
      await onConfirmArrival(booking.id);
      setCheckingIn(false);
    };

    const handleShareSafetyCard = () => {
      if (!emergencyContact?.phone) {
        onOpenSafetySetup();
        return;
      }
      const shareLat = booking.bookingLat ?? dispatchInfo.coords?.lat;
      const shareLng = booking.bookingLng ?? dispatchInfo.coords?.lng;
      const url = buildEmergencyContactShareUrl({
        emergencyPhone: emergencyContact.phone,
        isUrgentSos: false,
        serviceName: booking.serviceName,
        otherPartyName: booking.customerName,
        venueLabel: formatVenueTypeLabel(booking.addressType),
        address: booking.address || dispatchInfo.maskedArea,
        bookingRef: `EB-${booking.id.slice(0, 8).toUpperCase()}`,
        expectedEndLabel: expectedEndLabel || undefined,
        mapsUrl:
          typeof shareLat === 'number' && typeof shareLng === 'number'
            ? `https://maps.google.com/?q=${shareLat},${shareLng}`
            : undefined,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    };

    const venueLabel = formatVenueTypeLabel(booking.addressType);
    const isHotelVenue = booking.addressType === 'hotel_shortlet';
    const startedTimeLabel = booking.arrivedAt
      ? new Date(booking.arrivedAt).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })
      : null;
    const expectedEndLabel = booking.expectedEndAt
      ? new Date(booking.expectedEndAt).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })
      : null;

    return (
      <motion.div
        layout
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        className={`py-5 sm:py-6 flex flex-col gap-4 transition-colors ${highlighted ? 'ring-2 ring-brand-interactive/50 rounded-2xl px-3 -mx-3 bg-brand-interactive/[0.04]' : ''
          } ${booking.status === BookingStatus.CANCELLED || isExpiredUnpaid ? 'opacity-70' : ''}`}
      >
        {/* Top row: Circular avatar + name/service + price (no nested cards) */}
        <div className="flex items-start gap-3.5 sm:gap-4">
          <SafeCircleAvatar
            src={booking.customerAvatar}
            name={booking.customerName}
            className="w-12 h-12 sm:w-14 sm:h-14 text-sm sm:text-base mt-0.5"
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className="font-bold text-[15px] sm:text-base text-[#1A1A1A] dark:text-white leading-snug truncate">
                  {booking.customerName}
                </h4>
                <p className="text-xs sm:text-sm font-semibold text-brand-interactive leading-snug mt-0.5">
                  {booking.serviceName}
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base sm:text-lg font-extrabold text-[#1A1A1A] dark:text-white tabular-nums">
                  ₦{getAgentEarningsNgn(booking).toLocaleString()}
                </div>
                {isExpiredUnpaid ? (
                  <span className="text-[11px] font-semibold text-[#7A7288] dark:text-[#9690A6]">
                    Expired · Unpaid
                  </span>
                ) : booking.status === BookingStatus.CANCELLED ? (
                  <span className="text-[11px] font-semibold text-[#7A7288] dark:text-[#9690A6]">
                    Declined
                  </span>
                ) : booking.paymentStatus === 'paid' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="w-3 h-3" />
                    Paid
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    Payment pending
                  </span>
                )}
              </div>
            </div>

            {/* Prominent Date & Time Anchor Row matching earnings prominence */}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm sm:text-[15px] font-extrabold tracking-tight text-[#191521] dark:text-white tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-brand-interactive shrink-0" />
                <span>{booking.date ? formatHumanDate(booking.date) : 'Flexible date'}</span>
              </span>
              {booking.time && (
                <>
                  <span aria-hidden="true" className="text-brand-interactive/45">·</span>
                  <span className="inline-flex items-center gap-1 text-brand-primary dark:text-brand-accent">
                    <Clock className="w-4 h-4 text-brand-interactive shrink-0" />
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

            {isOverduePaid && (
              <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                Scheduled time passed · Check in or message the customer in chat
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-[13px] text-[#5E586B] dark:text-[#A09BAE]">
              {booking.address && (
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                  <span className="truncate">
                    {canViewExactDetails ? booking.address : dispatchInfo.maskedArea}
                  </span>
                </span>
              )}

              {booking.addressType && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${isHotelVenue
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-[#5E586B] dark:text-[#A09BAE]'
                    }`}
                >
                  <Building className="w-3.5 h-3.5 shrink-0" />
                  <span>{venueLabel}</span>
                </span>
              )}
            </div>

            {isHotelVenue && booking.status === BookingStatus.PENDING && (
              <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300 border-l-2 border-amber-500 pl-2.5">
                Hotel or shortlet visit — you can decline freely with zero penalty if you prefer home or estate visits.
              </p>
            )}

            {!canViewExactDetails && booking.address && (
              <p className="mt-1.5 text-[12px] text-[#7A7288] dark:text-[#8E89A0]">
                Full address and phone number open up once you accept.
              </p>
            )}

            {canViewExactDetails && (booking.customerPhone || dispatchInfo.directionsUrl) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs font-semibold">
                {booking.customerPhone && (
                  <a
                    href={`tel:${booking.customerPhone}`}
                    className="inline-flex items-center gap-1.5 text-brand-interactive hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{booking.customerPhone}</span>
                  </a>
                )}
                {dispatchInfo.directionsUrl && (
                  <a
                    href={dispatchInfo.directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-brand-interactive hover:underline"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Get Directions</span>
                  </a>
                )}
              </div>
            )}

            {dispatchInfo.cleanNotes && (
              <p className="mt-2.5 text-xs sm:text-[13px] text-[#3E3749] dark:text-[#D1CCE0] leading-relaxed border-l-2 border-brand-interactive/35 pl-3">
                {dispatchInfo.cleanNotes}
              </p>
            )}
          </div>
        </div>

        {/* Action rows — strict max 2 buttons per row; safety/destructive links cleanly separated below */}
        {booking.status === BookingStatus.CONFIRMED && booking.paymentStatus === 'paid' ? (
          <div className="space-y-3">
            {!booking.arrivedAt ? (
              <div className="space-y-2.5 sm:pl-16 md:pl-[72px]">
                <p className="text-xs text-[#6E657A] dark:text-[#9892A8]">
                  Tap below once you arrive at {booking.customerName}&apos;s location and begin the session.
                </p>
                <div className="flex items-center gap-2.5">
                  <motion.button
                    type="button"
                    disabled={checkingIn}
                    whileTap={{ scale: 0.95 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                    onClick={() => void handleArrivalTap()}
                    className="flex-1 sm:flex-none min-h-[44px] px-6 rounded-full bg-brand-interactive hover:bg-[#5B2A90] disabled:opacity-50 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                  >
                    {checkingIn ? 'Checking In...' : 'I Have Arrived & Started'}
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                    onClick={onOpenChat}
                    className="min-h-[44px] px-5 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-brand-primary dark:text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
                    aria-label={`Message ${booking.customerName}`}
                  >
                    <MessageSquare className="w-4 h-4 text-brand-interactive" />
                    <span>Chat</span>
                  </motion.button>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-0.5 text-xs">
                  <button
                    type="button"
                    onClick={onOpenSafetyShield}
                    className="inline-flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Safety Shield</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmUnsafeArrivalOpen(true)}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#7A7288] dark:text-[#9892A8] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Unsafe Arrival — Leave &amp; Alert Admin</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="sm:pl-16 md:pl-[72px] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      In progress · Started {startedTimeLabel}
                      {expectedEndLabel ? ` · Est. finish ${expectedEndLabel}` : ''}
                    </span>
                  </span>
                </div>

                <CompletionPinFlow
                  booking={booking}
                  onOpenChat={onOpenChat}
                  onCompleted={onCompletedWithPin}
                />

                <div className="sm:pl-16 md:pl-[72px] flex flex-wrap items-center gap-x-5 gap-y-1 pt-0.5 text-xs">
                  <button
                    type="button"
                    onClick={handleShareSafetyCard}
                    className="inline-flex items-center gap-1.5 font-semibold text-brand-interactive hover:underline cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>
                      {emergencyContact?.phone ? 'Share Safety Card' : 'Add Emergency Contact'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSafetyShield}
                    className="inline-flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Safety Shield</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1.5 sm:pl-16 md:pl-[72px]">
            {booking.status === BookingStatus.PENDING && booking.paymentStatus === 'paid' && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 pb-1 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  ₦{getAgentEarningsNgn(booking).toLocaleString()} paid &amp; held for you in escrow
                </span>
              </p>
            )}

            <div className="flex items-center gap-2.5">
              {isExpiredUnpaid ? (
                <span className="text-xs font-semibold text-[#7A7288] dark:text-[#8E89A0] pr-2">
                  Expired (unpaid)
                </span>
              ) : booking.status === BookingStatus.PENDING ? (
                booking.paymentStatus === 'paid' ? (
                  <motion.button
                    type="button"
                    disabled={updating}
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                    onClick={() => handleAction(BookingStatus.CONFIRMED)}
                    className="flex-1 sm:flex-none min-h-[44px] px-7 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-50 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                  >
                    {updating ? 'Accepting...' : 'Accept'}
                  </motion.button>
                ) : (
                  <span className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-full bg-amber-400/15 text-amber-800 dark:text-amber-300 text-xs font-bold inline-flex items-center justify-center">
                    Waiting for Customer Payment
                  </span>
                )
              ) : booking.status === BookingStatus.CONFIRMED ? (
                <span className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-full bg-amber-400/15 text-amber-800 dark:text-amber-300 text-xs font-bold inline-flex items-center justify-center">
                  Awaiting Customer Payment
                </span>
              ) : (
                <span className="text-xs font-semibold text-[#7A7288] dark:text-[#8E89A0] capitalize pr-2">
                  {booking.status === BookingStatus.CANCELLED ? 'Declined' : 'Completed'}
                </span>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                onClick={onOpenChat}
                className="min-h-[44px] px-5 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-brand-primary dark:text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
                aria-label={`Message ${booking.customerName}`}
              >
                <MessageSquare className="w-4 h-4 text-brand-interactive" />
                <span>Chat</span>
              </motion.button>
            </div>

            {booking.status === BookingStatus.PENDING && !isExpiredUnpaid && (
              <div className="pt-0.5 flex flex-wrap items-center gap-x-5 gap-y-1">
                <motion.button
                  type="button"
                  disabled={updating}
                  whileTap={{ scale: 0.95 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                  onClick={() => setConfirmDeclineOpen(true)}
                  className="min-h-[36px] px-1 text-[#7A7288] dark:text-[#9892A8] hover:text-rose-600 dark:hover:text-rose-400 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Decline Request
                </motion.button>
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => setConfirmUnsafeDeclineOpen(true)}
                  className="min-h-[36px] px-1 text-amber-700 dark:text-amber-300 hover:underline font-semibold text-xs transition-colors cursor-pointer"
                >
                  Feels Unsafe — Decline (Zero Penalty)
                </button>
              </div>
            )}
          </div>
        )}

        <ConfirmActionModal
          isOpen={confirmDeclineOpen}
          question="Are you sure you want to decline this booking?"
          description={
            booking.paymentStatus === 'paid'
              ? 'The customer will be able to get their payment back right away.'
              : `${booking.customerName} will be notified that you declined this request.`
          }
          cancelLabel="Go Back"
          confirmLabel="Yes, Decline"
          tone="danger"
          isLoading={updating}
          onClose={() => setConfirmDeclineOpen(false)}
          onConfirm={() => void handleAction(BookingStatus.CANCELLED)}
        />

        <ConfirmActionModal
          isOpen={confirmUnsafeDeclineOpen}
          question="Are you sure you want to decline this booking for safety?"
          description="You will not be penalized. The customer receives a full refund and our safety team privately logs your flag."
          cancelLabel="Go Back"
          confirmLabel="Yes, Decline Safely"
          tone="danger"
          isLoading={updating}
          onClose={() => setConfirmUnsafeDeclineOpen(false)}
          onConfirm={async () => {
            setUpdating(true);
            await onUnsafeAction(booking.id, 'unsafe_decline');
            setUpdating(false);
            setConfirmUnsafeDeclineOpen(false);
          }}
        />

        <ConfirmActionModal
          isOpen={confirmUnsafeArrivalOpen}
          question="Are you sure you want to flag an unsafe arrival?"
          description="Leave the location immediately. We will log an urgent alert for our safety team and email the full visit record right away."
          cancelLabel="Go Back"
          confirmLabel="Yes, Alert Safety Team"
          tone="danger"
          isLoading={updating}
          onClose={() => setConfirmUnsafeArrivalOpen(false)}
          onConfirm={async () => {
            setUpdating(true);
            await onUnsafeAction(booking.id, 'unsafe_arrival');
            setUpdating(false);
            setConfirmUnsafeArrivalOpen(false);
          }}
        />
      </motion.div>
    );
  };

export default AgentDashboard;
