import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  X,
  Send,
  Headphones,
  Check,
  CheckCheck,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';
import { Booking } from '../types';
import {
  SupportThread,
  SupportMessage,
  getOrCreateSupportThread,
  getSupportMessages,
  sendSupportMessage,
  markSupportThreadRead,
  updateSupportThreadStatus,
  subscribeToSupportMessages,
  buildAccountAwareSupportReply,
} from '../services/supportService';
import { formatChatDayDivider } from '../services/dateFormatter';

interface SupportDeskDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string;
  userName?: string;
  userEmail?: string;
  userRole?: 'CUSTOMER' | 'AGENT' | 'ADMIN';
  bookings?: Booking[];
  verificationStatus?: string;
  /** When opened by Founder/Admin from AdminDashboard Support Inbox */
  adminTargetThread?: SupportThread | null;
  onAdminThreadUpdated?: () => void;
}

const CUSTOMER_TOPICS = [
  'Track my refund',
  'Reschedule or cancel a visit',
  'Payment or Paystack question',
  'I need someone to check my booking',
] as const;

const AGENT_TOPICS = [
  'When do payouts unlock?',
  'Check my verification status',
  'Help managing my services',
] as const;

const triggerHaptic = (ms = 10) => {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore browser haptic blocks
    }
  }
};

