import { supabase } from '../lib/supabase';
import { AdminAlertCategory, AdminAlertRecord } from '../types';

export interface AdminLiveStats {
  totalCustomers: number;
  totalSpecialists: number;
  verifiedSpecialists: number;
  pendingVerifications: number;
  totalServices: number;
  totalReviews: number;
  averageRating: number;
  totalBookings: number;
  activeBookings: number;
  pendingBookings: number;
  pendingPaidBookings: number;
  confirmedBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  todayBookings: number;
  grossPaidNgn: number;
  totalCommissionNgn: number;
  protectedEscrowNgn: number;
  releasedPayoutsNgn: number;
  pendingRefundsNgn: number;
  refundedNgn: number;
  openSupportCount: number;
  totalViews: number;
  views24h: number;
  totalLikes: number;
  totalSaves: number;
  newSignups24h: number;
  archivedBookingsCount: number;
  archivedServicesCount: number;
  archivedAccountsCount: number;
}

export interface AdminTopServiceStat {
  id: string;
  name: string;
  agentName: string;
  views: number;
  likes: number;
  saves: number;
}

export interface AdminVisitorAreaStat {
  area: string;
  eventsCount: number;
}

export interface AdminProfileSafetySummary {
  id: string;
  dateOfBirth?: string;
  phone?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
}

export interface AdminBookingRecord {
  id: string;
  shortCode: string;
  serviceId?: string;
  serviceName: string;
  customerId?: string;
  customerName: string;
  customerAvatar?: string;
  agentId?: string;
  agentSlug?: string;
  agentName: string;
  agentAvatar?: string;
  date: string;
  time: string;
  status: string;
  paymentStatus: string;
  payoutStatus: string;
  amountNgn: number;
  servicePriceNgn?: number;
  platformFeeNgn?: number;
  address?: string;
  addressType?: string;
  bookingCity?: string;
  arrivedAt?: string;
  completedAt?: string;
  unsafeFlaggedAt?: string;
  paymentReference?: string;
  createdAt: string;
}

export interface AdminActivityItem {
  id: string;
  kind: 'booking' | 'payment' | 'signup' | 'service' | 'review' | 'support';
  title: string;
  detail: string;
  timestamp: string;
  amountNgn?: number;
}

export interface AdminLiveSnapshot {
  stats: AdminLiveStats;
  bookings: AdminBookingRecord[];
  activity: AdminActivityItem[];
  profileSafetyById: Record<string, AdminProfileSafetySummary>;
  topServices: AdminTopServiceStat[];
  topVisitorAreas: AdminVisitorAreaStat[];
}

