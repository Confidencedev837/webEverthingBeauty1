-- ============================================================================
-- Everything Beauty — First-Party Vercel-Powered Visitor Analytics & Cleanup Consistency
-- 1. Backfill NULL profiles.user_type to 'customer' so Admin counts match across every tab.
-- 2. Create public.site_visits with strict Admin-only SELECT RLS, Realtime, and
--    tightly validated RPCs for Vercel's /api/analytics/collect function.
-- ============================================================================

-- 1. Normalize legacy profiles with NULL user_type (prevents Users tab vs Live Pulse mismatch)
UPDATE public.profiles
SET user_type = 'customer'
WHERE user_type IS NULL;

-- 2. First-party site-wide visitor analytics table (fed by Vercel x-vercel-ip-* geo headers)
CREATE TABLE IF NOT EXISTS public.site_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  visitor_hash text NOT NULL,
  is_returning boolean NOT NULL DEFAULT false,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  user_role text NOT NULL DEFAULT 'guest',
  path text NOT NULL,
  page_group text NOT NULL DEFAULT 'other',
  page_title text NULL,
  referrer_host text NULL,
  traffic_source text NOT NULL DEFAULT 'Direct',
  utm_source text NULL,
  utm_medium text NULL,
  utm_campaign text NULL,
  country_code text NULL,
  country_name text NULL,
  region text NULL,
  city text NULL,
  timezone text NULL,
  device_type text NOT NULL DEFAULT 'Desktop',
  os_name text NOT NULL DEFAULT 'Other',
  browser_name text NOT NULL DEFAULT 'Other',
  screen_bucket text NULL,
  duration_seconds integer NOT NULL DEFAULT 0,
  is_bot boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

-- Optimized partial & lookup indexes for instant Admin analytics queries
CREATE INDEX IF NOT EXISTS idx_site_visits_created_at_human
  ON public.site_visits (created_at DESC)
  WHERE is_bot = false;

CREATE INDEX IF NOT EXISTS idx_site_visits_last_seen_human
  ON public.site_visits (last_seen_at DESC)
  WHERE is_bot = false;

CREATE INDEX IF NOT EXISTS idx_site_visits_session_id
  ON public.site_visits (session_id);

CREATE INDEX IF NOT EXISTS idx_site_visits_visitor_hash
  ON public.site_visits (visitor_hash, created_at DESC);

-- Strict RLS: only authenticated Admins can read site_visits; direct table writes blocked
ALTER TABLE public.site_visits ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.site_visits TO authenticated;

DROP POLICY IF EXISTS "site_visits_select_admin" ON public.site_visits;
CREATE POLICY "site_visits_select_admin"
  ON public.site_visits
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND lower(p.user_type) = 'admin'
    )
  );

