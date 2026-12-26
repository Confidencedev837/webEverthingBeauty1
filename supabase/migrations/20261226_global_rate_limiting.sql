-- ============================================================================
-- Everything Beauty: Global Database-Backed Rate Limiting & Abuse Protection
-- Migration: 20261226_global_rate_limiting.sql
--
-- Provides:
-- 1. Private `public.api_rate_limits` fixed-window counter table (zero client access)
-- 2. Atomic `public.consume_rate_limit()` RPC for Edge Functions & DB triggers
-- 3. Database-level BEFORE INSERT rate-limit triggers on all user-writable tables
--    so even direct PostgREST API calls bypassing the UI cannot spam the platform.
-- ============================================================================

-- 1. Private Rate-Limit Counter Table (service_role / SECURITY DEFINER only)
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket TEXT NOT NULL,
  identifier TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket, identifier, window_start)
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_window_start
  ON public.api_rate_limits (window_start);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

-- Explicitly lock down direct client access (no RLS policies = default deny, plus explicit revoke)
REVOKE ALL ON TABLE public.api_rate_limits FROM PUBLIC;
REVOKE ALL ON TABLE public.api_rate_limits FROM anon, authenticated;
GRANT ALL ON TABLE public.api_rate_limits TO service_role;

-- 2. Atomic Fixed-Window Counter Function (race-condition safe)
CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_bucket TEXT,
  p_identifier TEXT,
  p_max_hits INTEGER,
  p_window_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_epoch DOUBLE PRECISION := extract(epoch FROM v_now);
  v_window_sec INTEGER := greatest(1, coalesce(p_window_seconds, 60));
  v_max INTEGER := greatest(1, coalesce(p_max_hits, 10));
  v_window_epoch BIGINT := floor(v_epoch / v_window_sec)::BIGINT * v_window_sec;
  v_window_start TIMESTAMPTZ := to_timestamp(v_window_epoch);
  v_window_end TIMESTAMPTZ := to_timestamp(v_window_epoch + v_window_sec);
  v_count INTEGER;
  v_retry_after INTEGER;
BEGIN
  IF p_bucket IS NULL OR length(trim(p_bucket)) = 0
     OR p_identifier IS NULL OR length(trim(p_identifier)) = 0 THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'remaining', v_max,
      'retry_after_seconds', 0,
      'count', 0
    );
  END IF;

  INSERT INTO public.api_rate_limits (bucket, identifier, window_start, hit_count, updated_at)
  VALUES (left(trim(p_bucket), 80), left(trim(p_identifier), 128), v_window_start, 1, v_now)
  ON CONFLICT (bucket, identifier, window_start)
  DO UPDATE SET
    hit_count = public.api_rate_limits.hit_count + 1,
    updated_at = v_now
  RETURNING hit_count INTO v_count;

  -- Lightweight probabilistic cleanup of expired windows (> 24 hours old)
  IF random() < 0.02 THEN
    DELETE FROM public.api_rate_limits
    WHERE window_start < (v_now - INTERVAL '24 hours');
  END IF;

  v_retry_after := greatest(1, ceil(extract(epoch FROM (v_window_end - v_now)))::INTEGER);

  IF v_count > v_max THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'retry_after_seconds', v_retry_after,
      'count', v_count
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'remaining', greatest(0, v_max - v_count),
    'retry_after_seconds', 0,
    'count', v_count
  );
END;
$$;

