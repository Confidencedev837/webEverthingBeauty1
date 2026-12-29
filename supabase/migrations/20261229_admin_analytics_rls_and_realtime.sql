-- ============================================================================
-- Everything Beauty: Admin & Beauty Agent Live Analytics RLS + Realtime
-- 1. Allow Admin SELECT on bookings, favorites, service_engagement_events,
--    and agent_engagement_digest_log so Admin Dashboard shows 100% real data.
-- 2. Allow Beauty Agents to read bookings where agent_id = auth.uid() directly
--    (even if service_id becomes NULL) and read favorites on their own services
--    so Saves counters never stick at 0.
-- 3. Add key operational & analytics tables to supabase_realtime publication.
-- ============================================================================

-- 1. Bookings: Admin full SELECT + direct agent_id SELECT
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'bookings' AND policyname = 'bookings_select_admin'
  ) THEN
    CREATE POLICY "bookings_select_admin"
      ON public.bookings
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND lower(coalesce(p.user_type, '')) = 'admin'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'bookings' AND policyname = 'bookings_select_agent_direct'
  ) THEN
    CREATE POLICY "bookings_select_agent_direct"
      ON public.bookings
      FOR SELECT
      TO authenticated
      USING ((SELECT auth.uid()) = agent_id);
  END IF;
END $$;

-- 2. Favorites: Allow service owner (Beauty Agent) & Admin to count saves
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'favorites' AND policyname = 'favorites_select_service_owner_or_admin'
  ) THEN
    CREATE POLICY "favorites_select_service_owner_or_admin"
      ON public.favorites
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.services s
          WHERE s.id = favorites.service_id
            AND s.agent_id = (SELECT auth.uid())
        )
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND lower(coalesce(p.user_type, '')) = 'admin'
        )
      );
  END IF;
END $$;

-- 3. Service Engagement Events & Digest Logs: Allow Admin full SELECT
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'service_engagement_events'
      AND policyname = 'engagement_events_select_admin'
  ) THEN
    CREATE POLICY "engagement_events_select_admin"
      ON public.service_engagement_events
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND lower(coalesce(p.user_type, '')) = 'admin'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'agent_engagement_digest_log'
      AND policyname = 'digest_log_select_admin'
  ) THEN
    CREATE POLICY "digest_log_select_admin"
      ON public.agent_engagement_digest_log
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND lower(coalesce(p.user_type, '')) = 'admin'
        )
      );
  END IF;
END $$;

-- 4. Enable Supabase Realtime on operational & analytics tables (idempotent)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'admin_alerts',
    'service_engagement_events',
    'service_likes',
    'reviews',
    'support_threads',
    'payment_transactions',
    'specialist_verifications'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
