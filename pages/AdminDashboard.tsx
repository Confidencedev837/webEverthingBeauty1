import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
} from 'lucide-react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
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
  updateAgentVerification,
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
} from '../services/adminOpsService';
import {
  SupportThread,
  listAllSupportThreadsForAdmin,
} from '../services/supportService';
import { sendAgentVerificationEmail, sendPromoCampaignEmail } from '../services/emailService';
import {
  DEFAULT_BOOKING_FEE,
  getBookingFeeSettings,
  updateBookingFeeSettings,
} from '../services/platformSettingsService';
import { prepareAuthRedirect } from '../services/navigationState';
import { formatChatListTimestamp, formatHumanDateTime } from '../services/dateFormatter';
import BookingChatDrawer from '../components/BookingChatDrawer';
import SupportDeskDrawer from '../components/SupportDeskDrawer';
import ConfirmActionModal from '../components/ConfirmActionModal';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';

type AdminTab = 'pulse' | 'alerts' | 'support' | 'verification' | 'users' | 'audit' | 'broadcast';

const ADMIN_TABS: readonly AdminTab[] = [
  'pulse',
  'alerts',
  'support',
  'verification',
  'users',
  'audit',
  'broadcast',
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
  const [isSignOutModalOpen, setIsSignOutModalOpen] = useState(false);

  const [bookingQuery, setBookingQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  const [bookingFeeAmount, setBookingFeeAmount] = useState<string>(String(DEFAULT_BOOKING_FEE.amountNgn));
  const [bookingFeeLabel, setBookingFeeLabel] = useState<string>(DEFAULT_BOOKING_FEE.label);
  const [savingBookingFee, setSavingBookingFee] = useState(false);

  // Trust & Safety Admin state: private KYC docs, immutable booking lifecycle timelines, manual summary digest
  const [verificationsByAgent, setVerificationsByAgent] = useState<Record<string, SpecialistVerificationRecord>>({});
  const [expandedKycAgentId, setExpandedKycAgentId] = useState<string | null>(null);
  const [signedKycUrls, setSignedKycUrls] = useState<Record<string, { idUrl: string | null; selfieUrl: string | null; loading?: boolean }>>({});
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [lifecycleByBooking, setLifecycleByBooking] = useState<Record<string, BookingLifecycleEvent[]>>({});
  const [loadingTimelineId, setLoadingTimelineId] = useState<string | null>(null);
  const [sendingDigest, setSendingDigest] = useState(false);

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
      else if (!snapshot) setLoading(true);
      setError(null);

      try {
        const [agentsRes, threadsRes, liveRes, supportRes, recipientsRes, alertsRes, feeRes, kycMap] = await Promise.all([
          getAgents(),
          getChatThreadsForUser(user.id, 'admin'),
          fetchAdminLiveSnapshot(),
          listAllSupportThreadsForAdmin(),
          fetchAdminBroadcastRecipients(),
          fetchAdminAlerts(80),
          getBookingFeeSettings(true),
          getAllSpecialistVerificationsForAdmin(),
        ]);

        if (agentsRes.error) setError(agentsRes.error);
        else setAgents(agentsRes.data);

        if (threadsRes.data) setAuditThreads(threadsRes.data);
        setSnapshot(liveRes);
        setSupportThreads(supportRes);
        setBroadcastRecipients(recipientsRes);
        setAlerts(alertsRes);
        setBookingFeeAmount(String(feeRes.amountNgn));
        setBookingFeeLabel(feeRes.label);
        setVerificationsByAgent(kycMap);
      } catch {
        setError('Could not load live company data right now. Please refresh.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, role, snapshot]
  );

  useEffect(() => {
    if (!authLoading && user && role === UserRole.ADMIN) {
      void loadAdminData(false);
      const timer = setInterval(() => {
        void loadAdminData(false);
      }, 30_000);
      return () => clearInterval(timer);
    }
  }, [authLoading, user, role]);

  const handleVerify = async (agentId: string) => {
    setProcessingId(agentId);
    const target = agents.find((a) => a.id === agentId);
    const ok = await updateAgentVerification(agentId, 'verified');
    if (ok) {
      if (verificationsByAgent[agentId] && user?.id) {
        void reviewSpecialistVerification(agentId, 'approved', user.id, 'Approved via Admin Verification');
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
      void sendAgentVerificationEmail({
        agentId,
        agentName: target?.name || 'Specialist',
        status: 'verified',
      });
      showSnackbar(`${target?.name || 'Specialist'} verified and notified.`, 'success');
    } else {
      showSnackbar('Could not verify specialist right now.', 'error');
    }
    setProcessingId(null);
  };

  const handleConfirmReject = async () => {
    if (!agentPendingReject) return;
    const target = agentPendingReject;
    setProcessingId(target.id);
    const ok = await updateAgentVerification(target.id, 'rejected');
    setProcessingId(null);
    setAgentPendingReject(null);

    if (ok) {
      if (verificationsByAgent[target.id] && user?.id) {
        void reviewSpecialistVerification(target.id, 'rejected', user.id, 'Please resubmit a clearer ID, live selfie, and reachable guarantor.');
        setVerificationsByAgent((prev) => ({
          ...prev,
          [target.id]: { ...prev[target.id], status: 'rejected' },
        }));
      }
      setAgents((prev) =>
        prev.map((a) =>
          a.id === target.id ? { ...a, verificationStatus: VerificationStatus.REJECTED } : a
        )
      );
      void sendAgentVerificationEmail({
        agentId: target.id,
        agentName: target.name || 'Specialist',
        status: 'rejected',
      });
      showSnackbar(`${target.name} application declined.`, 'info');
    } else {
      showSnackbar('Could not decline application right now.', 'error');
    }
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
      showSnackbar('Operations & alerts summary sent to ebeautyuniversal@gmail.com.', 'success');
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
    if (!q) return list.slice(0, 12);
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
    const numericFee = Number(bookingFeeAmount.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(numericFee) || numericFee < 0 || numericFee > 100_000) {
      showSnackbar('Enter a valid amount between ₦0 and ₦100,000.', 'error');
      return;
    }

    setSavingBookingFee(true);
    const res = await updateBookingFeeSettings({
      amountNgn: numericFee,
      label: bookingFeeLabel.trim() || DEFAULT_BOOKING_FEE.label,
      updatedBy: user?.id,
    });
    setSavingBookingFee(false);

    if (res.success && res.settings) {
      setBookingFeeAmount(String(res.settings.amountNgn));
      setBookingFeeLabel(res.settings.label);
      showSnackbar(
        res.settings.amountNgn === 0
          ? `${res.settings.label} fee set to ₦0 (waived at checkout).`
          : `${res.settings.label} updated to ₦${res.settings.amountNgn.toLocaleString()} live for all new checkouts.`,
        'success'
      );
    } else {
      showSnackbar(res.error || 'Could not update the booking fee right now.', 'error');
    }
  };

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
        label: 'Specialists',
        mobileLabel: 'Pros',
        icon: <Users className="w-[18px] h-[18px]" />,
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

  return (
    <LayoutGroup id="admin-ops-v2">
      <div className="min-h-screen bg-[#FAF8FD] dark:bg-[#0D0C11] text-[#191521] dark:text-white pt-16 lg:pt-24 pb-24 lg:pb-16">
        {/* Mobile Sticky Scrollable Tab Bar */}
        <div className="lg:hidden sticky top-16 z-30 bg-[#FAF8FD]/90 dark:bg-[#0D0C11]/90 backdrop-blur-xl border-b border-[#E7DFF3] dark:border-white/[0.08]">
          <nav
            aria-label="Admin sections"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-2xl mx-auto px-2 py-1.5"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectAdminTab(item.id)}
                  className={`relative shrink-0 min-w-[68px] min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 px-2.5 cursor-pointer ${active ? 'text-brand-primary dark:text-white' : 'text-[#6D667B] dark:text-[#9690A6]'
                    }`}
                >
                  {active && (
                    <motion.span
                      layoutId="admin-mobile-tab"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0.5 rounded-xl bg-brand-interactive/[0.12] dark:bg-brand-interactive/25"
                    />
                  )}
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
                  <span className="relative z-10 text-[10.5px] font-semibold leading-none">
                    {item.mobileLabel}
                  </span>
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
                    : activeTab === 'support'
                      ? 'Support Desk'
                      : activeTab === 'verification'
                        ? 'Specialist Verification'
                        : activeTab === 'users'
                          ? 'All Specialists'
                          : activeTab === 'broadcast'
                            ? 'Email Broadcast'
                            : 'Client & Specialist Chats'}
                </h1>
                <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                  Real-time bookings, Paystack escrow, refunds, signups, and customer support.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadAdminData(true)}
                  disabled={refreshing}
                  className="min-h-[42px] px-4 py-2 rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 text-xs font-bold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsSignOutModalOpen(true)}
                  className="lg:hidden min-h-[42px] px-4 py-2 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </header>

            {error && (
              <div className="p-3.5 rounded-2xl bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs sm:text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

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
                    <div className="text-lg font-bold tabular-nums">{stats?.todayBookings || 0}</div>
                    <div className="text-xs text-[#5E586B] dark:text-[#A09BAE]">Visits today</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold tabular-nums">
                      {stats?.pendingBookings || 0} / {stats?.confirmedBookings || 0}
                    </div>
                    <div className="text-xs text-[#5E586B] dark:text-[#A09BAE]">Pending / Confirmed</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold tabular-nums">{stats?.completedBookings || 0}</div>
                    <div className="text-xs text-[#5E586B] dark:text-[#A09BAE]">Completed visits</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold tabular-nums">
                      {stats?.totalCustomers || 0} / {stats?.verifiedSpecialists || 0}
                    </div>
                    <div className="text-xs text-[#5E586B] dark:text-[#A09BAE]">Customers / Verified Pros</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold tabular-nums">
                      {stats?.totalServices || 0} · {stats?.averageRating || 0} avg
                    </div>
                    <div className="text-xs text-[#5E586B] dark:text-[#A09BAE]">Services &amp; Rating</div>
                  </div>
                </section>

                {/* Live Adjustable Checkout Fee ("Booking Protection") */}
                <section
                  aria-label="Booking protection fee settings"
                  className="pb-6 border-b border-[#E5DCF2] dark:border-white/[0.08] space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[#191521] dark:text-white">
                        Checkout Fee — {bookingFeeLabel || 'Booking Protection'}
                      </h2>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                        Added automatically at checkout and charged server-side via Paystack. Set to ₦0 to waive it during promos.
                      </p>
                    </div>
                    <span className="text-sm font-extrabold tabular-nums text-brand-interactive shrink-0">
                      Current: ₦{Number(bookingFeeAmount || 0).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {[0, 500, 1000, 1500, 2000, 2500, 3500].map((preset) => {
                      const active = Number(bookingFeeAmount) === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setBookingFeeAmount(String(preset))}
                          className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold tabular-nums transition-colors cursor-pointer ${active
                              ? 'bg-brand-interactive text-white'
                              : 'bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 text-[#4F485C] dark:text-[#C4BED2] hover:border-brand-interactive/50'
                            }`}
                        >
                          {preset === 0 ? '₦0 (Free)' : `₦${preset.toLocaleString()}`}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-4 space-y-1">
                      <label
                        htmlFor="admin-booking-fee-amount"
                        className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
                      >
                        Amount (NGN)
                      </label>
                      <input
                        id="admin-booking-fee-amount"
                        type="number"
                        min={0}
                        max={100000}
                        step={100}
                        value={bookingFeeAmount}
                        onChange={(e) => setBookingFeeAmount(e.target.value)}
                        className="w-full min-h-[44px] px-4 rounded-2xl bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-sm font-bold tabular-nums focus:outline-none focus:border-brand-interactive"
                      />
                    </div>

                    <div className="sm:col-span-5 space-y-1">
                      <label
                        htmlFor="admin-booking-fee-label"
                        className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block"
                      >
                        Customer-facing name
                      </label>
                      <input
                        id="admin-booking-fee-label"
                        type="text"
                        maxLength={48}
                        value={bookingFeeLabel}
                        onChange={(e) => setBookingFeeLabel(e.target.value)}
                        placeholder="Booking Protection"
                        className="w-full min-h-[44px] px-4 rounded-2xl bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-sm font-semibold focus:outline-none focus:border-brand-interactive"
                      />
                    </div>

                    <div className="sm:col-span-3">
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
                    <h2 className="text-base font-bold">Booking Lookup (`EB-XXXXXXXX`)</h2>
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
                                  className={`w-4 h-4 text-[#8C859B] transition-transform ${
                                    isExpanded ? 'rotate-180 text-brand-interactive' : ''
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

            {/* TAB 1B: OPERATIONS ALERTS (Refund Unlocks, Refund Transfers, Paid Declines) */}
            {activeTab === 'alerts' && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5DCF2] dark:border-white/[0.08]">
                  <div>
                    <h2 className="text-lg font-bold text-[#191521] dark:text-white">
                      Refunds &amp; Operations Alerts
                    </h2>
                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                      Every declined paid booking and refund event logs here and emails{' '}
                      <span className="font-semibold text-[#191521] dark:text-white">
                        ebeautyuniversal@gmail.com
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
                              · {st.userRole === 'AGENT' ? 'Specialist' : 'Customer'}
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
              <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                {pendingAgents.length > 0 ? (
                  pendingAgents.map((agent) => {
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
                              onClick={() => setAgentPendingReject(agent)}
                              className="min-h-[40px] px-4 py-2 rounded-full bg-rose-500/10 hover:bg-rose-600 hover:text-white text-rose-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>Decline</span>
                            </button>
                          </div>
                        </div>

                        <div className="sm:pl-16">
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
                                      <div className="inline-flex items-center gap-2 text-[#5E586B]">
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Decrypting temporary 5-minute ID preview...</span>
                                      </div>
                                    ) : (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="space-y-1.5">
                                          <p className="font-semibold text-[#5E586B] dark:text-[#A09BAE]">
                                            Government ID ({kyc.idType.replace(/_/g, ' ')})
                                          </p>
                                          {media?.idUrl ? (
                                            <a href={media.idUrl} target="_blank" rel="noopener noreferrer" className="block">
                                              <img
                                                src={media.idUrl}
                                                alt={`${agent.name} Government ID`}
                                                className="w-full aspect-[4/3] object-cover rounded-2xl border border-[#E5DCF2] dark:border-white/10 bg-black/5"
                                              />
                                            </a>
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
                                            <a href={media.selfieUrl} target="_blank" rel="noopener noreferrer" className="block">
                                              <img
                                                src={media.selfieUrl}
                                                alt={`${agent.name} Live Selfie`}
                                                className="w-full aspect-[4/3] object-cover rounded-2xl border border-[#E5DCF2] dark:border-white/10 bg-black/5"
                                              />
                                            </a>
                                          ) : (
                                            <div className="w-full aspect-[4/3] rounded-2xl bg-black/5 dark:bg-white/5 flex items-center justify-center text-[#8C859B]">
                                              Selfie file unavailable
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    )
                                  ) : (
                                    <p className="text-[#6E677D] dark:text-[#9690A6]">
                                      This specialist has not uploaded their Government ID and live selfie yet. Ask them to complete Safety Verification from their dashboard before approving.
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
                    All specialist applications have been reviewed.
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: ALL SPECIALISTS */}
            {activeTab === 'users' && (
              <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                {agents.map((agent) => (
                  <div
                    key={agent.id}
                    className="py-4 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full aspect-square bg-brand-interactive/12 text-brand-interactive flex items-center justify-center shrink-0 overflow-hidden">
                        {agent.image ? (
                          <img
                            src={agent.image}
                            alt={agent.name}
                            className="w-full h-full rounded-full aspect-square object-cover"
                          />
                        ) : (
                          <User className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold truncate">{agent.name}</p>
                        <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate">
                          {agent.specialty} · {agent.location}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold shrink-0 ${agent.verificationStatus === VerificationStatus.VERIFIED
                          ? 'text-emerald-600'
                          : agent.verificationStatus === VerificationStatus.PENDING
                            ? 'text-amber-600'
                            : 'text-rose-600'
                        }`}
                    >
                      {agent.verificationStatus}
                    </span>
                  </div>
                ))}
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
                        label: `Specialists Only (${broadcastRecipients.filter((r) => r.userType === 'agent').length})`,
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
                        <option value="/agents">Verified Specialists (/agents)</option>
                        <option value="/dashboard">Customer Dashboard (/dashboard)</option>
                        <option value="/agent/dashboard">Specialist Studio (/agent/dashboard)</option>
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

        {/* Custom Confirmation: Decline Specialist */}
        <ConfirmActionModal
          isOpen={Boolean(agentPendingReject)}
          question="Are you sure you want to decline this specialist?"
          description={
            agentPendingReject
              ? `We will notify ${agentPendingReject.name} that their application was not approved.`
              : undefined
          }
          cancelLabel="Go Back"
          confirmLabel="Yes, Decline"
          tone="danger"
          isLoading={Boolean(processingId)}
          onClose={() => setAgentPendingReject(null)}
          onConfirm={() => void handleConfirmReject()}
        />

        {/* Custom Confirmation: Send Broadcast Email */}
        <ConfirmActionModal
          isOpen={isBroadcastConfirmOpen}
          question={`Are you sure you want to send this email to ${targetRecipients.length} ${broadcastAudience === 'all'
              ? 'users'
              : broadcastAudience === 'agent'
                ? 'specialists'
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
