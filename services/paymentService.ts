import { supabase } from '../lib/supabase';
import { invalidateCache } from './supabaseService';
import { humanizeError } from './errorFormatter';
import { BookingCompletionCodeRecord } from '../types';

export interface PaystackInitResult {
  success: boolean;
  alreadyPaid?: boolean;
  code?: string;
  reference?: string;
  accessCode?: string;
  authorizationUrl?: string;
  amountKobo?: number;
  amountNgn?: number;
  error?: string;
}

export interface PaystackVerifyResult {
  success: boolean;
  status?: string;
  alreadyVerified?: boolean;
  bookingId?: string;
  reference?: string;
  amountKobo?: number;
  paidAt?: string;
  error?: string;
}

interface PaystackResumeCallbacks {
  onLoad?: (response?: unknown) => void;
  onSuccess?: (transaction: { reference?: string; trxref?: string }) => void;
  onCancel?: () => void;
  onError?: (err: { message?: string }) => void;
}

interface PaystackPopInstance {
  resumeTransaction: (accessCode: string, callbacks?: PaystackResumeCallbacks) => void;
}

declare global {
  interface Window {
    PaystackPop?: new () => PaystackPopInstance;
  }
}

const PAYSTACK_INLINE_SRC = 'https://js.paystack.co/v2/inline.js';
const PENDING_PAYSTACK_REFS_KEY = 'eb_pending_paystack_refs';
const PENDING_REF_TTL_MS = 72 * 60 * 60 * 1000;
let paystackScriptPromise: Promise<boolean> | null = null;

interface StoredPendingRef {
  bookingId: string;
  reference: string;
  createdAt: number;
}

export function savePendingPaystackRef(bookingId: string, reference: string): void {
  if (typeof window === 'undefined' || !bookingId || !reference) return;
  try {
    const existing = getPendingPaystackRefs().filter((item) => item.bookingId !== bookingId);
    existing.push({ bookingId, reference, createdAt: Date.now() });
    localStorage.setItem(PENDING_PAYSTACK_REFS_KEY, JSON.stringify(existing.slice(-20)));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function getPendingPaystackRefs(): StoredPendingRef[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_PAYSTACK_REFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - PENDING_REF_TTL_MS;
    return parsed.filter(
      (item): item is StoredPendingRef =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as StoredPendingRef).bookingId === 'string' &&
            typeof (item as StoredPendingRef).reference === 'string' &&
            typeof (item as StoredPendingRef).createdAt === 'number' &&
            (item as StoredPendingRef).createdAt > cutoff
        )
    );
  } catch {
    return [];
  }
}

export function clearPendingPaystackRef(reference?: string, bookingId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const remaining = getPendingPaystackRefs().filter(
      (item) =>
        (!reference || item.reference !== reference) &&
        (!bookingId || item.bookingId !== bookingId)
    );
    if (remaining.length === 0) {
      localStorage.removeItem(PENDING_PAYSTACK_REFS_KEY);
    } else {
      localStorage.setItem(PENDING_PAYSTACK_REFS_KEY, JSON.stringify(remaining));
    }
  } catch {
    // Ignore storage errors
  }
}

/** Dynamically loads Paystack Inline V2 script once on demand with a hard timeout so checkout never hangs. */
export function loadPaystackInlineScript(timeoutMs = 3500): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (typeof window.PaystackPop === 'function') return Promise.resolve(true);

  if (paystackScriptPromise) return paystackScriptPromise;

  paystackScriptPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!ok) {
        paystackScriptPromise = null;
      }
      resolve(ok);
    };

    const timer = window.setTimeout(() => {
      finish(typeof window.PaystackPop === 'function');
    }, timeoutMs);

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PAYSTACK_INLINE_SRC}"]`
    );
    if (existing) {
      if (typeof window.PaystackPop === 'function') {
        finish(true);
        return;
      }
      if (existing.dataset.ebLoadFailed === 'true') {
        existing.remove();
      } else {
        existing.addEventListener('load', () => finish(typeof window.PaystackPop === 'function'), {
          once: true,
        });
        existing.addEventListener('error', () => finish(false), { once: true });
        return;
      }
    }

    const script = document.createElement('script');
    script.src = PAYSTACK_INLINE_SRC;
    script.async = true;
    script.onload = () => finish(typeof window.PaystackPop === 'function');
    script.onerror = () => {
      script.dataset.ebLoadFailed = 'true';
      finish(false);
    };
    document.head.appendChild(script);
  });

  return paystackScriptPromise;
}

/**
 * Calls server-side Edge Function `paystack-initialize` so the amount (in integer kobo)
 * is computed directly from Supabase DB and never trusted from the browser.
 */