const SupportDeskDrawer: React.FC<SupportDeskDrawerProps> = ({
  isOpen,
  onClose,
  userId,
  userName = 'Friend',
  userEmail,
  userRole = 'CUSTOMER',
  bookings = [],
  verificationStatus,
  adminTargetThread = null,
  onAdminThreadUpdated,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isAdminView = userRole === 'ADMIN' && Boolean(adminTargetThread);

  const [thread, setThread] = useState<SupportThread | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [inputText, setInputText] = useState('');
  const [resolving, setResolving] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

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

  const loadConversation = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    try {
      if (isAdminView && adminTargetThread) {
        setThread(adminTargetThread);
        const list = await getSupportMessages(adminTargetThread.id);
        setMessages(list);
        await markSupportThreadRead(adminTargetThread.id, 'ADMIN');
      } else if (userId && userRole !== 'ADMIN') {
        const t = await getOrCreateSupportThread({
          userId,
          userRole,
          userName,
          userEmail,
        });
        setThread(t);
        if (t) {
          const list = await getSupportMessages(t.id);
          setMessages(list);
          await markSupportThreadRead(t.id, 'USER');
        }
      } else {
        setThread(null);
        setMessages([]);
      }
    } finally {
      setLoading(false);
    }
  }, [isOpen, isAdminView, adminTargetThread, userId, userRole, userName, userEmail]);

  useEffect(() => {
    void loadConversation();
  }, [loadConversation]);

  useEffect(() => {
    if (!isOpen || !thread?.id) return;
    const unsub = subscribeToSupportMessages(thread.id, (incoming) => {
      setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
      if (isAdminView && incoming.senderRole === 'USER') {
        void markSupportThreadRead(thread.id, 'ADMIN');
      } else if (!isAdminView && incoming.senderRole === 'ADMIN') {
        void markSupportThreadRead(thread.id, 'USER');
      }
    });
    return unsub;
  }, [isOpen, thread?.id, isAdminView]);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, isTyping, scrollToBottom]);

  const handleSendText = async (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    triggerHaptic(10);
    setInputText('');

    // Admin / Founder replying to a customer or specialist
    if (isAdminView && thread && userId) {
      const sent = await sendSupportMessage({
        threadId: thread.id,
        senderId: userId,
        senderRole: 'ADMIN',
        senderName: 'Everything Beauty Support',
        message: clean,
        nextStatus: 'waiting_on_user',
      });
      if (sent) {
        setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
        onAdminThreadUpdated?.();
      }
      return;
    }

    // Guest mode on /faq (in-memory helpful reply)
    if (!userId || !thread) {
      const userLocal: SupportMessage = {
        id: `local-u-${Date.now()}`,
        threadId: 'guest',
        senderRole: 'USER',
        senderName: userName,
        message: clean,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userLocal]);
      setIsTyping(true);

      const { reply } = buildAccountAwareSupportReply(clean, {
        userRole: userRole === 'AGENT' ? 'AGENT' : 'CUSTOMER',
        userName,
        bookings,
        verificationStatus,
      });

      window.setTimeout(() => {
        setIsTyping(false);
        setMessages((prev) => [
          ...prev,
          {
            id: `local-s-${Date.now()}`,
            threadId: 'guest',
            senderRole: 'SUPPORT',
            senderName: 'Everything Beauty Support',
            message: reply,
            createdAt: new Date().toISOString(),
          },
        ]);
      }, 650);
      return;
    }

    // Signed-in Customer or Specialist (persisted to Supabase + instant first response)
    const sent = await sendSupportMessage({
      threadId: thread.id,
      senderId: userId,
      senderRole: 'USER',
      senderName: userName,
      message: clean,
      nextStatus: 'open',
    });

    if (sent) {
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
    }

    const { reply, escalateToFounder } = buildAccountAwareSupportReply(clean, {
      userRole: userRole === 'AGENT' ? 'AGENT' : 'CUSTOMER',
      userName,
      bookings,
      verificationStatus,
    });

    setIsTyping(true);
    window.setTimeout(async () => {
      setIsTyping(false);
      const supportMsg = await sendSupportMessage({
        threadId: thread.id,
        senderId: userId,
        senderRole: 'SUPPORT',
        senderName: 'Everything Beauty Support',
        message: reply,
        nextStatus: escalateToFounder ? 'open' : 'waiting_on_user',
      });
      if (supportMsg) {
        setMessages((prev) =>
          prev.some((m) => m.id === supportMsg.id) ? prev : [...prev, supportMsg]
        );
      }
    }, 650);
  };

  const handleResolveThread = async () => {
    if (!thread || resolving) return;
    setResolving(true);
    const ok = await updateSupportThreadStatus(thread.id, 'resolved');
    setResolving(false);
    if (ok) {
      setThread({ ...thread, status: 'resolved' });
      onAdminThreadUpdated?.();
    }
  };

  const topics = userRole === 'AGENT' ? AGENT_TOPICS : CUSTOMER_TOPICS;
  const headerTitle = isAdminView
    ? `${adminTargetThread?.userName || 'Member'} (${adminTargetThread?.userRole === 'AGENT' ? 'Specialist' : 'Customer'})`
    : 'Everything Beauty Support';

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          key="support-desk-overlay"
          className="fixed inset-0 z-[85] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={headerTitle}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-sm"
          />

          <motion.aside
            initial={prefersReducedMotion ? { opacity: 1 } : { x: '100%' }}
            animate={{ x: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { x: '100%' }}
            transition={{ type: 'spring', stiffness: 400, damping: 34 }}
            className="relative w-full sm:max-w-md md:max-w-[460px] h-[100dvh] sm:h-full bg-[#EFEAE2] dark:bg-[#0B141A] sm:border-l border-black/10 dark:border-white/10 shadow-2xl flex flex-col z-10 overflow-hidden"
          >
            {/* Header */}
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

                <div className="relative w-10 h-10 rounded-full aspect-square bg-brand-interactive text-white flex items-center justify-center shrink-0">
                  <Headphones className="w-5 h-5" />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#202C33]"
                  />
                </div>

                <div className="min-w-0">
                  <h3 className="font-bold text-[15px] sm:text-base text-[#111B21] dark:text-[#E9EDEF] leading-tight truncate">
                    {headerTitle}
                  </h3>
                  <p className="text-[11.5px] text-[#667781] dark:text-[#8696A0] truncate mt-0.5">
                    {isAdminView
                      ? adminTargetThread?.userEmail || `Status: ${thread?.status || 'open'}`
                      : isTyping
                        ? 'Typing...'
                        : 'Usually replies in a few minutes'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isAdminView && thread?.status !== 'resolved' && (
                  <button
                    type="button"
                    disabled={resolving}
                    onClick={() => void handleResolveThread()}
                    className="px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Resolve</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadConversation()}
                  aria-label="Refresh support chat"
                  className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#54656F] dark:text-[#AEBAC1] flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close support chat"
                  className="hidden sm:flex w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#54656F] dark:text-[#AEBAC1] items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </header>

            {/* Messages Stream */}
            <div
              data-lenis-prevent
              className="flex-1 px-3 sm:px-4 py-4 overflow-y-auto overscroll-contain space-y-2"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(108, 53, 166, 0.05) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              {loading && messages.length === 0 ? (
                <div className="h-full flex items-center justify-center">
                  <div className="w-7 h-7 border-2 border-brand-interactive/30 border-t-brand-interactive rounded-full animate-spin" />
                </div>
              ) : (
                <>
                  {messages.length === 0 && !isAdminView && (
                    <div className="py-6 flex flex-col items-center text-center">
                      <div className="max-w-xs px-4 py-3 rounded-2xl bg-white dark:bg-[#202C33] shadow-sm text-xs sm:text-sm text-[#111B21] dark:text-[#E9EDEF] leading-relaxed">
                        Hi {userName.split(' ')[0]}, how can we help with your appointment, refund, or account today?
                      </div>

                      <div className="mt-4 w-full max-w-xs space-y-2">
                        {topics.map((topic) => (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => void handleSendText(topic)}
                            className="w-full text-left px-4 py-2.5 rounded-full bg-white dark:bg-[#202C33] hover:bg-brand-interactive/10 text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] shadow-sm transition-all active:scale-[0.98] cursor-pointer"
                          >
                            {topic}
                          </button>
                        ))}
                      </div>

                      {!userId && (
                        <Link
                          to="/auth"
                          onClick={onClose}
                          className="mt-4 text-xs font-semibold text-brand-interactive hover:underline"
                        >
                          Sign in for account-specific help
                        </Link>
                      )}
                    </div>
                  )}

                  {messages.map((msg, idx) => {
                    const currentDay = formatChatDayDivider(msg.createdAt);
                    const prevDay =
                      idx > 0 ? formatChatDayDivider(messages[idx - 1].createdAt) : '';
                    const showDay = currentDay && currentDay !== prevDay;
                    const isMe = isAdminView
                      ? msg.senderRole === 'ADMIN' || msg.senderRole === 'SUPPORT'
                      : msg.senderRole === 'USER';

                    const formattedTime = new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                    });

                    return (
                      <React.Fragment key={msg.id}>
                        {showDay && (
                          <div className="flex justify-center my-2.5">
                            <span className="px-3 py-1 rounded-full bg-white/90 dark:bg-[#182229] text-[11px] font-semibold text-[#54656F] dark:text-[#8696A0] shadow-sm">
                              {currentDay}
                            </span>
                          </div>
                        )}
                        <motion.div
                          initial={
                            prefersReducedMotion
                              ? { opacity: 1 }
                              : { opacity: 0, y: 6, scale: 0.98 }
                          }
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                          className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[84%] sm:max-w-[78%] px-3.5 py-2 text-[13.5px] sm:text-sm leading-relaxed break-words shadow-[0_1px_1.5px_rgba(0,0,0,0.08)] rounded-2xl ${
                              isMe
                                ? 'bg-[#EAE0FA] dark:bg-[#4B2675] text-[#111B21] dark:text-white rounded-tr-sm'
                                : 'bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] rounded-tl-sm'
                            }`}
                          >
                            <span>{msg.message}</span>
                            <span className="inline-flex items-center gap-1 float-right ml-2.5 mt-1.5 translate-y-0.5 text-[10px] leading-none text-[#667781] dark:text-white/60">
                              <span className="tabular-nums">{formattedTime}</span>
                              {isMe &&
                                (msg.senderRole === 'ADMIN' ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-[#34B7F1]" />
                                ) : (
                                  <Check className="w-3.5 h-3.5 opacity-75" />
                                ))}
                            </span>
                          </div>
                        </motion.div>
                      </React.Fragment>
                    );
                  })}

                  {isTyping && (
                    <div className="flex items-start">
                      <div className="px-4 py-2.5 rounded-2xl rounded-tl-sm bg-white dark:bg-[#202C33] shadow-sm text-xs text-[#667781] dark:text-[#8696A0]">
                        Typing...
                      </div>
                    </div>
                  )}
                </>
              )}
              <div ref={endRef} />
            </div>

            {/* Floating Pill Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendText(inputText);
              }}
              className="px-2.5 sm:px-3 py-2.5 bg-[#EFEAE2] dark:bg-[#0B141A] shrink-0"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={2000}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={
                    isAdminView
                      ? `Reply to ${adminTargetThread?.userName || 'member'}...`
                      : 'Write a message to support...'
                  }
                  className="flex-1 min-h-[46px] px-4 py-2.5 bg-white dark:bg-[#202C33] rounded-full text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] shadow-sm outline-none focus:ring-2 focus:ring-brand-interactive/30"
                />
                <motion.button
                  type="submit"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                  disabled={!inputText.trim()}
                  aria-label="Send support message"
                  className="w-11 h-11 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white disabled:opacity-40 transition-all shadow-md flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Send className="w-4 h-4 translate-x-[0.5px]" />
                </motion.button>
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};

export default SupportDeskDrawer;
