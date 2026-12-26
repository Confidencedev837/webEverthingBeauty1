import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  consumeRateLimit,
  extractClientIp,
  formatWaitPhrase,
  hashIdentifier,
} from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type AuthAction = "signup" | "login" | "reset_password" | "google_auth";

interface AuthGuardPayload {
  action?: AuthAction;
  email?: string;
}

const VALID_ACTIONS = new Set<AuthAction>([
  "signup",
  "login",
  "reset_password",
  "google_auth",
]);

/** Common disposable / temporary inbox domains blocked on account creation to prevent spam signups. */
const DISPOSABLE_EMAIL_DOMAINS = new Set<string>([
  "10minutemail.com",
  "10minutemail.net",
  "20minutemail.com",
  "burnermail.io",
  "dispostable.com",
  "emailondeck.com",
  "fakeinbox.com",
  "getairmail.com",
  "getnada.com",
  "guerrillamail.biz",
  "guerrillamail.com",
  "guerrillamail.de",
  "guerrillamail.net",
  "guerrillamail.org",
  "guerrillamailblock.com",
  "harakirimail.com",
  "inboxbear.com",
  "mailcatch.com",
  "maildrop.cc",
  "mailinator.com",
  "mailnesia.com",
  "mintemail.com",
  "mohmal.com",
  "moakt.com",
  "mytemp.email",
  "sharklasers.com",
  "spamgourmet.com",
  "temp-mail.io",
  "temp-mail.org",
  "tempail.com",
  "tempmail.com",
  "tempmail.net",
  "tempmailo.com",
  "tempr.email",
  "throwawaymail.com",
  "tmpmail.net",
  "tmpmail.org",
  "trashmail.com",
  "trashmail.net",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
]);

function jsonResponse(body: Record<string, unknown>, status = 200, retryAfter?: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      ...(retryAfter && retryAfter > 0 ? { "Retry-After": String(retryAfter) } : {}),
    },
  });
}

function getEmailDomain(email: string): string {
  const idx = email.lastIndexOf("@");
  if (idx === -1) return "";
  return email.slice(idx + 1).trim().toLowerCase();
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ allowed: false, error: "Method not allowed." }, 405);
  }

  try {
    const body = (await req.json().catch(() => ({}))) as AuthGuardPayload;
    const action = body.action;
    if (!action || !VALID_ACTIONS.has(action)) {
      return jsonResponse({ allowed: false, error: "Invalid auth check request." }, 400);
    }

    const cleanEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    // Block throwaway disposable email domains on signup before consuming Supabase Auth quota
    if (action === "signup" && cleanEmail.includes("@")) {
      const domain = getEmailDomain(cleanEmail);
      if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
        return jsonResponse(
          {
            allowed: false,
            code: "DISPOSABLE_EMAIL",
            error: "Please use a regular email address. Temporary inbox addresses are not supported.",
          },
          400
        );
      }
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const admin =
      supabaseUrl && serviceRoleKey
        ? createClient(supabaseUrl, serviceRoleKey, {
            auth: { autoRefreshToken: false, persistSession: false },
          })
        : null;

    const ip = extractClientIp(req);
    const ipHash = await hashIdentifier(`ip:${ip}`);
    const emailHash = cleanEmail ? await hashIdentifier(`email:${cleanEmail}`) : "";

    const checks: Array<{
      bucket: string;
      identifier: string;
      maxHits: number;
      windowSeconds: number;
      label: string;
    }> = [];

    if (action === "signup") {
      // Stop spam account farms per IP (3/hour, 6/day) and duplicate email bursts (2/15min)
      checks.push(
        { bucket: "auth:signup:ip:1h", identifier: ipHash, maxHits: 3, windowSeconds: 3600, label: "create accounts" },
        { bucket: "auth:signup:ip:24h", identifier: ipHash, maxHits: 6, windowSeconds: 86400, label: "create accounts" }
      );
      if (emailHash) {
        checks.push({
          bucket: "auth:signup:email:15m",
          identifier: emailHash,
          maxHits: 2,
          windowSeconds: 900,
          label: "sign up with this email",
        });
      }
    } else if (action === "login") {
      // Protect against credential stuffing & brute-force password guessing
      checks.push({
        bucket: "auth:login:ip:15m",
        identifier: ipHash,
        maxHits: 12,
        windowSeconds: 900,
        label: "sign in",
      });
      if (emailHash) {
        checks.push({
          bucket: "auth:login:email:15m",
          identifier: emailHash,
          maxHits: 6,
          windowSeconds: 900,
          label: "sign in",
        });
      }
    } else if (action === "reset_password") {
      // Stop password reset email bombing
      checks.push({
        bucket: "auth:reset:ip:1h",
        identifier: ipHash,
        maxHits: 6,
        windowSeconds: 3600,
        label: "request password resets",
      });
      if (emailHash) {
        checks.push({
          bucket: "auth:reset:email:15m",
          identifier: emailHash,
          maxHits: 3,
          windowSeconds: 900,
          label: "request a password reset",
        });
      }
    } else if (action === "google_auth") {
      checks.push({
        bucket: "auth:google:ip:15m",
        identifier: ipHash,
        maxHits: 12,
        windowSeconds: 900,
        label: "sign in with Google",
      });
    }

    for (const check of checks) {
      const res = await consumeRateLimit({
        bucket: check.bucket,
        identifier: check.identifier,
        maxHits: check.maxHits,
        windowSeconds: check.windowSeconds,
        adminClient: admin,
      });

      if (!res.allowed) {
        const wait = formatWaitPhrase(res.retryAfterSeconds);
        return jsonResponse(
          {
            allowed: false,
            code: "RATE_LIMITED",
            retryAfterSeconds: res.retryAfterSeconds,
            error: `Too many attempts to ${check.label}. Please wait ${wait} and try again.`,
          },
          429,
          res.retryAfterSeconds
        );
      }
    }

    return jsonResponse({ allowed: true }, 200);
  } catch (err) {
    console.error("auth-guard error:", err);
    // Fail open cleanly on unexpected runtime errors so legitimate users are never locked out by infra hiccups
    return jsonResponse({ allowed: true }, 200);
  }
});
