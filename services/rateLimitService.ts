/**
 * Unified Client + Server-Synced Rate Limiting Service
 *
 * - Auth actions (`signup`, `login`, `reset_password`, `google_auth`) verify against both:
 *   1. Local persistent cooldown/sliding-window state (instant UX + countdown timer)
 *   2. Server-side `auth-guard` Edge Function (IP + hashed-email Postgres rate limits + disposable email filter)
 * - Feature write actions (`booking`, `chat`, `review`, `service`, `support`, `contact`, `upload`)
 *   enforce fast local ceilings backed by server-side Postgres triggers & Edge Function limits.
 */

export type AuthGuardAction = 'signup' | 'login' | 'reset_password' | 'google_auth';

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
  error?: string;
  code?: 'RATE_LIMITED' | 'DISPOSABLE_EMAIL';
}

const STORAGE_KEY = 'eb_client_rl_v1';

const DIRECT_SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string) || 'https://oldcuvmiwnvrtypnxwou.supabase.co';
const SUPABASE_BASE_URL =
  typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}/api/eb`
    : DIRECT_SUPABASE_URL;
const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ||
  'sb_publishable_5_65_nDIk9Y8yLmK8-IOIg_OSQPGEMc';

const AUTH_GUARD_URL = `${SUPABASE_BASE_URL}/functions/v1/auth-guard`;

const DISPOSABLE_EMAIL_DOMAINS = new Set<string>([
  '10minutemail.com',
  '10minutemail.net',
  '20minutemail.com',
  'burnermail.io',
  'dispostable.com',
  'emailondeck.com',
  'fakeinbox.com',
  'getairmail.com',
  'getnada.com',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'inboxbear.com',
  'mailcatch.com',
  'maildrop.cc',
  'mailinator.com',
  'mailnesia.com',
  'mintemail.com',
  'mohmal.com',
  'moakt.com',
  'mytemp.email',
  'sharklasers.com',
  'spamgourmet.com',
  'temp-mail.io',
  'temp-mail.org',
  'tempail.com',
  'tempmail.com',
  'tempmail.net',
  'tempmailo.com',
  'tempr.email',
  'throwawaymail.com',
  'tmpmail.net',
  'tmpmail.org',
  'trashmail.com',
  'trashmail.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
]);

interface BucketEntry {
  hits: number[];
  lockedUntil?: number;
}

type BucketStore = Record<string, BucketEntry>;

function readStore(): BucketStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as BucketStore;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: BucketStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function formatRetryWait(seconds: number): string {
  const safe = Math.max(1, Math.ceil(seconds));
  if (safe >= 3600) {
    const hrs = Math.ceil(safe / 3600);
    return hrs === 1 ? 'about 1 hour' : `about ${hrs} hours`;
  }
  if (safe >= 120) {
    const mins = Math.ceil(safe / 60);
    return `about ${mins} minutes`;
  }
  if (safe >= 60) {
    return 'about 1 minute';
  }
  return `${safe} seconds`;
}

export function isDisposableEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx === -1) return false;
  return DISPOSABLE_EMAIL_DOMAINS.has(clean.slice(atIdx + 1));
}

export function setClientCooldown(bucket: string, retryAfterSeconds: number): void {
  if (retryAfterSeconds <= 0) return;
  const store = readStore();
  const existing = store[bucket] || { hits: [] };
  existing.lockedUntil = Date.now() + Math.ceil(retryAfterSeconds) * 1000;
  store[bucket] = existing;
  writeStore(store);
}

export function getRemainingCooldownSeconds(bucket: string): number {
  const store = readStore();
  const entry = store[bucket];
  if (!entry?.lockedUntil) return 0;
  const diffMs = entry.lockedUntil - Date.now();
  return diffMs > 0 ? Math.ceil(diffMs / 1000) : 0;
}

/**
 * Consumes a slot in a client-side sliding window bucket (persisted across page reloads).
 * Returns `{ allowed: false, retryAfterSeconds, error }` when the limit is hit.
 */
export function consumeClientRateLimit(params: {
  bucket: string;
  maxHits: number;
  windowSeconds: number;
  actionLabel: string;
}): RateLimitCheckResult {
  const now = Date.now();
  const windowMs = Math.max(1, params.windowSeconds) * 1000;
  const cutoff = now - windowMs;
  const store = readStore();
  const entry: BucketEntry = store[params.bucket] || { hits: [] };

  // Respect explicit server-pushed lockout first
  if (entry.lockedUntil && entry.lockedUntil > now) {
    const retryAfterSeconds = Math.ceil((entry.lockedUntil - now) / 1000);
    return {
      allowed: false,
      retryAfterSeconds,
      code: 'RATE_LIMITED',
      error: `Too many attempts to ${params.actionLabel}. Please wait ${formatRetryWait(retryAfterSeconds)} and try again.`,
    };
  }

  const recentHits = (entry.hits || []).filter((ts) => ts > cutoff);
  if (recentHits.length >= params.maxHits) {
    const oldest = recentHits[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    entry.hits = recentHits;
    entry.lockedUntil = now + retryAfterSeconds * 1000;
    store[params.bucket] = entry;
    writeStore(store);
    return {
      allowed: false,
      retryAfterSeconds,
      code: 'RATE_LIMITED',
      error: `Too many attempts to ${params.actionLabel}. Please wait ${formatRetryWait(retryAfterSeconds)} and try again.`,
    };
  }

  recentHits.push(now);
  store[params.bucket] = { hits: recentHits };
  writeStore(store);

  return { allowed: true, retryAfterSeconds: 0 };
}

const AUTH_CLIENT_LIMITS: Record<
  AuthGuardAction,
  { maxHits: number; windowSeconds: number; label: string }
> = {
  signup: { maxHits: 3, windowSeconds: 3600, label: 'create accounts' },
  login: { maxHits: 8, windowSeconds: 900, label: 'sign in' },
  reset_password: { maxHits: 3, windowSeconds: 900, label: 'request a password reset' },
  google_auth: { maxHits: 10, windowSeconds: 900, label: 'sign in with Google' },
};

/**
 * Full Auth rate-limit check: disposable email check + persistent local window +
 * real server-side IP & hashed-email check via `auth-guard` Edge Function.
 */
export async function checkAuthRateLimit(
  action: AuthGuardAction,
  email?: string
): Promise<RateLimitCheckResult> {
  const cleanEmail = (email || '').trim().toLowerCase();

  if (action === 'signup' && cleanEmail && isDisposableEmail(cleanEmail)) {
    return {
      allowed: false,
      retryAfterSeconds: 0,
      code: 'DISPOSABLE_EMAIL',
      error: 'Please use a regular email address. Temporary inbox addresses are not supported.',
    };
  }

  const config = AUTH_CLIENT_LIMITS[action];
  const bucket = `auth:${action}`;

  // 1. Check active cooldown / local ceiling first (instant feedback, zero wait)
  const existingLock = getRemainingCooldownSeconds(bucket);
  if (existingLock > 0) {
    return {
      allowed: false,
      retryAfterSeconds: existingLock,
      code: 'RATE_LIMITED',
      error: `Too many attempts to ${config.label}. Please wait ${formatRetryWait(existingLock)} and try again.`,
    };
  }

  // 2. Check server-side IP + hashed-email limit via `auth-guard` Edge Function
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(AUTH_GUARD_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({
        action,
        ...(cleanEmail ? { email: cleanEmail } : {}),
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      allowed?: boolean;
      code?: 'RATE_LIMITED' | 'DISPOSABLE_EMAIL';
      retryAfterSeconds?: number;
      error?: string;
    };

    if (res.status === 429 || data?.code === 'RATE_LIMITED' || data?.allowed === false) {
      const retryAfterSeconds = Math.max(
        1,
        Number(data?.retryAfterSeconds || res.headers.get('Retry-After') || 60)
      );
      if (data?.code !== 'DISPOSABLE_EMAIL') {
        setClientCooldown(bucket, retryAfterSeconds);
      }
      return {
        allowed: false,
        retryAfterSeconds: data?.code === 'DISPOSABLE_EMAIL' ? 0 : retryAfterSeconds,
        code: data?.code || 'RATE_LIMITED',
        error:
          data?.error ||
          `Too many attempts to ${config.label}. Please wait ${formatRetryWait(retryAfterSeconds)} and try again.`,
      };
    }
  } catch {
    // Network timeout or edge function not yet deployed: fall through cleanly to local + Supabase Auth rate limits
  } finally {
    clearTimeout(timeoutId);
  }

  // 3. Record local attempt so client ceiling + countdown stay accurate even offline
  return consumeClientRateLimit({
    bucket,
    maxHits: config.maxHits,
    windowSeconds: config.windowSeconds,
    actionLabel: config.label,
  });
}

/**
 * Resets the client-side login attempt counter after a successful login
 * so a legitimate user who mistyped their password once or twice starts fresh.
 */
export function clearLoginRateLimit(): void {
  const store = readStore();
  if (store['auth:login']) {
    delete store['auth:login'];
    writeStore(store);
  }
}
