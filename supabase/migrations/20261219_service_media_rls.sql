-- RLS policies for the existing public 'service_media' storage bucket.
-- Public read for displaying service & profile media; write/update/delete
-- strictly scoped to each authenticated user's own folder (<user_id>/...).

DO $$
BEGIN
  -- 1. Public read access
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Public read access for service_media'
  ) THEN
    CREATE POLICY "Public read access for service_media"
      ON storage.objects
      FOR SELECT
      TO public
      USING (bucket_id = 'service_media');
  END IF;

  -- 2. Authenticated users can upload only inside their own folder
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Users can upload own service_media'
  ) THEN
    CREATE POLICY "Users can upload own service_media"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'service_media'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  -- 3. Authenticated users can update only inside their own folder
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Users can update own service_media'
  ) THEN
    CREATE POLICY "Users can update own service_media"
      ON storage.objects
      FOR UPDATE
      TO authenticated
      USING (
        bucket_id = 'service_media'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  -- 4. Authenticated users can delete only inside their own folder
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Users can delete own service_media'
  ) THEN
    CREATE POLICY "Users can delete own service_media"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'service_media'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;
END $$;
