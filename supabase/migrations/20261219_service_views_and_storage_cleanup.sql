-- 1. Add real view counter to services for specialist performance insights
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS views_count integer NOT NULL DEFAULT 0;

-- 2. Safe public RPC so guests and signed-in customers can increment views without needing UPDATE rights on services
CREATE OR REPLACE FUNCTION public.increment_service_view(p_service_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next integer;
BEGIN
  UPDATE public.services
  SET views_count = COALESCE(views_count, 0) + 1
  WHERE id = p_service_id
  RETURNING views_count INTO v_next;

  RETURN COALESCE(v_next, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.increment_service_view(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_service_view(uuid) TO anon, authenticated;

-- 3. Allow authenticated users to delete their own uploaded media objects so replaced/deleted service media never piles up
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Users can delete own uploaded media objects'
  ) THEN
    CREATE POLICY "Users can delete own uploaded media objects"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id IN ('media', 'service_media')
        AND (
          owner = auth.uid()
          OR name LIKE (auth.uid()::text || '/%')
        )
      );
  END IF;
END $$;
