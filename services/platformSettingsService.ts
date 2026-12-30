import { supabase } from '../lib/supabase';

export interface BookingFeeSettings {
  /** Dynamic fee percentage of service price (default 25.73% -> ₦2,573 on a ₦10,000 service). */
  feePercent: number;
  /** Floor in NGN so very small services still cover logistics & gateway costs. */
  minFeeNgn: number;
  /** Cap in NGN so high-ticket bridal/group services stay fair and conversion-friendly. */
  maxFeeNgn: number;
  /** Legacy/reference NGN amount on a ₦10,000 service (kept for backwards compatibility). */
  amountNgn: number;
  label: string;
  subtitle: string;
  updatedAt?: string;
}

export interface BookingFeeBreakdown {
  servicePriceNgn: number;
  totalFeeNgn: number;
  travelFeeNgn: number;
  sanitationFeeNgn: number;
  serviceFeeNgn: number;
  grandTotalNgn: number;
  effectivePercent: number;
}

export const DEFAULT_BOOKING_FEE: BookingFeeSettings = {
  feePercent: 25.73,
  minFeeNgn: 1273,
  maxFeeNgn: 12573,
  amountNgn: 2573,
  label: 'Service & Doorstep Cover',
  subtitle: 'Travel & logistics, hygiene kit, and escrow protection',
};

const TRAVEL_SHARE = 0.46;
const SANITATION_SHARE = 0.22;

/**
 * Splits any integer total platform fee into three exact Naira items:
 * Travel & Logistics (46%), Hygiene & Sanitation (22%), and Service & Escrow Protection (remainder 32%).
 * Guaranteed: travelFeeNgn + sanitationFeeNgn + serviceFeeNgn === totalFeeNgn (zero rounding drift).
 */
export function splitFeeIntoBreakdown(totalFeeNgn: number): {
  travelFeeNgn: number;
  sanitationFeeNgn: number;
  serviceFeeNgn: number;
} {
  const clean = Math.max(0, Math.round(Number(totalFeeNgn) || 0));
  if (clean === 0) {
    return { travelFeeNgn: 0, sanitationFeeNgn: 0, serviceFeeNgn: 0 };
  }
  const travelFeeNgn = Math.round(clean * TRAVEL_SHARE);
  const sanitationFeeNgn = Math.round(clean * SANITATION_SHARE);
  const serviceFeeNgn = Math.max(0, clean - travelFeeNgn - sanitationFeeNgn);
  return { travelFeeNgn, sanitationFeeNgn, serviceFeeNgn };
}

/**
 * Computes the dynamic Uber-style calculated fee & exact 3-part breakdown for any service price.
 * Mirrors the exact server-side formula inside `paystack-initialize`.
 */
export function calculateDynamicBookingFee(
  servicePriceNgn: number,
  settings: BookingFeeSettings = DEFAULT_BOOKING_FEE
): BookingFeeBreakdown {
  const cleanService = Math.max(0, Math.round(Number(servicePriceNgn) || 0));
  if (cleanService === 0) {
    return {
      servicePriceNgn: 0,
      totalFeeNgn: 0,
      travelFeeNgn: 0,
      sanitationFeeNgn: 0,
      serviceFeeNgn: 0,
      grandTotalNgn: 0,
      effectivePercent: 0,
    };
  }

  const pct = Number.isFinite(settings.feePercent) ? Math.max(0, Math.min(60, settings.feePercent)) : DEFAULT_BOOKING_FEE.feePercent;
  const minFee = Number.isFinite(settings.minFeeNgn) ? Math.max(0, Math.round(settings.minFeeNgn)) : DEFAULT_BOOKING_FEE.minFeeNgn;
  const maxFee = Number.isFinite(settings.maxFeeNgn) ? Math.max(minFee, Math.round(settings.maxFeeNgn)) : DEFAULT_BOOKING_FEE.maxFeeNgn;

  const rawFee = Math.round((cleanService * pct) / 100);
  const totalFeeNgn = pct === 0 ? 0 : Math.min(maxFee, Math.max(minFee, rawFee));
  const parts = splitFeeIntoBreakdown(totalFeeNgn);

  return {
    servicePriceNgn: cleanService,
    totalFeeNgn,
    ...parts,
    grandTotalNgn: cleanService + totalFeeNgn,
    effectivePercent: Number(((totalFeeNgn / cleanService) * 100).toFixed(2)),
  };
}

/**
 * Authoritative Beauty Agent payout earnings for a booking (NEVER includes Everything Beauty's platform fee).
 */
export function getAgentEarningsNgn(booking: {
  servicePriceNgn?: number | null;
  platformFeeNgn?: number | null;
  amountPaidKobo?: number | null;
  price?: number | null;
}): number {
  if (typeof booking.servicePriceNgn === 'number' && booking.servicePriceNgn > 0) {
    return Math.round(booking.servicePriceNgn);
  }
  const grossNgn =
    typeof booking.amountPaidKobo === 'number' && booking.amountPaidKobo > 0
      ? Math.round(booking.amountPaidKobo / 100)
      : Math.round(Number(booking.price || 0));
  const feeNgn =
    typeof booking.platformFeeNgn === 'number' && booking.platformFeeNgn > 0
      ? Math.round(booking.platformFeeNgn)
      : 0;
  return Math.max(0, grossNgn - feeNgn);
}

