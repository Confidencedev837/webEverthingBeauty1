import { supabase } from '../lib/supabase';
import { invalidateCache } from './supabaseService';
import { humanizeError } from './errorFormatter';
import {
  BookingAddressType,
  BookingLifecycleEvent,
  SpecialistIdType,
  SpecialistVerificationRecord,
} from '../types';

export const VENUE_TYPE_OPTIONS: ReadonlyArray<{
  id: BookingAddressType;
  label: string;
  shortDesc: string;
  isCaution?: boolean;
}> = [
  { id: 'private_home', label: 'Private Home', shortDesc: 'House or apartment' },
  { id: 'residential_estate', label: 'Residential Estate', shortDesc: 'Gated estate or compound' },
  { id: 'hotel_shortlet', label: 'Hotel or Shortlet', shortDesc: 'Hotel room or shortlet', isCaution: true },
  { id: 'public_space', label: 'Public / Open Space', shortDesc: 'Office, salon, or event venue' },
];

export function formatVenueTypeLabel(type?: BookingAddressType | string | null): string {
  const found = VENUE_TYPE_OPTIONS.find((v) => v.id === type);
  return found ? found.label : 'Private Home';
}

/** Validates YYYY-MM-DD date of birth is at least 18 years old. */
export function validateAdultDob(isoDob: string): { valid: boolean; age?: number; error?: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDob || '').trim());
  if (!match) {
    return { valid: false, error: 'Enter your full birth day, month, and year.' };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day ||
    year < 1920
  ) {
    return { valid: false, error: 'Enter a real calendar date of birth.' };
  }

  const today = new Date();
  let age = today.getFullYear() - year;
  const mDiff = today.getMonth() - (month - 1);
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < day)) {
    age -= 1;
  }

  if (age < 18) {
    return {
      valid: false,
      age,
      error: 'You must be at least 18 years old to join or book on Everything Beauty.',
    };
  }
  return { valid: true, age };
}

export function isValidNigerianPhone11(raw: string): boolean {
  const clean = (raw || '').replace(/\D/g, '');
  return /^0[789][01]\d{8}$/.test(clean) || /^0\d{10}$/.test(clean);
}

/** Saves Date of Birth (server-enforced 18+) and/or Trusted Emergency Contact on `profiles`. */
export async function saveProfileSafetyInfo(
  userId: string,
  payload: {
    dateOfBirth?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    emergencyContactRelationship?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  const updates: Record<string, unknown> = {};
  if (payload.dateOfBirth !== undefined) updates.date_of_birth = payload.dateOfBirth;
  if (payload.emergencyContactName !== undefined) {
    updates.emergency_contact_name = payload.emergencyContactName.trim();
  }
  if (payload.emergencyContactPhone !== undefined) {
    updates.emergency_contact_phone = payload.emergencyContactPhone.replace(/\D/g, '').slice(0, 11);
  }
  if (payload.emergencyContactRelationship !== undefined) {
    updates.emergency_contact_relationship = payload.emergencyContactRelationship.trim();
  }

  const { error } = await supabase.from('profiles').update(updates).eq('id', userId);
  if (error) {
    return {
      success: false,
      error: humanizeError(error, 'Could not save your safety details right now. Please try again.'),
    };
  }
  return { success: true };
}

/**
 * Uploads a private specialist ID or live selfie directly into the private `kyc_documents` bucket.
 * Never returns a public URL—stores only the storage path so only owner & admins get temporary signed URLs.
 */
export async function uploadPrivateKycDocument(
  userId: string,
  file: File,
  kind: 'id_document' | 'live_selfie'
): Promise<{ path?: string; error?: string }> {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'pdf'].includes(ext) ? ext : 'jpg';
  const filePath = `${userId}/${kind}_${Date.now()}.${safeExt}`;

  const { error } = await supabase.storage.from('kyc_documents').upload(filePath, file, {
    cacheControl: '3600',
    upsert: true,
    contentType: file.type || 'image/jpeg',
  });

  if (error) {
    return {
      error: humanizeError(error, 'Could not upload your verification photo right now. Please try again.'),
    };
  }

  return { path: filePath };
}