export async function fetchAdminLiveSnapshot(): Promise<AdminLiveSnapshot> {
  const [
    profilesRes,
    bookingsRes,
    servicesRes,
    reviewsRes,
    txRes,
    supportRes,
    likesRes,
    favoritesRes,
    engagementRes,
    archivedBookingsCountRes,
    archivedServicesCountRes,
    archivedProfilesCountRes,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, user_type, verification_status, phone, date_of_birth, emergency_contact_name, emergency_contact_phone, emergency_contact_relationship, created_at')
      .is('archived_at', null)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('bookings')
      .select(`
        id,
        service_id,
        customer_id,
        agent_id,
        date,
        time,
        status,
        total_amount,
        service_price_ngn,
        platform_fee_ngn,
        amount_paid_kobo,
        payment_status,
        payment_reference,
        payout_status,
        address,
        address_type,
        booking_city,
        arrived_at,
        completed_at,
        unsafe_flagged_at,
        created_at,
        service:service_id ( name ),
        customer:customer_id ( full_name, avatar_url ),
        agent:agent_id ( full_name, avatar_url, slug )
      `)
      .is('archived_at', null)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('services')
      .select('id, name, price, views_count, created_at, agent:agent_id ( full_name )')
      .is('archived_at', null)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('reviews')
      .select('id, service_id, rating, comment, created_at, service:service_id ( name, archived_at )')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('payment_transactions')
      .select('id, booking_id, reference, amount_kobo, status, channel, created_at, paid_at')
      .order('created_at', { ascending: false })
      .limit(150),
    supabase
      .from('support_threads')
      .select('id, user_id, user_name, user_role, status, last_message_preview, last_message_at, unread_for_admin')
      .order('last_message_at', { ascending: false })
      .limit(100),
    supabase
      .from('service_likes')
      .select('service_id')
      .limit(5000),
    supabase
      .from('favorites')
      .select('service_id')
      .limit(5000),
    supabase
      .from('service_engagement_events')
      .select('service_id, event_type, viewer_area, viewer_city, created_at')
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .not('archived_at', 'is', null),
    supabase
      .from('services')
      .select('id', { count: 'exact', head: true })
      .not('archived_at', 'is', null),
    supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .not('archived_at', 'is', null),
  ]);

  const profiles = profilesRes.data || [];
  const bookingsRaw = bookingsRes.data || [];
  const servicesRaw = servicesRes.data || [];
  const liveProfileIds = new Set(profiles.map((p: any) => String(p.id)));
  const liveBookingIds = new Set(bookingsRaw.map((b: any) => String(b.id)));
  const activeServiceIds = new Set(servicesRaw.map((s: any) => String(s.id)));

  // Exclude reviews, transactions, and support threads tied to archived mock rows
  const reviewsRaw = (reviewsRes.data || []).filter((r: any) => {
    const svc = Array.isArray(r.service) ? r.service[0] : r.service;
    if (svc && svc.archived_at) return false;
    return !r.service_id || activeServiceIds.has(String(r.service_id));
  });
  const txRaw = (txRes.data || []).filter((tx: any) =>
    tx.booking_id ? liveBookingIds.has(String(tx.booking_id)) : true
  );
  const supportRaw = (supportRes.data || []).filter((st: any) =>
    st.user_id ? liveProfileIds.has(String(st.user_id)) : true
  );
  const likesRaw = likesRes.data || [];
  const favoritesRaw = favoritesRes.data || [];
  const engagementRaw = engagementRes.data || [];
  const archivedBookingsCount = archivedBookingsCountRes.count || 0;
  const archivedServicesCount = archivedServicesCountRes.count || 0;
  const archivedAccountsCount = archivedProfilesCountRes.count || 0;

  const nowMs = Date.now();
  const since24hMs = nowMs - 24 * 60 * 60 * 1000;
  const todayIso = new Date(nowMs).toISOString().slice(0, 10);

  let totalCustomers = 0;
  let totalSpecialists = 0;
  let verifiedSpecialists = 0;
  let pendingVerifications = 0;
  let newSignups24h = 0;
  const profileSafetyById: Record<string, AdminProfileSafetySummary> = {};

  for (const p of profiles as any[]) {
    if (p.created_at && new Date(p.created_at).getTime() >= since24hMs) {
      newSignups24h += 1;
    }
    profileSafetyById[String(p.id)] = {
      id: String(p.id),
      dateOfBirth: p.date_of_birth || undefined,
      phone: p.phone || undefined,
      emergencyContactName: p.emergency_contact_name || undefined,
      emergencyContactPhone: p.emergency_contact_phone || undefined,
      emergencyContactRelationship: p.emergency_contact_relationship || undefined,
    };
    const role = String(p.user_type || '').toLowerCase();
    if (role === 'agent') {
      totalSpecialists += 1;
      const ver = String(p.verification_status || '').toLowerCase();
      if (ver === 'verified') verifiedSpecialists += 1;
      else if (ver === 'pending') pendingVerifications += 1;
    } else if (role !== 'admin') {
      totalCustomers += 1;
    }
  }

  let pendingBookings = 0;
  let pendingPaidBookings = 0;
  let confirmedBookings = 0;
  let completedBookings = 0;
  let cancelledBookings = 0;
  let todayBookings = 0;
  let grossPaidNgn = 0;
  let totalCommissionNgn = 0;
  let protectedEscrowNgn = 0;
  let releasedPayoutsNgn = 0;
  let pendingRefundsNgn = 0;
  let refundedNgn = 0;

  const bookings: AdminBookingRecord[] = bookingsRaw.map((b: any) => {
    const status = String(b.status || 'pending').toLowerCase();
    const payStatus = String(b.payment_status || 'unpaid').toLowerCase();
    const payoutStatus = String(b.payout_status || 'unpaid').toLowerCase();
    const paidFromKobo =
      typeof b.amount_paid_kobo === 'number' && b.amount_paid_kobo > 0
        ? Math.round(b.amount_paid_kobo / 100)
        : 0;
    const displayNgn = paidFromKobo > 0 ? paidFromKobo : Math.round(Number(b.total_amount || 0));
    const commissionNgn = typeof b.platform_fee_ngn === 'number' ? Math.round(b.platform_fee_ngn) : 0;

    if (status === 'pending') {
      pendingBookings += 1;
      if (payStatus === 'paid') pendingPaidBookings += 1;
    } else if (status === 'confirmed') confirmedBookings += 1;
    else if (status === 'completed') completedBookings += 1;
    else if (status === 'cancelled') cancelledBookings += 1;

    if (String(b.date || '') === todayIso) todayBookings += 1;

    if (payStatus === 'paid' && displayNgn > 0) {
      grossPaidNgn += displayNgn;
      if (status !== 'cancelled' && commissionNgn > 0) {
        totalCommissionNgn += commissionNgn;
      }
      if (payoutStatus === 'paid' || payoutStatus === 'released') {
        releasedPayoutsNgn += displayNgn;
      } else if (status === 'cancelled') {
        pendingRefundsNgn += displayNgn;
      } else {
        protectedEscrowNgn += displayNgn;
      }
    } else if (payStatus === 'refund_pending' && displayNgn > 0) {
      pendingRefundsNgn += displayNgn;
    } else if (payStatus === 'refunded' && displayNgn > 0) {
      refundedNgn += displayNgn;
    }

    const serviceObj = Array.isArray(b.service) ? b.service[0] : b.service;
    const customerObj = Array.isArray(b.customer) ? b.customer[0] : b.customer;
    const agentObj = Array.isArray(b.agent) ? b.agent[0] : b.agent;

    return {
      id: String(b.id),
      shortCode: `EB-${String(b.id).slice(0, 8).toUpperCase()}`,
      serviceId: b.service_id ? String(b.service_id) : undefined,
      serviceName: String(serviceObj?.name || 'Beauty Service'),
      customerId: b.customer_id ? String(b.customer_id) : undefined,
      customerName: String(customerObj?.full_name || 'Customer'),
      customerAvatar: customerObj?.avatar_url ? String(customerObj.avatar_url) : undefined,
      agentId: b.agent_id ? String(b.agent_id) : undefined,
      agentSlug: agentObj?.slug ? String(agentObj.slug) : undefined,
      agentName: String(agentObj?.full_name || 'Beauty Agent'),
      agentAvatar: agentObj?.avatar_url ? String(agentObj.avatar_url) : undefined,
      date: String(b.date || ''),
      time: String(b.time || ''),
      status,
      paymentStatus: payStatus,
      payoutStatus,
      amountNgn: displayNgn,
      servicePriceNgn: typeof b.service_price_ngn === 'number' ? Math.round(b.service_price_ngn) : undefined,
      platformFeeNgn: commissionNgn > 0 ? commissionNgn : undefined,
      address: b.address ? String(b.address) : undefined,
      addressType: b.address_type || undefined,
      bookingCity: b.booking_city || undefined,
      arrivedAt: b.arrived_at || undefined,
      completedAt: b.completed_at || undefined,
      unsafeFlaggedAt: b.unsafe_flagged_at || undefined,
      paymentReference: b.payment_reference || undefined,
      createdAt: String(b.created_at || new Date().toISOString()),
    };
  });

  const ratingSum = reviewsRaw.reduce((sum: number, r: any) => sum + Number(r.rating || 0), 0);
  const averageRating =
    reviewsRaw.length > 0 ? Number((ratingSum / reviewsRaw.length).toFixed(1)) : 0;

  const openSupportCount = supportRaw.filter(
    (s: any) => s.status !== 'resolved' || Number(s.unread_for_admin || 0) > 0
  ).length;

  // Real platform-wide views, likes, saves, top services, and active visitor areas (scoped strictly to active non-archived services)
  const likesByService = new Map<string, number>();
  let totalLikes = 0;
  for (const row of likesRaw as Array<{ service_id?: string }>) {
    if (row.service_id && activeServiceIds.has(row.service_id)) {
      likesByService.set(row.service_id, (likesByService.get(row.service_id) || 0) + 1);
      totalLikes += 1;
    }
  }

  const savesByService = new Map<string, number>();
  let totalSaves = 0;
  for (const row of favoritesRaw as Array<{ service_id?: string }>) {
    if (row.service_id && activeServiceIds.has(row.service_id)) {
      savesByService.set(row.service_id, (savesByService.get(row.service_id) || 0) + 1);
      totalSaves += 1;
    }
  }

  const eventViewsByService = new Map<string, number>();
  const areaCounts = new Map<string, number>();
  let views24h = 0;

  for (const ev of engagementRaw as Array<{
    service_id?: string;
    event_type?: string;
    viewer_area?: string | null;
    viewer_city?: string | null;
    created_at?: string;
  }>) {
    if (ev.service_id && !activeServiceIds.has(ev.service_id)) continue;
    const evType = String(ev.event_type || '').toLowerCase();
    if (evType === 'view') {
      if (ev.service_id) {
        eventViewsByService.set(ev.service_id, (eventViewsByService.get(ev.service_id) || 0) + 1);
      }
      if (ev.created_at && new Date(ev.created_at).getTime() >= since24hMs) {
        views24h += 1;
      }
    }
    const area = String(ev.viewer_area || ev.viewer_city || '').trim();
    if (area) {
      areaCounts.set(area, (areaCounts.get(area) || 0) + 1);
    }
  }

  const serviceStatsList: AdminTopServiceStat[] = servicesRaw.map((s: any) => {
    const sid = String(s.id);
    const agentObj = Array.isArray(s.agent) ? s.agent[0] : s.agent;
    const colViews = Math.max(0, Number(s.views_count || 0));
    const evViews = eventViewsByService.get(sid) || 0;
    return {
      id: sid,
      name: String(s.name || 'Untitled Service'),
      agentName: String(agentObj?.full_name || 'Beauty Agent'),
      views: Math.max(colViews, evViews),
      likes: likesByService.get(sid) || 0,
      saves: savesByService.get(sid) || 0,
    };
  });

  const totalViews = serviceStatsList.reduce((sum, s) => sum + s.views, 0);

  const topServices = [...serviceStatsList]
    .sort((a, b) => (b.views + b.likes * 3 + b.saves * 4) - (a.views + a.likes * 3 + a.saves * 4))
    .slice(0, 6);

  const topVisitorAreas: AdminVisitorAreaStat[] = Array.from(areaCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([area, eventsCount]) => ({ area, eventsCount }));

  // Build unified chronological live activity stream
  const activity: AdminActivityItem[] = [];

  for (const b of bookings.slice(0, 25)) {
    activity.push({
      id: `bk-${b.id}`,
      kind: 'booking',
      title: `${b.customerName} booked ${b.serviceName}`,
      detail: `${b.shortCode} · with ${b.agentName} · ${b.status}`,
      timestamp: b.createdAt,
      amountNgn: b.amountNgn,
    });
  }

  for (const tx of txRaw.slice(0, 25)) {
    const ngn = Math.round(Number(tx.amount_kobo || 0) / 100);
    activity.push({
      id: `tx-${tx.id}`,
      kind: 'payment',
      title: `Payment ${String(tx.status || 'updated')} (${tx.channel || 'Paystack'})`,
      detail: tx.reference ? `Ref: ${tx.reference}` : `EB-${String(tx.booking_id).slice(0, 8).toUpperCase()}`,
      timestamp: String(tx.paid_at || tx.created_at),
      amountNgn: ngn,
    });
  }

  for (const p of profiles.slice(0, 20)) {
    const isAgent = String(p.user_type || '').toLowerCase() === 'agent';
    activity.push({
      id: `pf-${p.id}`,
      kind: 'signup',
      title: `New ${isAgent ? 'beauty agent' : 'customer'} joined: ${p.full_name || 'Member'}`,
      detail: isAgent
        ? `Verification: ${p.verification_status || 'pending'}`
        : 'Customer account created',
      timestamp: String(p.created_at || new Date().toISOString()),
    });
  }

  for (const s of servicesRaw.slice(0, 15)) {
    const agentObj = Array.isArray(s.agent) ? s.agent[0] : s.agent;
    activity.push({
      id: `sv-${s.id}`,
      kind: 'service',
      title: `Service listed: ${s.name}`,
      detail: `by ${agentObj?.full_name || 'Beauty Agent'}`,
      timestamp: String(s.created_at || new Date().toISOString()),
      amountNgn: Math.round(Number(s.price || 0)),
    });
  }

  for (const r of reviewsRaw.slice(0, 15)) {
    const srvObj = Array.isArray(r.service) ? r.service[0] : r.service;
    activity.push({
      id: `rv-${r.id}`,
      kind: 'review',
      title: `${r.rating}-star review on ${srvObj?.name || 'Service'}`,
      detail: String(r.comment || 'Left a rating'),
      timestamp: String(r.created_at || new Date().toISOString()),
    });
  }

  for (const st of supportRaw.slice(0, 15)) {
    activity.push({
      id: `sp-${st.id}`,
      kind: 'support',
      title: `Support message from ${st.user_name} (${st.user_role === 'AGENT' ? 'Beauty Agent' : 'Customer'})`,
      detail: String(st.last_message_preview || 'Needs review'),
      timestamp: String(st.last_message_at),
    });
  }

  activity.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return {
    stats: {
      totalCustomers,
      totalSpecialists,
      verifiedSpecialists,
      pendingVerifications,
      totalServices: servicesRaw.length,
      totalReviews: reviewsRaw.length,
      averageRating,
      totalBookings: bookings.length,
      activeBookings: pendingBookings + confirmedBookings,
      pendingBookings,
      pendingPaidBookings,
      confirmedBookings,
      completedBookings,
      cancelledBookings,
      todayBookings,
      grossPaidNgn,
      totalCommissionNgn,
      protectedEscrowNgn,
      releasedPayoutsNgn,
      pendingRefundsNgn,
      refundedNgn,
      openSupportCount,
      totalViews,
      views24h,
      totalLikes,
      totalSaves,
      newSignups24h,
      archivedBookingsCount,
      archivedServicesCount,
      archivedAccountsCount,
    },
    bookings,
    activity: activity.slice(0, 60),
    profileSafetyById,
    topServices,
    topVisitorAreas,
  };
}