export async function initializeBookingPaystack(params: {
  bookingId: string;
  callbackUrl?: string;
}): Promise<PaystackInitResult> {
  try {
    const { data, error } = await supabase.functions.invoke<PaystackInitResult>(
      'paystack-initialize',
      {
        body: {
          bookingId: params.bookingId,
          callbackUrl: params.callbackUrl,
        },
      }
    );

    if (error) {
      return {
        success: false,
        error: humanizeError(
          error,
          'We could not open Paystack checkout right now. Please try again in a moment.'
        ),
      };
    }

    if (!data) {
      return {
        success: false,
        error: 'We could not start Paystack checkout right now. Please try again.',
      };
    }

    if (data.success && data.reference && !data.alreadyPaid) {
      savePendingPaystackRef(params.bookingId, data.reference);
    }

    return data;
  } catch (err: unknown) {
    return {
      success: false,
      error: humanizeError(err, 'We could not start Paystack checkout right now. Please try again.'),
    };
  }
}

/** Verifies a completed Paystack reference server-side with Paystack API and marks the booking paid. */
export async function verifyBookingPaystack(params: {
  reference: string;
  bookingId?: string;
}): Promise<PaystackVerifyResult> {
  try {
    const { data, error } = await supabase.functions.invoke<PaystackVerifyResult>(
      'paystack-verify',
      {
        body: {
          reference: params.reference,
          bookingId: params.bookingId,
        },
      }
    );

    if (error) {
      return {
        success: false,
        error: humanizeError(error, 'We could not confirm your payment status yet. Please refresh in a moment.'),
      };
    }

    if (data?.success) {
      clearPendingPaystackRef(params.reference, data.bookingId || params.bookingId);
      invalidateCache('bookings:');
      invalidateCache('metrics:platform');
    }

    return data || { success: false, error: 'We could not confirm your payment status yet. Please refresh in a moment.' };
  } catch (err: unknown) {
    return {
      success: false,
      error: humanizeError(err, 'We could not confirm your payment status yet. Please refresh in a moment.'),
    };
  }
}

export type CheckoutOutcome =
  | { outcome: 'paid'; reference: string }
  | { outcome: 'cancelled' }
  | { outcome: 'redirecting'; reference: string }
  | { outcome: 'error'; message: string; code?: string };

export const SUPPORTED_NIGERIAN_BANKS = [
  'PalmPay',
  'OPay Digital Services',
  'Moniepoint Microfinance Bank',
  'Kuda Bank',
  'Guaranty Trust Bank (GTBank)',
  'Access Bank',
  'Zenith Bank',
  'United Bank for Africa (UBA)',
  'First Bank of Nigeria',
  'Stanbic IBTC Bank',
  'Fidelity Bank',
  'First City Monument Bank (FCMB)',
  'Sterling Bank',
  'Wema Bank / ALAT',
  'Union Bank of Nigeria',
  'Polaris Bank',
  'Providus Bank',
] as const;

export interface AgentWithdrawalResult {
  success: boolean;
  reference?: string;
  amountKobo?: number;
  amountNgn?: number;
  bookingCount?: number;
  status?: 'processing' | 'success';
  maskedAccount?: string;
  bankName?: string;
  error?: string;
}

/** Triggers server-side specialist withdrawal for paid bookings completed at least 2 hours ago. */
export async function requestAgentWithdrawal(): Promise<AgentWithdrawalResult> {
  try {
    const { data, error } = await supabase.functions.invoke<AgentWithdrawalResult>(
      'paystack-withdraw',
      { body: {} }
    );
    if (error) {
      return {
        success: false,
        error: humanizeError(error, 'We could not send your withdrawal right now. Your balance is still safe.'),
      };
    }
    if (data?.success) {
      invalidateCache('bookings:');
      invalidateCache('agent:');
    }
    return data || { success: false, error: 'We could not send your withdrawal right now. Please try again.' };
  } catch (err: unknown) {
    return {
      success: false,
      error: humanizeError(err, 'We could not send your withdrawal right now. Please try again.'),
    };
  }
}

export interface BookingRefundResult {
  success: boolean;
  status?: string;
  alreadyRefunded?: boolean;
  method?: 'instant_bank_transfer' | 'original_channel';
  refundReference?: string;
  amountNgn?: number;
  bankName?: string;
  maskedAccount?: string;
  error?: string;
}

