-- ============================================================================
-- Everything Beauty: Live-Money Security Hardening (Non-Destructive)
-- 1. Revoke all public/anon/authenticated access from 4 legacy booking RPCs
--    (accept/start/complete/cancel_booking) that lacked ownership & PIN checks.
-- 2. Enable RLS on booking_events, wallet_transactions, and payouts (and promote
--    log_booking_event trigger to SECURITY DEFINER so booking updates keep logging).
-- 3. Revoke anon/PUBLIC EXECUTE on authenticated-only RPCs and trigger functions.
-- 4. Lock search_path = public on all public schema functions.
-- ============================================================================

-- 1. Lock down legacy booking RPCs (zero app callers)
REVOKE ALL ON FUNCTION public.accept_booking(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.start_booking(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_booking(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_booking(uuid, text) FROM PUBLIC, anon, authenticated;

-- 2. Enable RLS on exposed public tables
ALTER TABLE public.booking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.wallet_transactions FROM anon, authenticated;
REVOKE ALL ON TABLE public.payouts FROM anon, authenticated;

-- Keep log_booking_event trigger functioning seamlessly after RLS is enabled
ALTER FUNCTION public.log_booking_event() SECURITY DEFINER SET search_path = public;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'booking_events'
      AND policyname = 'booking_events_select_admin_only'
  ) THEN
    CREATE POLICY "booking_events_select_admin_only"
      ON public.booking_events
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

-- 3. Restrict SECURITY DEFINER RPCs: revoke anon/PUBLIC, grant strictly as needed
REVOKE ALL ON FUNCTION public.verify_booking_completion_code(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_booking_completion_code(uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.confirm_specialist_arrival(uuid, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_specialist_arrival(uuid, double precision, double precision) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.mark_chat_thread_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_chat_thread_read(uuid) TO authenticated, service_role;

-- Trigger & internal SECURITY DEFINER helpers never need direct API EXECUTE
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_bank_details_14day_cooldown() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_insert_rate_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_not_banned_on_booking() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_booking_created_lifecycle() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_booking_status_lifecycle() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_booking_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_chat_thread_on_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_rate_limit_exempt() FROM PUBLIC, anon, authenticated;

-- 4. Pin search_path = public on all remaining public functions
ALTER FUNCTION public.accept_booking(uuid) SET search_path = public;
ALTER FUNCTION public.start_booking(uuid) SET search_path = public;
ALTER FUNCTION public.complete_booking(uuid) SET search_path = public;
ALTER FUNCTION public.cancel_booking(uuid, text) SET search_path = public;
ALTER FUNCTION public.booking_status_timestamps() SET search_path = public;
ALTER FUNCTION public.check_follow_rules() SET search_path = public;
ALTER FUNCTION public.detect_launch_city_from_coords(double precision, double precision) SET search_path = public;
ALTER FUNCTION public.enforce_booking_safety_on_insert() SET search_path = public;
ALTER FUNCTION public.enforce_chat_message_immutability() SET search_path = public;
ALTER FUNCTION public.enforce_not_banned_on_booking() SET search_path = public;
ALTER FUNCTION public.enforce_profile_age_and_safety() SET search_path = public;
ALTER FUNCTION public.ensure_profile_slug() SET search_path = public;
ALTER FUNCTION public.ensure_service_slug() SET search_path = public;
ALTER FUNCTION public.extract_bank_details_json(text) SET search_path = public;
ALTER FUNCTION public.generate_booking_otp() SET search_path = public;
ALTER FUNCTION public.generate_booking_reference() SET search_path = public;
ALTER FUNCTION public.generate_unique_profile_slug(text, uuid) SET search_path = public;
ALTER FUNCTION public.generate_unique_service_slug(text, uuid) SET search_path = public;
ALTER FUNCTION public.handle_new_user() SET search_path = public;
ALTER FUNCTION public.is_reserved_profile_slug(text) SET search_path = public;
ALTER FUNCTION public.parse_booking_time_minutes(text) SET search_path = public;
ALTER FUNCTION public.prevent_financial_or_chat_delete() SET search_path = public;
ALTER FUNCTION public.protect_booking_financial_columns() SET search_path = public;
ALTER FUNCTION public.slugify_text(text) SET search_path = public;
ALTER FUNCTION public.update_booking_updated_at() SET search_path = public;