export type BroadcastAudience = 'all' | 'agent' | 'customer';

export interface BroadcastRecipient {
  id: string;
  email: string;
  name: string;
  userType: 'customer' | 'agent';
}

/**
 * Fetches verified user email recipients from `profiles` for Admin Broadcasts.
 */
export async function fetchAdminBroadcastRecipients(): Promise<BroadcastRecipient[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, user_type')
    .or('user_type.is.null,user_type.neq.admin')
    .is('archived_at', null)
    .not('email', 'is', null);

  if (error || !Array.isArray(data)) return [];

  const seen = new Set<string>();
  const recipients: BroadcastRecipient[] = [];

  for (const row of data) {
    const email = typeof row.email === 'string' ? row.email.trim().toLowerCase() : '';
    if (!email || !email.includes('@') || seen.has(email)) continue;
    seen.add(email);
    recipients.push({
      id: String(row.id),
      email,
      name: typeof row.full_name === 'string' && row.full_name.trim() ? row.full_name.trim() : 'there',
      userType: row.user_type === 'agent' ? 'agent' : 'customer',
    });
  }

  return recipients;
}

export async function fetchAdminAlerts(limit = 60): Promise<AdminAlertRecord[]> {
  const { data, error } = await supabase
    .from('admin_alerts')
    .select(
      'id, category, severity, title, message, booking_id, agent_id, customer_id, amount_ngn, metadata, is_read, read_at, created_at'
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !Array.isArray(data)) return [];

  return data.map((row) => ({
    id: String(row.id),
    category: (row.category || 'system') as AdminAlertCategory,
    severity:
      row.severity === 'urgent' || row.severity === 'info' ? row.severity : 'warning',
    title: String(row.title || 'Platform alert'),
    message: String(row.message || ''),
    bookingId: row.booking_id ? String(row.booking_id) : null,
    agentId: row.agent_id ? String(row.agent_id) : null,
    customerId: row.customer_id ? String(row.customer_id) : null,
    amountNgn: typeof row.amount_ngn === 'number' ? row.amount_ngn : row.amount_ngn ? Number(row.amount_ngn) : null,
    metadata: (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<string, unknown>,
    isRead: Boolean(row.is_read),
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  }));
}

export async function markAdminAlertRead(alertId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('admin_alerts')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', alertId)
    .select('id');
  return !error && Array.isArray(data) && data.length > 0;
}

export async function markAllAdminAlertsRead(): Promise<boolean> {
  const { error } = await supabase
    .from('admin_alerts')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('is_read', false);
  return !error;
}

export interface AdminManagedUser {
  id: string;
  slug?: string;
  name: string;
  email: string;
  phone: string;
  location: string;
  avatar: string;
  specialty: string;
  bio: string;
  yearsExp: number;
  userType: 'agent' | 'customer';
  verificationStatus: string;
  isBanned: boolean;
  bannedAt: string | null;
  bannedReason: string | null;
  createdAt: string;
}

export interface AdminServiceRecord {
  id: string;
  slug?: string;
  name: string;
  category: string;
  price: number;
  durationMins: number;
  description: string;
  imageUrl: string;
  mediaCount: number;
  viewsCount: number;
  agentId: string;
  agentSlug?: string;
  agentName: string;
  agentAvatar?: string;
  agentLocation?: string;
  createdAt: string;
}

export interface AdminReviewRecord {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  serviceId?: string;
  serviceName: string;
  customerId?: string;
  customerName: string;
  customerAvatar?: string;
}

export interface AdminManualTransferRecord {
  id: string;
  recipientUserId: string;
  recipientName: string;
  recipientRole: string;
  transferType: 'refund' | 'payout' | 'goodwill';
  amountNgn: number;
  bankName: string;
  accountNumberMasked: string;
  accountName: string;
  reason: string;
  paystackReference: string;
  status: string;
  createdAt: string;
}

export const NIGERIAN_ADMIN_TRANSFER_BANKS: readonly string[] = [
  'OPay Digital Services',
  'PalmPay',
  'Kuda Bank',
  'Moniepoint MFB',
  'Access Bank',
  'Guaranty Trust Bank (GTBank)',
  'Zenith Bank',
  'First Bank of Nigeria',
  'United Bank for Africa (UBA)',
  'Fidelity Bank',
  'First City Monument Bank (FCMB)',
  'Stanbic IBTC Bank',
  'Sterling Bank',
  'Union Bank of Nigeria',
  'Wema Bank',
  'Polaris Bank',
  'Ecobank Nigeria',
  'Keystone Bank',
  'Providus Bank',
  'Globus Bank',
  'Jaiz Bank',
  'SunTrust Bank',
  'Titan Trust Bank',
  'Unity Bank',
];

export async function fetchAllUsersForAdmin(): Promise<AdminManagedUser[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, slug, full_name, email, phone, location, avatar_url, specialization, bio, years_exp, user_type, verification_status, is_banned, banned_at, banned_reason, created_at'
    )
    .or('user_type.is.null,user_type.neq.admin')
    .is('archived_at', null)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error || !Array.isArray(data)) return [];
  return data.map((row) => ({
    id: String(row.id),
    slug: row.slug ? String(row.slug) : undefined,
    name: String(row.full_name || 'Member'),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    location: String(row.location || ''),
    avatar: String(row.avatar_url || ''),
    specialty: String(row.specialization || ''),
    bio: String(row.bio || ''),
    yearsExp: Math.max(0, Number(row.years_exp || 0)),
    userType: String(row.user_type || '').toLowerCase() === 'agent' ? 'agent' : 'customer',
    verificationStatus: String(row.verification_status || 'pending'),
    isBanned: Boolean(row.is_banned),
    bannedAt: row.banned_at ? String(row.banned_at) : null,
    bannedReason: row.banned_reason ? String(row.banned_reason) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  }));
}

