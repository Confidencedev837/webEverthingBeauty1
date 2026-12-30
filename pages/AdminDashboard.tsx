import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from 'framer-motion';
import {
  Activity,
  ShieldCheck,
  ShieldAlert,
  Users,
  MessageSquare,
  Headphones,
  LogOut,
  CheckCircle,
  XCircle,
  Search,
  RefreshCw,
  AlertCircle,
  User,
  Calendar,
  CreditCard,
  Star,
  Briefcase,
  X,
  ChevronRight,
  ChevronDown,
  Mail,
  Send,
  Bell,
  Check,
  Phone,
  MapPin,
  Clock,
  FileCheck2,
  Loader2,
  ExternalLink,
  ZoomIn,
  Ban,
  ShieldOff,
  Banknote,
  Download,
  Pencil,
  Trash2,
  Eye,
  Heart,
  Bookmark,
  Radio,
  BarChart3,
  Archive,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  VerificationStatus,
  Agent,
  ChatThreadSummary,
  ChatContextTarget,
  UserRole,
  AdminAlertRecord,
  BookingLifecycleEvent,
  SpecialistVerificationRecord,
} from '../types';
import {
  fetchBookingLifecycleEvents,
  formatVenueTypeLabel,
  getAllSpecialistVerificationsForAdmin,
  getPrivateKycSignedUrl,
  reviewSpecialistVerification,
  sendAdminSummaryDigestNow,
} from '../services/safetyService';
import {
  getAgents,
  invalidateCache,
  getChatThreadsForUser,
} from '../services/supabaseService';
import {
  fetchAdminLiveSnapshot,
  AdminLiveSnapshot,
  fetchAdminBroadcastRecipients,
  BroadcastAudience,
  BroadcastRecipient,
  fetchAdminAlerts,
  markAdminAlertRead,
  markAllAdminAlertsRead,
  fetchAllUsersForAdmin,
  fetchAllServicesForAdmin,
  fetchAllReviewsForAdmin,
  fetchAdminManualTransfers,
  fetchAdminArchiveVault,
  adminToggleUserBan,
  adminResolveBankAccount,
  adminSendMoney,
  adminUpdateUserProfile,
  adminSetAgentVerification,
  adminDeleteUser,
  exportRowsToCsv,
  NIGERIAN_ADMIN_TRANSFER_BANKS,
  AdminManagedUser,
  AdminServiceRecord,
  AdminReviewRecord,
  AdminManualTransferRecord,
  AdminArchiveVaultData,
} from '../services/adminOpsService';
import {
  fetchAdminVisitorAnalytics,
  AdminVisitorAnalyticsReport,
  VisitorAnalyticsRange,
} from '../services/adminVisitorAnalyticsService';
import {
  SupportThread,
  listAllSupportThreadsForAdmin,
} from '../services/supportService';
import {
  sendAdminDirectEmailToSpecialist,
  sendAgentVerificationEmail,
  sendPromoCampaignEmail,
} from '../services/emailService';
import {
  DEFAULT_BOOKING_FEE,
  getBookingFeeSettings,
  updateBookingFeeSettings,
  calculateDynamicBookingFee,
} from '../services/platformSettingsService';
import { prepareAuthRedirect } from '../services/navigationState';
import {
  formatChatListTimestamp,
  formatHumanDateTime,
  formatAdminPostTime,
} from '../services/dateFormatter';
import BookingChatDrawer from '../components/BookingChatDrawer';
import SupportDeskDrawer from '../components/SupportDeskDrawer';
import ConfirmActionModal from '../components/ConfirmActionModal';
import OriginMorphModal from '../components/motion/OriginMorphModal';
import AdminBookingsPanel from '../components/admin/AdminBookingsPanel';
import AdminServicesReviewsPanel from '../components/admin/AdminServicesReviewsPanel';
import AdminVisitorAnalyticsPanel from '../components/admin/AdminVisitorAnalyticsPanel';
import AdminArchiveVaultPanel from '../components/admin/AdminArchiveVaultPanel';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import { CANONICAL_SERVICE_CATEGORIES } from '../constants';

type AdminTab =
  | 'pulse'
  | 'visitors'
  | 'bookings'
  | 'catalog'
  | 'alerts'
  | 'support'
  | 'verification'
  | 'users'
  | 'archive'
  | 'audit'
  | 'broadcast';

const ADMIN_TABS: readonly AdminTab[] = [
  'pulse',
  'visitors',
  'bookings',
  'catalog',
  'alerts',
  'support',
  'verification',
  'users',
  'archive',
  'audit',
  'broadcast',
];

const DECLINE_REASON_PRESETS = [
  'The ID photo uploaded is not a valid Government ID. Please upload a clear photo of your NIN slip/card, Driver\'s License, Voter\'s Card, or International Passport.',
  'Your Government ID photo is blurry, cropped, or hard to read. Please take a well-lit photo showing the full ID clearly.',
  'Your live selfie does not clearly match the photo on your Government ID. Please take a fresh, well-lit live selfie with no filters or sunglasses.',
  'We could not reach your guarantor phone number to confirm your profile. Please check the number or provide an alternate reachable guarantor.',
] as const;

const DIRECT_EMAIL_PRESETS: ReadonlyArray<{ label: string; subject: string; message: string }> = [
  {
    label: 'Request clearer ID photo',
    subject: 'Quick request: clearer photo of your Government ID',
    message:
      'We started reviewing your beauty agent profile, and the Government ID photo came through a little blurry. Please open your dashboard and upload a sharper photo where your full name and face are easy to read so we can finish approving your studio.',
  },
  {
    label: 'Request fresh live selfie',
    subject: 'Quick request: fresh live selfie for verification',
    message:
      'To finish verifying your studio profile, please upload a fresh live selfie taken in good daylight without filters or sunglasses so our team can match it with your Government ID.',
  },
  {
    label: 'Complete safety verification',
    subject: 'Finish your safety verification to get verified',
    message:
      'Your beauty agent profile is almost ready to get verified on Everything Beauty. Please open your studio dashboard and complete the quick Safety Verification step (Government ID, live selfie, and guarantor) so we can approve you to accept bookings.',
  },
];

