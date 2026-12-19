import { supabase } from '../lib/supabase';
import { invalidateCache } from './supabaseService';
import { humanizeError } from './errorFormatter';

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
let paystackScriptPromise: Promise<boolean> | null = null;

/** Dynamically loads Paystack Inline V2 script once on demand without bloating initial page bundle. */
export function loadPaystackInlineScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (typeof window.PaystackPop === 'function') return Promise.resolve(true);

  if (paystackScriptPromise) return paystackScriptPromise;

  paystackScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PAYSTACK_INLINE_SRC}"]`
    );
    if (existing) {
      if (typeof window.PaystackPop === 'function') {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(typeof window.PaystackPop === 'function'), {
        once: true,
      });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = PAYSTACK_INLINE_SRC;
    script.async = true;
    script.onload = () => resolve(typeof window.PaystackPop === 'function');
    script.onerror = () => {
      paystackScriptPromise = null;
      resolve(false);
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
          'We could not start Paystack checkout right now. You can reserve and pay later from your dashboard.'
        ),
      };
    }

    if (!data) {
      return {
        success: false,
        error: 'We could not start Paystack checkout right now. Please try again.',
      };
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
        'We could not open Paystack checkout right now. You can reserve and pay later from your dashboard.'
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

  // Fallback to hosted Paystack redirect if inline script was blocked by strict network/CSP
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
    try {
      const popup = new window.PaystackPop!();
      popup.resumeTransaction(accessCode, {
        onSuccess: (tx) => {
          const finalRef = tx?.reference || tx?.trxref || reference;
          void verifyBookingPaystack({
            reference: finalRef,
            bookingId: params.bookingId,
          }).then((verifyRes) => {
            if (verifyRes.success) {
              resolve({ outcome: 'paid', reference: finalRef });
            } else {
              resolve({
                outcome: 'error',
                message:
                  verifyRes.error ||
                  `Payment received (Ref: ${finalRef}) and is being confirmed automatically.`,
              });
            }
          });
        },
        onCancel: () => {
          resolve({ outcome: 'cancelled' });
        },
        onError: (err) => {
          if (authorizationUrl) {
            window.location.assign(authorizationUrl);
            resolve({ outcome: 'redirecting', reference });
            return;
          }
          resolve({
            outcome: 'error',
            message: humanizeError(err?.message, 'The payment window ran into a problem. Please try again.'),
          });
        },
      });
    } catch {
      if (authorizationUrl) {
        window.location.assign(authorizationUrl);
        resolve({ outcome: 'redirecting', reference });
        return;
      }
      resolve({
        outcome: 'error',
        message: 'We could not open the payment window right now. Please try again.',
      });
    }
  });
}