export async function fetchAllServicesForAdmin(limit = 300): Promise<AdminServiceRecord[]> {
  const { data, error } = await supabase
    .from('services')
    .select(`
      id,
      slug,
      agent_id,
      name,
      category,
      price,
      duration_mins,
      description,
      image_url,
      views_count,
      created_at,
      agent:agent_id ( id, slug, full_name, avatar_url, location )
    `)
    .is('archived_at', null)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !Array.isArray(data)) return [];
  return data.map((row: any) => {
    const agentObj = Array.isArray(row.agent) ? row.agent[0] : row.agent;
    const rawMedia: string[] = Array.isArray(row.image_url)
      ? row.image_url.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
      : typeof row.image_url === 'string' && row.image_url.trim()
        ? [row.image_url.trim()]
        : [];

    return {
      id: String(row.id),
      slug: row.slug ? String(row.slug) : undefined,
      name: String(row.name || 'Untitled Service'),
      category: String(row.category || 'General'),
      price: Math.round(Number(row.price || 0)),
      durationMins: Math.max(15, Number(row.duration_mins || 60)),
      description: String(row.description || ''),
      imageUrl: rawMedia[0] || '',
      mediaCount: rawMedia.length,
      viewsCount: Math.max(0, Number(row.views_count || 0)),
      agentId: String(row.agent_id || agentObj?.id || ''),
      agentSlug: agentObj?.slug ? String(agentObj.slug) : undefined,
      agentName: String(agentObj?.full_name || 'Beauty Agent'),
      agentAvatar: agentObj?.avatar_url ? String(agentObj.avatar_url) : undefined,
      agentLocation: agentObj?.location ? String(agentObj.location) : undefined,
      createdAt: String(row.created_at || new Date().toISOString()),
    };
  });
}