const AdminDashboard: React.FC = () => {
  const { user, currentUser, role, loading: authLoading, signOut } = useAuth();
  const { showSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const raw = searchParams.get('tab');
    return raw && (ADMIN_TABS as readonly string[]).includes(raw) ? (raw as AdminTab) : 'pulse';
  });
  const [agents, setAgents] = useState<Agent[]>([]);
  const [auditThreads, setAuditThreads] = useState<ChatThreadSummary[]>([]);
  const [supportThreads, setSupportThreads] = useState<SupportThread[]>([]);
  const [alerts, setAlerts] = useState<AdminAlertRecord[]>([]);
  const [snapshot, setSnapshot] = useState<AdminLiveSnapshot | null>(null);

  const [selectedAuditTarget, setSelectedAuditTarget] = useState<ChatContextTarget | null>(null);
  const [selectedSupportThread, setSelectedSupportThread] = useState<SupportThread | null>(null);
  const [agentPendingReject, setAgentPendingReject] = useState<Agent | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [agentToEmail, setAgentToEmail] = useState<Agent | null>(null);
  const [directEmailSubject, setDirectEmailSubject] = useState<string>('');
  const [directEmailMessage, setDirectEmailMessage] = useState<string>('');
  const [sendingDirectEmail, setSendingDirectEmail] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<{ title: string; url: string } | null>(null);
  const [isSignOutModalOpen, setIsSignOutModalOpen] = useState(false);

  const [bookingQuery, setBookingQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [broadcastRecipients, setBroadcastRecipients] = useState<BroadcastRecipient[]>([]);
  const [broadcastAudience, setBroadcastAudience] = useState<BroadcastAudience>('all');
  const [broadcastSubject, setBroadcastSubject] = useState('');
  const [broadcastHeading, setBroadcastHeading] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastCtaLabel, setBroadcastCtaLabel] = useState('Explore Services');
  const [broadcastCtaPath, setBroadcastCtaPath] = useState('/services?all=true');
  const [isBroadcastConfirmOpen, setIsBroadcastConfirmOpen] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastProgress, setBroadcastProgress] = useState<{ sent: number; total: number } | null>(null);
  const [bookingFeePercent, setBookingFeePercent] = useState<string>(String(DEFAULT_BOOKING_FEE.feePercent));
  const [bookingFeeMin, setBookingFeeMin] = useState<string>(String(DEFAULT_BOOKING_FEE.minFeeNgn));
  const [bookingFeeMax, setBookingFeeMax] = useState<string>(String(DEFAULT_BOOKING_FEE.maxFeeNgn));
  const [bookingFeeLabel, setBookingFeeLabel] = useState<string>(DEFAULT_BOOKING_FEE.label);
  const [savingBookingFee, setSavingBookingFee] = useState(false);

  // Full User Moderation (All Beauty Agents + Customers), Services/Reviews & Manual Transfers
  const [managedUsers, setManagedUsers] = useState<AdminManagedUser[]>([]);
  const [adminServices, setAdminServices] = useState<AdminServiceRecord[]>([]);
  const [adminReviews, setAdminReviews] = useState<AdminReviewRecord[]>([]);
  const [verificationFilter, setVerificationFilter] = useState<'pending' | 'verified' | 'rejected' | 'all'>('pending');
  const [userFilter, setUserFilter] = useState<'all' | 'agent' | 'customer' | 'banned'>('all');
  const [userQuery, setUserQuery] = useState('');
  const [userPendingBan, setUserPendingBan] = useState<AdminManagedUser | null>(null);
  const [banReason, setBanReason] = useState('');
  const [processingBan, setProcessingBan] = useState(false);

  // Edit User Profile & Safe Account Deletion Modals
  const [editingUser, setEditingUser] = useState<AdminManagedUser | null>(null);
  const [editUserType, setEditUserType] = useState<'customer' | 'agent'>('customer');
  const [editUserName, setEditUserName] = useState('');
  const [editUserLocation, setEditUserLocation] = useState('');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [editUserSpecialty, setEditUserSpecialty] = useState('');
  const [editUserBio, setEditUserBio] = useState('');
  const [editUserYearsExp, setEditUserYearsExp] = useState('0');
  const [editUserVerification, setEditUserVerification] = useState<'verified' | 'pending' | 'rejected'>('pending');
  const [savingUserEdit, setSavingUserEdit] = useState(false);

  const [userPendingDelete, setUserPendingDelete] = useState<AdminManagedUser | null>(null);
  const [deleteUserReason, setDeleteUserReason] = useState('');
  const [deletingUser, setDeletingUser] = useState(false);

  const [manualTransfers, setManualTransfers] = useState<AdminManualTransferRecord[]>([]);
  const [transferRecipient, setTransferRecipient] = useState<AdminManagedUser | null>(null);
  const [transferType, setTransferType] = useState<'refund' | 'payout' | 'goodwill'>('refund');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferBank, setTransferBank] = useState('OPay Digital Services');
  const [transferAccountNumber, setTransferAccountNumber] = useState('');
  const [transferAccountName, setTransferAccountName] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [resolvingTransferAcct, setResolvingTransferAcct] = useState(false);
  const [sendingTransfer, setSendingTransfer] = useState(false);

  // Trust & Safety Admin state: private KYC docs, immutable booking lifecycle timelines, manual summary digest
  const [verificationsByAgent, setVerificationsByAgent] = useState<Record<string, SpecialistVerificationRecord>>({});
  const [expandedKycAgentId, setExpandedKycAgentId] = useState<string | null>(null);
  const [signedKycUrls, setSignedKycUrls] = useState<Record<string, { idUrl: string | null; selfieUrl: string | null; loading?: boolean }>>({});
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [lifecycleByBooking, setLifecycleByBooking] = useState<Record<string, BookingLifecycleEvent[]>>({});
  const [loadingTimelineId, setLoadingTimelineId] = useState<string | null>(null);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [visitorRange, setVisitorRange] = useState<VisitorAnalyticsRange>('7d');
  const [includeAdminVisits, setIncludeAdminVisits] = useState(false);
  const [visitorReport, setVisitorReport] = useState<AdminVisitorAnalyticsReport | null>(null);
  const [loadingVisitors, setLoadingVisitors] = useState(true);
  const [archiveVault, setArchiveVault] = useState<AdminArchiveVaultData>({
    services: [],
    accounts: [],
    bookings: [],
  });
  const hasLoadedOnceRef = useRef(false);
  const realtimeTimerRef = useRef<number | null>(null);

  // Strict route guard: only authenticated ADMIN users may view AdminDashboard
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate(prepareAuthRedirect(`${location.pathname}${location.search}${location.hash}`), {
        replace: true,
      });
      return;
    }
    if (role !== UserRole.ADMIN) {
      navigate(role === UserRole.AGENT ? '/agent/dashboard' : '/dashboard', {
        replace: true,
      });
    }
  }, [authLoading, user, role, navigate]);

  const selectAdminTab = (next: AdminTab) => {
    setActiveTab(next);
    const params = new URLSearchParams(searchParams);
    if (next === 'pulse') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  useEffect(() => {
    const raw = searchParams.get('tab');
    if (raw && (ADMIN_TABS as readonly string[]).includes(raw) && raw !== activeTab) {
      setActiveTab(raw as AdminTab);
    }
  }, [searchParams, activeTab]);

  const loadAdminData = useCallback(
    async (isManual = false) => {
      if (!user || role !== UserRole.ADMIN) return;
      if (isManual) setRefreshing(true);
      else if (!hasLoadedOnceRef.current) setLoading(true);

      try {
        const [
          agentsRes,
          threadsRes,
          liveRes,
          supportRes,
          recipientsRes,
          alertsRes,
          feeRes,
          kycMap,
          allUsersRes,
          transfersRes,
          servicesAdminRes,
          reviewsAdminRes,
          vaultRes,
          visitorsRes,
        ] = await Promise.all([
          getAgents(isManual),
          getChatThreadsForUser(user.id, 'admin'),
          fetchAdminLiveSnapshot(),
          listAllSupportThreadsForAdmin(),
          fetchAdminBroadcastRecipients(),
          fetchAdminAlerts(80),
          getBookingFeeSettings(true),
          getAllSpecialistVerificationsForAdmin(),
          fetchAllUsersForAdmin(),
          fetchAdminManualTransfers(30),
          fetchAllServicesForAdmin(300),
          fetchAllReviewsForAdmin(200),
          fetchAdminArchiveVault(),
          fetchAdminVisitorAnalytics(visitorRange, includeAdminVisits),
        ]);

        if (agentsRes.error) {
          showSnackbar(agentsRes.error, 'error', { key: 'admin-load-error' });
        } else {
          setAgents(agentsRes.data);
        }

        if (threadsRes.data) setAuditThreads(threadsRes.data);
        setSnapshot(liveRes);
        setSupportThreads(supportRes);
        setBroadcastRecipients(recipientsRes);
        setAlerts(alertsRes);
        setBookingFeePercent(String(feeRes.feePercent));
        setBookingFeeMin(String(feeRes.minFeeNgn));
        setBookingFeeMax(String(feeRes.maxFeeNgn));
        setBookingFeeLabel(feeRes.label);
        setVerificationsByAgent(kycMap);
        setManagedUsers(allUsersRes);
        setManualTransfers(transfersRes);
        setAdminServices(servicesAdminRes);
        setAdminReviews(reviewsAdminRes);
        setArchiveVault(vaultRes);
        setVisitorReport(visitorsRes);
        setLoadingVisitors(false);
        hasLoadedOnceRef.current = true;
        setLastSyncedAt(new Date().toISOString());
        if (isManual) {
          setSignedKycUrls({});
        }
      } catch {
        showSnackbar('Could not load live company data right now. Please refresh.', 'error', {
          key: 'admin-load-error',
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingVisitors(false);
      }
    },
    [user, role, showSnackbar, visitorRange, includeAdminVisits]
  );

  // Instant re-fetch of Visitor Analytics whenever timeframe or admin-filter changes
  useEffect(() => {
    if (authLoading || !user || role !== UserRole.ADMIN) return;
    let active = true;
    setLoadingVisitors(true);
    void fetchAdminVisitorAnalytics(visitorRange, includeAdminVisits).then((report) => {
      if (!active) return;
      setVisitorReport(report);
      setLoadingVisitors(false);
    });
    return () => {
      active = false;
    };
  }, [authLoading, user, role, visitorRange, includeAdminVisits]);

  useEffect(() => {
    if (authLoading || !user || role !== UserRole.ADMIN) return;

    void loadAdminData(false);

    // Fallback poll every 45s alongside real-time Postgres change streaming
    const timer = window.setInterval(() => {
      void loadAdminData(false);
    }, 45_000);

    const scheduleRealtimeRefresh = () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = window.setTimeout(() => {
        realtimeTimerRef.current = null;
        void loadAdminData(false);
      }, 650);
    };

    const realtimeTables = [
      'site_visits',
      'bookings',
      'admin_alerts',
      'services',
      'service_engagement_events',
      'service_likes',
      'favorites',
      'support_threads',
      'profiles',
      'reviews',
      'specialist_verifications',
    ] as const;

    let channel = supabase.channel('eb-admin-live-ops');
    for (const table of realtimeTables) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        scheduleRealtimeRefresh
      );
    }

    channel.subscribe((status) => {
      setRealtimeConnected(status === 'SUBSCRIBED');
    });

    return () => {
      window.clearInterval(timer);
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
        realtimeTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
      setRealtimeConnected(false);
    };
  }, [authLoading, user, role, loadAdminData]);

  const handleVerify = async (agentId: string) => {
    setProcessingId(agentId);
    const target = agents.find((a) => a.id === agentId);
    const res = await adminSetAgentVerification({ agentId, status: 'verified' });
    if (res.success) {
      invalidateCache('agents:');
      invalidateCache(`agent:${agentId}`);
      if (verificationsByAgent[agentId]) {
        setVerificationsByAgent((prev) => ({
          ...prev,
          [agentId]: { ...prev[agentId], status: 'approved' },
        }));
      }
      setAgents((prev) =>
        prev.map((a) =>
          a.id === agentId ? { ...a, verificationStatus: VerificationStatus.VERIFIED } : a
        )
      );
      setManagedUsers((prev) =>
        prev.map((u) =>
          u.id === agentId ? { ...u, verificationStatus: 'verified' } : u
        )
      );
      showSnackbar(
        res.emailSent
          ? `${target?.name || 'Beauty Agent'} verified and notified.`
          : `${target?.name || 'Beauty Agent'} verified.`,
        'success'
      );
      void loadAdminData(true);
    } else {
      showSnackbar(res.error || 'Could not verify beauty agent right now.', 'error');
    }
    setProcessingId(null);
  };

  const openDeclineModal = (agent: Agent) => {
    setAgentPendingReject(agent);
    setRejectReason('');
  };

  const openDirectEmailModal = (agent: Agent) => {
    setAgentToEmail(agent);
    setDirectEmailSubject(`A quick update on your Everything Beauty profile`);
    setDirectEmailMessage('');
  };

  const handleConfirmReject = async () => {
    if (!agentPendingReject) return;
    const trimmedReason = rejectReason.trim();
    if (trimmedReason.length < 10) {
      showSnackbar('Pick a reason above or write a brief note so the Beauty Agent knows what to fix.', 'error', {
        key: 'admin-modal-error',
      });
      return;
    }

    const target = agentPendingReject;
    setProcessingId(target.id);
    const res = await adminSetAgentVerification({
      agentId: target.id,
      status: 'rejected',
      reason: trimmedReason,
    });

    if (res.success) {
      invalidateCache('agents:');
      invalidateCache(`agent:${target.id}`);
      if (verificationsByAgent[target.id]) {
        setVerificationsByAgent((prev) => ({
          ...prev,
          [target.id]: { ...prev[target.id], status: 'rejected', adminNotes: trimmedReason },
        }));
      }
      setAgents((prev) =>
        prev.map((a) =>
          a.id === target.id ? { ...a, verificationStatus: VerificationStatus.REJECTED } : a
        )
      );
      setManagedUsers((prev) =>
        prev.map((u) =>
          u.id === target.id ? { ...u, verificationStatus: 'rejected' } : u
        )
      );
      setProcessingId(null);
      setAgentPendingReject(null);
      setRejectReason('');
      showSnackbar(
        res.emailSent
          ? `${target.name} declined and emailed with your feedback.`
          : `${target.name} declined (note saved to their dashboard).`,
        'info'
      );
      void loadAdminData(true);
    } else {
      setProcessingId(null);
      showSnackbar(
        res.error || 'Could not decline this application right now. Please try again.',
        'error',
        { key: 'admin-modal-error' }
      );
    }
  };

  const handleSendDirectEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentToEmail) return;
    if (!directEmailSubject.trim()) {
      showSnackbar('Enter a clear email subject.', 'error', { key: 'admin-modal-error' });
      return;
    }
    if (directEmailMessage.trim().length < 10) {
      showSnackbar('Write a short message explaining what you need from this Beauty Agent.', 'error', {
        key: 'admin-modal-error',
      });
      return;
    }

    setSendingDirectEmail(true);
    const res = await sendAdminDirectEmailToSpecialist({
      agentId: agentToEmail.id,
      agentName: agentToEmail.name || 'Beauty Agent',
      subject: directEmailSubject.trim(),
      message: directEmailMessage.trim(),
    });
    setSendingDirectEmail(false);

    if (!res.sent) {
      showSnackbar(res.reason || 'Could not send that email right now. Please try again.', 'error', {
        key: 'admin-modal-error',
      });
      return;
    }

    const sentName = agentToEmail.name;
    setAgentToEmail(null);
    setDirectEmailMessage('');
    showSnackbar(`Email sent to ${sentName}.`, 'success');
  };

  const handleConfirmLogout = async () => {
    await signOut();
    setIsSignOutModalOpen(false);
    navigate('/auth');
  };

  const pendingAgents = useMemo(
    () =>
      agents.filter(
        (a) =>
          a.verificationStatus === VerificationStatus.PENDING ||
          verificationsByAgent[a.id]?.status === 'submitted'
      ),
    [agents, verificationsByAgent]
  );

  const verificationAgentsList = useMemo(() => {
    if (verificationFilter === 'pending') return pendingAgents;
    if (verificationFilter === 'verified') {
      return agents.filter((a) => a.verificationStatus === VerificationStatus.VERIFIED);
    }
    if (verificationFilter === 'rejected') {
      return agents.filter((a) => a.verificationStatus === VerificationStatus.REJECTED);
    }
    return agents;
  }, [agents, pendingAgents, verificationFilter]);

  const handleToggleKycInspect = async (agentId: string) => {
    if (expandedKycAgentId === agentId) {
      setExpandedKycAgentId(null);
      return;
    }
    setExpandedKycAgentId(agentId);
    const kyc = verificationsByAgent[agentId];
    if (!kyc || signedKycUrls[agentId]?.idUrl || signedKycUrls[agentId]?.selfieUrl) return;

    setSignedKycUrls((prev) => ({ ...prev, [agentId]: { idUrl: null, selfieUrl: null, loading: true } }));
    const [idUrl, selfieUrl] = await Promise.all([
      kyc.idDocumentPath ? getPrivateKycSignedUrl(kyc.idDocumentPath) : Promise.resolve(null),
      kyc.liveSelfiePath ? getPrivateKycSignedUrl(kyc.liveSelfiePath) : Promise.resolve(null),
    ]);
    setSignedKycUrls((prev) => ({ ...prev, [agentId]: { idUrl, selfieUrl, loading: false } }));
  };

  const handleToggleBookingTimeline = async (bookingId: string) => {
    if (expandedBookingId === bookingId) {
      setExpandedBookingId(null);
      return;
    }
    setExpandedBookingId(bookingId);
    if (lifecycleByBooking[bookingId]) return;
    setLoadingTimelineId(bookingId);
    const events = await fetchBookingLifecycleEvents(bookingId);
    setLifecycleByBooking((prev) => ({ ...prev, [bookingId]: events }));
    setLoadingTimelineId(null);
  };

  const handleSendSummaryEmailNow = async () => {
    setSendingDigest(true);
    const res = await sendAdminSummaryDigestNow();
    setSendingDigest(false);
    if (res.success) {
      showSnackbar(
        'Summary email sent to ebeautyuniversal@gmail.com and confidenceorok30@gmail.com.',
        'success'
      );
    } else {
      showSnackbar(res.error || 'Could not send summary email right now.', 'error');
    }
  };

  const openSupportThreads = useMemo(
    () => supportThreads.filter((t) => t.status !== 'resolved' || t.unreadForAdmin > 0),
    [supportThreads]
  );

  const matchingBookings = useMemo(() => {
    const list = snapshot?.bookings || [];
    const q = bookingQuery.trim().toLowerCase();
    if (!q) {
      const activeOnly = list.filter((b) => b.status === 'pending' || b.status === 'confirmed');
      return (activeOnly.length > 0 ? activeOnly : list).slice(0, 12);
    }
    return list
      .filter(
        (b) =>
          b.shortCode.toLowerCase().includes(q) ||
          b.id.toLowerCase().includes(q) ||
          b.customerName.toLowerCase().includes(q) ||
          b.agentName.toLowerCase().includes(q) ||
          b.serviceName.toLowerCase().includes(q) ||
          (b.paymentReference || '').toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [snapshot?.bookings, bookingQuery]);

  const unreadAlerts = useMemo(() => alerts.filter((a) => !a.isRead), [alerts]);
  const urgentSafetyAlerts = useMemo(
    () =>
      unreadAlerts.filter(
        (a) => a.severity === 'urgent' || a.category === 'safety_sos' || a.category === 'overdue_visit'
      ),
    [unreadAlerts]
  );

  const handleMarkAlertRead = async (alertId: string) => {
    const ok = await markAdminAlertRead(alertId);
    if (ok) {
      setAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId ? { ...a, isRead: true, readAt: new Date().toISOString() } : a
        )
      );
    }
  };

  const handleMarkAllAlertsRead = async () => {
    const ok = await markAllAdminAlertsRead();
    if (ok) {
      const nowIso = new Date().toISOString();
      setAlerts((prev) => prev.map((a) => ({ ...a, isRead: true, readAt: a.readAt || nowIso })));
      showSnackbar('All alerts marked as reviewed.', 'success');
    }
  };

  const handleSaveBookingFee = async () => {
    const pct = Number(bookingFeePercent);
    const minNgn = Math.round(Number(bookingFeeMin));
    const maxNgn = Math.round(Number(bookingFeeMax));
    if (!Number.isFinite(pct) || pct < 0 || pct > 60) {
      showSnackbar('Enter a valid fee percentage between 0% and 60%.', 'error');
      return;
    }
    if (!Number.isFinite(minNgn) || minNgn < 0 || !Number.isFinite(maxNgn) || maxNgn < minNgn || maxNgn > 100_000) {
      showSnackbar('Minimum fee must be ₦0 or more and not higher than the maximum fee.', 'error');
      return;
    }

    setSavingBookingFee(true);
    const res = await updateBookingFeeSettings({
      feePercent: pct,
      minFeeNgn: minNgn,
      maxFeeNgn: maxNgn,
      label: bookingFeeLabel.trim() || DEFAULT_BOOKING_FEE.label,
      updatedBy: user?.id,
    });
    setSavingBookingFee(false);

    if (res.success && res.settings) {
      setBookingFeePercent(String(res.settings.feePercent));
      setBookingFeeMin(String(res.settings.minFeeNgn));
      setBookingFeeMax(String(res.settings.maxFeeNgn));
      setBookingFeeLabel(res.settings.label);
      showSnackbar(
        res.settings.feePercent === 0
          ? 'Checkout fee set to 0% (waived for all new bookings).'
          : `Checkout fee updated to ${res.settings.feePercent}% (₦${res.settings.amountNgn.toLocaleString()} on ₦10,000) live for all new checkouts.`,
        'success'
      );
    } else {
      showSnackbar(res.error || 'Could not update the checkout fee right now.', 'error');
    }
  };

  const openBanModal = (target: AdminManagedUser) => {
    setUserPendingBan(target);
    setBanReason('');
  };

  const openEditUserModal = (target: AdminManagedUser) => {
    setEditingUser(target);
    setEditUserType(target.userType);
    setEditUserName(target.name);
    setEditUserLocation(target.location || '');
    setEditUserPhone(target.phone || '');
    setEditUserSpecialty(target.specialty || CANONICAL_SERVICE_CATEGORIES[0]);
    setEditUserBio(target.bio || '');
    setEditUserYearsExp(String(target.yearsExp || 0));
    const v = target.verificationStatus.toLowerCase();
    setEditUserVerification(
      v === 'verified' || v === 'rejected' ? v : 'pending'
    );
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (editUserName.trim().length < 2) {
      showSnackbar('Full name must be at least 2 characters.', 'error', { key: 'admin-user-edit-error' });
      return;
    }

    setSavingUserEdit(true);
    const res = await adminUpdateUserProfile({
      targetUserId: editingUser.id,
      fullName: editUserName.trim(),
      userType: editUserType,
      location: editUserLocation.trim(),
      phone: editUserPhone.trim(),
      bio: editUserBio.trim(),
      specialty: editUserType === 'agent' ? editUserSpecialty.trim() : undefined,
      yearsExp: editUserType === 'agent' ? Math.max(0, Number(editUserYearsExp) || 0) : undefined,
      verificationStatus: editUserType === 'agent' ? editUserVerification : undefined,
      notifyVerificationChange: true,
    });
    setSavingUserEdit(false);

    if (!res.success) {
      showSnackbar(res.error || 'Could not save profile changes right now.', 'error', {
        key: 'admin-user-edit-error',
      });
      return;
    }

    const updatedName = editUserName.trim();
    setEditingUser(null);
    showSnackbar(`Saved changes for ${updatedName}.`, 'success');
    void loadAdminData(true);
  };

  const handleConfirmDeleteUser = async () => {
    if (!userPendingDelete) return;
    const reason = deleteUserReason.trim();
    if (reason.length < 6) {
      showSnackbar('Provide a short reason (at least 6 characters) before deleting this account.', 'error', {
        key: 'admin-user-delete-error',
      });
      return;
    }

    setDeletingUser(true);
    const res = await adminDeleteUser({
      targetUserId: userPendingDelete.id,
      reason,
    });
    setDeletingUser(false);

    if (!res.success) {
      showSnackbar(res.error || 'Could not delete that account right now.', 'error', {
        key: 'admin-user-delete-error',
      });
      return;
    }

    const deletedName = userPendingDelete.name;
    setUserPendingDelete(null);
    setDeleteUserReason('');
    setEditingUser(null);
    showSnackbar(`Account "${deletedName}" permanently deleted.`, 'info');
    void loadAdminData(true);
  };

  const handleExportUsersCsv = () => {
    if (filteredManagedUsers.length === 0) {
      showSnackbar('No accounts in the current view to export.', 'info');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    exportRowsToCsv(
      `everything-beauty-users-${today}.csv`,
      [
        'Name',
        'Role',
        'Email',
        'Phone',
        'Location',
        'Specialty',
        'Verification Status',
        'Banned',
        'Joined At',
      ],
      filteredManagedUsers.map((u) => [
        u.name,
        u.userType === 'agent' ? 'Beauty Agent' : 'Customer',
        u.email,
        u.phone,
        u.location,
        u.specialty,
        u.userType === 'agent' ? u.verificationStatus : 'N/A',
        u.isBanned ? 'Yes' : 'No',
        u.createdAt,
      ])
    );
    showSnackbar(`Exported ${filteredManagedUsers.length} accounts to CSV.`, 'success');
  };

  const handleOpenSendMoneyById = (
    userId: string,
    fallbackName: string,
    targetRole: 'customer' | 'agent'
  ) => {
    const existing = managedUsers.find((u) => u.id === userId);
    if (existing) {
      openTransferModal(existing);
      return;
    }
    openTransferModal({
      id: userId,
      name: fallbackName,
      email: '',
      phone: '',
      location: '',
      avatar: '',
      specialty: '',
      bio: '',
      yearsExp: 0,
      userType: targetRole,
      verificationStatus: 'pending',
      isBanned: false,
      bannedAt: null,
      bannedReason: null,
      createdAt: new Date().toISOString(),
    });
  };

  const handleConfirmBanToggle = async () => {
    if (!userPendingBan) return;
    const isUnban = userPendingBan.isBanned;
    const trimmed = banReason.trim();
    if (!isUnban && trimmed.length < 8) {
      showSnackbar('Select a compliance reason or write a short explanation before banning.', 'error', {
        key: 'admin-ban-error',
      });
      return;
    }
    setProcessingBan(true);
    const res = await adminToggleUserBan({
      action: isUnban ? 'unban' : 'ban',
      targetUserId: userPendingBan.id,
      reason: trimmed || undefined,
    });
    setProcessingBan(false);
    if (!res.success) {
      showSnackbar(res.error || 'Could not update account status right now.', 'error', {
        key: 'admin-ban-error',
      });
      return;
    }
    const affected = userPendingBan;
    setManagedUsers((prev) =>
      prev.map((u) =>
        u.id === affected.id
          ? { ...u, isBanned: !isUnban, bannedReason: isUnban ? null : trimmed, bannedAt: isUnban ? null : new Date().toISOString() }
          : u
      )
    );
    setUserPendingBan(null);
    setBanReason('');
    showSnackbar(
      isUnban
        ? `${affected.name} has been restored and notified by email.`
        : `${affected.name} has been banned and notified by email.`,
      isUnban ? 'success' : 'info'
    );
    void loadAdminData(false);
  };

  const openTransferModal = (target: AdminManagedUser) => {
    setTransferRecipient(target);
    setTransferType(target.userType === 'agent' ? 'payout' : 'refund');
    setTransferAmount('');
    setTransferBank('OPay Digital Services');
    setTransferAccountNumber('');
    setTransferAccountName('');
    setTransferReason('');
  };

  const handleResolveTransferAccount = async () => {
    const digits = transferAccountNumber.replace(/\D/g, '');
    if (digits.length !== 10) {
      showSnackbar('Enter a 10-digit Nigerian account number first.', 'error', {
        key: 'admin-transfer-error',
      });
      return;
    }
    setResolvingTransferAcct(true);
    const res = await adminResolveBankAccount(transferBank, digits);
    setResolvingTransferAcct(false);
    if (!res.success || !res.accountName) {
      showSnackbar(res.error || 'Could not verify that account number.', 'error', {
        key: 'admin-transfer-error',
      });
      return;
    }
    setTransferAccountName(res.accountName);
    showSnackbar(`Account verified: ${res.accountName}`, 'success');
  };

  const handleConfirmSendMoney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferRecipient) return;
    const amt = Math.round(Number(transferAmount));
    const digits = transferAccountNumber.replace(/\D/g, '');
    if (!Number.isInteger(amt) || amt < 100 || amt > 2_000_000) {
      showSnackbar('Enter a valid amount between ₦100 and ₦2,000,000.', 'error', {
        key: 'admin-transfer-error',
      });
      return;
    }
    if (digits.length !== 10) {
      showSnackbar('Enter a valid 10-digit bank account number.', 'error', {
        key: 'admin-transfer-error',
      });
      return;
    }
    if (transferAccountName.trim().length < 2) {
      showSnackbar('Tap Verify Name (or enter the verified recipient name) before sending.', 'error', {
        key: 'admin-transfer-error',
      });
      return;
    }
    if (transferReason.trim().length < 6) {
      showSnackbar('Enter a brief reason for this transfer (saved to the permanent ledger).', 'error', {
        key: 'admin-transfer-error',
      });
      return;
    }

    setSendingTransfer(true);
    const res = await adminSendMoney({
      recipientUserId: transferRecipient.id,
      transferType,
      amountNgn: amt,
      bankName: transferBank,
      accountNumber: digits,
      accountName: transferAccountName.trim(),
      reason: transferReason.trim(),
    });
    setSendingTransfer(false);

    if (!res.success) {
      showSnackbar(res.error || 'Transfer failed right now. Check Paystack balance and retry.', 'error', {
        key: 'admin-transfer-error',
      });
      return;
    }

    const name = transferRecipient.name;
    setTransferRecipient(null);
    showSnackbar(`₦${amt.toLocaleString()} transfer initiated to ${name} (Ref: ${res.reference}).`, 'success');
    void loadAdminData(false);
  };

  const filteredManagedUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return managedUsers.filter((u) => {
      if (userFilter === 'agent' && u.userType !== 'agent') return false;
      if (userFilter === 'customer' && u.userType !== 'customer') return false;
      if (userFilter === 'banned' && !u.isBanned) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        u.location.toLowerCase().includes(q) ||
        u.specialty.toLowerCase().includes(q)
      );
    });
  }, [managedUsers, userFilter, userQuery]);

  const sampleFeePreview = useMemo(
    () =>
      calculateDynamicBookingFee(10_000, {
        ...DEFAULT_BOOKING_FEE,
        feePercent: Number(bookingFeePercent) || 0,
        minFeeNgn: Number(bookingFeeMin) || 0,
        maxFeeNgn: Number(bookingFeeMax) || 12573,
      }),
    [bookingFeePercent, bookingFeeMin, bookingFeeMax]
  );

  const navItems: Array<{
    id: AdminTab;
    label: string;
    mobileLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
      {
        id: 'pulse',
        label: 'Live Pulse',
        mobileLabel: 'Pulse',
        icon: <Activity className="w-[18px] h-[18px]" />,
      },
      {
        id: 'visitors',
        label: 'Visitor Analytics',
        mobileLabel: 'Visitors',
        icon: <BarChart3 className="w-[18px] h-[18px]" />,
        badge: (visitorReport?.liveOnlineCount || 0) > 0 ? visitorReport?.liveOnlineCount : undefined,
      },
      {
        id: 'bookings',
        label: 'Bookings',
        mobileLabel: 'Bookings',
        icon: <Calendar className="w-[18px] h-[18px]" />,
        badge: (snapshot?.stats?.activeBookings || 0) > 0 ? snapshot?.stats?.activeBookings : undefined,
      },
      {
        id: 'catalog',
        label: 'Services & Reviews',
        mobileLabel: 'Catalog',
        icon: <Briefcase className="w-[18px] h-[18px]" />,
      },
      {
        id: 'alerts',
        label: 'Alerts',
        mobileLabel: 'Alerts',
        icon: <Bell className="w-[18px] h-[18px]" />,
        badge: unreadAlerts.length > 0 ? unreadAlerts.length : undefined,
      },
      {
        id: 'support',
        label: 'Support Desk',
        mobileLabel: 'Support',
        icon: <Headphones className="w-[18px] h-[18px]" />,
        badge: openSupportThreads.length > 0 ? openSupportThreads.length : undefined,
      },
      {
        id: 'verification',
        label: 'Verification',
        mobileLabel: 'Verify',
        icon: <ShieldCheck className="w-[18px] h-[18px]" />,
        badge: pendingAgents.length > 0 ? pendingAgents.length : undefined,
      },
      {
        id: 'users',
        label: 'Users & Agents',
        mobileLabel: 'Users',
        icon: <Users className="w-[18px] h-[18px]" />,
      },
      {
        id: 'archive',
        label: 'Archive Vault',
        mobileLabel: 'Archive',
        icon: <Archive className="w-[18px] h-[18px]" />,
        badge:
          archiveVault.services.length + archiveVault.accounts.length + archiveVault.bookings.length > 0
            ? archiveVault.services.length + archiveVault.accounts.length + archiveVault.bookings.length
            : undefined,
      },
      {
        id: 'audit',
        label: 'Chat Audit',
        mobileLabel: 'Chats',
        icon: <MessageSquare className="w-[18px] h-[18px]" />,
      },
      {
        id: 'broadcast',
        label: 'Email Broadcast',
        mobileLabel: 'Email',
        icon: <Mail className="w-[18px] h-[18px]" />,
      },
    ];

  const targetRecipients = useMemo(() => {
    if (broadcastAudience === 'all') return broadcastRecipients;
    return broadcastRecipients.filter((r) => r.userType === broadcastAudience);
  }, [broadcastRecipients, broadcastAudience]);

  const handleConfirmSendBroadcast = async () => {
    const subject = broadcastSubject.trim();
    const heading = broadcastHeading.trim();
    const message = broadcastMessage.trim();
    if (!subject || !heading || !message || targetRecipients.length === 0) {
      setIsBroadcastConfirmOpen(false);
      return;
    }

    setSendingBroadcast(true);
    setBroadcastProgress({ sent: 0, total: targetRecipients.length });

    let sentCount = 0;
    let failedCount = 0;
    const batchSize = 5;

    for (let i = 0; i < targetRecipients.length; i += batchSize) {
      const batch = targetRecipients.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map((recipient) =>
          sendPromoCampaignEmail({
            to: recipient.email,
            name: recipient.name,
            subject,
            heading,
            message,
            ctaLabel: broadcastCtaLabel.trim() || undefined,
            ctaUrl: broadcastCtaPath.trim() || '/services?all=true',
          })
        )
      );
      for (const res of results) {
        if (res.sent) sentCount += 1;
        else failedCount += 1;
      }
      setBroadcastProgress({ sent: sentCount + failedCount, total: targetRecipients.length });
    }

    setSendingBroadcast(false);
    setBroadcastProgress(null);
    setIsBroadcastConfirmOpen(false);

    if (failedCount === 0) {
      showSnackbar(`Email sent cleanly to ${sentCount} recipient${sentCount === 1 ? '' : 's'}.`, 'success');
      setBroadcastSubject('');
      setBroadcastHeading('');
      setBroadcastMessage('');
    } else {
      showSnackbar(`Sent to ${sentCount} recipients (${failedCount} could not be delivered).`, 'info');
    }
  };

  const stats = snapshot?.stats;

  // Keep auth/loading early return strictly AFTER all React hooks to prevent Error #310
  if (authLoading || (!user && loading) || (user && role !== UserRole.ADMIN)) {
    return (
      <div className="min-h-screen bg-[#FAF8FD] dark:bg-[#0D0C11] pt-24 px-4 sm:px-8">
        <div className="max-w-6xl mx-auto space-y-5 animate-pulse">
          <div className="h-10 w-56 rounded-xl bg-brand-interactive/10" />
          <div className="h-44 rounded-3xl bg-white dark:bg-white/[0.04]" />
        </div>
      </div>
    );
  }

  return (
    <LayoutGroup id="admin-ops-v2">
      <div className="min-h-screen bg-[#FAF8FD] dark:bg-[#0D0C11] text-[#191521] dark:text-white pt-16 lg:pt-24 pb-24 lg:pb-16">
        {/* Mobile Sticky Scrollable Tab Bar (Clean Unboxed Animated Underline) */}
        <div className="lg:hidden sticky top-16 z-30 bg-[#FAF8FD]/95 dark:bg-[#0D0C11]/95 backdrop-blur-xl border-b border-[#E7DFF3] dark:border-white/[0.08]">
          <nav
            aria-label="Admin sections"
            className="flex items-center gap-4 overflow-x-auto no-scrollbar max-w-2xl mx-auto px-4 pt-1.5"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectAdminTab(item.id)}
                  className={`relative shrink-0 min-h-[48px] pb-2 pt-1 flex flex-col items-center justify-center gap-1 px-1.5 cursor-pointer transition-colors ${active ? 'text-[#191521] dark:text-white' : 'text-[#6D667B] dark:text-[#9690A6]'
                    }`}
                >
                  <span className="relative z-10 inline-flex items-center justify-center">
                    <span className={active ? 'text-brand-interactive dark:text-brand-accent' : ''}>
                      {item.icon}
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums">
                        {item.badge > 9 ? '9+' : item.badge}
                      </span>
                    )}
                  </span>
                  <span className={`relative z-10 text-[11px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>
                    {item.mobileLabel}
                  </span>
                  {active && (
                    <motion.span
                      layoutId="admin-mobile-tab"
                      transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 440, damping: 32 }}
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 lg:pt-0 flex items-start gap-8">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:flex flex-col justify-between sticky top-24 w-64 shrink-0 p-5 rounded-3xl bg-[#160A24] text-white border border-white/10 min-h-[calc(100vh-8rem)]">
            <div className="space-y-6">
              <div className="flex items-center gap-3 px-2">
                <div className="w-10 h-10 rounded-full aspect-square bg-brand-interactive flex items-center justify-center font-bold text-sm">
                  EB
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm truncate">Company Ops</p>
                  <p className="text-[11px] text-white/60 truncate">
                    {currentUser?.email || user?.email}
                  </p>
                </div>
              </div>

              <nav className="space-y-1.5">
                {navItems.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectAdminTab(item.id)}
                      className={`w-full px-3.5 py-3 rounded-2xl text-sm font-semibold flex items-center justify-between transition-colors cursor-pointer ${active
                        ? 'bg-brand-interactive text-white shadow-md'
                        : 'text-white/70 hover:text-white hover:bg-white/[0.06]'
                        }`}
                    >
                      <span className="inline-flex items-center gap-3">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10.5px] font-bold tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <button
              type="button"
              onClick={() => setIsSignOutModalOpen(true)}
              className="w-full px-3.5 py-3 rounded-2xl text-sm font-semibold text-rose-300 hover:bg-rose-500/15 flex items-center gap-3 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </aside>

          {/* Main Workspace */}
          <main className="flex-1 min-w-0 space-y-7">
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#191521] dark:text-white">
                  {activeTab === 'pulse'
                    ? 'Company Live Pulse'
                    : activeTab === 'visitors'
                      ? 'Detailed Visitor Analytics'
                      : activeTab === 'bookings'
                        ? 'Bookings & Escrow Control'
                        : activeTab === 'catalog'
                          ? 'Services & Reviews Moderation'
                          : activeTab === 'alerts'
                            ? 'Operations & Safety Alerts'
                            : activeTab === 'support'
                              ? 'Support Desk'
                              : activeTab === 'verification'
                                ? 'Beauty Agent Verification'
                                : activeTab === 'users'
                                  ? 'Users & Beauty Agents'
                                  : activeTab === 'archive'
                                    ? 'Pre-Launch Archive Vault'
                                    : activeTab === 'broadcast'
                                      ? 'Email Broadcast'
                                      : 'Customer & Beauty Agent Chats'}
                </h1>
                <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                  {activeTab === 'visitors'
                    ? 'Real-time Vercel edge geolocation, traffic sources, pages, devices, browsers, conversion funnel, and live session log.'
                    : activeTab === 'bookings'
                      ? 'Filter bookings, override statuses, unlock customer refunds, open chats, and export CSV.'
                      : activeTab === 'catalog'
                        ? 'Edit or delete service listings, clean up media storage, and moderate customer reviews.'
                        : activeTab === 'archive'
                          ? 'Inspect and restore temporarily archived mock services, accounts, and older test bookings with one tap.'
                          : activeTab === 'alerts'
                            ? 'Safety escalations, payout flags, refund events, and account notices.'
                            : activeTab === 'users'
                              ? 'Search accounts, edit profiles, verify or ban members, delete test accounts, send payouts, or email directly.'
                              : 'Real-time traffic, bookings, Paystack escrow, refunds, signups, and customer support.'}
                </p>
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <Radio className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {realtimeConnected ? 'Live updates connected' : 'Syncing live data'}
                    {lastSyncedAt ? ` · synced ${formatChatListTimestamp(lastSyncedAt)}` : ''}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={sendingDigest}
                  onClick={() => void handleSendSummaryEmailNow()}
                  className="min-h-[42px] px-4 py-2 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  {sendingDigest ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mail className="w-3.5 h-3.5" />
                  )}
                  <span>{sendingDigest ? 'Sending...' : 'Send Summary'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadAdminData(true)}
                  disabled={refreshing}
                  className="min-h-[42px] px-4 py-2 rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 text-xs font-bold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </header>

            {/* TAB 1: LIVE PULSE (Stats + Unread Alert Strip + Booking Lookup + Chronological Activity Stream) */}
            {activeTab === 'pulse' && (
              <div className="space-y-8">
                {/* Urgent Safety SOS Priority Banner */}
                {urgentSafetyAlerts.length > 0 && (
                  <section
                    aria-label="Urgent safety alerts"
                    className="border-l-4 border-rose-600 pl-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-rose-500/12 rounded-r-2xl pr-4"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>
                          {urgentSafetyAlerts.length} urgent safety {urgentSafetyAlerts.length === 1 ? 'alert' : 'alerts'}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-[#191521] dark:text-white truncate">
                        {urgentSafetyAlerts[0].title}
                      </p>
                      <p className="text-xs text-[#4E475B] dark:text-[#D5D1E0] line-clamp-2">
                        {urgentSafetyAlerts[0].message}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectAdminTab('alerts')}
                      className="shrink-0 min-h-[40px] px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                    >
                      <span>Review Urgent Alert</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </section>
                )}

                {/* Live Unread Operations Alerts Banner right on Admin Home */}
                {unreadAlerts.length > 0 && urgentSafetyAlerts.length === 0 && (
                  <section
                    aria-label="Unread operations alerts"
                    className="border-l-2 border-amber-400 pl-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-400/[0.08] rounded-r-2xl pr-4"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                        <Bell className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {unreadAlerts.length}{' '}
                          {unreadAlerts.length === 1 ? 'unread refund or escrow alert' : 'unread refund & escrow alerts'}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-[#191521] dark:text-white truncate">
                        {unreadAlerts[0].title}
                      </p>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] line-clamp-1">
                        {unreadAlerts[0].message}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectAdminTab('alerts')}
                      className="shrink-0 min-h-[40px] px-4 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                    >
                      <span>Open Alerts</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </section>
                )}

                {/* Financial & Operations Unboxed Metric Grid */}
                <section
                  aria-label="Live company metrics"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-y border-[#E5DCF2] dark:border-white/[0.08]"
                >
                  <div>
                    <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#191521] dark:text-white">
                      ₦{(stats?.grossPaidNgn || 0).toLocaleString()}
                    </div>
                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1">
                      Gross paid volume
                    </p>
                  </div>
                  <div className="pl-4 border-l border-[#E5DCF2] dark:border-white/[0.08]">
                    <div className="text-xl sm:text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      ₦{(stats?.protectedEscrowNgn || 0).toLocaleString()}
                    </div>
                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1">
                      Active in escrow
                    </p>
                  </div>
                  <div className="sm:pl-4 sm:border-l border-[#E5DCF2] dark:border-white/[0.08]">
                    <div className="text-xl sm:text-2xl font-bold tabular-nums text-brand-interactive">
                      ₦{(stats?.totalCommissionNgn || 0).toLocaleString()}
                    </div>
                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1">
                      Platform commission · ₦{(stats?.releasedPayoutsNgn || 0).toLocaleString()} released
                    </p>
                  </div>
                  <div className="pl-4 border-l border-[#E5DCF2] dark:border-white/[0.08]">
                    <div className="text-xl sm:text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      ₦{(stats?.refundedNgn || 0).toLocaleString()}
                    </div>
                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1">
                      Refunded · ₦{(stats?.pendingRefundsNgn || 0).toLocaleString()} pending
                    </p>
                  </div>
                </section>

                {/* Operational Counts */}
                <section className="grid grid-cols-2 sm:grid-cols-5 gap-4 pb-5 border-b border-[#E5DCF2] dark:border-white/[0.08] text-sm">
                  <div>
                    <div className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {stats?.activeBookings || 0} active
                    </div>
                    <div className="text-xs text-[#5E586B] dark:text-[#A09BAE]">
                      {stats?.pendingBookings || 0} pending · {stats?.confirmedBookings || 0} confirmed ({stats?.totalBookings || 0} live total)
                    </div>
                  </div>
                  <div>
                    <div className="text-lg font-bold tabular-nums">{stats?.completedBookings || 0}</div>
                    <div className="text-xs text-[#5E586B] dark:text-[#A09BAE]">Completed visits</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold tabular-nums">
                      {stats?.totalCustomers || 0} / {stats?.totalSpecialists || 0}
                    </div>
                    <div className="text-xs text-[#5E586B] dark:text-[#A09BAE]">
                      Customers / Beauty Agents ({stats?.verifiedSpecialists || 0} verified)
                    </div>
                  </div>
                  <div>
                    <div className="text-lg font-bold tabular-nums">
                      {stats?.totalServices || 0} live
                    </div>
                    <div className="text-xs text-[#5E586B] dark:text-[#A09BAE]">
                      Services · {stats?.totalReviews || 0} reviews
                    </div>
                  </div>
                  <div>
                    <div className="text-lg font-bold tabular-nums text-brand-interactive">
                      {(stats?.archivedServicesCount || 0) + (stats?.archivedAccountsCount || 0) + (stats?.archivedBookingsCount || 0)} archived
                    </div>
                    <button
                      type="button"
                      onClick={() => selectAdminTab('archive')}
                      className="text-xs font-semibold text-brand-interactive hover:underline cursor-pointer text-left"
                    >
                      {stats?.archivedServicesCount || 0} svcs · {stats?.archivedAccountsCount || 0} users · {stats?.archivedBookingsCount || 0} bks
                    </button>
                  </div>
                </section>

                {/* Pre-Launch Archive Readiness Banner (Clean Visibility + 1-Tap Restore Vault) */}
                {((stats?.archivedServicesCount || 0) +
                  (stats?.archivedAccountsCount || 0) +
                  (stats?.archivedBookingsCount || 0)) > 0 && (
                  <section
                    aria-label="Pre-launch archive status"
                    className="border-l-2 border-brand-interactive pl-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-bold text-[#191521] dark:text-white inline-flex items-center gap-1.5">
                        <Archive className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                        <span>Pre-Launch Cleanup Active — Launch Feed Is Clean</span>
                      </p>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE]">
                        Kept {stats?.activeBookings || 0} active bookings and {(stats?.totalCustomers || 0) + (stats?.totalSpecialists || 0)} live accounts. Temporarily archived {stats?.archivedServicesCount || 0} mock services, {stats?.archivedAccountsCount || 0} mock accounts, and {stats?.archivedBookingsCount || 0} older bookings (100% restorable anytime).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectAdminTab('archive')}
                      className="self-start sm:self-center shrink-0 min-h-[40px] px-4 rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 hover:border-brand-interactive/50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                    >
                      <span>Open Archive Vault</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </section>
                )}

                {/* Live Platform Traffic, Vercel Visitors, Views, Likes & Saves Analytics */}
                <section
                  aria-label="Live platform traffic and engagement"
                  className="pb-6 border-b border-[#E5DCF2] dark:border-white/[0.08] space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[#191521] dark:text-white">
                        Live Visitor Telemetry &amp; Engagement
                      </h2>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                        Real-time site-wide visitor analytics via Vercel edge geolocation plus live service engagement.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectAdminTab('visitors')}
                      className="text-xs font-bold text-brand-interactive dark:text-brand-accent hover:underline inline-flex items-center gap-1 self-start sm:self-auto cursor-pointer"
                    >
                      <span>Open Full Visitor Breakdown</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-[#E5DCF2] dark:border-white/[0.08]">
                    <div>
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                        <Radio className="w-3.5 h-3.5" />
                        <span>Online Now</span>
                      </div>
                      <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
                        {(visitorReport?.liveOnlineCount || 0).toLocaleString()}
                      </div>
                      <p className="text-[11px] text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                        Active in last 5 mins
                      </p>
                    </div>
                    <div className="pl-4 border-l border-[#E5DCF2] dark:border-white/[0.08]">
                      <div className="text-xs font-semibold text-brand-interactive inline-flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5" />
                        <span>Site Pageviews ({visitorRange})</span>
                      </div>
                      <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
                        {(visitorReport?.totalPageviews || 0).toLocaleString()}
                      </div>
                      <p className="text-[11px] text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                        {(visitorReport?.uniqueVisitors || 0).toLocaleString()} unique · {visitorReport?.bounceRatePct || 0}% bounce
                      </p>
                    </div>
                    <div className="sm:pl-4 sm:border-l border-[#E5DCF2] dark:border-white/[0.08]">
                      <div className="text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5">
                        <Heart className="w-3.5 h-3.5" />
                        <span>Listing Activity</span>
                      </div>
                      <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
                        {(stats?.totalViews || 0).toLocaleString()}
                      </div>
                      <p className="text-[11px] text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                        {stats?.totalLikes || 0} likes · {stats?.totalSaves || 0} saves
                      </p>
                    </div>
                    <div className="pl-4 border-l border-[#E5DCF2] dark:border-white/[0.08]">
                      <div className="text-xs font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        <span>New Signups (24h)</span>
                      </div>
                      <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
                        {(stats?.newSignups24h || 0).toLocaleString()}
                      </div>
                      <p className="text-[11px] text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                        {stats?.pendingVerifications || 0} agents awaiting ID check
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Top Visitor Channels & Pages Preview */}
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-bold text-[#5E586B] dark:text-[#A09BAE]">
                        Top traffic sources ({visitorRange})
                      </h3>
                      {(visitorReport?.trafficSources || []).length > 0 ? (
                        <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                          {(visitorReport?.trafficSources || []).slice(0, 5).map((src) => (
                            <div
                              key={src.label}
                              className="py-2.5 flex items-center justify-between gap-3 text-xs"
                            >
                              <span className="font-bold text-[#191521] dark:text-white truncate">
                                {src.label}
                              </span>
                              <span className="shrink-0 tabular-nums text-[11.5px] font-semibold text-[#4E475B] dark:text-[#C5BFD6]">
                                <span className="font-bold text-brand-interactive">
                                  {src.count} views
                                </span>
                                {' · '}
                                {src.uniqueVisitors} uniq · {src.sharePct}%
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[#6E677D] dark:text-[#9690A6] py-3">
                          Traffic channels stream in live as visitors open everythingbeauty.app.
                        </p>
                      )}
                    </div>

                    {/* Active Visitor Cities (Vercel Geo) + Summary Bot Status */}
                    <div className="space-y-4">
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-bold text-[#5E586B] dark:text-[#A09BAE]">
                          Top visitor cities (Vercel edge)
                        </h3>
                        {(visitorReport?.cities || []).length > 0 ? (
                          <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                            {(visitorReport?.cities || []).slice(0, 5).map((loc) => (
                              <div
                                key={`${loc.label}-${loc.secondary || ''}`}
                                className="py-2.5 flex items-center justify-between gap-3 text-xs"
                              >
                                <span className="inline-flex items-center gap-1.5 font-semibold text-[#191521] dark:text-white truncate">
                                  <MapPin className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                                  <span className="truncate">
                                    {loc.label}
                                    {loc.secondary ? `, ${loc.secondary}` : ''}
                                  </span>
                                </span>
                                <span className="font-bold tabular-nums text-brand-interactive shrink-0">
                                  {loc.count} {loc.count === 1 ? 'visit' : 'visits'}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-[#6E677D] dark:text-[#9690A6] py-2">
                            Visitor cities appear here automatically from Vercel edge geolocation.
                          </p>
                        )}
                      </div>

                      <div className="border-l-2 border-brand-interactive pl-3.5 py-1 space-y-1">
                        <p className="text-xs font-bold text-[#191521] dark:text-white">
                          Automated summary email bot is active
                        </p>
                        <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] leading-relaxed">
                          Sends morning (9 AM WAT) &amp; evening (7 PM WAT) summaries plus urgent attention alerts to{' '}
                          <span className="font-semibold text-[#191521] dark:text-white">
                            ebeautyuniversal@gmail.com
                          </span>{' '}
                          and{' '}
                          <span className="font-semibold text-[#191521] dark:text-white">
                            confidenceorok30@gmail.com
                          </span>
                          .
                        </p>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Quick Admin Controls Directory (makes every Admin tool 1-tap reachable on Phone & Desktop) */}
                <section
                  aria-label="Admin control shortcuts"
                  className="pb-6 border-b border-[#E5DCF2] dark:border-white/[0.08] space-y-3"
                >
                  <div>
                    <h2 className="text-base font-bold text-[#191521] dark:text-white">
                      Admin Controls
                    </h2>
                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                      Jump straight into visitor telemetry, bookings, catalog moderation, KYC checks, user controls, or the archive vault.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:gap-x-6 sm:gap-y-2 border-y border-[#E5DCF2] dark:border-white/[0.08] py-2">
                    {[
                      {
                        tab: 'visitors' as AdminTab,
                        title: 'Detailed Visitor Analytics',
                        subtitle: `${visitorReport?.totalPageviews || 0} views (${visitorRange}) · cities, sources, devices, funnel`,
                        icon: <BarChart3 className="w-4 h-4 text-brand-interactive" />,
                      },
                      {
                        tab: 'bookings' as AdminTab,
                        title: 'Bookings & Escrow',
                        subtitle: `${stats?.activeBookings || 0} active (${stats?.totalBookings || 0} live) · override status, refunds, CSV`,
                        icon: <Calendar className="w-4 h-4 text-brand-interactive" />,
                      },
                      {
                        tab: 'catalog' as AdminTab,
                        title: 'Services & Reviews',
                        subtitle: `${adminServices.length} live services · ${adminReviews.length} reviews · edit or delete`,
                        icon: <Briefcase className="w-4 h-4 text-brand-interactive" />,
                      },
                      {
                        tab: 'verification' as AdminTab,
                        title: 'Verify Beauty Agents',
                        subtitle: `${pendingAgents.length} pending · inspect ID & selfie, approve, decline`,
                        icon: <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
                      },
                      {
                        tab: 'users' as AdminTab,
                        title: 'Users, Bans & Payouts',
                        subtitle: `${managedUsers.length} live accounts · edit profiles, ban, delete, send money`,
                        icon: <Users className="w-4 h-4 text-brand-interactive" />,
                      },
                      {
                        tab: 'archive' as AdminTab,
                        title: 'Pre-Launch Archive Vault',
                        subtitle: `${archiveVault.services.length} svcs · ${archiveVault.accounts.length} accounts · ${archiveVault.bookings.length} bks · 1-tap restore`,
                        icon: <Archive className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
                      },
                    ].map((ctl) => (
                      <button
                        key={ctl.tab}
                        type="button"
                        onClick={() => selectAdminTab(ctl.tab)}
                        className="w-full min-h-[56px] py-3 px-2 -mx-2 rounded-2xl hover:bg-brand-interactive/[0.05] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer group"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="mt-0.5 shrink-0">{ctl.icon}</span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#191521] dark:text-white group-hover:text-brand-interactive transition-colors truncate">
                              {ctl.title}
                            </p>
                            <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                              {ctl.subtitle}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#8C859B] group-hover:text-brand-interactive shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                </section>

                {/* Live Adjustable Dynamic Percentage Fee (Travel + Sanitation + Service Breakdown) */}
                <section
                  aria-label="Dynamic checkout fee settings"
                  className="pb-6 border-b border-[#E5DCF2] dark:border-white/[0.08] space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[#191521] dark:text-white">
                        Dynamic Checkout Fee — {bookingFeeLabel || 'Service & Doorstep Cover'}
                      </h2>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                        Calculated automatically as a percentage of the service price and broken down transparently into Travel &amp; Logistics (46%), Hygiene &amp; Sanitation (22%), and Service &amp; Escrow Protection (32%).
                      </p>
                    </div>
                    <span className="text-sm font-extrabold tabular-nums text-brand-interactive shrink-0">
                      {Number(bookingFeePercent || 0)}% (₦{sampleFeePreview.totalFeeNgn.toLocaleString()} on ₦10k)
                    </span>
                  </div>

                  {/* Live 3-part breakdown preview for a ₦10,000 service */}
                  <div className="grid grid-cols-3 gap-3 py-3 border-y border-[#E5DCF2] dark:border-white/[0.08] text-xs">
                    <div>
                      <p className="text-[#6E677D] dark:text-[#9690A6]">Travel &amp; Logistics</p>
                      <p className="font-bold text-sm tabular-nums text-[#191521] dark:text-white mt-0.5">
                        ₦{sampleFeePreview.travelFeeNgn.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6E677D] dark:text-[#9690A6]">Hygiene &amp; Sanitation</p>
                      <p className="font-bold text-sm tabular-nums text-[#191521] dark:text-white mt-0.5">
                        ₦{sampleFeePreview.sanitationFeeNgn.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6E677D] dark:text-[#9690A6]">Service &amp; Escrow</p>
                      <p className="font-bold text-sm tabular-nums text-[#191521] dark:text-white mt-0.5">
                        ₦{sampleFeePreview.serviceFeeNgn.toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {[0, 15.5, 20.45, 25.73, 30.25].map((preset) => {
                      const active = Math.abs(Number(bookingFeePercent) - preset) < 0.01;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setBookingFeePercent(String(preset))}
                          className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold tabular-nums transition-colors cursor-pointer ${active
                            ? 'bg-brand-interactive text-white'
                            : 'bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 text-[#4F485C] dark:text-[#C4BED2] hover:border-brand-interactive/50'
                            }`}
                        >
                          {preset === 0 ? '0% (Free)' : `${preset}%`}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-3 space-y-1">
                      <label
                        htmlFor="admin-booking-fee-pct"
                        className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
                      >
                        Rate (%)
                      </label>
                      <input
                        id="admin-booking-fee-pct"
                        type="number"
                        min={0}
                        max={60}
                        step={0.01}
                        value={bookingFeePercent}
                        onChange={(e) => setBookingFeePercent(e.target.value)}
                        className="w-full min-h-[44px] px-4 rounded-2xl bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-sm font-bold tabular-nums focus:outline-none focus:border-brand-interactive"
                      />
                    </div>

                    <div className="sm:col-span-3 space-y-1">
                      <label
                        htmlFor="admin-booking-fee-min"
                        className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
                      >
                        Min fee (₦)
                      </label>
                      <input
                        id="admin-booking-fee-min"
                        type="number"
                        min={0}
                        max={50000}
                        step={10}
                        value={bookingFeeMin}
                        onChange={(e) => setBookingFeeMin(e.target.value)}
                        className="w-full min-h-[44px] px-4 rounded-2xl bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-sm font-bold tabular-nums focus:outline-none focus:border-brand-interactive"
                      />
                    </div>

                    <div className="sm:col-span-3 space-y-1">
                      <label
                        htmlFor="admin-booking-fee-max"
                        className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
                      >
                        Max cap (₦)
                      </label>
                      <input
                        id="admin-booking-fee-max"
                        type="number"
                        min={0}
                        max={100000}
                        step={50}
                        value={bookingFeeMax}
                        onChange={(e) => setBookingFeeMax(e.target.value)}
                        className="w-full min-h-[44px] px-4 rounded-2xl bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-sm font-bold tabular-nums focus:outline-none focus:border-brand-interactive"
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-3">
                      <button
                        type="button"
                        disabled={savingBookingFee}
                        onClick={() => void handleSaveBookingFee()}
                        className="w-full min-h-[44px] px-5 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-50 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer active:scale-95"
                      >
                        {savingBookingFee ? 'Saving...' : 'Save Fee'}
                      </button>
                    </div>
                  </div>
                </section>

                {/* Booking Code & Reference Lookup (EB-XXXXXXXX) */}
                <section className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <h2 className="text-base font-bold">Booking Lookup (EB-XXXXXXXX)</h2>
                      <button
                        type="button"
                        onClick={() => selectAdminTab('bookings')}
                        className="text-xs font-bold text-brand-interactive dark:text-brand-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Manage All</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="relative w-full sm:w-72">
                      <Search className="w-3.5 h-3.5 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={bookingQuery}
                        onChange={(e) => setBookingQuery(e.target.value)}
                        placeholder="Search EB-code, name, or ref..."
                        className="w-full min-h-[40px] pl-9 pr-8 py-1.5 rounded-full bg-white dark:bg-white/[0.05] border border-[#E5DCF2] dark:border-white/10 text-xs font-medium outline-none focus:border-brand-interactive"
                      />
                      {bookingQuery && (
                        <button
                          type="button"
                          onClick={() => setBookingQuery('')}
                          aria-label="Clear search"
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C859B] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                    {matchingBookings.length > 0 ? (
                      matchingBookings.map((b) => {
                        const isExpanded = expandedBookingId === b.id;
                        const events = lifecycleByBooking[b.id] || [];
                        return (
                          <div key={b.id} className="py-3.5 space-y-2.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleBookingTimeline(b.id)}
                              className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left text-xs sm:text-sm cursor-pointer group"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold tabular-nums text-brand-interactive">
                                    {b.shortCode}
                                  </span>
                                  <span className="font-bold text-[#191521] dark:text-white truncate">
                                    {b.serviceName}
                                  </span>
                                  <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE]">
                                    · {b.status} · {b.paymentStatus}
                                  </span>
                                  {b.unsafeFlaggedAt && (
                                    <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                      · Safety flagged
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                                  {b.customerName} with {b.agentName} · {formatHumanDateTime(b.date, b.time)}
                                  {b.addressType ? ` · ${formatVenueTypeLabel(b.addressType)}` : ''}
                                  {b.bookingCity ? ` (${b.bookingCity})` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                <div className="text-right">
                                  <div className="font-bold tabular-nums">
                                    ₦{b.amountNgn.toLocaleString()}
                                  </div>
                                  {typeof b.platformFeeNgn === 'number' && b.platformFeeNgn > 0 && (
                                    <div className="text-[11px] font-semibold text-brand-interactive tabular-nums">
                                      Fee: ₦{b.platformFeeNgn.toLocaleString()}
                                    </div>
                                  )}
                                </div>
                                <ChevronDown
                                  className={`w-4 h-4 text-[#8C859B] transition-transform ${isExpanded ? 'rotate-180 text-brand-interactive' : ''
                                    }`}
                                />
                              </div>
                            </button>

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
                                          Service: <strong className="text-[#191521] dark:text-white">₦{b.servicePriceNgn.toLocaleString()}</strong>
                                        </span>
                                      )}
                                      {typeof b.platformFeeNgn === 'number' && (
                                        <span>
                                          Commission recorded: <strong className="text-brand-interactive">₦{b.platformFeeNgn.toLocaleString()}</strong>
                                        </span>
                                      )}
                                      {b.paymentReference && (
                                        <span className="font-mono text-[11px]">Ref: {b.paymentReference}</span>
                                      )}
                                    </div>

                                    {loadingTimelineId === b.id ? (
                                      <div className="inline-flex items-center gap-2 text-[#6E677D]">
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        <span>Loading visit timestamps...</span>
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
                      <div className="py-8 text-xs text-[#6E677D] text-center">
                        No bookings matched that search.
                      </div>
                    )}
                  </div>
                </section>

                {/* Real-Time Company Activity Feed */}
                <section className="space-y-3">
                  <h2 className="text-base font-bold">Live Company Activity</h2>
                  <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                    {(snapshot?.activity || []).map((item) => (
                      <div
                        key={item.id}
                        className="py-3 flex items-start justify-between gap-3 text-xs sm:text-sm"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-full bg-brand-interactive/10 text-brand-interactive flex items-center justify-center shrink-0 mt-0.5">
                            {item.kind === 'payment' ? (
                              <CreditCard className="w-3.5 h-3.5" />
                            ) : item.kind === 'booking' ? (
                              <Calendar className="w-3.5 h-3.5" />
                            ) : item.kind === 'review' ? (
                              <Star className="w-3.5 h-3.5" />
                            ) : item.kind === 'service' ? (
                              <Briefcase className="w-3.5 h-3.5" />
                            ) : item.kind === 'support' ? (
                              <Headphones className="w-3.5 h-3.5" />
                            ) : (
                              <User className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#191521] dark:text-white truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                              {item.detail}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {typeof item.amountNgn === 'number' && item.amountNgn > 0 && (
                            <div className="text-xs font-bold tabular-nums">
                              ₦{item.amountNgn.toLocaleString()}
                            </div>
                          )}
                          <span className="text-[11px] text-[#8C859B]">
                            {formatChatListTimestamp(item.timestamp)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* TAB 1V: DETAILED VISITOR ANALYTICS (VERCEL EDGE GEO + LIVE SESSIONS) */}
            {activeTab === 'visitors' && (
              <AdminVisitorAnalyticsPanel
                report={visitorReport}
                loading={loadingVisitors}
                range={visitorRange}
                includeAdmin={includeAdminVisits}
                onChangeRange={setVisitorRange}
                onToggleIncludeAdmin={setIncludeAdminVisits}
              />
            )}

            {/* TAB 1A: ACTIONABLE BOOKINGS & ESCROW MANAGEMENT */}
            {activeTab === 'bookings' && (
              <AdminBookingsPanel
                bookings={snapshot?.bookings || []}
                expandedBookingId={expandedBookingId}
                lifecycleByBooking={lifecycleByBooking}
                loadingTimelineId={loadingTimelineId}
                onToggleBookingTimeline={(id) => void handleToggleBookingTimeline(id)}
                onOpenChat={(target) => setSelectedAuditTarget(target)}
                onOpenSendMoneyForUser={handleOpenSendMoneyById}
                onRefresh={() => void loadAdminData(true)}
              />
            )}

            {/* TAB 1C: SERVICES & REVIEWS MODERATION */}
            {activeTab === 'catalog' && (
              <AdminServicesReviewsPanel
                services={adminServices}
                reviews={adminReviews}
                onRefresh={() => void loadAdminData(true)}
              />
            )}

            {/* TAB 1D: REVERSIBLE PRE-LAUNCH ARCHIVE VAULT */}
            {activeTab === 'archive' && (
              <AdminArchiveVaultPanel
                vault={archiveVault}
                liveCounts={{
                  services: adminServices.length,
                  accounts: managedUsers.length,
                  activeBookings: stats?.activeBookings || 0,
                  totalBookings: stats?.totalBookings || 0,
                }}
                onRefresh={() => void loadAdminData(true)}
              />
            )}

            {/* TAB 1B: OPERATIONS ALERTS (Refund Unlocks, Refund Transfers, Paid Declines) */}
            {activeTab === 'alerts' && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5DCF2] dark:border-white/[0.08]">
                  <div>
                    <h2 className="text-lg font-bold text-[#191521] dark:text-white">
                      Refunds &amp; Operations Alerts
                    </h2>
                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                      Every declined paid booking, safety alert, and twice-daily summary logs here and emails{' '}
                      <span className="font-semibold text-[#191521] dark:text-white">
                        ebeautyuniversal@gmail.com
                      </span>{' '}
                      and{' '}
                      <span className="font-semibold text-[#191521] dark:text-white">
                        confidenceorok30@gmail.com
                      </span>{' '}
                      automatically.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={sendingDigest}
                      onClick={() => void handleSendSummaryEmailNow()}
                      className="min-h-[40px] px-4 rounded-full bg-brand-interactive text-white hover:bg-[#5B2A90] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {sendingDigest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                      <span>{sendingDigest ? 'Sending...' : 'Send Summary Email'}</span>
                    </button>
                    {unreadAlerts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllAlertsRead()}
                        className="min-h-[40px] px-4 rounded-full bg-brand-interactive/12 hover:bg-brand-interactive text-brand-interactive hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark Reviewed ({unreadAlerts.length})</span>
                      </button>
                    )}
                  </div>
                </div>

                {alerts.length > 0 ? (
                  <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-b border-[#E5DCF2] dark:border-white/[0.08]">
                    {alerts.map((alert) => {
                      const accentBar =
                        alert.severity === 'urgent'
                          ? 'border-rose-500'
                          : alert.severity === 'info'
                            ? 'border-emerald-500'
                            : 'border-amber-400';
                      return (
                        <div
                          key={alert.id}
                          className={`py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${alert.isRead ? 'opacity-70' : ''
                            }`}
                        >
                          <div className={`border-l-2 ${accentBar} pl-3.5 space-y-1 min-w-0`}>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-[#191521] dark:text-white">
                                {alert.title}
                              </span>
                              {!alert.isRead && (
                                <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                                  · New
                                </span>
                              )}
                            </div>
                            <p className="text-xs sm:text-[13px] text-[#4E475B] dark:text-[#B5AFC4] leading-relaxed">
                              {alert.message}
                            </p>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#7A7288] dark:text-[#8E89A0] pt-0.5">
                              <span>{formatChatListTimestamp(alert.createdAt)}</span>
                              {typeof alert.amountNgn === 'number' && alert.amountNgn > 0 && (
                                <span className="font-bold tabular-nums text-[#191521] dark:text-white">
                                  ₦{Math.round(alert.amountNgn).toLocaleString()}
                                </span>
                              )}
                              {typeof alert.metadata?.shortCode === 'string' && (
                                <span className="font-mono">{alert.metadata.shortCode}</span>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0 flex items-center gap-2 sm:pl-4">
                            {!alert.isRead ? (
                              <button
                                type="button"
                                onClick={() => void handleMarkAlertRead(alert.id)}
                                className="min-h-[38px] px-4 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive hover:text-white text-xs font-bold text-[#191521] dark:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Mark Reviewed</span>
                              </button>
                            ) : (
                              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                                <CheckCircle className="w-3.5 h-3.5" />
                                <span>Reviewed</span>
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-14 text-center space-y-2 border-b border-[#E5DCF2] dark:border-white/[0.08]">
                    <Bell className="w-8 h-8 text-amber-500/80 mx-auto" />
                    <h3 className="text-base font-bold text-[#191521] dark:text-white">
                      No refund or escrow alerts yet
                    </h3>
                    <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] max-w-sm mx-auto">
                      Whenever a paid booking is declined or a customer claims a refund, the live alert appears here and gets sent to ebeautyuniversal@gmail.com.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: SUPPORT DESK INBOX */}
            {activeTab === 'support' && (
              <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                {supportThreads.length > 0 ? (
                  supportThreads.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSelectedSupportThread(st)}
                      className="w-full py-4 flex items-center justify-between gap-3 text-left hover:bg-brand-interactive/[0.04] px-2 -mx-2 rounded-2xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-full aspect-square bg-brand-interactive/12 text-brand-interactive font-bold text-sm flex items-center justify-center shrink-0">
                          {st.userName.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm truncate">{st.userName}</span>
                            <span className="text-[11px] font-semibold text-brand-interactive">
                              · {st.userRole === 'AGENT' ? 'Beauty Agent' : 'Customer'}
                            </span>
                            {st.unreadForAdmin > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                                Needs reply
                              </span>
                            )}
                            {st.status === 'resolved' && (
                              <span className="text-[11px] text-emerald-600 font-semibold">
                                · Resolved
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                            {st.lastMessagePreview}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-xs text-[#8C859B]">
                        <span>{formatChatListTimestamp(st.lastMessageAt)}</span>
                        <ChevronRight className="w-4 h-4" />
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="py-12 text-center text-sm text-[#5E586B]">
                    No support conversations yet.
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: AGENT VERIFICATION (Private KYC ID + Live Selfie + 18+ DOB + Guarantor) */}
            {activeTab === 'verification' && (
              <div className="space-y-5">
                <div className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-black/[0.08] dark:border-white/[0.09]">
                  {(
                    [
                      { id: 'pending', label: 'Pending Review', count: pendingAgents.length },
                      {
                        id: 'verified',
                        label: 'Verified',
                        count: agents.filter((a) => a.verificationStatus === VerificationStatus.VERIFIED).length,
                      },
                      {
                        id: 'rejected',
                        label: 'Declined',
                        count: agents.filter((a) => a.verificationStatus === VerificationStatus.REJECTED).length,
                      },
                      { id: 'all', label: 'All Beauty Agents', count: agents.length },
                    ] as const
                  ).map((f) => {
                    const active = verificationFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setVerificationFilter(f.id)}
                        className={`relative pb-2.5 text-xs sm:text-[13px] whitespace-nowrap inline-flex items-baseline gap-1.5 transition-colors cursor-pointer ${active
                            ? 'font-bold text-[#191521] dark:text-white'
                            : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
                          }`}
                      >
                        <span>{f.label}</span>
                        <span className="text-[11px] font-semibold tabular-nums opacity-70">
                          {f.count}
                        </span>
                        {active && (
                          <motion.span
                            layoutId="admin-verify-filter-underline"
                            transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 32 }}
                            className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-b border-[#E5DCF2] dark:border-white/[0.08]">
                  {verificationAgentsList.length > 0 ? (
                    verificationAgentsList.map((agent) => {
                      const kyc = verificationsByAgent[agent.id];
                      const safetyProfile = snapshot?.profileSafetyById?.[agent.id];
                      const isExpanded = expandedKycAgentId === agent.id;
                      const media = signedKycUrls[agent.id];
                      return (
                        <div key={agent.id} className="py-5 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-12 h-12 rounded-full aspect-square bg-brand-interactive/12 text-brand-interactive flex items-center justify-center font-bold shrink-0 overflow-hidden">
                                {agent.image ? (
                                  <img
                                    src={agent.image}
                                    alt={agent.name}
                                    className="w-full h-full rounded-full aspect-square object-cover"
                                  />
                                ) : (
                                  <User className="w-5 h-5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-bold text-base truncate">{agent.name}</h3>
                                  {kyc ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                      <FileCheck2 className="w-3.5 h-3.5" />
                                      <span>ID &amp; Guarantor submitted</span>
                                    </span>
                                  ) : (
                                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                      Awaiting ID upload
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-brand-interactive font-semibold truncate">
                                  {agent.specialty} · {agent.location}
                                  {safetyProfile?.dateOfBirth ? ` · DOB ${safetyProfile.dateOfBirth}` : ''}
                                </p>
                                {agent.bio && (
                                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] line-clamp-2 mt-1">
                                    {agent.bio}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={processingId === agent.id}
                                onClick={() => void handleVerify(agent.id)}
                                className="min-h-[40px] px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                              >
                                <CheckCircle className="w-4 h-4" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={processingId === agent.id}
                                onClick={() => openDeclineModal(agent)}
                                className="min-h-[40px] px-4 py-2 rounded-full bg-rose-500/10 hover:bg-rose-600 hover:text-white text-rose-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                              >
                                <XCircle className="w-4 h-4" />
                                <span>Decline</span>
                              </button>
                            </div>
                          </div>

                          <div className="sm:pl-16">
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                              <button
                                type="button"
                                onClick={() => void handleToggleKycInspect(agent.id)}
                                className="text-xs font-bold text-brand-interactive hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>
                                  {isExpanded ? 'Hide Private ID & Guarantor' : 'Inspect Private ID, Selfie & Guarantor'}
                                </span>
                                <ChevronDown
                                  className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                                />
                              </button>

                              <button
                                type="button"
                                onClick={() => openDirectEmailModal(agent)}
                                className="text-xs font-bold text-[#5E586B] dark:text-[#B0A9BE] hover:text-brand-interactive inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                <span>Email Beauty Agent</span>
                              </button>
                            </div>

                            <AnimatePresence initial={false}>
                              {isExpanded && (
                                <motion.div
                                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  className="overflow-hidden"
                                >
                                  <div className="mt-3 pt-3 border-t border-[#E5DCF2] dark:border-white/[0.08] space-y-4 text-xs">
                                    {/* Contacts & Guarantor row */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                      <div className="space-y-1">
                                        <p className="font-bold text-[#191521] dark:text-white">
                                          Emergency Contact
                                        </p>
                                        {safetyProfile?.emergencyContactPhone ? (
                                          <p className="text-[#5E586B] dark:text-[#A09BAE]">
                                            {safetyProfile.emergencyContactName || 'Contact'} (
                                            {safetyProfile.emergencyContactRelationship || 'Emergency'}) ·{' '}
                                            <a
                                              href={`tel:${safetyProfile.emergencyContactPhone}`}
                                              className="font-bold text-brand-interactive hover:underline inline-flex items-center gap-1"
                                            >
                                              <Phone className="w-3 h-3" />
                                              <span>{safetyProfile.emergencyContactPhone}</span>
                                            </a>
                                          </p>
                                        ) : (
                                          <p className="text-amber-700 dark:text-amber-300">Not added yet</p>
                                        )}
                                      </div>

                                      <div className="space-y-1">
                                        <p className="font-bold text-[#191521] dark:text-white">
                                          Guarantor
                                        </p>
                                        {kyc?.guarantorName ? (
                                          <div className="text-[#5E586B] dark:text-[#A09BAE] space-y-0.5">
                                            <p>
                                              {kyc.guarantorName} ({kyc.guarantorRelationship}) ·{' '}
                                              <a
                                                href={`tel:${kyc.guarantorPhone}`}
                                                className="font-bold text-brand-interactive hover:underline inline-flex items-center gap-1"
                                              >
                                                <Phone className="w-3 h-3" />
                                                <span>{kyc.guarantorPhone}</span>
                                              </a>
                                            </p>
                                            <p>{kyc.guarantorAddress}</p>
                                          </div>
                                        ) : (
                                          <p className="text-amber-700 dark:text-amber-300">Not submitted yet</p>
                                        )}
                                      </div>
                                    </div>

                                    {/* Private Signed ID & Selfie Previews */}
                                    {kyc ? (
                                      media?.loading ? (
                                        <div className="inline-flex items-center gap-2 text-[#5E586B] dark:text-[#A09BAE]">
                                          <Loader2 className="w-4 h-4 animate-spin" />
                                          <span>Loading private ID &amp; selfie preview...</span>
                                        </div>
                                      ) : (
                                        <div className="space-y-3">
                                          {kyc.adminNotes && (
                                            <div className="border-l-2 border-amber-500 pl-3 py-0.5 text-xs">
                                              <p className="font-bold text-amber-700 dark:text-amber-300">
                                                Previous review note
                                              </p>
                                              <p className="text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                                                {kyc.adminNotes}
                                              </p>
                                            </div>
                                          )}
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                              <p className="font-semibold text-[#5E586B] dark:text-[#A09BAE]">
                                                Government ID ({kyc.idType.replace(/_/g, ' ')})
                                              </p>
                                              {media?.idUrl ? (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setLightboxMedia({
                                                      title: `${agent.name} — Government ID (${kyc.idType.replace(/_/g, ' ')})`,
                                                      url: media.idUrl as string,
                                                    })
                                                  }
                                                  className="group relative block w-full overflow-hidden rounded-2xl border border-[#E5DCF2] dark:border-white/10 bg-black/5 cursor-pointer text-left"
                                                >
                                                  <img
                                                    src={media.idUrl}
                                                    alt={`${agent.name} Government ID`}
                                                    className="w-full aspect-[4/3] object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                                                  />
                                                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                                                  <span className="absolute bottom-2.5 right-3 text-white text-[11.5px] font-semibold inline-flex items-center gap-1 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                                                    <ZoomIn className="w-3.5 h-3.5" />
                                                    <span>Inspect Full Size</span>
                                                  </span>
                                                </button>
                                              ) : (
                                                <div className="w-full aspect-[4/3] rounded-2xl bg-black/5 dark:bg-white/5 flex items-center justify-center text-[#8C859B]">
                                                  ID file unavailable
                                                </div>
                                              )}
                                            </div>
                                            <div className="space-y-1.5">
                                              <p className="font-semibold text-[#5E586B] dark:text-[#A09BAE]">
                                                Live Verification Selfie
                                              </p>
                                              {media?.selfieUrl ? (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setLightboxMedia({
                                                      title: `${agent.name} — Live Verification Selfie`,
                                                      url: media.selfieUrl as string,
                                                    })
                                                  }
                                                  className="group relative block w-full overflow-hidden rounded-2xl border border-[#E5DCF2] dark:border-white/10 bg-black/5 cursor-pointer text-left"
                                                >
                                                  <img
                                                    src={media.selfieUrl}
                                                    alt={`${agent.name} Live Selfie`}
                                                    className="w-full aspect-[4/3] object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                                                  />
                                                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                                                  <span className="absolute bottom-2.5 right-3 text-white text-[11.5px] font-semibold inline-flex items-center gap-1 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                                                    <ZoomIn className="w-3.5 h-3.5" />
                                                    <span>Inspect Full Size</span>
                                                  </span>
                                                </button>
                                              ) : (
                                                <div className="w-full aspect-[4/3] rounded-2xl bg-black/5 dark:bg-white/5 flex items-center justify-center text-[#8C859B]">
                                                  Selfie file unavailable
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      )
                                    ) : (
                                      <p className="text-[#6E677D] dark:text-[#9690A6]">
                                        This beauty agent has not uploaded their Government ID and live selfie yet. Ask them to complete Safety Verification from their dashboard before approving.
                                      </p>
                                    )}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-12 text-center text-sm text-[#5E586B]">
                      {verificationFilter === 'pending'
                        ? 'All beauty agent applications have been reviewed.'
                        : 'No beauty agents in this verification group yet.'}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: ALL USERS (BEAUTY AGENTS & CUSTOMERS — BAN / UNBAN / SEND MONEY / EMAIL) */}
            {activeTab === 'users' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-black/[0.08] dark:border-white/[0.09] sm:border-b-0">
                    {(
                      [
                        { id: 'all', label: 'All', count: managedUsers.length },
                        { id: 'agent', label: 'Beauty Agents', count: managedUsers.filter((u) => u.userType === 'agent').length },
                        { id: 'customer', label: 'Customers', count: managedUsers.filter((u) => u.userType === 'customer').length },
                        { id: 'banned', label: 'Banned', count: managedUsers.filter((u) => u.isBanned).length },
                      ] as const
                    ).map((f) => {
                      const active = userFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setUserFilter(f.id)}
                          className={`relative pb-2.5 text-xs sm:text-[13px] whitespace-nowrap inline-flex items-baseline gap-1.5 transition-colors cursor-pointer ${active
                            ? 'font-bold text-[#191521] dark:text-white'
                            : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
                            }`}
                        >
                          <span>{f.label}</span>
                          <span className="text-[11px] font-semibold tabular-nums opacity-70">
                            {f.count}
                          </span>
                          {active && (
                            <motion.span
                              layoutId="admin-users-filter-underline"
                              transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 32 }}
                              className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-64">
                      <Search className="w-4 h-4 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={userQuery}
                        onChange={(e) => setUserQuery(e.target.value)}
                        placeholder="Search name, email, phone..."
                        className="w-full min-h-[42px] pl-9 pr-3 rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-base sm:text-sm focus:outline-none focus:border-brand-interactive"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleExportUsersCsv}
                      className="shrink-0 min-h-[42px] px-4 rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 hover:border-brand-interactive/50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                    >
                      <Download className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                      <span className="hidden sm:inline">Export CSV</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                  {filteredManagedUsers.length > 0 ? (
                    filteredManagedUsers.map((member) => (
                      <div
                        key={member.id}
                        className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full aspect-square bg-brand-interactive/12 text-brand-interactive flex items-center justify-center shrink-0 overflow-hidden mt-0.5">
                            {member.avatar ? (
                              <img
                                src={member.avatar}
                                alt={member.name}
                                className="w-full h-full rounded-full aspect-square object-cover"
                              />
                            ) : (
                              <User className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="font-bold truncate">{member.name}</p>
                              <span className="text-[11px] font-semibold text-brand-interactive dark:text-brand-accent">
                                {member.userType === 'agent' ? 'Beauty Agent' : 'Customer'}
                              </span>
                              {member.userType === 'agent' && (
                                <span
                                  className={`text-[11px] font-semibold capitalize ${member.verificationStatus === 'verified'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : member.verificationStatus === 'rejected'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                    }`}
                                >
                                  · {member.verificationStatus}
                                </span>
                              )}
                              {member.isBanned && (
                                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                  · Banned
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate">
                              {[member.email, member.phone, member.location || member.specialty]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                            <p className="text-[11px] text-[#8C859B] mt-0.5">
                              Joined {formatAdminPostTime(member.createdAt)}
                            </p>
                            {member.isBanned && member.bannedReason && (
                              <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1 border-l-2 border-rose-500 pl-2">
                                {member.bannedReason}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Max 2 buttons on primary row + quiet Email link */}
                        <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openTransferModal(member)}
                              className="min-h-[36px] px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>Send Money</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openBanModal(member)}
                              className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${member.isBanned
                                ? 'bg-brand-interactive/12 hover:bg-brand-interactive hover:text-white text-brand-interactive'
                                : 'bg-rose-500/12 hover:bg-rose-600 hover:text-white text-rose-600'
                                }`}
                            >
                              {member.isBanned ? (
                                <>
                                  <ShieldOff className="w-3.5 h-3.5" />
                                  <span>Restore</span>
                                </>
                              ) : (
                                <>
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Ban</span>
                                </>
                              )}
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                            <button
                              type="button"
                              onClick={() => openEditUserModal(member)}
                              className="text-[11px] font-bold text-brand-interactive dark:text-brand-accent hover:underline inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit Profile</span>
                            </button>
                            {member.userType === 'agent' && (
                              <Link
                                to={`/${member.slug || member.id}`}
                                className="text-[11px] font-bold text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive inline-flex items-center gap-1 transition-colors"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Public Page</span>
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                openDirectEmailModal({
                                  id: member.id,
                                  name: member.name,
                                  specialty: member.specialty,
                                  location: member.location,
                                  image: member.avatar,
                                  banner: '',
                                  rating: 0,
                                  reviews: 0,
                                  bio: '',
                                  experience: 0,
                                  verificationStatus: VerificationStatus.PENDING,
                                  services: [],
                                  gallery: [],
                                })
                              }
                              className="text-[11px] font-bold text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Mail className="w-3 h-3" />
                              <span>Email</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-12 text-center text-sm text-[#5E586B]">
                      No accounts match that filter.
                    </div>
                  )}
                </div>

                {/* Recent Admin Manual Transfers Audit Trail */}
                {manualTransfers.length > 0 && (
                  <section className="space-y-3 pt-2">
                    <h3 className="text-sm font-bold text-[#191521] dark:text-white">
                      Recent Admin Transfers
                    </h3>
                    <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                      {manualTransfers.slice(0, 10).map((t) => (
                        <div key={t.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-[#191521] dark:text-white">
                              ₦{t.amountNgn.toLocaleString()} to {t.recipientName}{' '}
                              <span className="font-semibold text-brand-interactive capitalize">
                                ({t.transferType})
                              </span>
                            </p>
                            <p className="text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                              {t.bankName} ({t.accountNumberMasked}) · {t.reason}
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                            {t.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* TAB 5: CHAT AUDIT */}
            {activeTab === 'audit' && (
              <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                {auditThreads.length > 0 ? (
                  auditThreads.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setSelectedAuditTarget({
                          threadId: t.id,
                          customerId: t.customerId,
                          customerName: t.customerName,
                          customerAvatar: t.customerAvatar,
                          agentId: t.agentId,
                          agentName: t.agentName,
                          agentAvatar: t.agentAvatar,
                          serviceId: t.lastServiceId,
                          serviceName: t.lastServiceName,
                        })
                      }
                      className="w-full py-4 flex items-center justify-between gap-3 text-left hover:bg-brand-interactive/[0.04] px-2 -mx-2 rounded-2xl cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">
                          {t.customerName} &amp; {t.agentName}
                        </p>
                        <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                          {t.lastServiceName ? `${t.lastServiceName} · ` : ''}
                          {t.lastMessagePreview}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#8C859B] shrink-0" />
                    </button>
                  ))
                ) : (
                  <div className="py-12 text-center text-sm text-[#5E586B]">
                    No conversations recorded yet.
                  </div>
                )}
              </div>
            )}
            {/* TAB 6: EMAIL BROADCAST */}
            {activeTab === 'broadcast' && (
              <div className="max-w-2xl space-y-6">
                <div>
                  <p className="text-sm font-semibold text-[#191521] dark:text-white mb-2.5">
                    Audience
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      {
                        id: 'all' as BroadcastAudience,
                        label: `All Users (${broadcastRecipients.length})`,
                      },
                      {
                        id: 'customer' as BroadcastAudience,
                        label: `Customers Only (${broadcastRecipients.filter((r) => r.userType === 'customer').length})`,
                      },
                      {
                        id: 'agent' as BroadcastAudience,
                        label: `Beauty Agents Only (${broadcastRecipients.filter((r) => r.userType === 'agent').length})`,
                      },
                    ].map((opt) => {
                      const active = broadcastAudience === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setBroadcastAudience(opt.id)}
                          className={`min-h-[42px] px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer active:scale-95 ${active
                            ? 'bg-brand-interactive text-white shadow-sm'
                            : 'bg-white dark:bg-white/[0.06] text-[#5E586B] dark:text-[#C5BFD6] border border-[#E5DCF2] dark:border-white/10'
                            }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#5E586B] dark:text-[#A09BAE] mb-1.5">
                      Email Subject *
                    </label>
                    <input
                      type="text"
                      value={broadcastSubject}
                      onChange={(e) => setBroadcastSubject(e.target.value)}
                      placeholder="e.g. Weekend glow slots are open near you"
                      className="w-full px-4 py-3 rounded-2xl bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-brand-interactive/40"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#5E586B] dark:text-[#A09BAE] mb-1.5">
                      Headline *
                    </label>
                    <input
                      type="text"
                      value={broadcastHeading}
                      onChange={(e) => setBroadcastHeading(e.target.value)}
                      placeholder="e.g. Book your next beauty session at home"
                      className="w-full px-4 py-3 rounded-2xl bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-brand-interactive/40"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#5E586B] dark:text-[#A09BAE] mb-1.5">
                      Message *
                    </label>
                    <textarea
                      rows={5}
                      value={broadcastMessage}
                      onChange={(e) => setBroadcastMessage(e.target.value)}
                      placeholder="Write a warm, clear note to your selected audience..."
                      className="w-full px-4 py-3 rounded-2xl bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-brand-interactive/40"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#5E586B] dark:text-[#A09BAE] mb-1.5">
                        Button Label
                      </label>
                      <input
                        type="text"
                        value={broadcastCtaLabel}
                        onChange={(e) => setBroadcastCtaLabel(e.target.value)}
                        placeholder="Explore Services"
                        className="w-full px-4 py-3 rounded-2xl bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-brand-interactive/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#5E586B] dark:text-[#A09BAE] mb-1.5">
                        Button Destination
                      </label>
                      <select
                        value={broadcastCtaPath}
                        onChange={(e) => setBroadcastCtaPath(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-white dark:bg-[#141414] border border-[#E5DCF2] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-brand-interactive/40"
                      >
                        <option value="/services?all=true">Services Catalog (/services?all=true)</option>
                        <option value="/agents">Verified Beauty Agents (/agents)</option>
                        <option value="/dashboard">Customer Dashboard (/dashboard)</option>
                        <option value="/agent/dashboard">Beauty Agent Studio (/agent/dashboard)</option>
                        <option value="/">Home Page (/)</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between gap-4">
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE]">
                    Ready to send to <span className="font-bold text-[#191521] dark:text-white">{targetRecipients.length}</span> recipient{targetRecipients.length === 1 ? '' : 's'}.
                  </p>
                  <button
                    type="button"
                    disabled={
                      sendingBroadcast ||
                      !broadcastSubject.trim() ||
                      !broadcastHeading.trim() ||
                      !broadcastMessage.trim() ||
                      targetRecipients.length === 0
                    }
                    onClick={() => setIsBroadcastConfirmOpen(true)}
                    className="min-h-[44px] px-6 py-2.5 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {broadcastProgress
                        ? `Sending ${broadcastProgress.sent}/${broadcastProgress.total}...`
                        : 'Send Broadcast'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </main>
        </div>

        {/* Read-Only Chat Audit Drawer */}
        <BookingChatDrawer
          target={selectedAuditTarget}
          isOpen={Boolean(selectedAuditTarget)}
          onClose={() => setSelectedAuditTarget(null)}
          currentUserId={user?.id || currentUser?.id || ''}
          currentUserName={currentUser?.name || 'Admin'}
          currentUserRole="ADMIN"
          readOnly
        />

        {/* Support Inbox Reply Drawer */}
        <SupportDeskDrawer
          isOpen={Boolean(selectedSupportThread)}
          onClose={() => setSelectedSupportThread(null)}
          userId={user?.id || currentUser?.id}
          userName="Everything Beauty Support"
          userRole="ADMIN"
          adminTargetThread={selectedSupportThread}
          onAdminThreadUpdated={() => void loadAdminData(false)}
        />

        {/* Custom Decline Beauty Agent Modal with Reason Picker + Email Notification */}
        <OriginMorphModal
          isOpen={Boolean(agentPendingReject)}
          onClose={() => {
            if (!processingId) {
              setAgentPendingReject(null);
            }
          }}
          placement="bottom-sheet"
          estimatedWidth={520}
          estimatedHeight={500}
          targetRadius={28}
          zIndexClass="z-[120]"
          disableBackdropClose={Boolean(processingId)}
          ariaLabelledBy="decline-agent-heading"
          surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
        >
          {agentPendingReject && (
            <div
              data-lenis-prevent
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3
                    id="decline-agent-heading"
                    className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
                  >
                    Are you sure you want to decline {agentPendingReject.name}?
                  </h3>
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1">
                    Pick a reason or write your own. We save this note to their dashboard and email it directly to them so they know what to fix.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(processingId)}
                  onClick={() => setAgentPendingReject(null)}
                  aria-label="Close decline dialog"
                  className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#5E586B] dark:text-[#A09BAE] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  Quick reasons
                </span>
                <div className="space-y-2">
                  {DECLINE_REASON_PRESETS.map((preset) => {
                    const selected = rejectReason.trim() === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setRejectReason(preset)}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs leading-relaxed transition-all cursor-pointer border ${selected
                          ? 'border-rose-500 bg-rose-500/10 text-[#191521] dark:text-white font-semibold'
                          : 'border-transparent bg-[#F4F2F8] dark:bg-[#201F2B] text-[#4C4757] dark:text-[#C4BFD0] hover:border-black/10 dark:hover:border-white/15'
                          }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-decline-reason-input"
                  className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
                >
                  Message emailed to {agentPendingReject.name}
                  <span className="text-rose-500 ml-0.5">*</span>
                </label>
                <textarea
                  id="admin-decline-reason-input"
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Explain clearly what needs to be updated..."
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                />
              </div>

              {/* Go Back left, colored Yes right */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={Boolean(processingId)}
                  onClick={() => setAgentPendingReject(null)}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-[#191521] dark:text-white text-sm font-bold active:scale-95 transition-all cursor-pointer"
                >
                  Go Back
                </button>
                <button
                  type="button"
                  disabled={Boolean(processingId)}
                  onClick={() => void handleConfirmReject()}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
                >
                  {processingId ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Declining...</span>
                    </>
                  ) : (
                    <span>Yes, Decline &amp; Email</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </OriginMorphModal>

        {/* Direct Email Beauty Agent Modal */}
        <OriginMorphModal
          isOpen={Boolean(agentToEmail)}
          onClose={() => {
            if (!sendingDirectEmail) {
              setAgentToEmail(null);
            }
          }}
          placement="bottom-sheet"
          estimatedWidth={520}
          estimatedHeight={480}
          targetRadius={28}
          zIndexClass="z-[120]"
          disableBackdropClose={sendingDirectEmail}
          ariaLabelledBy="email-agent-heading"
          surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
        >
          {agentToEmail && (
            <form
              onSubmit={(e) => void handleSendDirectEmail(e)}
              data-lenis-prevent
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4"
              noValidate
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3
                    id="email-agent-heading"
                    className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
                  >
                    Email {agentToEmail.name}
                  </h3>
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                    Send a direct note about their verification or profile. Replies go straight to ebeautyuniversal@gmail.com.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={sendingDirectEmail}
                  onClick={() => setAgentToEmail(null)}
                  aria-label="Close email dialog"
                  className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#5E586B] dark:text-[#A09BAE] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  Quick templates
                </span>
                <div className="flex flex-wrap gap-2">
                  {DIRECT_EMAIL_PRESETS.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => {
                        setDirectEmailSubject(tpl.subject);
                        setDirectEmailMessage(tpl.message);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#F4F2F8] dark:bg-[#201F2B] hover:bg-brand-interactive/12 text-xs font-semibold text-[#191521] dark:text-white transition-colors cursor-pointer"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-direct-email-subject"
                  className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
                >
                  Subject<span className="text-rose-500 ml-0.5">*</span>
                </label>
                <input
                  id="admin-direct-email-subject"
                  type="text"
                  required
                  value={directEmailSubject}
                  onChange={(e) => setDirectEmailSubject(e.target.value)}
                  placeholder="Subject line"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-direct-email-message"
                  className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
                >
                  Message<span className="text-rose-500 ml-0.5">*</span>
                </label>
                <textarea
                  id="admin-direct-email-message"
                  rows={4}
                  required
                  value={directEmailMessage}
                  onChange={(e) => setDirectEmailMessage(e.target.value)}
                  placeholder="Write your note clearly so they know the exact next step..."
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive resize-none"
                />
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={sendingDirectEmail}
                  onClick={() => setAgentToEmail(null)}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-[#191521] dark:text-white text-sm font-bold active:scale-95 transition-all cursor-pointer"
                >
                  Go Back
                </button>
                <button
                  type="submit"
                  disabled={sendingDirectEmail}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-full bg-brand-interactive hover:bg-[#5B2A90] text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
                >
                  {sendingDirectEmail ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Send Email</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </OriginMorphModal>

        {/* Full-Resolution Private ID / Selfie Inspection Lightbox */}
        <OriginMorphModal
          isOpen={Boolean(lightboxMedia)}
          onClose={() => setLightboxMedia(null)}
          placement="center"
          estimatedWidth={720}
          estimatedHeight={560}
          targetRadius={24}
          zIndexClass="z-[135]"
          ariaLabel={lightboxMedia?.title || 'Inspect verification photo'}
          surfaceClassName="w-full max-w-2xl bg-[#111015] text-white rounded-3xl border border-white/10 shadow-2xl overflow-hidden"
        >
          {lightboxMedia && (
            <div className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-bold truncate">{lightboxMedia.title}</p>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={lightboxMedia.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Original</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setLightboxMedia(null)}
                    aria-label="Close photo inspection"
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="rounded-2xl overflow-hidden bg-black flex items-center justify-center max-h-[75vh]">
                <img
                  src={lightboxMedia.url}
                  alt={lightboxMedia.title}
                  className="max-h-[75vh] w-auto object-contain"
                />
              </div>
            </div>
          )}
        </OriginMorphModal>

        {/* Custom Confirmation: Send Broadcast Email */}
        <ConfirmActionModal
          isOpen={isBroadcastConfirmOpen}
          question={`Are you sure you want to send this email to ${targetRecipients.length} ${broadcastAudience === 'all'
            ? 'users'
            : broadcastAudience === 'agent'
              ? 'beauty agents'
              : 'customers'
            }?`}
          description={`Subject: "${broadcastSubject.trim()}"`}
          cancelLabel="Go Back"
          confirmLabel="Yes, Send Email"
          tone="brand"
          isLoading={sendingBroadcast}
          onClose={() => setIsBroadcastConfirmOpen(false)}
          onConfirm={() => void handleConfirmSendBroadcast()}
        />

        {/* Custom Confirmation: Ban / Restore User Account */}
        <OriginMorphModal
          isOpen={Boolean(userPendingBan)}
          onClose={() => {
            if (!processingBan) {
              setUserPendingBan(null);
            }
          }}
          placement="bottom-sheet"
          estimatedWidth={500}
          estimatedHeight={420}
          targetRadius={28}
          zIndexClass="z-[125]"
          disableBackdropClose={processingBan}
          ariaLabelledBy="admin-ban-modal-heading"
          surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
        >
          {userPendingBan && (
            <div
              data-lenis-prevent
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-5"
            >
              <div>
                <h3
                  id="admin-ban-modal-heading"
                  className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
                >
                  {userPendingBan.isBanned
                    ? `Are you sure you want to restore ${userPendingBan.name}?`
                    : `Are you sure you want to ban ${userPendingBan.name}?`}
                </h3>
                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1">
                  {userPendingBan.isBanned
                    ? 'They will be able to sign back in and use Everything Beauty again.'
                    : 'They will be signed out immediately, blocked from logging back in, hidden from bookings, and shown a ban notice directing them to Customer Service.'}
                </p>
              </div>

              {!userPendingBan.isBanned && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                    Compliance reasons
                  </span>
                  <div className="space-y-1.5">
                    {[
                      'Violation of Everything Beauty safety and compliance policy.',
                      'Uploaded fake, stolen, or AI-generated portfolio photos or identity documents.',
                      'Repeated no-shows, harassment, or attempting to bypass escrow payments.',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBanReason(preset)}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs transition-colors cursor-pointer border ${banReason.trim() === preset
                          ? 'border-rose-500 bg-rose-500/10 font-semibold text-[#191521] dark:text-white'
                          : 'border-transparent bg-[#F4F2F8] dark:bg-[#201F2B] text-[#4C4757] dark:text-[#C4BFD0]'
                          }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  {userPendingBan.isBanned ? 'Optional note' : 'Reason shown to user & saved for compliance *'}
                </label>
                <textarea
                  rows={3}
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder={
                    userPendingBan.isBanned
                      ? 'Optional note about restoring this account...'
                      : 'Explain clearly why this account is being banned...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                />
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={processingBan}
                  onClick={() => setUserPendingBan(null)}
                  className="flex-1 min-h-[46px] rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-sm font-bold text-[#191521] dark:text-white active:scale-95 transition-all cursor-pointer"
                >
                  Go Back
                </button>
                <button
                  type="button"
                  disabled={processingBan}
                  onClick={() => void handleConfirmBanToggle()}
                  className={`flex-1 min-h-[46px] rounded-full text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60 ${userPendingBan.isBanned
                    ? 'bg-brand-interactive hover:bg-[#5B2A90]'
                    : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                >
                  {processingBan ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>{userPendingBan.isBanned ? 'Yes, Restore Account' : 'Yes, Ban Account'}</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </OriginMorphModal>

        {/* Edit User / Beauty Agent Profile Modal (iOS Safari Safe Sheet) */}
        <OriginMorphModal
          isOpen={Boolean(editingUser)}
          onClose={() => {
            if (!savingUserEdit) setEditingUser(null);
          }}
          placement="bottom-sheet"
          estimatedWidth={540}
          estimatedHeight={580}
          targetRadius={28}
          zIndexClass="z-[125]"
          disableBackdropClose={savingUserEdit}
          ariaLabelledBy="admin-edit-user-heading"
          surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
        >
          {editingUser && (
            <form onSubmit={(e) => void handleSaveUserEdit(e)} className="flex flex-col flex-1 min-h-0" noValidate>
              <div className="shrink-0 px-6 pt-5 pb-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3
                    id="admin-edit-user-heading"
                    className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
                  >
                    Edit {editingUser.userType === 'agent' ? 'Beauty Agent' : 'Customer'} Profile
                  </h3>
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5 truncate">
                    {editingUser.email || editingUser.id}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingUserEdit}
                  onClick={() => setEditingUser(null)}
                  aria-label="Close edit profile dialog"
                  className="w-9 h-9 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#5E586B] dark:text-[#A09BAE] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                data-lenis-prevent
                style={{ WebkitOverflowScrolling: 'touch' }}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-6 py-5 space-y-4"
              >
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                    Account type
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'customer', label: 'Customer' },
                        { id: 'agent', label: 'Beauty Agent' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEditUserType(opt.id)}
                        className={`min-h-[42px] rounded-full text-xs font-bold transition-colors cursor-pointer ${editUserType === opt.id
                            ? 'bg-brand-interactive text-white'
                            : 'bg-[#F4F2F8] dark:bg-[#201F2B] text-[#5E586B] dark:text-[#A09BAE]'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {editUserType !== editingUser.userType && (
                    <p className="text-[11px] font-semibold text-brand-interactive dark:text-brand-accent">
                      Switching from {editingUser.userType === 'agent' ? 'Beauty Agent' : 'Customer'} to{' '}
                      {editUserType === 'agent' ? 'Beauty Agent' : 'Customer'} on save.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                    Full name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editUserName}
                    onChange={(e) => setEditUserName(e.target.value)}
                    placeholder="First and last name"
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                      Address / Area
                    </label>
                    <input
                      type="text"
                      value={editUserLocation}
                      onChange={(e) => setEditUserLocation(e.target.value)}
                      placeholder="City or area"
                      className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                      Phone number
                    </label>
                    <input
                      type="tel"
                      value={editUserPhone}
                      onChange={(e) => setEditUserPhone(e.target.value)}
                      placeholder="Enter 11-digit number"
                      className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                    />
                  </div>
                </div>

                {editUserType === 'agent' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                          Primary category
                        </label>
                        <select
                          value={editUserSpecialty}
                          onChange={(e) => setEditUserSpecialty(e.target.value)}
                          className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                        >
                          {CANONICAL_SERVICE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                          Years of experience
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={editUserYearsExp}
                          onChange={(e) => setEditUserYearsExp(e.target.value)}
                          className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm font-bold tabular-nums text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                        Verification status
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'verified', label: 'Verified' },
                            { id: 'pending', label: 'Pending' },
                            { id: 'rejected', label: 'Declined' },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setEditUserVerification(st.id)}
                            className={`min-h-[40px] rounded-full text-xs font-bold transition-colors cursor-pointer ${editUserVerification === st.id
                                ? st.id === 'verified'
                                  ? 'bg-emerald-600 text-white'
                                  : st.id === 'rejected'
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-brand-interactive text-white'
                                : 'bg-[#F4F2F8] dark:bg-[#201F2B] text-[#5E586B] dark:text-[#A09BAE]'
                              }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                        Bio
                      </label>
                      <textarea
                        rows={3}
                        value={editUserBio}
                        onChange={(e) => setEditUserBio(e.target.value)}
                        placeholder="Short profile bio..."
                        className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive resize-none"
                      />
                    </div>
                  </>
                )}

                {/* Separated Destructive Action Row */}
                <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => {
                      setUserPendingDelete(editingUser);
                      setDeleteUserReason('');
                    }}
                    className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete This Account Permanently</span>
                  </button>
                </div>
              </div>

              <div className="shrink-0 px-6 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={savingUserEdit}
                  onClick={() => setEditingUser(null)}
                  className="flex-1 min-h-[46px] px-4 rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-sm font-bold text-[#191521] dark:text-white active:scale-95 transition-all cursor-pointer"
                >
                  Go Back
                </button>
                <button
                  type="submit"
                  disabled={savingUserEdit}
                  className="flex-1 min-h-[46px] px-4 rounded-full bg-brand-interactive hover:bg-[#5B2A90] text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
                >
                  {savingUserEdit ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Changes</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </OriginMorphModal>

        {/* Custom Confirmation: Delete User Account Permanently */}
        <OriginMorphModal
          isOpen={Boolean(userPendingDelete)}
          onClose={() => {
            if (!deletingUser) setUserPendingDelete(null);
          }}
          placement="bottom-sheet"
          estimatedWidth={500}
          estimatedHeight={380}
          targetRadius={28}
          zIndexClass="z-[135]"
          disableBackdropClose={deletingUser}
          ariaLabelledBy="admin-delete-user-heading"
          surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
        >
          {userPendingDelete && (
            <div className="flex flex-col flex-1 min-h-0">
              <div className="shrink-0 px-6 pt-5 pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                <h3
                  id="admin-delete-user-heading"
                  className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
                >
                  Are you sure you want to delete {userPendingDelete.name}&apos;s account?
                </h3>
                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1">
                  This removes their profile, services, uploaded media, and login permanently. Accounts with active paid bookings in escrow cannot be deleted.
                </p>
              </div>

              <div
                data-lenis-prevent
                style={{ WebkitOverflowScrolling: 'touch' }}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-6 py-5 space-y-3"
              >
                <div className="space-y-1.5">
                  {[
                    'Test or dummy account cleaned up before launch.',
                    'Spam or duplicate registration removed by admin.',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDeleteUserReason(preset)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs transition-colors cursor-pointer border ${deleteUserReason.trim() === preset
                          ? 'border-rose-500 bg-rose-500/10 font-semibold text-[#191521] dark:text-white'
                          : 'border-transparent bg-[#F4F2F8] dark:bg-[#201F2B] text-[#4C4757] dark:text-[#C4BFD0]'
                        }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={deleteUserReason}
                  onChange={(e) => setDeleteUserReason(e.target.value)}
                  placeholder="Reason for deleting this account..."
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                />
              </div>

              <div className="shrink-0 px-6 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={deletingUser}
                  onClick={() => setUserPendingDelete(null)}
                  className="flex-1 min-h-[46px] px-4 rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-sm font-bold text-[#191521] dark:text-white active:scale-95 transition-all cursor-pointer"
                >
                  Go Back
                </button>
                <button
                  type="button"
                  disabled={deletingUser}
                  onClick={() => void handleConfirmDeleteUser()}
                  className="flex-1 min-h-[46px] px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
                >
                  {deletingUser ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>Yes, Delete Account</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </OriginMorphModal>

        {/* Admin Manual Money Transfer Modal (Paystack NUBAN Payout / Refund / Goodwill) */}
        <OriginMorphModal
          isOpen={Boolean(transferRecipient)}
          onClose={() => {
            if (!sendingTransfer) {
              setTransferRecipient(null);
            }
          }}
          placement="bottom-sheet"
          estimatedWidth={520}
          estimatedHeight={560}
          targetRadius={28}
          zIndexClass="z-[125]"
          disableBackdropClose={sendingTransfer}
          ariaLabelledBy="admin-send-money-heading"
          surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
        >
          {transferRecipient && (
            <form
              onSubmit={(e) => void handleConfirmSendMoney(e)}
              data-lenis-prevent
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4"
              noValidate
            >
              <div>
                <h3
                  id="admin-send-money-heading"
                  className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
                >
                  Send Money to {transferRecipient.name}
                </h3>
                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                  Initiates a real Paystack Naira transfer from your Paystack balance and records a permanent compliance audit entry.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'refund', label: 'Refund' },
                    { id: 'payout', label: 'Payout' },
                    { id: 'goodwill', label: 'Credit' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTransferType(opt.id)}
                    className={`min-h-[40px] rounded-full text-xs font-bold transition-colors cursor-pointer ${transferType === opt.id
                      ? 'bg-brand-interactive text-white'
                      : 'bg-[#F4F2F8] dark:bg-[#201F2B] text-[#5E586B] dark:text-[#A09BAE]'
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                    Amount (₦) *
                  </label>
                  <input
                    type="number"
                    required
                    min={100}
                    max={2000000}
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    placeholder="Enter amount in Naira"
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm font-bold tabular-nums text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                    Nigerian Bank *
                  </label>
                  <select
                    value={transferBank}
                    onChange={(e) => {
                      setTransferBank(e.target.value);
                      setTransferAccountName('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                  >
                    {NIGERIAN_ADMIN_TRANSFER_BANKS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  10-Digit Account Number *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={transferAccountNumber}
                    onChange={(e) => {
                      setTransferAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                      setTransferAccountName('');
                    }}
                    placeholder="Enter 10-digit account number"
                    className="flex-1 min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm font-bold tabular-nums text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                  />
                  <button
                    type="button"
                    disabled={resolvingTransferAcct || transferAccountNumber.length !== 10}
                    onClick={() => void handleResolveTransferAccount()}
                    className="min-h-[44px] px-4 rounded-full bg-[#191521] dark:bg-white text-white dark:text-[#111] text-xs font-bold disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    {resolvingTransferAcct ? 'Checking...' : 'Verify Name'}
                  </button>
                </div>
                {transferAccountName && (
                  <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    Verified account: {transferAccountName}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  Compliance / Transfer Reason *
                </label>
                <input
                  type="text"
                  required
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="Brief reason for this transfer"
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                />
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={sendingTransfer}
                  onClick={() => setTransferRecipient(null)}
                  className="flex-1 min-h-[46px] rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-sm font-bold text-[#191521] dark:text-white active:scale-95 transition-all cursor-pointer"
                >
                  Go Back
                </button>
                <button
                  type="submit"
                  disabled={sendingTransfer}
                  className="flex-1 min-h-[46px] rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
                >
                  {sendingTransfer ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>
                      Yes, Send {Number(transferAmount) > 0 ? `₦${Number(transferAmount).toLocaleString()}` : 'Money'}
                    </span>
                  )}
                </button>
              </div>
            </form>
          )}
        </OriginMorphModal>

        {/* Custom Confirmation: Sign Out */}
        <ConfirmActionModal
          isOpen={isSignOutModalOpen}
          question="Are you sure you want to sign out?"
          cancelLabel="Go Back"
          confirmLabel="Yes, Sign Out"
          tone="danger"
          onClose={() => setIsSignOutModalOpen(false)}
          onConfirm={() => void handleConfirmLogout()}
        />
      </div>
    </LayoutGroup>
  );
};

export default AdminDashboard;
