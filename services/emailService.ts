import { supabase } from '../lib/supabase';
import { BookingStatus } from '../types';

export type EmailTemplateType =
  | 'BOOKING_CREATED_CLIENT'
  | 'BOOKING_CREATED_AGENT'
  | 'BOOKING_STATUS_UPDATE'
  | 'BOOKING_REMINDER'
  | 'BOOKING_COMPLETION_CODE'
  | 'ADMIN_ALERT'
  | 'ADMIN_DIRECT_NOTE'
  | 'AGENT_VERIFIED'
  | 'AGENT_REJECTED'
  | 'AGENT_ACCOUNT_UPGRADED'
  | 'WELCOME_CLIENT'
  | 'WELCOME_AGENT'
  | 'COMPLETE_PROFILE_NUDGE'
  | 'SOCIAL_PROFILE_VIEW'
  | 'SOCIAL_SERVICE_LIKE'
  | 'SOCIAL_SERVICE_MILESTONE'
  | 'SOCIAL_ENGAGEMENT_DIGEST'
  | 'PROMO_CAMPAIGN'
  | 'CONTACT_MESSAGE';

const DIRECT_SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string) || 'https://oldcuvmiwnvrtypnxwou.supabase.co';
const SUPABASE_BASE_URL =
  typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}/api/eb`
    : DIRECT_SUPABASE_URL;
const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || 'sb_publishable_5_65_nDIk9Y8yLmK8-IOIg_OSQPGEMc';

const EMAIL_EDGE_URL = `${SUPABASE_BASE_URL}/functions/v1/send-email`;

async function dispatchEmailEdge(body: {
  to?: string | string[];
  recipientUserId?: string;
  template: EmailTemplateType;
  data: Record<string, unknown>;
  replyTo?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const validDirect = (Array.isArray(body.to) ? body.to : [body.to]).filter(
    (e): e is string => typeof e === 'string' && e.includes('@')
  );

  if (validDirect.length === 0 && !body.recipientUserId) {
    return { sent: false, reason: 'No valid recipient email or userId.' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const bearer = sessionData?.session?.access_token || SUPABASE_ANON_KEY;

    const response = await fetch(EMAIL_EDGE_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        ...(validDirect.length > 0
          ? { to: validDirect.length === 1 ? validDirect[0] : validDirect }
          : {}),
        ...(body.recipientUserId ? { recipientUserId: body.recipientUserId } : {}),
        ...(body.replyTo ? { replyTo: body.replyTo } : {}),
        template: body.template,
        data: body.data,
      }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result?.success === false) {
      return { sent: false, reason: result?.warning || result?.error?.message || `HTTP ${response.status}` };
    }
    return { sent: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Network error sending email';
    return { sent: false, reason: message };
  } finally {
    clearTimeout(timeoutId);
  }
}

const ACTIVITY_EDGE_URL = `${SUPABASE_BASE_URL}/functions/v1/record-service-activity`;

/**
 * Records a privacy-safe view/like/save event with viewer city/area resolved server-side from IP
 * (or Vercel geo headers via /api/eb) so Beauty Agents receive 1-3x daily location-rich digests.
 */
export async function recordServiceActivity(params: {
  serviceId: string;
  eventType: 'view' | 'like' | 'save';
  viewerUserId?: string;
  viewerAreaHint?: string;
}): Promise<void> {
  if (!params.serviceId) return;
  try {
    await fetch(ACTIVITY_EDGE_URL, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({
        serviceId: params.serviceId,
        eventType: params.eventType,
        ...(params.viewerUserId ? { viewerUserId: params.viewerUserId } : {}),
        ...(params.viewerAreaHint ? { viewerAreaHint: params.viewerAreaHint } : {}),
      }),
    });
  } catch {
    // Non-blocking analytics call; never disrupt user browsing
  }
}

export async function sendTemplatedEmail(
  to: string | string[],
  template: EmailTemplateType,
  data: Record<string, unknown> = {}
): Promise<{ sent: boolean; reason?: string }> {
  return dispatchEmailEdge({ to, template, data });
}

export async function sendBookingCreatedEmails(params: {
  bookingId?: string;
  customerId?: string;
  customerEmail?: string | null;
  customerName: string;
  agentId?: string;
  agentEmail?: string | null;
  agentName: string;
  serviceName: string;
  serviceImage?: string;
  date: string;
  time: string;
  address: string;
  addressTypeLabel?: string;
  totalAmount: number;
  isPaid?: boolean;
}): Promise<void> {
  const sharedData = {
    bookingId: params.bookingId,
    customerName: params.customerName,
    agentName: params.agentName,
    serviceName: params.serviceName,
    serviceImage: params.serviceImage,
    date: params.date,
    time: params.time,
    address: params.address,
    addressTypeLabel: params.addressTypeLabel,
    totalAmount: params.totalAmount,
    isPaid: params.isPaid ?? true,
  };

  await Promise.allSettled([
    dispatchEmailEdge({
      to: params.customerEmail || undefined,
      recipientUserId: params.customerId,
      template: 'BOOKING_CREATED_CLIENT',
      data: sharedData,
    }),
    dispatchEmailEdge({
      to: params.agentEmail || undefined,
      recipientUserId: params.agentId,
      template: 'BOOKING_CREATED_AGENT',
      data: sharedData,
    }),
  ]);
}

export async function sendBookingStatusEmail(params: {
  bookingId: string;
  status: BookingStatus;
  customerId?: string;
  customerEmail?: string | null;
  customerName: string;
  agentName: string;
  serviceName: string;
  date: string;
  time: string;
}): Promise<void> {
  await dispatchEmailEdge({
    to: params.customerEmail || undefined,
    recipientUserId: params.customerId,
    template: 'BOOKING_STATUS_UPDATE',
    data: {
      bookingId: params.bookingId,
      status: params.status,
      customerName: params.customerName,
      agentName: params.agentName,
      serviceName: params.serviceName,
      date: params.date,
      time: params.time,
    },
  });
}

/** Notifies the specialist by email when a customer cancels an active booking. */
export async function notifySpecialistBookingCancelled(params: {
  bookingId: string;
  agentId: string;
  agentName: string;
  customerName: string;
  serviceName: string;
  date: string;
  time: string;
}): Promise<void> {
  if (!params.agentId) return;
  await dispatchEmailEdge({
    recipientUserId: params.agentId,
    template: 'BOOKING_STATUS_UPDATE',
    data: {
      bookingId: params.bookingId,
      status: BookingStatus.CANCELLED,
      customerName: params.customerName,
      agentName: params.agentName,
      serviceName: params.serviceName,
      date: params.date,
      time: params.time,
    },
  });
}

/** Notifies the specialist by email when a customer reschedules a booking to a new date/time. */
export async function notifySpecialistBookingRescheduled(params: {
  bookingId: string;
  agentId: string;
  agentName: string;
  customerName: string;
  serviceName: string;
  newDate: string;
  newTime: string;
}): Promise<void> {
  if (!params.agentId) return;
  await dispatchEmailEdge({
    recipientUserId: params.agentId,
    template: 'BOOKING_STATUS_UPDATE',
    data: {
      bookingId: params.bookingId,
      status: BookingStatus.PENDING,
      customerName: params.customerName,
      agentName: params.agentName,
      serviceName: `${params.serviceName} (Rescheduled)`,
      date: params.newDate,
      time: params.newTime,
    },
  });
}

export async function sendBookingReminderEmail(params: {
  bookingId?: string;
  customerId?: string;
  customerEmail?: string | null;
  customerName: string;
  agentName: string;
  agentAvatar?: string;
  serviceName: string;
  serviceCategory?: string;
  serviceImage?: string;
  date: string;
  time: string;
  address: string;
  timeframe?: '24 hours' | '2 hours';
}): Promise<void> {
  await dispatchEmailEdge({
    to: params.customerEmail || undefined,
    recipientUserId: params.customerId,
    template: 'BOOKING_REMINDER',
    data: {
      bookingId: params.bookingId,
      customerName: params.customerName,
      agentName: params.agentName,
      agentAvatar: params.agentAvatar,
      serviceName: params.serviceName,
      serviceCategory: params.serviceCategory,
      serviceImage: params.serviceImage,
      date: params.date,
      time: params.time,
      address: params.address,
      timeframe: params.timeframe,
    },
  });
}

export async function sendAgentVerificationEmail(params: {
  agentId: string;
  agentEmail?: string | null;
  agentName: string;
  status: 'verified' | 'rejected';
  reason?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  return dispatchEmailEdge({
    to: params.agentEmail || undefined,
    recipientUserId: params.agentId,
    replyTo: 'ebeautyuniversal@gmail.com',
    template: params.status === 'verified' ? 'AGENT_VERIFIED' : 'AGENT_REJECTED',
    data: {
      agentName: params.agentName,
      ...(params.reason?.trim() ? { reason: params.reason.trim() } : {}),
    },
  });
}

export async function sendAdminDirectEmailToSpecialist(params: {
  agentId: string;
  agentEmail?: string | null;
  agentName: string;
  subject: string;
  message: string;
}): Promise<{ sent: boolean; reason?: string }> {
  return dispatchEmailEdge({
    to: params.agentEmail || undefined,
    recipientUserId: params.agentId,
    replyTo: 'ebeautyuniversal@gmail.com',
    template: 'ADMIN_DIRECT_NOTE',
    data: {
      agentName: params.agentName,
      subject: params.subject.trim(),
      message: params.message.trim(),
    },
  });
}

export async function sendWelcomeEmail(params: {
  email: string;
  name: string;
  role: 'customer' | 'agent';
}): Promise<void> {
  if (!params.email) return;
  await dispatchEmailEdge({
    to: params.email,
    template: params.role === 'agent' ? 'WELCOME_AGENT' : 'WELCOME_CLIENT',
    data: { name: params.name },
  });
}

export async function sendCompleteProfileNudgeEmail(params: {
  email?: string | null;
  userId?: string;
  name: string;
  role: 'customer' | 'agent';
}): Promise<{ sent: boolean; reason?: string }> {
  return dispatchEmailEdge({
    to: params.email || undefined,
    recipientUserId: params.userId,
    template: 'COMPLETE_PROFILE_NUDGE',
    data: { name: params.name, role: params.role },
  });
}

const VIEW_COOLDOWN_MS = 3 * 60 * 60 * 1000; // 3 hours per visitor/agent so real return visits still alert

export async function notifyProfileViewed(params: {
  agentId: string;
  agentName: string;
  viewerId?: string;
  viewerLocation?: string;
  serviceName?: string;
}): Promise<void> {
  if (!params.agentId || (params.viewerId && params.viewerId === params.agentId)) {
    return;
  }

  // Cooldown prevents spamming a Beauty Agent if a visitor refreshes the profile page
  const storageKey = `eb_pv_notified_${params.agentId}`;
  try {
    const lastSent = Number(localStorage.getItem(storageKey) || 0);
    if (Date.now() - lastSent < VIEW_COOLDOWN_MS) return;
  } catch {
    // Ignore storage errors in private browsing
  }

  const res = await dispatchEmailEdge({
    recipientUserId: params.agentId,
    template: 'SOCIAL_PROFILE_VIEW',
    data: {
      agentName: params.agentName,
      viewerLocation: params.viewerLocation,
      serviceName: params.serviceName,
    },
  });

  if (res.sent) {
    try {
      localStorage.setItem(storageKey, String(Date.now()));
    } catch {
      // Ignore storage errors in private browsing
    }
  }
}

export async function notifyServiceLiked(params: {
  agentId: string;
  agentName: string;
  serviceId: string;
  serviceName: string;
  serviceImage?: string;
  likesCount?: number;
  savesCount?: number;
  likerId?: string;
  likerLocation?: string;
  serviceLocation?: string;
}): Promise<void> {
  if (!params.agentId || !params.serviceId) return;
  if (params.likerId && params.likerId === params.agentId) return;

  // Cooldown avoids repeat inbox spam when a user toggles Like/Unlike rapidly
  const storageKey = `eb_sl_${params.serviceId}`;
  try {
    const lastSent = Number(localStorage.getItem(storageKey) || 0);
    if (Date.now() - lastSent < VIEW_COOLDOWN_MS) return;
  } catch {
    // Ignore storage errors in private browsing
  }

  const res = await dispatchEmailEdge({
    recipientUserId: params.agentId,
    template: 'SOCIAL_SERVICE_LIKE',
    data: {
      agentName: params.agentName,
      serviceName: params.serviceName,
      serviceImage: params.serviceImage,
      likesCount: params.likesCount,
      savesCount: params.savesCount,
      viewerLocation: params.likerLocation?.trim() || undefined,
      serviceLocation: params.serviceLocation?.trim() || undefined,
    },
  });

  if (res.sent) {
    try {
      localStorage.setItem(storageKey, String(Date.now()));
    } catch {
      // Ignore storage errors in private browsing
    }
  }
}

const MILESTONE_THRESHOLDS = new Set([1, 5, 10, 25, 50, 100, 250, 500]);

export async function notifyServiceMilestone(params: {
  agentId: string;
  agentName: string;
  serviceId: string;
  serviceName: string;
  serviceImage?: string;
  metric: 'views' | 'likes' | 'saves';
  count: number;
  likesCount?: number;
  savesCount?: number;
  viewsCount?: number;
  viewerLocation?: string;
  serviceLocation?: string;
}): Promise<void> {
  if (!MILESTONE_THRESHOLDS.has(params.count)) return;

  const storageKey = `eb_sm_${params.serviceId}_${params.metric}_${params.count}`;
  try {
    if (localStorage.getItem(storageKey)) return;
  } catch {
    // Ignore storage errors in private browsing
  }

  const res = await dispatchEmailEdge({
    recipientUserId: params.agentId,
    template: 'SOCIAL_SERVICE_MILESTONE',
    data: {
      agentName: params.agentName,
      serviceName: params.serviceName,
      serviceImage: params.serviceImage,
      metric: params.metric,
      count: params.count,
      likesCount: params.likesCount,
      savesCount: params.savesCount,
      viewsCount: params.viewsCount,
      viewerLocation: params.viewerLocation?.trim() || undefined,
      serviceLocation: params.serviceLocation?.trim() || undefined,
    },
  });

  if (res.sent) {
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      // Ignore storage errors in private browsing
    }
  }
}

export async function notifyServiceSaved(params: {
  agentId: string;
  agentName: string;
  serviceId: string;
  serviceName: string;
  serviceImage?: string;
  savesCount: number;
  likesCount?: number;
  saverId?: string;
  saverLocation?: string;
  serviceLocation?: string;
}): Promise<void> {
  if (!params.agentId || !params.serviceId) return;
  if (params.saverId && params.saverId === params.agentId) return;

  const storageKey = `eb_ss_${params.serviceId}`;
  try {
    const lastSent = Number(localStorage.getItem(storageKey) || 0);
    if (Date.now() - lastSent < VIEW_COOLDOWN_MS) return;
  } catch {
    // Ignore storage errors in private browsing
  }

  const res = await dispatchEmailEdge({
    recipientUserId: params.agentId,
    template: 'SOCIAL_SERVICE_MILESTONE',
    data: {
      agentName: params.agentName,
      serviceName: params.serviceName,
      serviceImage: params.serviceImage,
      metric: 'saves',
      count: Math.max(1, params.savesCount),
      savesCount: Math.max(1, params.savesCount),
      likesCount: params.likesCount,
      viewerLocation: params.saverLocation?.trim() || undefined,
      serviceLocation: params.serviceLocation?.trim() || undefined,
    },
  });

  if (res.sent) {
    try {
      localStorage.setItem(storageKey, String(Date.now()));
    } catch {
      // Ignore storage errors in private browsing
    }
  }
}

export async function sendPromoCampaignEmail(params: {
  to: string | string[];
  subject: string;
  heading: string;
  message: string;
  preheader?: string;
  eyebrow?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  name?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  return sendTemplatedEmail(params.to, 'PROMO_CAMPAIGN', params);
}

export async function sendContactFormEmail(params: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<{ sent: boolean; reason?: string }> {
  return dispatchEmailEdge({
    to: 'ebeautyuniversal@gmail.com',
    replyTo: params.email.trim(),
    template: 'CONTACT_MESSAGE',
    data: {
      name: params.name.trim(),
      email: params.email.trim(),
      subject: params.subject.trim(),
      message: params.message.trim(),
    },
  });
}