export async function fetchAllReviewsForAdmin(limit = 200): Promise<AdminReviewRecord[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select(`
      id,
      rating,
      comment,
      created_at,
      service_id,
      customer_id,
      service:service_id ( name, archived_at ),
      customer:customer_id ( full_name, avatar_url, archived_at )
    `)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !Array.isArray(data)) return [];
  return data
    .filter((row: any) => {
      const svcObj = Array.isArray(row.service) ? row.service[0] : row.service;
      const custObj = Array.isArray(row.customer) ? row.customer[0] : row.customer;
      if (svcObj && svcObj.archived_at) return false;
      if (custObj && custObj.archived_at) return false;
      return true;
    })
    .map((row: any) => {
      const svcObj = Array.isArray(row.service) ? row.service[0] : row.service;
      const custObj = Array.isArray(row.customer) ? row.customer[0] : row.customer;
      return {
        id: String(row.id),
        rating: Math.max(1, Math.min(5, Number(row.rating || 5))),
        comment: String(row.comment || ''),
        createdAt: String(row.created_at || new Date().toISOString()),
        serviceId: row.service_id ? String(row.service_id) : undefined,
        serviceName: String(svcObj?.name || 'Beauty Service'),
        customerId: row.customer_id ? String(row.customer_id) : undefined,
        customerName: String(custObj?.full_name || 'Customer'),
        customerAvatar: custObj?.avatar_url ? String(custObj.avatar_url) : undefined,
      };
    });
}

