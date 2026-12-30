import { supabase } from '../lib/supabase';
import { Booking, BookingStatus } from '../types';
import { consumeClientRateLimit } from './rateLimitService';

export interface SupportThread {
  id: string;
  userId: string;
  userRole: 'CUSTOMER' | 'AGENT';
  userName: string;
  userEmail?: string;
  status: 'open' | 'waiting_on_user' | 'resolved';
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadForAdmin: number;
  unreadForUser: number;
  createdAt: string;
}

export interface SupportMessage {
  id: string;
  threadId: string;
  senderId?: string;
  senderRole: 'USER' | 'SUPPORT' | 'ADMIN';
  senderName: string;
  message: string;
  createdAt: string;
}

export interface SupportContextSnapshot {
  userRole: 'CUSTOMER' | 'AGENT';
  userName: string;
  bookings: Booking[];
  verificationStatus?: string;
  isWithinTwoHourHold?: boolean;
}

export async function getOrCreateSupportThread(params: {
  userId: string;
  userRole: 'CUSTOMER' | 'AGENT';
  userName: string;
  userEmail?: string;
}): Promise<SupportThread | null> {
  try {
    const { data: existing } = await supabase
      .from('support_threads')
      .select('*')
      .eq('user_id', params.userId)
      .maybeSingle();

    if (existing) {
      return mapThread(existing);
    }

    const { data: created, error } = await supabase
      .from('support_threads')
      .insert({
        user_id: params.userId,
        user_role: params.userRole,
        user_name: params.userName || 'Member',
        user_email: params.userEmail || null,
        status: 'open',
        last_message_preview: 'Support conversation started',
        last_message_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error || !created) return null;
    return mapThread(created);
  } catch {
    return null;
  }
}

export async function getSupportMessages(threadId: string): Promise<SupportMessage[]> {
  try {
    const { data, error } = await supabase
      .from('support_messages')
      .select('*')
      .eq('thread_id', threadId)
      .order('created_at', { ascending: true })
      .limit(200);

    if (error || !data) return [];
    return data.map(mapMessage);
  } catch {
    return [];
  }
}

export async function sendSupportMessage(params: {
  threadId: string;
  senderId: string;
  senderRole: 'USER' | 'SUPPORT' | 'ADMIN';
  senderName: string;
  message: string;
  nextStatus?: 'open' | 'waiting_on_user' | 'resolved';
}): Promise<SupportMessage | null> {
  try {
    const clean = params.message.trim();
    if (!clean) return null;

    if (params.senderRole === 'USER') {
      const limit = consumeClientRateLimit({
        bucket: `support:msg:${params.senderId}`,
        maxHits: 12,
        windowSeconds: 300,
        actionLabel: 'send support messages',
      });
      if (!limit.allowed) {
        return null;
      }
    }

    const { data, error } = await supabase
      .from('support_messages')
      .insert({
        thread_id: params.threadId,
        sender_id: params.senderRole === 'SUPPORT' ? null : params.senderId,
        sender_role: params.senderRole,
        sender_name: params.senderName,
        message: clean,
      })
      .select('*')
      .single();

    if (error || !data) return null;

    const nowIso = new Date().toISOString();
    const threadPatch: Record<string, unknown> = {
      last_message_preview: clean.slice(0, 140),
      last_message_at: nowIso,
      updated_at: nowIso,
      status: params.nextStatus || (params.senderRole === 'ADMIN' ? 'waiting_on_user' : 'open'),
    };

    if (params.senderRole === 'USER') {
      threadPatch.unread_for_admin = 1;
    } else if (params.senderRole === 'ADMIN') {
      threadPatch.unread_for_admin = 0;
      threadPatch.unread_for_user = 1;
    }

    await supabase
      .from('support_threads')
      .update(threadPatch)
      .eq('id', params.threadId);

    return mapMessage(data);
  } catch {
    return null;
  }
}

export async function markSupportThreadRead(
  threadId: string,
  viewer: 'USER' | 'ADMIN'
): Promise<void> {
  try {
    await supabase
      .from('support_threads')
      .update(viewer === 'ADMIN' ? { unread_for_admin: 0 } : { unread_for_user: 0 })
      .eq('id', threadId);
  } catch {
    // Ignore non-critical read-receipt failures
  }
}

export async function updateSupportThreadStatus(
  threadId: string,
  status: 'open' | 'waiting_on_user' | 'resolved'
): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('support_threads')
      .update({ status, updated_at: new Date().toISOString(), unread_for_admin: 0 })
      .eq('id', threadId)
      .select('id');
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

export async function listAllSupportThreadsForAdmin(): Promise<SupportThread[]> {
  try {
    const { data, error } = await supabase
      .from('support_threads')
      .select('*')
      .order('last_message_at', { ascending: false })
      .limit(100);

    if (error || !data) return [];
    return data.map(mapThread);
  } catch {
    return [];
  }
}

export function subscribeToSupportMessages(
  threadId: string,
  onNewMessage: (msg: SupportMessage) => void
): () => void {
  const channel = supabase
    .channel(`support-msg-${threadId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'support_messages',
        filter: `thread_id=eq.${threadId}`,
      },
      (payload) => {
        if (payload.new) {
          onNewMessage(mapMessage(payload.new));
        }
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

/**
 * Generates an immediate, account-aware, human-toned response for common questions.
 * Returns null if the message needs a live human teammate from AdminDashboard.
 */
export function buildAccountAwareSupportReply(
  userText: string,
  ctx: SupportContextSnapshot
): { reply: string; escalateToFounder: boolean } {
  const q = userText.toLowerCase();
  const first = (ctx.userName || 'there').split(' ')[0];

  // Explicit request for a person, complaint, or dispute -> escalate cleanly
  if (
    /\b(human|person|manager|founder|scam|fraud|complain|dispute|rude|late|no show|didn'?t show|refund failed|stuck)\b/i.test(
      q
    )
  ) {
    return {
      escalateToFounder: true,
      reply: `Thanks for flagging this, ${first}. I have passed your message straight to our support lead so we can look into your account and reply to you right here shortly.`,
    };
  }

  if (ctx.userRole === 'AGENT') {
    if (/\b(payout|withdraw|money|earning|balance|2 ?hour|2hr|bank)\b/i.test(q)) {
      return {
        escalateToFounder: false,
        reply:
          'Completed session earnings unlock automatically 2 hours after you mark a visit completed. Once unlocked, head to your Earnings tab to withdraw straight to your Nigerian bank or wallet.',
      };
    }
    if (/\b(verify|verification|pending|approve|badge)\b/i.test(q)) {
      const statusText = (ctx.verificationStatus || 'pending').toLowerCase();
      if (statusText === 'verified') {
        return {
          escalateToFounder: false,
          reply: `Your profile is already verified, ${first}. Your services are visible to customers and ready for bookings.`,
        };
      }
      return {
        escalateToFounder: true,
        reply: `Your beauty agent application is currently ${statusText}. Our verification team reviews profiles daily, and I have flagged yours for a quick check right here.`,
      };
    }
    if (/\b(service|delete|edit|price|photo|video)\b/i.test(q)) {
      return {
        escalateToFounder: false,
        reply:
          'You can add, edit, or delete your services anytime from the My Services tab in your Beauty Agent Dashboard. If you want to adjust prices on an upcoming booking, message the customer first in your Messages tab.',
      };
    }
    return {
      escalateToFounder: true,
      reply: `Got it, ${first}. Our beauty agent support team has your message and will reply right here shortly.`,
    };
  }

  // CUSTOMER RESPONSES (Account-aware!)
  if (/\b(refund|money back|opay|palmpay|bank)\b/i.test(q)) {
    const readyRefund = ctx.bookings.find(
      (b) =>
        b.paymentStatus === 'refund_pending' ||
        (b.status === BookingStatus.CANCELLED && b.paymentStatus === 'paid')
    );
    if (readyRefund) {
      const ngn =
        typeof readyRefund.amountPaidKobo === 'number' && readyRefund.amountPaidKobo > 0
          ? Math.round(readyRefund.amountPaidKobo / 100)
          : Math.round(readyRefund.price || 0);
      return {
        escalateToFounder: false,
        reply: `Good news, ${first} — your ₦${ngn.toLocaleString()} refund for "${readyRefund.serviceName}" is ready right now. Open Receipts in your dashboard and tap Claim Instant Refund to send it straight to your bank, OPay, or PalmPay.`,
      };
    }
    const refunded = ctx.bookings.find((b) => b.paymentStatus === 'refunded');
    if (refunded) {
      return {
        escalateToFounder: false,
        reply: `Your refund for "${refunded.serviceName}" has already been processed${refunded.refundReference ? ` (Ref: ${refunded.refundReference})` : ''}. If it has not reflected yet, reply with your bank name and we will trace it right away.`,
      };
    }
    return {
      escalateToFounder: false,
      reply:
        'Any paid appointment cancelled at least 4 hours before start (or declined by the beauty agent) unlocks an instant, zero-deduction refund in your Receipts tab.',
    };
  }

  if (/\b(reschedule|cancel|change time|change date|move)\b/i.test(q)) {
    const active = ctx.bookings.find(
      (b) => b.status === BookingStatus.CONFIRMED || b.status === BookingStatus.PENDING
    );
    if (active) {
      return {
        escalateToFounder: false,
        reply: `You can reschedule or cancel your "${active.serviceName}" visit with ${active.agentName} directly from your Visits tab. Cancelling more than 4 hours ahead carries zero fee.`,
      };
    }
    return {
      escalateToFounder: false,
      reply:
        'You can reschedule or cancel any active appointment right from your Visits tab — just tap the appointment row to adjust the date or time.',
    };
  }

  if (/\b(pay|payment|paystack|card|transfer|declined)\b/i.test(q)) {
    return {
      escalateToFounder: false,
      reply:
        'All payments go through Paystack (Card, Bank Transfer, USSD, or OPay) and stay protected until your beauty session is completed. If a card attempt declined, try Pay with Transfer or OPay in the Paystack window.',
    };
  }

  if (/\b(message|chat|call|phone|contact|reach)\b/i.test(q)) {
    return {
      escalateToFounder: false,
      reply:
        'To protect everyone on Everything Beauty, you can message any beauty agent directly inside the app — open your Chats tab or tap Chat on any service or appointment.',
    };
  }

  return {
    escalateToFounder: true,
    reply: `Thanks for reaching out, ${first}. Our team has received your message and will reply to you right here shortly.`,
  };
}

function mapThread(row: any): SupportThread {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    userRole: row.user_role === 'AGENT' ? 'AGENT' : 'CUSTOMER',
    userName: String(row.user_name || 'Member'),
    userEmail: row.user_email || undefined,
    status:
      row.status === 'resolved' || row.status === 'waiting_on_user' ? row.status : 'open',
    lastMessagePreview: String(row.last_message_preview || ''),
    lastMessageAt: String(row.last_message_at || row.created_at),
    unreadForAdmin: Number(row.unread_for_admin || 0),
    unreadForUser: Number(row.unread_for_user || 0),
    createdAt: String(row.created_at),
  };
}

function mapMessage(row: any): SupportMessage {
  return {
    id: String(row.id),
    threadId: String(row.thread_id),
    senderId: row.sender_id ? String(row.sender_id) : undefined,
    senderRole:
      row.sender_role === 'ADMIN' || row.sender_role === 'SUPPORT'
        ? row.sender_role
        : 'USER',
    senderName: String(row.sender_name || 'Support'),
    message: String(row.message || ''),
    createdAt: String(row.created_at),
  };
}
