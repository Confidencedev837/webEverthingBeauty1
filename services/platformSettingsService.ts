import { supabase } from '../lib/supabase';

export interface BookingFeeSettings {
  amountNgn: number;
  label: string;
  subtitle: string;
  updatedAt?: string;
}

export const DEFAULT_BOOKING_FEE: BookingFeeSettings = {
  amountNgn: 2500,
  label: 'Booking Protection',
  subtitle: 'Escrow safety & doorstep cover',
};

let cachedFee: { value: BookingFeeSettings; fetchedAt: number } | null = null;
const FEE_CACHE_TTL_MS = 30_000;

function normalizeFeePayload(
  raw: Record<string, unknown> | null | undefined,
  updatedAt?: string
): BookingFeeSettings {
  const rawAmt = Number(raw?.amount_ngn);
  const amountNgn =
    Number.isFinite(rawAmt) && rawAmt >= 0 && rawAmt <= 100_000
      ? Math.round(rawAmt)
      : DEFAULT_BOOKING_FEE.amountNgn;

  const label =
    typeof raw?.label === 'string' && raw.label.trim().length >= 2
      ? raw.label.trim().slice(0, 48)
      : DEFAULT_BOOKING_FEE.label;

  const subtitle =
    typeof raw?.subtitle === 'string' && raw.subtitle.trim().length >= 2
      ? raw.subtitle.trim().slice(0, 90)
      : DEFAULT_BOOKING_FEE.subtitle;

  return { amountNgn, label, subtitle, updatedAt };
}

/**
 * Fetches the live admin-configured Booking Protection fee from `public.platform_settings`.
 * Authoritative checkout charging happens server-side in `paystack-initialize` using the exact same row.
 */
export async function getBookingFeeSettings(
  forceRefresh = false
): Promise<BookingFeeSettings> {
  if (!forceRefresh && cachedFee && Date.now() - cachedFee.fetchedAt < FEE_CACHE_TTL_MS) {
    return cachedFee.value;
  }

  try {
    const { data, error } = await supabase
      .from('platform_settings')
      .select('value_json, updated_at')
      .eq('key', 'booking_fee')
      .maybeSingle();

    if (error || !data) {
      return cachedFee?.value || DEFAULT_BOOKING_FEE;
    }

    const parsed = normalizeFeePayload(
      (data.value_json || {}) as Record<string, unknown>,
      data.updated_at ? String(data.updated_at) : undefined
    );
    cachedFee = { value: parsed, fetchedAt: Date.now() };
    return parsed;
  } catch {
    return cachedFee?.value || DEFAULT_BOOKING_FEE;
  }
}

/**
 * Updates the live Booking Protection fee in `public.platform_settings` (Admin RLS enforced).
 */
export async function updateBookingFeeSettings(params: {
  amountNgn: number;
  label?: string;
  subtitle?: string;
  updatedBy?: string;
}): Promise<{ success: boolean; settings?: BookingFeeSettings; error?: string }> {
  const cleanAmt = Math.round(Number(params.amountNgn));
  if (!Number.isFinite(cleanAmt) || cleanAmt < 0 || cleanAmt > 100_000) {
    return {
      success: false,
      error: 'Enter a valid amount between ₦0 and ₦100,000.',
    };
  }

  const label = (params.label || DEFAULT_BOOKING_FEE.label).trim().slice(0, 48) || DEFAULT_BOOKING_FEE.label;
  const subtitle =
    (params.subtitle || DEFAULT_BOOKING_FEE.subtitle).trim().slice(0, 90) ||
    DEFAULT_BOOKING_FEE.subtitle;

  const nowIso = new Date().toISOString();
  const payload = {
    amount_ngn: cleanAmt,
    label,
    subtitle,
  };

  const { error } = await supabase.from('platform_settings').upsert(
    {
      key: 'booking_fee',
      value_json: payload,
      updated_at: nowIso,
      updated_by: params.updatedBy || null,
    },
    { onConflict: 'key' }
  );

  if (error) {
    return {
      success: false,
      error: 'Could not save the new booking protection fee right now. Please try again.',
    };
  }

  const updated: BookingFeeSettings = {
    amountNgn: cleanAmt,
    label,
    subtitle,
    updatedAt: nowIso,
  };
  cachedFee = { value: updated, fetchedAt: Date.now() };
  return { success: true, settings: updated };
}
