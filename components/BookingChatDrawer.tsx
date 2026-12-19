import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  X,
  Send,
  Clock,
  Calendar,
  Check,
  CheckCheck,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  ArrowUpRight,
  MessageCircle,
} from 'lucide-react';
import { Booking, BookingMessage, ChatContextTarget } from '../types';
import {
  getUnifiedChatMessages,
  sendUnifiedChatMessage,
  subscribeToChatThread,
  markChatThreadRead,
} from '../services/supabaseService';
import { humanizeError } from '../services/errorFormatter';
import {
  formatHumanDateTime,
  formatChatDayDivider,
} from '../services/dateFormatter';

interface BookingChatDrawerProps {
  /** Backwards-compatible prop when opened directly from a Booking card */
  booking?: Booking | null;
  /** Unified target supporting pre-booking service/specialist inquiries, inbox threads, and bookings */
  target?: ChatContextTarget | null;
  isOpen: boolean;
  onClose: () => void;
  currentUserId: string;
  currentUserName: string;
  currentUserRole: 'CUSTOMER' | 'AGENT' | 'ADMIN';
  /** Read-only mode for Admin review */
  readOnly?: boolean;
}

interface QueuedOutboxItem {
  clientMessageId: string;
  text: string;
  createdAt: string;
  failed: boolean;
}

const OUTBOX_STORAGE_PREFIX = 'eb_chat_outbox_v1_';

const triggerHaptic = (ms = 10) => {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore browser haptic blocks
    }
  }
};

function readOutbox(key: string): QueuedOutboxItem[] {
  if (!key || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OUTBOX_STORAGE_PREFIX + key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedOutboxItem[]) : [];
  } catch {
    return [];
  }
}