export interface ArchivedServiceItem {
  id: string;
  name: string;
  category: string;
  price: number;
  agentName: string;
  archivedAt: string;
}

export interface ArchivedAccountItem {
  id: string;
  name: string;
  email: string;
  userType: 'agent' | 'customer';
  verificationStatus: string;
  archivedAt: string;
}

export interface ArchivedBookingItem {
  id: string;
  shortCode: string;
  serviceName: string;
  customerName: string;
  agentName: string;
  status: string;
  paymentStatus: string;
  amountNgn: number;
  date: string;
  archivedAt: string;
}

export interface AdminArchiveVaultData {
  services: ArchivedServiceItem[];
  accounts: ArchivedAccountItem[];
  bookings: ArchivedBookingItem[];
}

export async function fetchAdminArchiveVault(): Promise<AdminArchiveVaultData> {
  const [servicesRes, accountsRes, bookingsRes] = await Promise.all([
    supabase
      .from('services')
      .select('id, name, category, price, archived_at, agent:agent_id ( full_name )')
      .not('archived_at', 'is', null)
      .order('archived_at', { ascending: false })
      .limit(200),
    supabase
      .from('profiles')
      .select('id, full_name, email, user_type, verification_status, archived_at')
      .not('archived_at', 'is', null)
      .order('archived_at', { ascending: false })
      .limit(200),
    supabase
      .from('bookings')
      .select(`
        id,
        status,
        payment_status,
        total_amount,
        amount_paid_kobo,
        date,
        archived_at,
        service:service_id ( name ),
        customer:customer_id ( full_name ),
        agent:agent_id ( full_name )
      `)
      .not('archived_at', 'is', null)
      .order('archived_at', { ascending: false })
      .limit(200),
  ]);

  const services: ArchivedServiceItem[] = (servicesRes.data || []).map((row: any) => {
    const agentObj = Array.isArray(row.agent) ? row.agent[0] : row.agent;
    return {
      id: String(row.id),
      name: String(row.name || 'Untitled Service'),
      category: String(row.category || 'General'),
      price: Math.round(Number(row.price || 0)),
      agentName: String(agentObj?.full_name || 'Beauty Agent'),
      archivedAt: String(row.archived_at || ''),
    };
  });

  const accounts: ArchivedAccountItem[] = (accountsRes.data || []).map((row: any) => ({
    id: String(row.id),
    name: String(row.full_name || 'Member'),
    email: String(row.email || ''),
    userType: String(row.user_type || '').toLowerCase() === 'agent' ? 'agent' : 'customer',
    verificationStatus: String(row.verification_status || 'pending'),
    archivedAt: String(row.archived_at || ''),
  }));

  const bookings: ArchivedBookingItem[] = (bookingsRes.data || []).map((row: any) => {
    const serviceObj = Array.isArray(row.service) ? row.service[0] : row.service;
    const customerObj = Array.isArray(row.customer) ? row.customer[0] : row.customer;
    const agentObj = Array.isArray(row.agent) ? row.agent[0] : row.agent;
    const paidFromKobo =
      typeof row.amount_paid_kobo === 'number' && row.amount_paid_kobo > 0
        ? Math.round(row.amount_paid_kobo / 100)
        : 0;
    return {
      id: String(row.id),
      shortCode: `EB-${String(row.id).slice(0, 8).toUpperCase()}`,
      serviceName: String(serviceObj?.name || 'Beauty Service'),
      customerName: String(customerObj?.full_name || 'Customer'),
      agentName: String(agentObj?.full_name || 'Beauty Agent'),
      status: String(row.status || 'cancelled').toLowerCase(),
      paymentStatus: String(row.payment_status || 'unpaid').toLowerCase(),
      amountNgn: paidFromKobo > 0 ? paidFromKobo : Math.round(Number(row.total_amount || 0)),
      date: String(row.date || ''),
      archivedAt: String(row.archived_at || ''),
    };
  });

  return { services, accounts, bookings };
}