/** Generates a temporary 5-minute signed URL for an authorized admin or owner to inspect a KYC photo. */
export async function getPrivateKycSignedUrl(path?: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from('kyc_documents')
    .createSignedUrl(path, 300);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function getSpecialistVerification(
  agentId: string
): Promise<SpecialistVerificationRecord | null> {
  if (!agentId) return null;
  const { data, error } = await supabase
    .from('specialist_verifications')
    .select('*')
    .eq('agent_id', agentId)
    .maybeSingle();

  if (error || !data) return null;

  return {
    agentId: String(data.agent_id),
    idType: data.id_type as SpecialistIdType,
    idDocumentPath: String(data.id_document_path),
    liveSelfiePath: String(data.live_selfie_path),
    guarantorName: String(data.guarantor_name),
    guarantorPhone: String(data.guarantor_phone),
    guarantorRelationship: String(data.guarantor_relationship),
    guarantorAddress: String(data.guarantor_address),
    status: data.status as SpecialistVerificationRecord['status'],
    adminNotes: data.admin_notes ? String(data.admin_notes) : null,
    submittedAt: String(data.submitted_at),
    reviewedAt: data.reviewed_at ? String(data.reviewed_at) : null,
  };
}

export async function getAllSpecialistVerificationsForAdmin(): Promise<
  Record<string, SpecialistVerificationRecord>
> {
  const { data, error } = await supabase
    .from('specialist_verifications')
    .select('*')
    .order('submitted_at', { ascending: false });

  if (error || !Array.isArray(data)) return {};

  const map: Record<string, SpecialistVerificationRecord> = {};
  for (const row of data) {
    const id = String(row.agent_id);
    map[id] = {
      agentId: id,
      idType: row.id_type as SpecialistIdType,
      idDocumentPath: String(row.id_document_path),
      liveSelfiePath: String(row.live_selfie_path),
      guarantorName: String(row.guarantor_name),
      guarantorPhone: String(row.guarantor_phone),
      guarantorRelationship: String(row.guarantor_relationship),
      guarantorAddress: String(row.guarantor_address),
      status: row.status as SpecialistVerificationRecord['status'],
      adminNotes: row.admin_notes ? String(row.admin_notes) : null,
      submittedAt: String(row.submitted_at),
      reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    };
  }
  return map;
}

export async function submitSpecialistVerification(params: {
  agentId: string;
  idType: SpecialistIdType;
  idDocumentPath: string;
  liveSelfiePath: string;
  guarantorName: string;
  guarantorPhone: string;
  guarantorRelationship: string;
  guarantorAddress: string;
}): Promise<{ success: boolean; error?: string }> {
  const nowIso = new Date().toISOString();
  const { error } = await supabase.from('specialist_verifications').upsert(
    {
      agent_id: params.agentId,
      id_type: params.idType,
      id_document_path: params.idDocumentPath,
      live_selfie_path: params.liveSelfiePath,
      guarantor_name: params.guarantorName.trim(),
      guarantor_phone: params.guarantorPhone.replace(/\D/g, '').slice(0, 11),
      guarantor_relationship: params.guarantorRelationship.trim(),
      guarantor_address: params.guarantorAddress.trim(),
      status: 'submitted',
      submitted_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: 'agent_id' }
  );

  if (error) {
    return {
      success: false,
      error: humanizeError(error, 'Could not submit your verification right now. Please try again.'),
    };
  }

  // Notify Admin Dashboard & ebeautyuniversal@gmail.com
  void supabase.functions.invoke('safety-sos', {
    body: { mode: 'verification_submitted' },
  });

  return { success: true };
}

export async function reviewSpecialistVerification(
  agentId: string,
  status: 'approved' | 'rejected',
  adminId: string,
  adminNotes?: string
): Promise<boolean> {
  const { error } = await supabase
    .from('specialist_verifications')
    .update({
      status,
      admin_notes: adminNotes?.trim() || null,
      reviewed_at: new Date().toISOString(),
      reviewed_by: adminId,
      updated_at: new Date().toISOString(),
    })
    .eq('agent_id', agentId);
  return !error;
}

/** Authenticated specialist arrival check-in RPC (spoof-proof; stamps arrived_at & starts visit timer). */
export async function confirmSpecialistArrival(
  bookingId: string,
  coords?: { lat: number; lng: number } | null
): Promise<{
  success: boolean;
  arrived_at?: string;
  service_started_at?: string;
  expected_end_at?: string;
  already_checked_in?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('confirm_specialist_arrival', {
      p_booking_id: bookingId,
      p_lat: coords?.lat ?? null,
      p_lng: coords?.lng ?? null,
    });
    if (error) {
      return {
        success: false,
        error: humanizeError(error, 'Could not confirm arrival right now. Please try again.'),
      };
    }
    const parsed = (data || {}) as {
      success: boolean;
      arrived_at?: string;
      service_started_at?: string;
      expected_end_at?: string;
      already_checked_in?: boolean;
      error?: string;
    };
    if (parsed.success) {
      invalidateCache('bookings:');
    }
    return parsed;
  } catch (err) {
    return {
      success: false,
      error: humanizeError(err, 'Could not confirm arrival right now. Please try again.'),
    };
  }
}