-- Validated insert RPC called by Vercel /api/analytics/collect
CREATE OR REPLACE FUNCTION public.record_site_visit(
  p_session_id text,
  p_visitor_hash text,
  p_is_returning boolean DEFAULT false,
  p_user_id uuid DEFAULT NULL,
  p_user_role text DEFAULT 'guest',
  p_path text DEFAULT '/',
  p_page_group text DEFAULT 'other',
  p_page_title text DEFAULT NULL,
  p_referrer_host text DEFAULT NULL,
  p_traffic_source text DEFAULT 'Direct',
  p_utm_source text DEFAULT NULL,
  p_utm_medium text DEFAULT NULL,
  p_utm_campaign text DEFAULT NULL,
  p_country_code text DEFAULT NULL,
  p_country_name text DEFAULT NULL,
  p_region text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_timezone text DEFAULT NULL,
  p_device_type text DEFAULT 'Desktop',
  p_os_name text DEFAULT 'Other',
  p_browser_name text DEFAULT 'Other',
  p_screen_bucket text DEFAULT NULL,
  p_is_bot boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
  v_clean_session text;
  v_clean_hash text;
  v_clean_role text;
  v_clean_path text;
  v_clean_device text;
BEGIN
  v_clean_session := left(btrim(coalesce(p_session_id, '')), 80);
  v_clean_hash := left(btrim(coalesce(p_visitor_hash, '')), 80);

  IF length(v_clean_session) < 8 OR length(v_clean_hash) < 12 THEN
    RETURN NULL;
  END IF;

  v_clean_role := lower(btrim(coalesce(p_user_role, 'guest')));
  IF v_clean_role NOT IN ('guest', 'customer', 'agent', 'admin') THEN
    v_clean_role := 'guest';
  END IF;

  v_clean_path := left(btrim(coalesce(p_path, '/')), 240);
  IF v_clean_path = '' OR left(v_clean_path, 1) <> '/' THEN
    v_clean_path := '/' || ltrim(v_clean_path, '/');
  END IF;

  v_clean_device := btrim(coalesce(p_device_type, 'Desktop'));
  IF v_clean_device NOT IN ('Mobile', 'Tablet', 'Desktop') THEN
    v_clean_device := 'Desktop';
  END IF;

  INSERT INTO public.site_visits (
    session_id,
    visitor_hash,
    is_returning,
    user_id,
    user_role,
    path,
    page_group,
    page_title,
    referrer_host,
    traffic_source,
    utm_source,
    utm_medium,
    utm_campaign,
    country_code,
    country_name,
    region,
    city,
    timezone,
    device_type,
    os_name,
    browser_name,
    screen_bucket,
    is_bot
  )
  VALUES (
    v_clean_session,
    v_clean_hash,
    coalesce(p_is_returning, false),
    p_user_id,
    v_clean_role,
    v_clean_path,
    left(btrim(coalesce(p_page_group, 'other')), 40),
    NULLIF(left(btrim(coalesce(p_page_title, '')), 140), ''),
    NULLIF(left(btrim(coalesce(p_referrer_host, '')), 120), ''),
    left(btrim(coalesce(p_traffic_source, 'Direct')), 40),
    NULLIF(left(btrim(coalesce(p_utm_source, '')), 80), ''),
    NULLIF(left(btrim(coalesce(p_utm_medium, '')), 80), ''),
    NULLIF(left(btrim(coalesce(p_utm_campaign, '')), 100), ''),
    NULLIF(upper(left(btrim(coalesce(p_country_code, '')), 4)), ''),
    NULLIF(left(btrim(coalesce(p_country_name, '')), 80), ''),
    NULLIF(left(btrim(coalesce(p_region, '')), 80), ''),
    NULLIF(left(btrim(coalesce(p_city, '')), 80), ''),
    NULLIF(left(btrim(coalesce(p_timezone, '')), 60), ''),
    v_clean_device,
    left(btrim(coalesce(p_os_name, 'Other')), 32),
    left(btrim(coalesce(p_browser_name, 'Other')), 32),
    NULLIF(left(btrim(coalesce(p_screen_bucket, '')), 24), ''),
    coalesce(p_is_bot, false)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_site_visit(
  text, text, boolean, uuid, text, text, text, text, text, text,
  text, text, text, text, text, text, text, text, text, text, text, text, boolean
) TO anon, authenticated;

-- Validated heartbeat/duration RPC (requires matching visit_id + session_id)
CREATE OR REPLACE FUNCTION public.update_site_visit_heartbeat(
  p_visit_id uuid,
  p_session_id text,
  p_duration_seconds integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_session text;
  v_clamped_duration integer;
BEGIN
  v_clean_session := left(btrim(coalesce(p_session_id, '')), 80);
  IF p_visit_id IS NULL OR length(v_clean_session) < 8 THEN
    RETURN;
  END IF;

  v_clamped_duration := LEAST(GREATEST(coalesce(p_duration_seconds, 0), 0), 7200);

  UPDATE public.site_visits
  SET
    duration_seconds = GREATEST(duration_seconds, v_clamped_duration),
    last_seen_at = now()
  WHERE id = p_visit_id
    AND session_id = v_clean_session;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_site_visit_heartbeat(uuid, text, integer) TO anon, authenticated;

-- Enable live Realtime streaming for Admin Visitor Analytics
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'site_visits'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.site_visits;
  END IF;
END $$;
