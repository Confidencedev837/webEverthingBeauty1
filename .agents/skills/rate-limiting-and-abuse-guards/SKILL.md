---
name: rate-limiting-and-abuse-guards
description: >-
  Use this skill when adding or modifying authentication flows, Supabase Edge
  Functions, Vercel API routes, contact/support forms, or user-writable Postgres
  tables in Everything Beauty so every sensitive action has real server-side and
  client-side rate limiting.
---

# Rate Limiting & Abuse Protection Runbook

Always protect auth, paid external APIs (Resend, Paystack, Meta WhatsApp, Gemini), and user-writable database tables across **three layers**. Never rely solely on client-side `localStorage` or hidden text honeypots.

## 1. Database Layer (Tamper-Proof Floor)
- Single atomic engine in `supabase/migrations/20261226_global_rate_limiting.sql`:
  - Private table `public.api_rate_limits` (`REVOKE ALL FROM anon, authenticated`, RLS enabled with zero client policies).
  - Atomic fixed-window RPC `public.consume_rate_limit(p_bucket, p_identifier, p_max_hits, p_window_seconds)` (`SECURITY DEFINER`, executable by `service_role` only).
- Whenever adding a new user-writable Postgres table, attach a `BEFORE INSERT` trigger using `public.enforce_insert_rate_limit(bucket, max_hits, window_seconds, action_label)` (admins and `service_role` bypass cleanly via `is_rate_limit_exempt()`).

## 2. Supabase Edge Function & API Layer
- Reuse `supabase/functions/_shared/rateLimit.ts` in every new or updated Edge Function:
  - `enforceRateLimit(...)` returns a ready `429 Too Many Requests` JSON response with `Retry-After` and human wait copy (backed by `consume_rate_limit` RPC with automatic in-memory fallback).
  - Hash raw IPs and emails via `hashIdentifier(...)` before recording — never persist raw IPs or emails in `api_rate_limits`.
  - Allow trusted internal server-to-server calls via `isServiceRoleBearer(req, serviceRoleKey)`.
- Never leave email/WhatsApp/AI/payment Edge Functions open to unauthenticated arbitrary payloads:
  - Gate public auth attempts (`signup`, `login`, `reset_password`, `google_auth`) and disposable email domains through `supabase/functions/auth-guard/index.ts`.
  - For guest-triggered social engagement emails (`SOCIAL_PROFILE_VIEW`, `SOCIAL_SERVICE_LIKE`, `SOCIAL_SERVICE_MILESTONE`) in `send-email`, always strip client-supplied `to`, resolve `recipientUserId` strictly against verified Beauty Agent accounts (`profiles.user_type = 'agent'`), enforce per-IP + per-recipient hourly/daily caps, and resolve broad neighborhood/city server-side without ever storing raw IPs.

## 3. Client UX Layer & Snackbar Feedback
- Reuse `services/rateLimitService.ts`:
  - Auth flows call `checkAuthRateLimit(action, email)` (client window + `auth-guard` server check + disposable email filter) and clear login attempts on success via `clearLoginRateLimit()`.
  - Direct client write services (`createBooking`, `createReview`, `createService`, `uploadMedia`, `sendChatMessage`, `sendSupportMessage`, Contact form) call `consumeClientRateLimit(...)` for immediate zero-latency UX feedback backed by Postgres triggers.
- Preserve exact retry durations in `services/errorFormatter.ts` (`Rate limit exceeded:` prefix stripping) and **always** display rate-limit blocks via `useSnackbar()` (`showSnackbar(..., 'error')`).

## 4. Verification Checklist
1. Typecheck frontend: `npx tsc -p tsconfig.json --noEmit --pretty false`.
2. Build production bundle: `npm run build` (`exit 0`).
3. Deploy live Supabase changes (note CLI v3.8.0 uses `--remote=oldcuvmiwnvrtypnxwou --yes` and `--no-verify-jwt` on Edge Functions since the client uses publishable keys):
   - SQL migrations: `npx --no-install supabase db query --remote=oldcuvmiwnvrtypnxwou --file <migration.sql> --yes`
   - Edge Functions: `npx --no-install supabase functions deploy <name> --remote=oldcuvmiwnvrtypnxwou --no-verify-jwt --yes`
