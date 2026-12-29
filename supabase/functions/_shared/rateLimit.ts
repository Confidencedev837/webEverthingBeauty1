import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  count: number;
}

export interface EnforceRateLimitOptions {
  bucket: string;
  identifier: string;
  maxHits: number;
  windowSeconds: number;
  message?: string;
  corsHeaders: Record<string, string>;
  adminClient?: SupabaseClient | null;
}

// Per-isolate sliding-window fallback used ONLY if DB RPC is unreachable or migration is pending
const fallbackBuckets = new Map<string, number[]>();

function checkMemoryFallback(
  bucket: string,
  identifier: string,
  maxHits: number,
  windowSeconds: number
): RateLimitResult {
  const now = Date.now();
  const windowMs = Math.max(1, windowSeconds) * 1000;
  const cutoff = now - windowMs;
  const key = `${bucket}::${identifier}`;
  const existing = (fallbackBuckets.get(key) || []).filter((ts) => ts > cutoff);

  if (existing.length >= maxHits) {
    const oldest = existing[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    fallbackBuckets.set(key, existing);
    return { allowed: false, remaining: 0, retryAfterSeconds, count: existing.length + 1 };
  }

  existing.push(now);
  fallbackBuckets.set(key, existing);

  if (fallbackBuckets.size > 4000) {
    for (const [k, list] of fallbackBuckets.entries()) {
      const kept = list.filter((ts) => ts > cutoff);
      if (kept.length === 0) fallbackBuckets.delete(k);
      else fallbackBuckets.set(k, kept);
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxHits - existing.length),
    retryAfterSeconds: 0,
    count: existing.length,
  };
}

export function extractClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf && cf.trim()) return cf.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim();
  return "unknown";
}

export async function hashIdentifier(raw: string): Promise<string> {
  const normalized = String(raw || "unknown").trim().toLowerCase();
  try {
    const data = new TextEncoder().encode(`eb-rl-v1:${normalized}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    const bytes = Array.from(new Uint8Array(digest));
    return bytes.map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
  } catch {
    return normalized.slice(0, 64);
  }
}

export const ADMIN_NOTIFICATION_EMAILS: readonly string[] = [
  "ebeautyuniversal@gmail.com",
  "confidenceorok30@gmail.com",
];

/**
 * Canonical internal Edge-Function-to-Edge-Function headers.
 * Sends `sb_secret_` strictly in `apikey` (never mixed with `sb_publishable_` or
 * duplicated in `Authorization`) to satisfy Supabase's gateway without 401 conflicts.
 */
export function buildInternalFunctionHeaders(serviceRoleKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    apikey: serviceRoleKey,
  };
}

export function isServiceRoleBearer(req: Request, serviceRoleKey?: string | null): boolean {
  if (!serviceRoleKey) return false;
  const apiKeyHeader = (req.headers.get("apikey") || "").trim();
  if (apiKeyHeader.length > 0 && apiKeyHeader === serviceRoleKey) {
    return true;
  }
  const authHeader = req.headers.get("Authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0 && token === serviceRoleKey) return true;
  }
  return false;
}

export function formatWaitPhrase(seconds: number): string {
  const safe = Math.max(1, Math.ceil(seconds));
  if (safe >= 3600) {
    const hrs = Math.ceil(safe / 3600);
    return hrs === 1 ? "about 1 hour" : `about ${hrs} hours`;
  }
  if (safe >= 120) {
    const mins = Math.ceil(safe / 60);
    return `about ${mins} minutes`;
  }
  if (safe >= 60) {
    return "about 1 minute";
  }
  return `${safe} seconds`;
}

export async function consumeRateLimit(params: {
  bucket: string;
  identifier: string;
  maxHits: number;
  windowSeconds: number;
  adminClient?: SupabaseClient | null;
}): Promise<RateLimitResult> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  const admin =
    params.adminClient ||
    (supabaseUrl && serviceRoleKey
      ? createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null);

  if (admin) {
    try {
      const { data, error } = await admin.rpc("consume_rate_limit", {
        p_bucket: params.bucket,
        p_identifier: params.identifier,
        p_max_hits: params.maxHits,
        p_window_seconds: params.windowSeconds,
      });

      if (!error && data && typeof data === "object") {
        const payload = data as {
          allowed?: boolean;
          remaining?: number;
          retry_after_seconds?: number;
          count?: number;
        };
        return {
          allowed: payload.allowed !== false,
          remaining: Number(payload.remaining ?? 0),
          retryAfterSeconds: Number(payload.retry_after_seconds ?? 0),
          count: Number(payload.count ?? 0),
        };
      }
    } catch {
      // Fall through to in-memory isolate fallback
    }
  }

  return checkMemoryFallback(
    params.bucket,
    params.identifier,
    params.maxHits,
    params.windowSeconds
  );
}

/**
 * Checks rate limit and returns a ready-to-send 429 Response if exceeded, or null when allowed.
 */
export async function enforceRateLimit(
  options: EnforceRateLimitOptions
): Promise<Response | null> {
  const result = await consumeRateLimit({
    bucket: options.bucket,
    identifier: options.identifier,
    maxHits: options.maxHits,
    windowSeconds: options.windowSeconds,
    adminClient: options.adminClient,
  });

  if (result.allowed) return null;

  const waitPhrase = formatWaitPhrase(result.retryAfterSeconds);
  const errorMessage =
    options.message ||
    `Too many attempts. Please wait ${waitPhrase} and try again.`;

  return new Response(
    JSON.stringify({
      success: false,
      allowed: false,
      code: "RATE_LIMITED",
      retryAfterSeconds: result.retryAfterSeconds,
      error: errorMessage,
    }),
    {
      status: 429,
      headers: {
        ...options.corsHeaders,
        "Content-Type": "application/json",
        "Retry-After": String(Math.max(1, result.retryAfterSeconds)),
      },
    }
  );
}