function writeOutbox(key: string, items: QueuedOutboxItem[]): void {
  if (!key || typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(OUTBOX_STORAGE_PREFIX + key);
    } else {
      window.localStorage.setItem(OUTBOX_STORAGE_PREFIX + key, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

/** Detects raw 10-digit account numbers or off-platform payment requests for a gentle safety hint. */
function containsOffPlatformPaymentHint(text: string): boolean {
  if (!text) return false;
  if (/\b\d{10}\b/.test(text)) return true;
  return /\b(opay|moniepoint|kuda|palmpay|bank transfer|send to my account|pay outside|pay direct)\b/i.test(
    text
  );
}

const PRE_BOOKING_PROMPTS = [
  'Hi! Can I send you a photo of the exact look I want?',
  'Do I need to prep or have anything ready before you come?',
  'Can we tweak the style or length a little bit?',
] as const;

const BookingChatDrawer: React.FC<BookingChatDrawerProps> = ({
  booking,
  target,
  isOpen,
  onClose,
  currentUserId,
  currentUserName,
  currentUserRole,
  readOnly = false,
}) => {
  const prefersReducedMotion = useReducedMotion();

  const resolvedContext = useMemo(() => {
    if (target) {
      const b = target.booking;
      const customerId =
        target.customerId ||
        b?.customerId ||
        (currentUserRole === 'CUSTOMER' ? currentUserId : '');
      const customerName =
        target.customerName ||
        b?.customerName ||
        (currentUserRole === 'CUSTOMER' ? currentUserName : 'Client');
      const customerAvatar = target.customerAvatar || b?.customerAvatar || '';
      const agentId = target.agentId || b?.agentId || '';
      const agentName = target.agentName || b?.agentName || 'Specialist';
      const agentAvatar = target.agentAvatar || b?.agentAvatar || '';

      return {
        threadId: target.threadId,
        bookingId: b?.id,
        bookingStatus: b?.status,
        paymentStatus: b?.paymentStatus,
        date: b?.date,
        time: b?.time,
        customerId,
        customerName,
        customerAvatar,
        agentId,
        agentName,
        agentAvatar,
        serviceId: target.serviceId || b?.serviceId,
        serviceName: target.serviceName || b?.serviceName,
        price: target.servicePrice ?? b?.price,
      };
    }

    if (booking) {
      return {
        threadId: undefined,
        bookingId: booking.id,
        bookingStatus: booking.status,
        paymentStatus: booking.paymentStatus,
        date: booking.date,
        time: booking.time,
        customerId: booking.customerId,
        customerName: booking.customerName,
        customerAvatar: booking.customerAvatar || '',
        agentId: booking.agentId,
        agentName: booking.agentName,
        agentAvatar: booking.agentAvatar || '',
        serviceId: booking.serviceId,
        serviceName: booking.serviceName,
        price: booking.price,
      };
    }

    return null;
  }, [booking, target, currentUserId, currentUserName, currentUserRole]);

  const outboxKey = useMemo(() => {
    if (!resolvedContext) return '';
    if (resolvedContext.customerId && resolvedContext.agentId) {
      return `${resolvedContext.customerId}_${resolvedContext.agentId}`;
    }
    return resolvedContext.threadId || resolvedContext.bookingId || '';
  }, [resolvedContext]);

  const [threadId, setThreadId] = useState<string | null>(null);
  const [serverMessages, setServerMessages] = useState<BookingMessage[]>([]);
  const [outbox, setOutbox] = useState<QueuedOutboxItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingIds, setSendingIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback((instant = false) => {
    messagesEndRef.current?.scrollIntoView({ behavior: instant ? 'auto' : 'smooth' });
  }, []);

  // Lock background scroll & support Escape to close
  useEffect(() => {
    if (!isOpen) return;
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
  }, [isOpen, onClose]);

  const syncOutbox = useCallback(
    (updater: (prev: QueuedOutboxItem[]) => QueuedOutboxItem[]) => {
      setOutbox((prev) => {
        const next = updater(prev);
        if (outboxKey) writeOutbox(outboxKey, next);
        return next;
      });
    },
    [outboxKey]
  );

  const loadMessages = useCallback(
    async (isBackground = false) => {
      if (!resolvedContext) return;
      if (!isBackground) setLoading(true);
      if (!isBackground) setError(null);

      try {
        const res = await getUnifiedChatMessages({
          threadId: threadId || resolvedContext.threadId,
          bookingId: resolvedContext.bookingId,
          customerId: resolvedContext.customerId,
          agentId: resolvedContext.agentId,
          serviceId: resolvedContext.serviceId,
        });

        if (res.threadId) {
          setThreadId(res.threadId);
          if (!readOnly && currentUserId) {
            void markChatThreadRead(res.threadId);
          }
        }

        setServerMessages(res.messages);

        const confirmedClientIds = new Set(
          res.messages
            .map((m) => m.clientMessageId)
            .filter((id): id is string => Boolean(id))
        );
        if (confirmedClientIds.size > 0) {
          syncOutbox((prev) =>
            prev.filter((item) => !confirmedClientIds.has(item.clientMessageId))
          );
        }
      } catch (err: unknown) {
        if (!isBackground) {
          setError(
            humanizeError(err, 'We could not load your messages right now. Please tap refresh.')
          );
        }
      } finally {
        if (!isBackground) setLoading(false);
      }
    },
    [resolvedContext, threadId, readOnly, currentUserId, syncOutbox]
  );

  useEffect(() => {
    if (isOpen && resolvedContext) {
      setThreadId(resolvedContext.threadId || null);
      setOutbox(readOutbox(outboxKey));
      void loadMessages(false);

      const pollTimer = setInterval(() => {
        void loadMessages(true);
      }, 6000);

      return () => clearInterval(pollTimer);
    } else {
      setThreadId(null);
      setServerMessages([]);
      setOutbox([]);
      setInputText('');
      setError(null);
    }
  }, [isOpen, outboxKey]);

  useEffect(() => {
    if (!isOpen || !threadId) return;

    const unsubscribe = subscribeToChatThread(threadId, (incoming, eventType) => {
      setServerMessages((prev) => {
        const idx = prev.findIndex(
          (m) =>
            m.id === incoming.id ||
            (incoming.clientMessageId && m.clientMessageId === incoming.clientMessageId)
        );
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = incoming;
          return copy;
        }
        return [...prev, incoming].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      });

      if (incoming.clientMessageId) {
        syncOutbox((prev) =>
          prev.filter((item) => item.clientMessageId !== incoming.clientMessageId)
        );
      }

      if (eventType === 'INSERT' && incoming.senderId !== currentUserId && !readOnly) {
        void markChatThreadRead(threadId);
      }
    });

    return unsubscribe;
  }, [isOpen, threadId, currentUserId, readOnly, syncOutbox]);

  const combinedMessages = useMemo<BookingMessage[]>(() => {
    const confirmedClientIds = new Set(
      serverMessages
        .map((m) => m.clientMessageId)
        .filter((id): id is string => Boolean(id))
    );

    const pendingMessages: BookingMessage[] = outbox
      .filter((item) => !confirmedClientIds.has(item.clientMessageId))
      .map((item) => ({
        id: item.clientMessageId,
        threadId: threadId || undefined,
        bookingId: resolvedContext?.bookingId,
        serviceId: resolvedContext?.serviceId,
        senderId: currentUserId,
        senderName: currentUserName,
        senderRole: currentUserRole,
        messageType: 'user',
        message: item.text,
        clientMessageId: item.clientMessageId,
        createdAt: item.createdAt,
        deliveryState: sendingIds[item.clientMessageId]
          ? 'sending'
          : item.failed
            ? 'failed'
            : 'sending',
      }));

    return [...serverMessages, ...pendingMessages].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [
    serverMessages,
    outbox,
    threadId,
    resolvedContext?.bookingId,
    resolvedContext?.serviceId,
    currentUserId,
    currentUserName,
    currentUserRole,
    sendingIds,
  ]);

  useEffect(() => {
    scrollToBottom(false);
  }, [combinedMessages.length, scrollToBottom]);

  const dispatchMessageItem = async (item: QueuedOutboxItem) => {
    if (!resolvedContext) return;
    setSendingIds((prev) => ({ ...prev, [item.clientMessageId]: true }));
    setError(null);

    const res = await sendUnifiedChatMessage({
      threadId,
      bookingId: resolvedContext.bookingId,
      serviceId: resolvedContext.serviceId,
      customerId: resolvedContext.customerId,
      agentId: resolvedContext.agentId,
      senderId: currentUserId,
      senderName: currentUserName,
      senderRole: currentUserRole,
      text: item.text,
      clientMessageId: item.clientMessageId,
    });

    setSendingIds((prev) => {
      const next = { ...prev };
      delete next[item.clientMessageId];
      return next;
    });

    if (res.success) {
      if (res.threadId) setThreadId(res.threadId);
      syncOutbox((prev) =>
        prev.filter((q) => q.clientMessageId !== item.clientMessageId)
      );

      if (res.message) {
        const confirmed = res.message;
        setServerMessages((prev) => {
          if (
            prev.some(
              (m) =>
                m.id === confirmed.id ||
                (confirmed.clientMessageId && m.clientMessageId === confirmed.clientMessageId)
            )
          ) {
            return prev;
          }
          return [...prev, confirmed];
        });
      } else if (res.messages) {
        setServerMessages(res.messages);
      }
    } else {
      syncOutbox((prev) =>
        prev.map((q) =>
          q.clientMessageId === item.clientMessageId ? { ...q, failed: true } : q
        )
      );
      setError(
        humanizeError(
          res.error,
          'Your message could not be sent right now. Tap retry on your message.'
        )
      );
    }
  };

  const handleSendText = async (rawText: string) => {
    const clean = rawText.trim();
    if (!resolvedContext || !clean || readOnly) return;

    if (!resolvedContext.customerId || !resolvedContext.agentId) {
      setError('Chat details are still loading. Please refresh and try again.');
      return;
    }

    triggerHaptic(10);
    const clientMessageId = `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const newItem: QueuedOutboxItem = {
      clientMessageId,
      text: clean,
      createdAt: new Date().toISOString(),
      failed: false,
    };

    syncOutbox((prev) => [...prev, newItem]);
    setInputText('');
    await dispatchMessageItem(newItem);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSendText(inputText);
  };

  const handleRetryItem = async (clientMessageId?: string) => {
    if (!clientMessageId) return;
    triggerHaptic(12);
    const found = outbox.find((item) => item.clientMessageId === clientMessageId);
    if (!found) return;
    syncOutbox((prev) =>
      prev.map((q) =>
        q.clientMessageId === clientMessageId ? { ...q, failed: false } : q
      )
    );
    await dispatchMessageItem({ ...found, failed: false });
  };

  const isAdminAudit = readOnly || currentUserRole === 'ADMIN';
  const counterpartName = resolvedContext
    ? isAdminAudit
      ? `${resolvedContext.customerName} & ${resolvedContext.agentName}`
      : currentUserRole === 'AGENT'
        ? resolvedContext.customerName
        : resolvedContext.agentName
    : 'Messages';
  const counterpartAvatar = resolvedContext
    ? currentUserRole === 'AGENT'
      ? resolvedContext.customerAvatar
      : resolvedContext.agentAvatar
    : '';

  const isPreBookingInquiry = Boolean(resolvedContext && !resolvedContext.bookingId);
  const showOffPlatformHint = containsOffPlatformPaymentHint(inputText);

  return (
    <AnimatePresence>
      {isOpen && resolvedContext && (
        <div
          key="whatsapp-chat-drawer"
          className="fixed inset-0 z-[80] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Chat with ${counterpartName}`}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-sm"
          />

          {/* Responsive WhatsApp-style Panel (Full-screen on phone, sleek side pane on desktop) */}
          <motion.aside
            initial={prefersReducedMotion ? { opacity: 1 } : { x: '100%' }}
            animate={{ x: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { x: '100%' }}
            transition={{ type: 'spring', stiffness: 400, damping: 34 }}
            className="relative w-full sm:max-w-md md:max-w-[460px] h-[100dvh] sm:h-full bg-[#EFEAE2] dark:bg-[#0B141A] sm:border-l border-black/10 dark:border-white/10 shadow-2xl flex flex-col z-10 overflow-hidden"
          >
            {/* 1. WhatsApp-Style Top Header */}
            <header className="px-3 sm:px-4 py-2.5 sm:py-3 bg-white dark:bg-[#202C33] border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onClose();
                  }}
                  aria-label="Back"
                  className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#3B4A54] dark:text-[#D1D7DB] flex items-center justify-center shrink-0 transition-colors active:scale-90 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                {/* Strictly circular avatar */}
                <div className="relative w-10 h-10 rounded-full aspect-square shrink-0">
                  {counterpartAvatar ? (
                    <img
                      src={counterpartAvatar}
                      alt={counterpartName}
                      className="w-full h-full rounded-full aspect-square object-cover"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full aspect-square bg-brand-interactive text-white font-bold text-sm flex items-center justify-center">
                      {counterpartName ? counterpartName.charAt(0).toUpperCase() : 'S'}
                    </div>
                  )}
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#202C33]"
                  />
                </div>

                <div className="min-w-0">
                  <h3 className="font-bold text-[15px] sm:text-base text-[#111B21] dark:text-[#E9EDEF] leading-tight truncate">
                    {counterpartName}
                  </h3>
                  <p className="text-[11.5px] text-[#667781] dark:text-[#8696A0] truncate mt-0.5">
                    {resolvedContext.serviceName
                      ? resolvedContext.serviceName
                      : resolvedContext.bookingId
                        ? formatHumanDateTime(resolvedContext.date, resolvedContext.time)
                        : 'Verified specialist'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    void loadMessages(false);
                  }}
                  title="Refresh messages"
                  aria-label="Refresh messages"
                  className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#54656F] dark:text-[#AEBAC1] flex items-center justify-center transition-colors active:scale-90 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close chat"
                  className="hidden sm:flex w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#54656F] dark:text-[#AEBAC1] items-center justify-center transition-colors active:scale-90 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </header>

            {/* 2. Subtle Context Strip (Appointment Date OR Quick Book Action) */}
            {resolvedContext.bookingId ? (
              <div className="px-4 py-2 bg-white/80 dark:bg-[#182229]/90 backdrop-blur-sm border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between text-xs text-[#54656F] dark:text-[#AEBAC1] shrink-0">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Calendar className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                  <span className="truncate">
                    {formatHumanDateTime(resolvedContext.date, resolvedContext.time)}
                  </span>
                </span>
                {typeof resolvedContext.price === 'number' && resolvedContext.price > 0 && (
                  <span className="font-bold text-[#111B21] dark:text-white tabular-nums shrink-0 ml-2">
                    ₦{resolvedContext.price.toLocaleString()}
                  </span>
                )}
              </div>
            ) : (
              currentUserRole === 'CUSTOMER' &&
              resolvedContext.serviceId && (
                <div className="px-4 py-2 bg-white/85 dark:bg-[#182229]/95 backdrop-blur-sm border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#111B21] dark:text-white truncate">
                      {resolvedContext.serviceName || 'Ready to book?'}
                    </p>
                    {typeof resolvedContext.price === 'number' && resolvedContext.price > 0 && (
                      <p className="text-[11px] text-[#667781] dark:text-[#8696A0] tabular-nums">
                        From ₦{resolvedContext.price.toLocaleString()}
                      </p>
                    )}
                  </div>
                  <Link
                    to={`/book/${resolvedContext.serviceId}`}
                    onClick={() => {
                      triggerHaptic(10);
                      onClose();
                    }}
                    className="shrink-0 min-h-[36px] px-4 py-1.5 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-semibold inline-flex items-center gap-1 transition-all active:scale-95"
                  >
                    <span>Book Now</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )
            )}

            {/* 3. WhatsApp-Style Messages Stream */}
            <div
              data-lenis-prevent
              className="flex-1 px-3 sm:px-4 py-4 overflow-y-auto overscroll-contain space-y-1.5 relative"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(108, 53, 166, 0.05) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              {loading && combinedMessages.length === 0 ? (
                <div className="h-full flex items-center justify-center">
                  <div className="w-7 h-7 border-2 border-brand-interactive/30 border-t-brand-interactive rounded-full animate-spin" />
                </div>
              ) : combinedMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-5">
                  <div className="w-12 h-12 rounded-full aspect-square bg-white dark:bg-[#202C33] text-brand-interactive shadow-sm flex items-center justify-center mb-3">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-[15px] text-[#111B21] dark:text-[#E9EDEF] mb-1">
                    {isPreBookingInquiry
                      ? `Say hello to ${resolvedContext.agentName}`
                      : `Message ${counterpartName}`}
                  </h4>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0] max-w-xs leading-relaxed">
                    {isPreBookingInquiry
                      ? 'Ask about styling details, hair or product prep, or open time slots before you book.'
                      : 'Share arrival notes, gate access codes, or styling preferences directly here.'}
                  </p>

                  {isPreBookingInquiry && currentUserRole === 'CUSTOMER' && !isAdminAudit && (
                    <div className="mt-5 w-full max-w-xs space-y-2">
                      {PRE_BOOKING_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void handleSendText(prompt)}
                          className="w-full text-left px-4 py-2.5 rounded-full bg-white dark:bg-[#202C33] hover:bg-brand-interactive/10 text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] shadow-sm transition-all active:scale-[0.98] cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                combinedMessages.map((msg, idx) => {
                  const currentDayLabel = formatChatDayDivider(msg.createdAt);
                  const prevDayLabel =
                    idx > 0 ? formatChatDayDivider(combinedMessages[idx - 1].createdAt) : '';
                  const showDayDivider = currentDayLabel && currentDayLabel !== prevDayLabel;

                  const dayPill = showDayDivider ? (
                    <div className="flex justify-center my-3">
                      <span className="px-3 py-1 rounded-full bg-white/90 dark:bg-[#182229] text-[11px] font-semibold text-[#54656F] dark:text-[#8696A0] shadow-sm">
                        {currentDayLabel}
                      </span>
                    </div>
                  ) : null;

                  if (msg.messageType === 'system') {
                    return (
                      <React.Fragment key={msg.id}>
                        {dayPill}
                        <div className="flex justify-center my-2">
                          <div className="max-w-[88%] px-3.5 py-1.5 rounded-xl bg-white/90 dark:bg-[#182229] text-[11.5px] font-medium text-[#54656F] dark:text-[#AEBAC1] text-center shadow-sm leading-relaxed">
                            {msg.message}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  }

                  const isMe = !isAdminAudit && msg.senderId === currentUserId;
                  const prevMsg = idx > 0 ? combinedMessages[idx - 1] : null;
                  const sameSenderAsPrev =
                    Boolean(prevMsg) &&
                    prevMsg?.messageType !== 'system' &&
                    prevMsg?.senderId === msg.senderId &&
                    !showDayDivider;

                  const formattedTime = new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  });
                  const isFailed = msg.deliveryState === 'failed';
                  const isSending = msg.deliveryState === 'sending';

                  return (
                    <React.Fragment key={msg.id}>
                      {dayPill}
                      <motion.div
                        initial={
                          prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.98 }
                        }
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} ${
                          sameSenderAsPrev ? 'mt-0.5' : 'mt-2.5'
                        }`}
                      >
                        <div
                          className={`relative max-w-[82%] sm:max-w-[78%] px-3.5 pt-2 pb-2 text-[13.5px] sm:text-sm leading-relaxed break-words shadow-[0_1px_1.5px_rgba(0,0,0,0.08)] ${
                            isFailed
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-100 rounded-2xl rounded-tr-sm'
                              : isMe
                                ? `bg-[#EAE0FA] dark:bg-[#4B2675] text-[#111B21] dark:text-white rounded-2xl ${
                                    sameSenderAsPrev ? '' : 'rounded-tr-sm'
                                  }`
                                : `bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] rounded-2xl ${
                                    sameSenderAsPrev ? '' : 'rounded-tl-sm'
                                  }`
                          }`}
                        >
                          {isAdminAudit && !sameSenderAsPrev && (
                            <span className="block text-[10.5px] font-bold text-brand-interactive dark:text-brand-accent mb-0.5">
                              {msg.senderName || msg.senderRole} ({msg.senderRole})
                            </span>
                          )}

                          <span>{msg.message}</span>

                          {/* WhatsApp-style inline timestamp + read ticks */}
                          <span className="inline-flex items-center gap-1 float-right ml-2.5 mt-1.5 translate-y-0.5 text-[10px] leading-none select-none text-[#667781] dark:text-white/60">
                            <span className="tabular-nums">{formattedTime}</span>
                            {isMe &&
                              (isFailed ? (
                                <AlertCircle className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                              ) : isSending ? (
                                <Clock className="w-3 h-3 opacity-70" />
                              ) : msg.readAt ? (
                                <CheckCheck className="w-3.5 h-3.5 text-[#34B7F1] dark:text-[#53BDEB]" />
                              ) : (
                                <Check className="w-3.5 h-3.5 opacity-75" />
                              ))}
                          </span>
                        </div>

                        {isMe && isFailed && (
                          <button
                            type="button"
                            onClick={() => void handleRetryItem(msg.clientMessageId)}
                            className="mt-1 mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Tap to retry</span>
                          </button>
                        )}
                      </motion.div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Subtle inline hint only when user types off-platform bank info */}
            {showOffPlatformHint && !isAdminAudit && (
              <div className="mx-3 mb-2 px-3.5 py-2 rounded-2xl bg-amber-500/15 text-amber-900 dark:text-amber-200 text-[11px] leading-snug shrink-0">
                Keep payments inside Everything Beauty so your booking stays protected.
              </div>
            )}

            {error && (
              <div className="mx-3 mb-2 p-2.5 bg-rose-500/15 text-rose-700 dark:text-rose-200 rounded-2xl text-xs flex items-center gap-2 shrink-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* 4. WhatsApp-Style Floating Pill Composer */}
            {isAdminAudit ? (
              <div className="px-4 py-3 bg-[#F0F2F5] dark:bg-[#202C33] text-center text-xs font-semibold text-[#667781] dark:text-[#8696A0] shrink-0">
                Read-only view
              </div>
            ) : (
              <form
                onSubmit={handleSend}
                className="px-2.5 sm:px-3 py-2.5 bg-[#EFEAE2] dark:bg-[#0B141A] shrink-0"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={2000}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={`Message ${counterpartName}...`}
                    className="flex-1 min-h-[46px] px-4 py-2.5 bg-white dark:bg-[#202C33] rounded-full text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] shadow-sm outline-none focus:ring-2 focus:ring-brand-interactive/30"
                  />
                  <motion.button
                    type="submit"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                    disabled={!inputText.trim()}
                    aria-label="Send message"
                    className="w-11 h-11 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white disabled:opacity-40 transition-all shadow-md flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4 translate-x-[0.5px]" />
                  </motion.button>
                </div>
              </form>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};

export default BookingChatDrawer;