export async function adminSetArchiveState(params: {
  entity: 'service' | 'profile' | 'booking';
  id: string;
  archived: boolean;
  reason?: string;
}): Promise<{ success: boolean; error?: string }> {
  const res = await invokeAdminOps({ action: 'set_archive_state', ...params });
  return { success: res.success, error: res.error };
}

export async function adminBulkRestoreArchive(
  entity: 'service' | 'profile' | 'booking'
): Promise<{ success: boolean; restoredCount?: number; error?: string }> {
  const res = await invokeAdminOps<{ restoredCount?: number }>({
    action: 'bulk_restore_archive',
    entity,
  });
  return { success: res.success, restoredCount: res.data?.restoredCount, error: res.error };
}

export async function fetchAdminManualTransfers(limit = 30): Promise<AdminManualTransferRecord[]> {
  const { data, error } = await supabase
    .from('admin_manual_transfers')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !Array.isArray(data)) return [];
  return data.map((row) => ({
    id: String(row.id),
    recipientUserId: String(row.recipient_user_id),
    recipientName: String(row.recipient_name || 'Member'),
    recipientRole: String(row.recipient_role || 'customer'),
    transferType:
      row.transfer_type === 'payout' || row.transfer_type === 'goodwill' ? row.transfer_type : 'refund',
    amountNgn: Math.round(Number(row.amount_ngn || 0)),
    bankName: String(row.bank_name || ''),
    accountNumberMasked: String(row.account_number_masked || ''),
    accountName: String(row.account_name || ''),
    reason: String(row.reason || ''),
    paystackReference: String(row.paystack_reference || ''),
    status: String(row.status || 'initiated'),
    createdAt: String(row.created_at || new Date().toISOString()),
  }));
}

