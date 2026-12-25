-- Allow specialists to delete their own replaced KYC files so rejected or
-- replaced verification photos never pile up inside private `kyc_documents` storage.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'kyc_documents_owner_delete'
  ) THEN
    CREATE POLICY "kyc_documents_owner_delete"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'kyc_documents'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;
END $$;