/** Unlocks customer's instant escrow refund immediately when a specialist declines a paid booking. */
export async function unlockBookingRefundOnDecline(bookingId: string): Promise<BookingRefundResult> {
  try {
    const { data, error } = await supabase.functions.invoke<BookingRefundResult>('paystack-refund', {
      body: { bookingId, mode: 'unlock_on_decline' },
    });
    if (error) {
      return { success: false, error: error.message };
    }
    invalidateCache('bookings:');
    return data || { success: false };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Could not unlock refund.',
    };
  }
}

/**
 * Disburses a customer's escrow refund either directly via NIBSS NIP Instant Transfer (<60s to PalmPay/OPay/NUBAN)
 * or via Paystack Original Channel Reversal (3-10 business days on debit cards).
 */
export async function claimBookingRefund(params: {
  bookingId: string;
  mode: 'instant_bank_transfer' | 'original_channel';
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
}): Promise<BookingRefundResult> {
  try {
    const { data, error } = await supabase.functions.invoke<BookingRefundResult>('paystack-refund', {
      body: params,
    });
    if (error) {
      return {
        success: false,
        error: humanizeError(error, 'We could not process your refund right now. Please try again.'),
      };
    }
    if (data?.success) {
      invalidateCache('bookings:');
    }
    return data || { success: false, error: 'We could not process your refund right now. Please try again.' };
  } catch (err: unknown) {
    return {
      success: false,
      error: humanizeError(err, 'We could not process your refund right now. Please try again.'),
    };
  }
}

/**
 * End-to-end client orchestrator:
 * 1. Initializes transaction server-side (kobo amount locked on server).
 * 2. Opens Paystack V2 Inline Popup via `resumeTransaction(accessCode)` (falls back to redirect if blocked).
 * 3. Verifies reference server-side before reporting `paid`.
 */
export async function launchBookingPaystackCheckout(params: {
  bookingId: string;
  callbackUrl?: string;
}): Promise<CheckoutOutcome> {
  const [initRes, scriptLoaded] = await Promise.all([
    initializeBookingPaystack(params),
    loadPaystackInlineScript(),
  ]);

  if (!initRes.success) {
    return {
      outcome: 'error',
      code: initRes.code,
      message: humanizeError(
        initRes.error,
        'We could not open Paystack checkout right now. Please try again in a moment.'
      ),
    };
  }

  if (initRes.alreadyPaid && initRes.reference) {
    invalidateCache('bookings:');
    return { outcome: 'paid', reference: initRes.reference };
  }

  const reference = initRes.reference || '';
  const accessCode = initRes.accessCode || '';
  const authorizationUrl = initRes.authorizationUrl || '';

  // Fallback to hosted Paystack redirect if inline script was blocked or timed out
  if (!scriptLoaded || !window.PaystackPop || !accessCode) {
    if (authorizationUrl) {
      window.location.assign(authorizationUrl);
      return { outcome: 'redirecting', reference };
    }
    return {
      outcome: 'error',
      message: 'We could not open the payment window. Please check your internet connection and try again.',
    };
  }

  return new Promise<CheckoutOutcome>((resolve) => {
    let settled = false;
    let modalOpened = false;

    const finish = (result: CheckoutOutcome) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(openWatchdog);
      resolve(result);
    };

    // Watchdog: if Paystack's inline iframe never mounts (e.g. popup blocker, mobile WebView, or script stall),
    // automatically hand off straight to Paystack's hosted checkout URL instead of spinning forever.
    const openWatchdog = window.setTimeout(() => {
      if (settled || modalOpened) return;
      const hasPaystackFrame = Boolean(
        document.querySelector('iframe[src*="paystack"], iframe[name*="paystack"], [id*="paystack"]')
      );
      if (hasPaystackFrame) {
        modalOpened = true;
        return;
      }
      if (authorizationUrl) {
        window.location.assign(authorizationUrl);
        finish({ outcome: 'redirecting', reference });
      } else {
        finish({
          outcome: 'error',
          message: 'Paystack checkout took too long to open. Please tap Pay & Book again.',
        });
      }
    }, 4000);

    try {
      const popup = new window.PaystackPop!();
      if (typeof popup?.resumeTransaction !== 'function') {
        if (authorizationUrl) {
          window.location.assign(authorizationUrl);
          finish({ outcome: 'redirecting', reference });
          return;
        }
        finish({
          outcome: 'error',
          message: 'We could not open the payment window right now. Please try again.',
        });
        return;
      }

      popup.resumeTransaction(accessCode, {
        onLoad: () => {
          modalOpened = true;
          window.clearTimeout(openWatchdog);
        },
        onSuccess: (tx) => {
          modalOpened = true;
          window.clearTimeout(openWatchdog);
          const finalRef = tx?.reference || tx?.trxref || reference;
          void verifyBookingPaystack({
            reference: finalRef,
            bookingId: params.bookingId,
          }).then((verifyRes) => {
            if (verifyRes.success) {
              finish({ outcome: 'paid', reference: finalRef });
            } else {
              finish({
                outcome: 'error',
                message:
                  verifyRes.error ||
                  `Payment received (Ref: ${finalRef}) and is being confirmed automatically.`,
              });
            }
          });
        },
        onCancel: () => {
          finish({ outcome: 'cancelled' });
        },
        onError: (err) => {
          if (authorizationUrl) {
            window.location.assign(authorizationUrl);
            finish({ outcome: 'redirecting', reference });
            return;
          }
          finish({
            outcome: 'error',
            message: humanizeError(err?.message, 'The payment window ran into a problem. Please try again.'),
          });
        },
      });
    } catch {
      if (authorizationUrl) {
        window.location.assign(authorizationUrl);
        finish({ outcome: 'redirecting', reference });
        return;
      }
      finish({
        outcome: 'error',
        message: 'We could not open the payment window right now. Please try again.',
      });
    }
  });
}