-- Restrict RPC execution strictly to service_role (Edge Functions & internal triggers)
REVOKE ALL ON FUNCTION public.consume_rate_limit(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consume_rate_limit(TEXT, TEXT, INTEGER, INTEGER) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(TEXT, TEXT, INTEGER, INTEGER) TO service_role;

-- 3. Helper to check if current caller is service_role or platform admin
CREATE OR REPLACE FUNCTION public.is_rate_limit_exempt()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_uid UUID := auth.uid();
  v_is_admin BOOLEAN := false;
BEGIN
  IF v_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN true;
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT lower(coalesce(user_type, '')) = 'admin'
      INTO v_is_admin
    FROM public.profiles
    WHERE id = v_uid;
  END IF;

  RETURN coalesce(v_is_admin, false);
END;
$$;

REVOKE ALL ON FUNCTION public.is_rate_limit_exempt() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_rate_limit_exempt() TO authenticated, service_role;

-- 4. Shared Trigger Function: Enforces Per-User Insert Quotas Across User Tables
--    Usage: EXECUTE FUNCTION public.enforce_insert_rate_limit(bucket, max_hits, window_seconds, human_action)
CREATE OR REPLACE FUNCTION public.enforce_insert_rate_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bucket TEXT := TG_ARGV[0];
  v_max_hits INTEGER := TG_ARGV[1]::INTEGER;
  v_window_sec INTEGER := TG_ARGV[2]::INTEGER;
  v_action_label TEXT := coalesce(TG_ARGV[3], 'perform this action');
  v_uid UUID := auth.uid();
  v_result JSONB;
  v_retry INTEGER;
BEGIN
  IF v_uid IS NULL OR public.is_rate_limit_exempt() THEN
    RETURN NEW;
  END IF;

  v_result := public.consume_rate_limit(v_bucket, v_uid::TEXT, v_max_hits, v_window_sec);

  IF coalesce((v_result->>'allowed')::BOOLEAN, true) = false THEN
    v_retry := coalesce((v_result->>'retry_after_seconds')::INTEGER, 60);
    IF v_retry >= 120 THEN
      RAISE EXCEPTION 'Rate limit exceeded: Too many attempts to %. Please wait about % minutes and try again.',
        v_action_label, ceil(v_retry / 60.0)::INTEGER
        USING ERRCODE = 'P0001';
    ELSE
      RAISE EXCEPTION 'Rate limit exceeded: Too many attempts to %. Please wait % seconds and try again.',
        v_action_label, v_retry
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 5. Attach Database-Level Rate-Limit Triggers to User-Writable Tables
--    Wrapped cleanly in table-existence checks so migrations stay resilient across environments.
DO $$
BEGIN
  -- Bookings: max 8 booking attempts per hour per customer
  IF to_regclass('public.bookings') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rate_limit_bookings_insert ON public.bookings;
    CREATE TRIGGER trg_rate_limit_bookings_insert
      BEFORE INSERT ON public.bookings
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_insert_rate_limit('db:bookings_insert', '8', '3600', 'create bookings');
  END IF;

  -- Chat messages: max 25 messages per minute per sender
  IF to_regclass('public.chat_messages') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rate_limit_chat_messages_insert ON public.chat_messages;
    CREATE TRIGGER trg_rate_limit_chat_messages_insert
      BEFORE INSERT ON public.chat_messages
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_insert_rate_limit('db:chat_messages_insert', '25', '60', 'send messages');
  END IF;

  -- Reviews: max 5 reviews per hour per customer
  IF to_regclass('public.reviews') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rate_limit_reviews_insert ON public.reviews;
    CREATE TRIGGER trg_rate_limit_reviews_insert
      BEFORE INSERT ON public.reviews
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_insert_rate_limit('db:reviews_insert', '5', '3600', 'post reviews');
  END IF;

  -- Services: max 10 new service listings per hour per beauty agent
  IF to_regclass('public.services') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rate_limit_services_insert ON public.services;
    CREATE TRIGGER trg_rate_limit_services_insert
      BEFORE INSERT ON public.services
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_insert_rate_limit('db:services_insert', '10', '3600', 'create services');
  END IF;

  -- Support messages: max 15 messages per 5 minutes per user
  IF to_regclass('public.support_messages') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rate_limit_support_messages_insert ON public.support_messages;
    CREATE TRIGGER trg_rate_limit_support_messages_insert
      BEFORE INSERT ON public.support_messages
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_insert_rate_limit('db:support_messages_insert', '15', '300', 'send support messages');
  END IF;

  -- Follows: max 30 follow toggles per 10 minutes per user
  IF to_regclass('public.follows') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rate_limit_follows_insert ON public.follows;
    CREATE TRIGGER trg_rate_limit_follows_insert
      BEFORE INSERT ON public.follows
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_insert_rate_limit('db:follows_insert', '30', '600', 'follow beauty agents');
  END IF;

  -- Service likes: max 60 likes per 10 minutes per user
  IF to_regclass('public.service_likes') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rate_limit_service_likes_insert ON public.service_likes;
    CREATE TRIGGER trg_rate_limit_service_likes_insert
      BEFORE INSERT ON public.service_likes
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_insert_rate_limit('db:service_likes_insert', '60', '600', 'like services');
  END IF;

  -- Favorites / Saves: max 60 saves per 10 minutes per customer
  IF to_regclass('public.favorites') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rate_limit_favorites_insert ON public.favorites;
    CREATE TRIGGER trg_rate_limit_favorites_insert
      BEFORE INSERT ON public.favorites
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_insert_rate_limit('db:favorites_insert', '60', '600', 'save services');
  END IF;
END $$;