let cachedFee: { value: BookingFeeSettings; fetchedAt: number } | null = null;
const FEE_CACHE_TTL_MS = 30_000;

function normalizeFeePayload(
  raw: Record<string, unknown> | null | undefined,
  updatedAt?: string
): BookingFeeSettings {
  const rawPct = Number(raw?.fee_percent);
  const feePercent =
    Number.isFinite(rawPct) && rawPct >= 0 && rawPct <= 60
      ? Number(rawPct.toFixed(2))
      : DEFAULT_BOOKING_FEE.feePercent;

  const rawMin = Number(raw?.min_fee_ngn);
  const minFeeNgn =
    Number.isFinite(rawMin) && rawMin >= 0 && rawMin <= 50_000
      ? Math.round(rawMin)
      : DEFAULT_BOOKING_FEE.minFeeNgn;

  const rawMax = Number(raw?.max_fee_ngn);
  const maxFeeNgn =
    Number.isFinite(rawMax) && rawMax >= minFeeNgn && rawMax <= 100_000
      ? Math.round(rawMax)
      : Math.max(minFeeNgn, DEFAULT_BOOKING_FEE.maxFeeNgn);

  const amountNgn = Math.round((10_000 * feePercent) / 100);

  const label =
    typeof raw?.label === 'string' && raw.label.trim().length >= 2
      ? raw.label.trim().slice(0, 48)
      : DEFAULT_BOOKING_FEE.label;

  const subtitle =
    typeof raw?.subtitle === 'string' && raw.subtitle.trim().length >= 2
      ? raw.subtitle.trim().slice(0, 90)
      : DEFAULT_BOOKING_FEE.subtitle;

  return { feePercent, minFeeNgn, maxFeeNgn, amountNgn, label, subtitle, updatedAt };
}

/**
 * Fetches the live admin-configured fee settings from `public.platform_settings`.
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
 * Updates the live dynamic fee percentage & min/max caps in `public.platform_settings` (Admin RLS enforced).
 */
export async function updateBookingFeeSettings(params: {
  feePercent?: number;
  minFeeNgn?: number;
  maxFeeNgn?: number;
  amountNgn?: number;
  label?: string;
  subtitle?: string;
  updatedBy?: string;
}): Promise<{ success: boolean; settings?: BookingFeeSettings; error?: string }> {
  const cleanPct = Number(
    (params.feePercent !== undefined
      ? params.feePercent
      : params.amountNgn !== undefined
        ? (params.amountNgn / 10_000) * 100
        : DEFAULT_BOOKING_FEE.feePercent
    ).toFixed(2)
  );
  if (!Number.isFinite(cleanPct) || cleanPct < 0 || cleanPct > 60) {
    return {
      success: false,
      error: 'Enter a valid fee percentage between 0% and 60%.',
    };
  }

  const cleanMin = Math.round(
    params.minFeeNgn !== undefined ? Number(params.minFeeNgn) : DEFAULT_BOOKING_FEE.minFeeNgn
  );
  const cleanMax = Math.round(
    params.maxFeeNgn !== undefined ? Number(params.maxFeeNgn) : DEFAULT_BOOKING_FEE.maxFeeNgn
  );

  if (!Number.isFinite(cleanMin) || cleanMin < 0 || !Number.isFinite(cleanMax) || cleanMax < cleanMin || cleanMax > 100_000) {
    return {
      success: false,
      error: 'Minimum fee must be ₦0 or more and less than or equal to maximum fee (up to ₦100,000).',
    };
  }

  const label = (params.label || DEFAULT_BOOKING_FEE.label).trim().slice(0, 48) || DEFAULT_BOOKING_FEE.label;
  const subtitle =
    (params.subtitle || DEFAULT_BOOKING_FEE.subtitle).trim().slice(0, 90) ||
    DEFAULT_BOOKING_FEE.subtitle;

  const sampleAmt = Math.round((10_000 * cleanPct) / 100);
  const nowIso = new Date().toISOString();
  const payload = {
    fee_percent: cleanPct,
    min_fee_ngn: cleanMin,
    max_fee_ngn: cleanMax,
    amount_ngn: sampleAmt,
    label,
    subtitle,
  };

  const { data: upsertedRows, error } = await supabase
    .from('platform_settings')
    .upsert(
      {
        key: 'booking_fee',
        value_json: payload,
        updated_at: nowIso,
        updated_by: params.updatedBy || null,
      },
      { onConflict: 'key' }
    )
    .select('key');

  if (error || !Array.isArray(upsertedRows) || upsertedRows.length === 0) {
    return {
      success: false,
      error: 'Could not save the new fee settings right now. Please try again.',
    };
  }

  const updated: BookingFeeSettings = {
    feePercent: cleanPct,
    minFeeNgn: cleanMin,
    maxFeeNgn: cleanMax,
    amountNgn: sampleAmt,
    label,
    subtitle,
    updatedAt: nowIso,
  };
  cachedFee = { value: updated, fetchedAt: Date.now() };
  return { success: true, settings: updated };
}
