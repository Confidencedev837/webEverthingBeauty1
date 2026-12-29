-- Add missing created_at column on public.profiles (backfilled from auth.users)
-- Fixes AdminDashboard live snapshot, Users & Agents directory, Summary Bot, and Paystack Withdrawals.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

UPDATE public.profiles p
SET created_at = u.created_at
FROM auth.users u
WHERE u.id = p.id
  AND u.created_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_created_at
  ON public.profiles (created_at DESC);

-- Private Admin-only archive table for reversible pre-launch temporary cleanup of mock records.
CREATE TABLE IF NOT EXISTS public.launch_cleanup_archive (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_label text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  snapshot jsonb NOT NULL,
  reason text,
  archived_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.launch_cleanup_archive ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'launch_cleanup_archive'
      AND policyname = 'launch_cleanup_archive_admin_select'
  ) THEN
    CREATE POLICY "launch_cleanup_archive_admin_select"
      ON public.launch_cleanup_archive
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND lower(COALESCE(p.user_type, '')) = 'admin'
        )
      );
  END IF;
END $$;
