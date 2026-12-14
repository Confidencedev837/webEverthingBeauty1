import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  X,
  Send,
  ShieldCheck,
  Lock,
  Clock,
  Calendar,
  Check,
  CheckCheck,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  ArrowUpRight,
} from 'lucide-react';
import { Booking, BookingMessage, ChatContextTarget } from '../types';
import {
  getUnifiedChatMessages,
  sendUnifiedChatMessage,
  subscribeToChatThread,
  markChatThreadRead,
} from '../services/supabaseService';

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
  /** Read-only evidence audit mode for Admin dispute resolution */
  readOnly?: boolean;
}

interface QueuedOutboxItem {
  clientMessageId: string;
  text: string;
  createdAt: string;
  failed: boolean;
}

const OUTBOX_STORAGE_PREFIX = 'eb_chat_outbox_v1_';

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

/** Detects raw 10-digit NUBAN account numbers or off-platform payment requests for inline escrow warning. */
function containsOffPlatformPaymentHint(text: string): boolean {
  if (!text) return false;
  if (/\b\d{10}\b/.test(text)) return true;
  return /\b(opay|moniepoint|kuda|palmpay|bank transfer|send to my account|pay outside|pay direct)\b/i.test(
    text
  );
}

const PRE_BOOKING_PROMPTS = [
  'Hi, are you available for an appointment this week?',
  'Do I need to provide hair extensions or products?',
  'Can you travel to my area for a home session?',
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

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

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

        // Prune any outbox item that has now been confirmed in serverMessages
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
            err instanceof Error ? err.message : 'Failed to load conversation history.'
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

      // Fallback background sync every 6 seconds alongside instant Realtime subscription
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

  // Live Supabase Realtime subscription on chat_messages for instant bidirectional delivery & read receipts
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

  // Merge confirmed server messages with any still-sending / failed local outbox items so zero messages vanish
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
    scrollToBottom();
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
        res.error || 'Message could not reach the server. Tap Retry on your message to resend.'
      );
    }
  };

  const handleSendText = async (rawText: string) => {
    const clean = rawText.trim();
    if (!resolvedContext || !clean || readOnly) return;

    if (!resolvedContext.customerId || !resolvedContext.agentId) {
      setError('Participant details are incomplete. Please refresh and try again.');
      return;
    }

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
    const found = outbox.find((item) => item.clientMessageId === clientMessageId);
    if (!found) return;
    syncOutbox((prev) =>
      prev.map((q) =>
        q.clientMessageId === clientMessageId ? { ...q, failed: false } : q
      )
    );
    await dispatchMessageItem({ ...found, failed: false });
  };

  if (!isOpen || !resolvedContext) return null;

  const isAdminAudit = readOnly || currentUserRole === 'ADMIN';
  const counterpartName = isAdminAudit
    ? `${resolvedContext.customerName} & ${resolvedContext.agentName}`
    : currentUserRole === 'AGENT'
      ? resolvedContext.customerName
      : resolvedContext.agentName;
  const counterpartAvatar =
    currentUserRole === 'AGENT'
      ? resolvedContext.customerAvatar
      : resolvedContext.agentAvatar;

  const isPreBookingInquiry = !resolvedContext.bookingId;
  const showOffPlatformHint = containsOffPlatformPaymentHint(inputText);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        />

        {/* Drawer Container */}
        <motion.aside
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          className="relative w-full max-w-lg h-full bg-brand-background dark:bg-[#121212] border-l border-[#E9ECEF] dark:border-[#2D2D2D] shadow-2xl flex flex-col z-10"
        >
          {/* Header — Strictly circular avatar ring */}
          <div className="p-4 sm:p-5 border-b border-[#E9ECEF] dark:border-[#2D2D2D] bg-brand-surface dark:bg-[#161616] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {counterpartAvatar ? (
                <img
                  src={counterpartAvatar}
                  alt={counterpartName}
                  className="w-11 h-11 rounded-full aspect-square object-cover border-2 border-brand-interactive/25 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-full aspect-square bg-brand-interactive/12 text-brand-interactive font-bold text-base flex items-center justify-center shrink-0">
                  {counterpartName ? counterpartName.charAt(0).toUpperCase() : 'S'}
                </div>
              )}

              <div className="min-w-0">
                <h3 className="font-serif font-bold text-base sm:text-lg text-[#1A1A1A] dark:text-white leading-tight truncate">
                  {counterpartName || 'Conversation'}
                </h3>
                <div className="flex items-center flex-wrap gap-1.5 text-xs text-[#6C757D] dark:text-[#A0A0A0] font-medium mt-0.5">
                  {resolvedContext.serviceName && (
                    <span className="text-brand-interactive font-semibold truncate max-w-[175px]">
                      {resolvedContext.serviceName}
                    </span>
                  )}
                  {resolvedContext.bookingStatus ? (
                    <>
                      {resolvedContext.serviceName && <span>·</span>}
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-brand-interactive/10 text-brand-interactive font-bold">
                        {resolvedContext.bookingStatus}
                      </span>
                    </>
                  ) : (
                    <>
                      {resolvedContext.serviceName && <span>·</span>}
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-brand-interactive/10 text-brand-interactive font-semibold">
                        Inquiry thread
                      </span>
                    </>
                  )}
                  {resolvedContext.paymentStatus === 'paid' && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 font-semibold">
                      Paid in Escrow
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void loadMessages(false)}
                title="Refresh conversation"
                aria-label="Refresh conversation"
                className="w-10 h-10 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[#6C757D] hover:text-brand-interactive flex items-center justify-center transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close chat"
                className="w-10 h-10 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[#6C757D] hover:text-[#1A1A1A] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Context Bar: Booking Date/Time OR Pre-Booking Conversion Strip */}
          {resolvedContext.bookingId ? (
            <div className="px-5 py-2.5 bg-brand-interactive/5 border-b border-brand-interactive/10 flex items-center justify-between text-xs text-[#6C757D] dark:text-[#A0A0A0]">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-brand-interactive" />
                  <span>{resolvedContext.date || 'Scheduled'}</span>
                </span>
                {resolvedContext.time && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-brand-interactive" />
                    <span>{resolvedContext.time}</span>
                  </span>
                )}
              </div>
              {typeof resolvedContext.price === 'number' && resolvedContext.price > 0 && (
                <span className="font-bold text-brand-primary dark:text-white tabular-nums">
                  ₦{resolvedContext.price.toLocaleString()}
                </span>
              )}
            </div>
          ) : (
            currentUserRole === 'CUSTOMER' &&
            resolvedContext.serviceId && (
              <div className="px-5 py-2.5 bg-brand-interactive/[0.06] border-b border-brand-interactive/12 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1A1A1A] dark:text-white truncate">
                    Ready to lock in your slot?
                  </p>
                  {typeof resolvedContext.price === 'number' && resolvedContext.price > 0 && (
                    <p className="text-[11px] text-[#6C757D] dark:text-[#A0A0A0] tabular-nums">
                      Service starts at ₦{resolvedContext.price.toLocaleString()}
                    </p>
                  )}
                </div>
                <Link
                  to={`/book/${resolvedContext.serviceId}`}
                  onClick={onClose}
                  className="shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>Book Now</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )
          )}

          {/* Permanent Evidence Notice */}
          <div className="px-4 py-2.5 mx-4 mt-3 bg-amber-500/10 dark:bg-amber-500/[0.07] border border-amber-500/20 rounded-2xl flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
              <strong className="font-bold">Permanent Platform Record:</strong> Messages cannot be edited or deleted and serve as official booking evidence. Keep all payments inside Everything Beauty for escrow protection.
            </p>
          </div>

          {/* Messages Stream */}
          <div
            data-lenis-prevent
            className="flex-grow p-4 sm:p-5 overflow-y-auto space-y-3.5 overscroll-contain"
          >
            {loading && combinedMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <div className="w-7 h-7 border-2 border-brand-interactive/30 border-t-brand-interactive rounded-full animate-spin" />
              </div>
            ) : combinedMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-5 text-[#6C757D] dark:text-[#A0A0A0]">
                <div className="w-12 h-12 rounded-full aspect-square bg-brand-interactive/10 text-brand-interactive flex items-center justify-center mb-3">
                  <Lock className="w-5 h-5" />
                </div>
                <h4 className="font-serif font-bold text-base text-[#1A1A1A] dark:text-white mb-1">
                  {isPreBookingInquiry
                    ? `Ask ${resolvedContext.agentName} a Question`
                    : 'Protected Session Thread'}
                </h4>
                <p className="text-xs max-w-xs leading-relaxed">
                  {isPreBookingInquiry
                    ? 'Ask about styling details, preparation, or availability. Your full conversation stays saved when you book.'
                    : 'Coordinate arrival notes, gate access codes, or styling preferences safely in one permanent record.'}
                </p>

                {isPreBookingInquiry && currentUserRole === 'CUSTOMER' && !isAdminAudit && (
                  <div className="mt-5 w-full max-w-xs space-y-2">
                    {PRE_BOOKING_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void handleSendText(prompt)}
                        className="w-full text-left px-3.5 py-2.5 rounded-xl bg-brand-surface dark:bg-[#1C1C1C] hover:bg-brand-interactive/10 border border-[#E6DFEE] dark:border-[#2A2A2A] text-xs font-medium text-[#1A1A1A] dark:text-white transition-colors cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              combinedMessages.map((msg) => {
                if (msg.messageType === 'system') {
                  return (
                    <div key={msg.id} className="flex justify-center my-2">
                      <div className="max-w-[90%] px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 text-center leading-relaxed">
                        {msg.message}
                      </div>
                    </div>
                  );
                }

                const isMe = !isAdminAudit && msg.senderId === currentUserId;
                const formattedTime = new Date(msg.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const isFailed = msg.deliveryState === 'failed';
                const isSending = msg.deliveryState === 'sending';

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                    className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-1.5 mb-1 px-1">
                      <span className="text-[11px] font-bold text-[#6C757D] dark:text-[#9CA3AF]">
                        {isMe
                          ? 'You'
                          : msg.senderName ||
                            (msg.senderRole === 'AGENT' ? 'Specialist' : 'Client')}
                      </span>
                      {isAdminAudit && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-interactive/10 text-brand-interactive font-semibold">
                          {msg.senderRole}
                        </span>
                      )}
                      <span className="text-[10px] text-[#9CA3AF]">· {formattedTime}</span>
                    </div>

                    <div
                      className={`max-w-[85%] sm:max-w-[78%] px-3.5 py-3 rounded-2xl text-xs sm:text-sm leading-relaxed break-words ${
                        isFailed
                          ? 'bg-rose-500/12 text-rose-800 dark:text-rose-200 border border-rose-500/30 rounded-tr-none'
                          : isMe
                            ? 'bg-[#6C35A6] text-white rounded-tr-none shadow-[0_4px_14px_rgba(108,53,166,0.24)]'
                            : 'bg-brand-surface dark:bg-[#1E1E1E] text-[#1A1A1A] dark:text-white border border-[#E9ECEF] dark:border-[#2D2D2D] rounded-tl-none'
                      }`}
                    >
                      {msg.message}
                    </div>

                    {isMe && (
                      <div className="flex items-center gap-1.5 text-[10px] text-[#8E8E93] mt-1 mr-1">
                        {isFailed ? (
                          <button
                            type="button"
                            onClick={() => void handleRetryItem(msg.clientMessageId)}
                            className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Not delivered · Tap to retry</span>
                          </button>
                        ) : isSending ? (
                          <span>Saving...</span>
                        ) : msg.readAt ? (
                          <span className="inline-flex items-center gap-1 text-brand-interactive dark:text-brand-accent font-medium">
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Read</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Check className="w-3 h-3 text-[#8E8E93]" />
                            <span>Recorded</span>
                          </span>
                        )}
                      </div>
                    )}
                  </motion.div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {showOffPlatformHint && !isAdminAudit && (
            <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/25 text-amber-800 dark:text-amber-200 text-[11px] leading-snug">
              Safety reminder: Direct bank transfers outside Everything Beauty are not covered by platform escrow or refund protection.
            </div>
          )}

          {error && (
            <div className="mx-4 mb-2 p-2.5 bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-300 rounded-xl text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Chat Input (Hidden in Admin Read-Only Evidence Mode) */}
          {isAdminAudit ? (
            <div className="p-4 border-t border-[#E9ECEF] dark:border-[#2D2D2D] bg-brand-surface dark:bg-[#161616] text-center text-xs font-semibold text-[#6C757D]">
              Read-only Admin Dispute Evidence Transcript
            </div>
          ) : (
            <form
              onSubmit={handleSend}
              className="p-3.5 sm:p-4 border-t border-[#E9ECEF] dark:border-[#2D2D2D] bg-brand-surface dark:bg-[#161616]"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={2000}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={`Message ${counterpartName || 'specialist'}...`}
                  className="flex-grow min-h-[44px] px-3.5 py-2.5 bg-brand-background dark:bg-[#0D0D0D] border border-[#E9ECEF] dark:border-[#2D2D2D] rounded-2xl text-xs sm:text-sm outline-none focus:border-brand-interactive transition-colors text-[#1A1A1A] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  aria-label="Send message"
                  className="min-w-[44px] min-h-[44px] p-3 bg-brand-interactive hover:bg-[#5B2B8E] text-white rounded-2xl active:scale-95 disabled:opacity-40 transition-all shadow-md shadow-brand-interactive/25 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}
        </motion.aside>
      </div>
    </AnimatePresence>
  );
};

export default BookingChatDrawer;