/** Dispatches two-way SOS / unsafe arrival / unsafe decline to Admin Alerts & ebeautyuniversal@gmail.com. */
export async function dispatchSafetySos(params: {
  mode: 'sos_emergency' | 'unsafe_arrival' | 'unsafe_decline';
  bookingId: string;
  lat?: number | null;
  lng?: number | null;
  notes?: string;
}): Promise<{ success: boolean; mapsUrl?: string; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke<{
      success: boolean;
      mapsUrl?: string;
      error?: string;
    }>('safety-sos', { body: params });

    if (error) {
      return {
        success: false,
        error: humanizeError(
          error,
          'Could not reach our safety server right now. Call 112 or 767 immediately if you are in danger.'
        ),
      };
    }
    if (data?.success && params.mode === 'unsafe_arrival') {
      invalidateCache('bookings:');
    }
    return data || { success: false };
  } catch (err) {
    return {
      success: false,
      error: humanizeError(
        err,
        'Could not reach our safety server right now. Call 112 or 767 immediately if you are in danger.'
      ),
    };
  }
}

/** Fetches the complete immutable lifecycle timestamp trail for a booking. */
export async function fetchBookingLifecycleEvents(
  bookingId: string
): Promise<BookingLifecycleEvent[]> {
  if (!bookingId) return [];
  const { data, error } = await supabase
    .from('booking_lifecycle_events')
    .select('id, booking_id, event_type, actor_id, actor_role, lat, lng, details, created_at')
    .eq('booking_id', bookingId)
    .order('created_at', { ascending: true });

  if (error || !Array.isArray(data)) return [];
  return data.map((row) => ({
    id: String(row.id),
    bookingId: String(row.booking_id),
    eventType: String(row.event_type),
    actorId: row.actor_id ? String(row.actor_id) : null,
    actorRole: (row.actor_role || 'SYSTEM') as BookingLifecycleEvent['actorRole'],
    lat: typeof row.lat === 'number' ? row.lat : null,
    lng: typeof row.lng === 'number' ? row.lng : null,
    details: (row.details && typeof row.details === 'object' ? row.details : {}) as Record<
      string,
      unknown
    >,
    createdAt: String(row.created_at),
  }));
}

/** Manually triggers the Admin Daily Operations & Safety Summary email to ebeautyuniversal@gmail.com. */
export async function sendAdminSummaryDigestNow(): Promise<{ success: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke<{ success: boolean; error?: string }>(
      'monitor-live-visits',
      { body: { mode: 'send_digest_now' } }
    );
    if (error) {
      return { success: false, error: humanizeError(error, 'Could not send summary email right now.') };
    }
    return data || { success: false };
  } catch (err) {
    return { success: false, error: humanizeError(err, 'Could not send summary email right now.') };
  }
}

/** Builds a clean pre-filled WhatsApp/SMS Safety Card URL to share with a saved Trusted Contact. */
export function buildEmergencyContactShareUrl(params: {
  emergencyPhone?: string | null;
  isUrgentSos?: boolean;
  serviceName: string;
  otherPartyName: string;
  address: string;
  venueLabel: string;
  bookingRef: string;
  expectedEndLabel?: string;
  mapsUrl?: string;
}): string {
  const digits = (params.emergencyPhone || '').replace(/\D/g, '');
  const intlPhone = digits.startsWith('0') && digits.length === 11 ? `234${digits.slice(1)}` : digits;

  const text = params.isUrgentSos
    ? `EMERGENCY SOS via Everything Beauty (${params.bookingRef}): I feel unsafe at my appointment (${params.serviceName} with ${params.otherPartyName}) at ${params.address} [${params.venueLabel}].${params.mapsUrl ? ` Live location: ${params.mapsUrl}` : ''} Please call me right away or contact 112 / 767.`
    : `Safety check-in via Everything Beauty (${params.bookingRef}): I just arrived and started my ${params.serviceName} appointment with ${params.otherPartyName} at ${params.address} [${params.venueLabel}].${params.expectedEndLabel ? ` Expected finish: ${params.expectedEndLabel}.` : ''}${params.mapsUrl ? ` Map pin: ${params.mapsUrl}` : ''}`;

  return intlPhone
    ? `https://wa.me/${intlPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}
