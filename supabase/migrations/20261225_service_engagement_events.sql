-- ============================================================================
-- Everything Beauty: Privacy-Safe Service Engagement Events (with Area/City
-- resolved from IP) & 1-3x Daily Beauty Agent Engagement Digest Log
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.service_engagement_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('view', 'like', 'save')),
  viewer_area TEXT,
  viewer_city TEXT,
  viewer_fingerprint TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  digest_sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_service_engagement_unsent
  ON public.service_engagement_events (agent_id, created_at DESC)
  WHERE digest_sent_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_service_engagement_dedupe
  ON public.service_engagement_events (viewer_fingerprint, service_id, event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_engagement_digest_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  events_count INTEGER NOT NULL DEFAULT 0,
  top_service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  locations TEXT[] NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_agent_digest_log_recent
  ON public.agent_engagement_digest_log (agent_id, sent_at DESC);

ALTER TABLE public.service_engagement_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_engagement_digest_log ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'service_engagement_events'
      AND policyname = 'agent_read_own_engagement_events'
  ) THEN
    CREATE POLICY "agent_read_own_engagement_events"
      ON public.service_engagement_events
      FOR SELECT
      TO authenticated
      USING (agent_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'agent_engagement_digest_log'
      AND policyname = 'agent_read_own_digest_log'
  ) THEN
    CREATE POLICY "agent_read_own_digest_log"
      ON public.agent_engagement_digest_log
      FOR SELECT
      TO authenticated
      USING (agent_id = auth.uid());
  END IF;
END $$;