export async function adminToggleUserBan(params: {
  action: 'ban' | 'unban';
  targetUserId: string;
  reason?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { data, error } = await supabase.functions.invoke<{ success?: boolean; error?: string }>(
    'admin-account-action',
    { body: params }
  );
  if (error) {
    return { success: false, error: 'Could not update account status right now. Please try again.' };
  }
  if (!data?.success) {
    return { success: false, error: data?.error || 'Could not update account status right now.' };
  }
  return { success: true };
}

export async function adminResolveBankAccount(
  bankName: string,
  accountNumber: string
): Promise<{ success: boolean; accountName?: string; error?: string }> {
  const { data, error } = await supabase.functions.invoke<{
    success?: boolean;
    accountName?: string;
    error?: string;
  }>('admin-send-money', {
    body: { mode: 'resolve', bankName, accountNumber },
  });
  if (error) {
    return { success: false, error: 'Could not verify that bank account right now.' };
  }
  if (!data?.success || !data.accountName) {
    return { success: false, error: data?.error || 'Could not verify that bank account.' };
  }
  return { success: true, accountName: data.accountName };
}

export async function adminSendMoney(params: {
  recipientUserId: string;
  transferType: 'refund' | 'payout' | 'goodwill';
  amountNgn: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  reason: string;
}): Promise<{ success: boolean; reference?: string; error?: string }> {
  const { data, error } = await supabase.functions.invoke<{
    success?: boolean;
    reference?: string;
    error?: string;
  }>('admin-send-money', {
    body: { mode: 'transfer', ...params },
  });
  if (error) {
    return { success: false, error: 'Could not initiate transfer right now. Check Paystack balance and retry.' };
  }
  if (!data?.success) {
    return { success: false, error: data?.error || 'Could not initiate transfer right now.' };
  }
  return { success: true, reference: data.reference };
}

async function invokeAdminOps<T extends Record<string, unknown>>(
  body: Record<string, unknown>
): Promise<{ success: boolean; data?: T; error?: string }> {
  const { data, error } = await supabase.functions.invoke<
    { success?: boolean; error?: string } & T
  >('admin-ops', { body });

  if (error) {
    return { success: false, error: 'Could not complete that admin action right now. Please try again.' };
  }
  if (!data?.success) {
    return { success: false, error: data?.error || 'Could not complete that admin action right now.' };
  }
  return { success: true, data };
}

export async function adminUpdateService(params: {
  serviceId: string;
  name: string;
  category: string;
  price: number;
  durationMins: number;
  description: string;
}): Promise<{ success: boolean; error?: string }> {
  const res = await invokeAdminOps({ action: 'update_service', ...params });
  return { success: res.success, error: res.error };
}

export async function adminDeleteService(params: {
  serviceId: string;
  reason?: string;
  notifyAgent?: boolean;
}): Promise<{ success: boolean; cleanedFiles?: number; error?: string }> {
  const res = await invokeAdminOps<{ cleanedFiles?: number }>({
    action: 'delete_service',
    ...params,
  });
  return { success: res.success, cleanedFiles: res.data?.cleanedFiles, error: res.error };
}

export async function adminUpdateBookingStatus(params: {
  bookingId: string;
  nextStatus: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  reason: string;
  unlockRefund?: boolean;
  notifyParties?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const res = await invokeAdminOps({ action: 'update_booking_status', ...params });
  return { success: res.success, error: res.error };
}

export async function adminDeleteReview(params: {
  reviewId: string;
  reason: string;
}): Promise<{ success: boolean; error?: string }> {
  const res = await invokeAdminOps({ action: 'delete_review', ...params });
  return { success: res.success, error: res.error };
}

export async function adminUpdateUserProfile(params: {
  targetUserId: string;
  fullName: string;
  userType?: 'customer' | 'agent';
  location?: string;
  specialty?: string;
  phone?: string;
  bio?: string;
  yearsExp?: number;
  verificationStatus?: 'verified' | 'pending' | 'rejected';
  notifyVerificationChange?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const res = await invokeAdminOps({ action: 'update_user_profile', ...params });
  return { success: res.success, error: res.error };
}

export async function adminSetAgentVerification(params: {
  agentId: string;
  status: 'verified' | 'rejected';
  reason?: string;
}): Promise<{ success: boolean; emailSent?: boolean; error?: string }> {
  const res = await invokeAdminOps<{ emailSent?: boolean }>({
    action: 'set_agent_verification',
    ...params,
  });
  return { success: res.success, emailSent: res.data?.emailSent, error: res.error };
}

export async function adminDeleteUser(params: {
  targetUserId: string;
  reason: string;
}): Promise<{ success: boolean; cleanedFiles?: number; error?: string }> {
  const res = await invokeAdminOps<{ cleanedFiles?: number }>({
    action: 'delete_user',
    ...params,
  });
  return { success: res.success, cleanedFiles: res.data?.cleanedFiles, error: res.error };
}

/** Escapes CSV cell values safely and neutralizes spreadsheet formula injection. */
function escapeCsvCell(raw: unknown): string {
  let str = raw === null || raw === undefined ? '' : String(raw);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Triggers a clean client-side UTF-8 CSV download for accounting or operations exports. */
export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
