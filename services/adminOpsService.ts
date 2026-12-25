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
  pendingBookings: number;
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
  serviceName: string;
  customerName: string;
  agentName: string;
  date: string;
  time: string;
  status: string;
  paymentStatus: string;
  payoutStatus: string;
  amountNgn: number;
  servicePriceNgn?: number;
  platformFeeNgn?: number;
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
}

export async function fetchAdminLiveSnapshot(): Promise<AdminLiveSnapshot> {
  const [
    profilesRes,
    bookingsRes,
    servicesRes,
    reviewsRes,
    txRes,
    supportRes,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, user_type, verification_status, phone, date_of_birth, emergency_contact_name, emergency_contact_phone, emergency_contact_relationship, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('bookings')
      .select(`
        id,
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
        address_type,
        booking_city,
        arrived_at,
        completed_at,
        unsafe_flagged_at,
        created_at,
        service:service_id ( name ),
        customer:customer_id ( full_name ),
        agent:agent_id ( full_name )
      `)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('services')
      .select('id, name, price, created_at, agent:agent_id ( full_name )')
      .order('created_at', { ascending: false })
      .limit(150),
    supabase
      .from('reviews')
      .select('id, rating, comment, created_at, service:service_id ( name )')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('payment_transactions')
      .select('id, booking_id, reference, amount_kobo, status, channel, created_at, paid_at')
      .order('created_at', { ascending: false })
      .limit(150),
    supabase
      .from('support_threads')
      .select('id, user_name, user_role, status, last_message_preview, last_message_at, unread_for_admin')
      .order('last_message_at', { ascending: false })
      .limit(100),
  ]);

  const profiles = profilesRes.data || [];
  const bookingsRaw = bookingsRes.data || [];
  const servicesRaw = servicesRes.data || [];
  const reviewsRaw = reviewsRes.data || [];
  const txRaw = txRes.data || [];
  const supportRaw = supportRes.data || [];

  const todayIso = new Date().toISOString().slice(0, 10);

  let totalCustomers = 0;
  let totalSpecialists = 0;
  let verifiedSpecialists = 0;
  let pendingVerifications = 0;
  const profileSafetyById: Record<string, AdminProfileSafetySummary> = {};

  for (const p of profiles as any[]) {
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
    const paidNgn =
      typeof b.amount_paid_kobo === 'number' && b.amount_paid_kobo > 0
        ? Math.round(b.amount_paid_kobo / 100)
        : 0;
    const displayNgn = paidNgn > 0 ? paidNgn : Math.round(Number(b.total_amount || 0));
    const commissionNgn = typeof b.platform_fee_ngn === 'number' ? Math.round(b.platform_fee_ngn) : 0;

    if (status === 'pending') pendingBookings += 1;
    else if (status === 'confirmed') confirmedBookings += 1;
    else if (status === 'completed') completedBookings += 1;
    else if (status === 'cancelled') cancelledBookings += 1;

    if (String(b.date || '') === todayIso) todayBookings += 1;

    if (payStatus === 'paid' && paidNgn > 0) {
      grossPaidNgn += paidNgn;
      if (status !== 'cancelled' && commissionNgn > 0) {
        totalCommissionNgn += commissionNgn;
      }
      if (payoutStatus === 'paid' || payoutStatus === 'released') {
        releasedPayoutsNgn += paidNgn;
      } else if (status === 'cancelled') {
        pendingRefundsNgn += paidNgn;
      } else {
        protectedEscrowNgn += paidNgn;
      }
    } else if (payStatus === 'refund_pending' && paidNgn > 0) {
      pendingRefundsNgn += paidNgn;
    } else if (payStatus === 'refunded' && paidNgn > 0) {
      refundedNgn += paidNgn;
    }

    const serviceObj = Array.isArray(b.service) ? b.service[0] : b.service;
    const customerObj = Array.isArray(b.customer) ? b.customer[0] : b.customer;
    const agentObj = Array.isArray(b.agent) ? b.agent[0] : b.agent;

    return {
      id: String(b.id),
      shortCode: `EB-${String(b.id).slice(0, 8).toUpperCase()}`,
      serviceName: String(serviceObj?.name || 'Beauty Service'),
      customerName: String(customerObj?.full_name || 'Customer'),
      agentName: String(agentObj?.full_name || 'Beauty Agent'),
      date: String(b.date || ''),
      time: String(b.time || ''),
      status,
      paymentStatus: payStatus,
      payoutStatus,
      amountNgn: displayNgn,
      servicePriceNgn: typeof b.service_price_ngn === 'number' ? Math.round(b.service_price_ngn) : undefined,
      platformFeeNgn: commissionNgn > 0 ? commissionNgn : undefined,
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
      pendingBookings,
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
    },
    bookings,
    activity: activity.slice(0, 60),
    profileSafetyById,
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
    .in('user_type', ['customer', 'agent'])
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
  const { error } = await supabase
    .from('admin_alerts')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', alertId);
  return !error;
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
  name: string;
  email: string;
  phone: string;
  location: string;
  avatar: string;
  specialty: string;
  userType: 'agent' | 'customer';
  verificationStatus: string;
  isBanned: boolean;
  bannedAt: string | null;
  bannedReason: string | null;
  createdAt: string;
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
      'id, full_name, email, phone, location, avatar_url, specialization, user_type, verification_status, is_banned, banned_at, banned_reason, created_at'
    )
    .in('user_type', ['agent', 'customer'])
    .order('created_at', { ascending: false })
    .limit(500);

  if (error || !Array.isArray(data)) return [];
  return data.map((row) => ({
    id: String(row.id),
    name: String(row.full_name || 'Member'),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    location: String(row.location || ''),
    avatar: String(row.avatar_url || ''),
    specialty: String(row.specialization || ''),
    userType: String(row.user_type || '').toLowerCase() === 'agent' ? 'agent' : 'customer',
    verificationStatus: String(row.verification_status || 'pending'),
    isBanned: Boolean(row.is_banned),
    bannedAt: row.banned_at ? String(row.banned_at) : null,
    bannedReason: row.banned_reason ? String(row.banned_reason) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  }));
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