export interface RequestCompletionCodeResult {
  success: boolean;
  expiresAt?: string;
  cooldownSeconds?: number;
  alreadySentRecently?: boolean;
  alreadyCompleted?: boolean;
  emailSent?: boolean;
  message?: string;
  error?: string;
}

/**
 * Called by the specialist once the appointment is finished.
 * Server generates a 4-digit PIN, stores it readable ONLY by the customer, and emails it to the client.
 * Never returns the raw PIN to the specialist browser.
 */
export async function requestBookingCompletionCode(
  bookingId: string
): Promise<RequestCompletionCodeResult> {
  try {
    const { data, error } = await supabase.functions.invoke<RequestCompletionCodeResult>(
      'completion-code',
      { body: { bookingId } }
    );
    if (error) {
      return {
        success: false,
        error: humanizeError(
          error,
          'We could not send the completion code right now. Please try again.'
        ),
      };
    }
    return (
      data || {
        success: false,
        error: 'We could not send the completion code right now. Please try again.',
      }
    );
  } catch (err: unknown) {
    return {
      success: false,
      error: humanizeError(
        err,
        'We could not send the completion code right now. Please try again.'
      ),
    };
  }
}

export interface VerifyCompletionCodeResult {
  success: boolean;
  booking_id?: string;
  completed_at?: string;
  unlock_at?: string;
  already_completed?: boolean;
  attempts_remaining?: number;
  expired?: boolean;
  locked?: boolean;
  error?: string;
}

/**
 * Verifies the 4-digit client completion PIN in Postgres (`SECURITY DEFINER`),
 * marks the booking completed, and immediately starts the 2-hour escrow release timer.
 */
export async function verifyBookingCompletionCode(
  bookingId: string,
  code: string
): Promise<VerifyCompletionCodeResult> {
  try {
    const cleanCode = code.replace(/\D/g, '').slice(0, 4);
    const { data, error } = await supabase.rpc('verify_booking_completion_code', {
      p_booking_id: bookingId,
      p_code: cleanCode,
    });

    if (error) {
      return {
        success: false,
        error: humanizeError(
          error,
          'We could not verify that code right now. Please try again.'
        ),
      };
    }

    const parsed = (data || {}) as VerifyCompletionCodeResult;
    if (parsed.success) {
      invalidateCache('bookings:');
      invalidateCache('agent:');
      invalidateCache('metrics:platform');
    }
    return parsed;
  } catch (err: unknown) {
    return {
      success: false,
      error: humanizeError(
        err,
        'We could not verify that code right now. Please try again.'
      ),
    };
  }
}

/**
 * Fetches active (unused & unexpired) 4-digit completion codes for the signed-in customer.
 * RLS restricts this table strictly to the booking customer and admins.
 */
export async function getCustomerActiveCompletionCodes(
  customerId: string
): Promise<Record<string, BookingCompletionCodeRecord>> {
  if (!customerId) return {};
  const { data, error } = await supabase
    .from('booking_completion_codes')
    .select('booking_id, code, attempts, max_attempts, requested_at, expires_at, used_at')
    .eq('customer_id', customerId)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString());

  if (error || !Array.isArray(data)) return {};

  const map: Record<string, BookingCompletionCodeRecord> = {};
  for (const row of data) {
    const bid = String(row.booking_id);
    map[bid] = {
      bookingId: bid,
      code: String(row.code),
      attempts: Number(row.attempts || 0),
      maxAttempts: Number(row.max_attempts || 5),
      requestedAt: String(row.requested_at),
      expiresAt: String(row.expires_at),
      usedAt: row.used_at ? String(row.used_at) : null,
    };
  }
  return map;
}
