-- ============================================================================
-- Everything Beauty: Phase 1 Trust, Safety, Private KYC, Commission Ledger,
-- Full Visit Lifecycle Timestamps & Live Visit Heartbeat
-- Migration: 20261220_trust_and_safety_shield.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PRIVATE STORAGE BUCKET FOR GOVERNMENT IDS & LIVE VERIFICATION SELFIES
-- Strictly private (public = false): only owner folder + admin signed URLs.
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'kyc_documents',
  'kyc_documents',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 10485760;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'kyc_documents_owner_insert'
  ) THEN
    CREATE POLICY "kyc_documents_owner_insert"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'kyc_documents'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'kyc_documents_owner_update'
  ) THEN
    CREATE POLICY "kyc_documents_owner_update"
      ON storage.objects
      FOR UPDATE
      TO authenticated
      USING (
        bucket_id = 'kyc_documents'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'kyc_documents_owner_or_admin_select'
  ) THEN
    CREATE POLICY "kyc_documents_owner_or_admin_select"
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'kyc_documents'
        AND (
          (storage.foldername(name))[1] = auth.uid()::text
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
          )
        )
      );
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. PROFILES: SERVER-ENFORCED 18+ DATE OF BIRTH & TRUSTED EMERGENCY CONTACT
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact_relationship TEXT;

CREATE OR REPLACE FUNCTION public.enforce_profile_age_and_safety()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_is_admin BOOLEAN := false;
BEGIN
  IF NEW.date_of_birth IS NOT NULL THEN
    IF NEW.date_of_birth < DATE '1920-01-01'
       OR NEW.date_of_birth > (CURRENT_DATE - INTERVAL '18 years')::DATE
    THEN
      RAISE EXCEPTION 'You must be at least 18 years old to use Everything Beauty.';
    END IF;

    -- Lock date_of_birth once recorded so non-admins cannot tamper with verified age
    IF TG_OP = 'UPDATE'
       AND OLD.date_of_birth IS NOT NULL
       AND NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
       AND coalesce(auth.role(), '') <> 'service_role'
    THEN
      SELECT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
      ) INTO v_is_admin;

      IF NOT v_is_admin THEN
        RAISE EXCEPTION 'Your date of birth is locked once saved. Contact Support if you need a correction.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_profile_age_and_safety ON public.profiles;
CREATE TRIGGER trg_enforce_profile_age_and_safety
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_age_and_safety();

-- ----------------------------------------------------------------------------
-- 3. BOOKINGS: COMMISSION STORAGE, LAGOS/IBADAN GPS, VENUE TYPE & LIFECYCLE
-- ----------------------------------------------------------------------------
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS service_price_ngn NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS platform_fee_ngn NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS booking_city TEXT,
  ADD COLUMN IF NOT EXISTS booking_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS booking_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS gps_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gps_accuracy_m INT,
  ADD COLUMN IF NOT EXISTS address_type TEXT NOT NULL DEFAULT 'private_home',
  ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS arrived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS service_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expected_end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS arrived_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS arrived_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS pin_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS unsafe_flagged_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS start_ping_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS late_check_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS overdue_check_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pin_nudge_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS safety_escalated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_address_type_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_address_type_check
      CHECK (address_type IN ('private_home', 'residential_estate', 'hotel_shortlet', 'public_space'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_bookings_live_monitor
  ON public.bookings (status, payment_status, date)
  WHERE status = 'confirmed' AND payment_status = 'paid';

-- Helper: Parse 12h/24h time string (e.g. '02:00 PM', '14:00') into minutes from midnight
CREATE OR REPLACE FUNCTION public.parse_booking_time_minutes(p_time TEXT)
RETURNS INT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_clean TEXT := upper(btrim(coalesce(p_time, '')));
  v_match TEXT[];
  v_hour INT;
  v_min INT;
  v_ampm TEXT;
BEGIN
  v_match := regexp_match(v_clean, '^([0-9]{1,2}):([0-9]{2})(?::[0-9]{2})?\s*(AM|PM)?$');
  IF v_match IS NULL THEN
    RETURN NULL;
  END IF;
  v_hour := v_match[1]::INT;
  v_min := v_match[2]::INT;
  v_ampm := v_match[3];

  IF v_ampm = 'PM' AND v_hour < 12 THEN
    v_hour := v_hour + 12;
  ELSIF v_ampm = 'AM' AND v_hour = 12 THEN
    v_hour := 0;
  END IF;

  IF v_hour < 0 OR v_hour > 23 OR v_min < 0 OR v_min > 59 THEN
    RETURN NULL;
  END IF;

  RETURN v_hour * 60 + v_min;
END;
$$;

-- Helper: Verify coordinates fall strictly within Lagos or Ibadan launch bounds
CREATE OR REPLACE FUNCTION public.detect_launch_city_from_coords(p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF p_lat IS NULL OR p_lng IS NULL THEN
    RETURN NULL;
  END IF;
  -- Lagos bounding box
  IF p_lat >= 6.35 AND p_lat <= 6.72 AND p_lng >= 2.70 AND p_lng <= 4.38 THEN
    RETURN 'Lagos';
  END IF;
  -- Ibadan bounding box
  IF p_lat >= 7.18 AND p_lat <= 7.58 AND p_lng >= 3.72 AND p_lng <= 4.12 THEN
    RETURN 'Ibadan';
  END IF;
  RETURN NULL;
END;
$$;

-- Enforce safety gates on every NEW booking insert:
-- 1) Customer must be 18+ if date_of_birth is stored
-- 2) Strictly Lagos or Ibadan GPS verified inside bounds
-- 3) Strictly daylight arrival slot (8:00 AM - 5:00 PM; finishes by 6:00 PM)
-- 4) Valid venue/address type attached
CREATE OR REPLACE FUNCTION public.enforce_booking_safety_on_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_detected_city TEXT;
  v_slot_mins INT;
  v_dob DATE;
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Age verification check
  SELECT date_of_birth INTO v_dob FROM public.profiles WHERE id = NEW.customer_id;
  IF v_dob IS NOT NULL AND v_dob > (CURRENT_DATE - INTERVAL '18 years')::DATE THEN
    RAISE EXCEPTION 'You must be at least 18 years old to book a service.';
  END IF;

  -- Strictly require verified Lagos or Ibadan GPS coordinates on new bookings
  IF NEW.gps_verified IS DISTINCT FROM true
     OR NEW.booking_lat IS NULL
     OR NEW.booking_lng IS NULL
  THEN
    RAISE EXCEPTION 'Please verify your live Lagos or Ibadan location before booking.';
  END IF;

  v_detected_city := public.detect_launch_city_from_coords(NEW.booking_lat, NEW.booking_lng);
  IF v_detected_city IS NULL THEN
    RAISE EXCEPTION 'We are currently live in Lagos and Ibadan only — bookings in your area are coming soon.';
  END IF;

  IF NEW.booking_city IS NULL OR btrim(NEW.booking_city) = '' THEN
    NEW.booking_city := v_detected_city;
  ELSIF lower(btrim(NEW.booking_city)) <> lower(v_detected_city) THEN
    RAISE EXCEPTION 'Your selected city does not match your verified GPS location (%).', v_detected_city;
  END IF;

  -- Enforce daylight-only home visits (8:00 AM to 5:00 PM start window)
  v_slot_mins := public.parse_booking_time_minutes(NEW.time);
  IF v_slot_mins IS NOT NULL AND (v_slot_mins < 480 OR v_slot_mins > 1020) THEN
    RAISE EXCEPTION 'For everyone''s safety, doorstep visits run between 8:00 AM and 6:00 PM.';
  END IF;

  -- Ensure valid venue type
  IF NEW.address_type IS NULL OR NEW.address_type NOT IN ('private_home', 'residential_estate', 'hotel_shortlet', 'public_space') THEN
    RAISE EXCEPTION 'Please select where the visit will take place (Home, Estate, Hotel, or Public Space).';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_booking_safety_on_insert ON public.bookings;
CREATE TRIGGER trg_enforce_booking_safety_on_insert
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_booking_safety_on_insert();

-- ----------------------------------------------------------------------------
-- 4. IMMUTABLE BOOKING LIFECYCLE AUDIT EVENTS TABLE (FULL TIMESTAMP RECORD)
-- Permanently tracks created -> paid -> accepted -> arrived/started ->
-- PIN requested -> PIN verified -> completed -> SOS / unsafe flags.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.booking_lifecycle_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL DEFAULT 'SYSTEM' CHECK (actor_role IN ('CUSTOMER', 'AGENT', 'ADMIN', 'SYSTEM')),
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_lifecycle_booking_created
  ON public.booking_lifecycle_events (booking_id, created_at ASC);

ALTER TABLE public.booking_lifecycle_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lifecycle_select_participants_or_admin" ON public.booking_lifecycle_events;
CREATE POLICY "lifecycle_select_participants_or_admin"
  ON public.booking_lifecycle_events
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (b.customer_id = auth.uid() OR b.agent_id = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

DROP TRIGGER IF EXISTS trg_no_delete_booking_lifecycle_events ON public.booking_lifecycle_events;
CREATE TRIGGER trg_no_delete_booking_lifecycle_events
  BEFORE DELETE ON public.booking_lifecycle_events
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_financial_or_chat_delete();

-- Automatically log booking creation in booking_lifecycle_events
CREATE OR REPLACE FUNCTION public.log_booking_created_lifecycle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.booking_lifecycle_events (booking_id, event_type, actor_id, actor_role, lat, lng, details)
  VALUES (
    NEW.id,
    'booking_created',
    NEW.customer_id,
    'CUSTOMER',
    NEW.booking_lat,
    NEW.booking_lng,
    jsonb_build_object(
      'city', NEW.booking_city,
      'address_type', NEW.address_type,
      'date', NEW.date,
      'time', NEW.time,
      'service_price_ngn', NEW.service_price_ngn,
      'platform_fee_ngn', NEW.platform_fee_ngn,
      'total_amount', NEW.total_amount
    )
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_booking_created_lifecycle ON public.bookings;
CREATE TRIGGER trg_log_booking_created_lifecycle
  AFTER INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.log_booking_created_lifecycle();

-- Update protect_booking_financial_columns to also protect commission, GPS, and server-stamp accepted_at / arrived_at
CREATE OR REPLACE FUNCTION public.protect_booking_financial_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
       OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
       OR NEW.amount_paid_kobo IS DISTINCT FROM OLD.amount_paid_kobo
       OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
       OR NEW.payout_status IS DISTINCT FROM OLD.payout_status
       OR NEW.payout_reference IS DISTINCT FROM OLD.payout_reference
       OR NEW.refund_reference IS DISTINCT FROM OLD.refund_reference
       OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
       OR NEW.service_price_ngn IS DISTINCT FROM OLD.service_price_ngn
       OR NEW.platform_fee_ngn IS DISTINCT FROM OLD.platform_fee_ngn
       OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.agent_id IS DISTINCT FROM OLD.agent_id
       OR (NEW.service_id IS DISTINCT FROM OLD.service_id AND NEW.service_id IS NOT NULL)
       OR NEW.address IS DISTINCT FROM OLD.address
       OR NEW.booking_lat IS DISTINCT FROM OLD.booking_lat
       OR NEW.booking_lng IS DISTINCT FROM OLD.booking_lng
       OR NEW.gps_verified IS DISTINCT FROM OLD.gps_verified
    THEN
      RAISE EXCEPTION 'Protected booking financial or address columns can only be updated by the server.';
    END IF;

    -- Block accepting/confirming an unpaid booking; server-stamp accepted_at
    IF lower(coalesce(NEW.status, '')) = 'confirmed'
       AND lower(coalesce(OLD.status, '')) <> 'confirmed'
    THEN
      IF lower(coalesce(OLD.payment_status, '')) <> 'paid' THEN
        RAISE EXCEPTION 'This booking has not been paid yet and cannot be confirmed.';
      END IF;
      NEW.accepted_at := now();
    ELSIF NEW.accepted_at IS DISTINCT FROM OLD.accepted_at THEN
      NEW.accepted_at := OLD.accepted_at;
    END IF;

    -- Protect arrived_at / service_started_at unless set by confirm_specialist_arrival RPC
    IF coalesce(current_setting('eb.arrival_rpc', true), '') <> 'true' THEN
      IF NEW.arrived_at IS DISTINCT FROM OLD.arrived_at THEN NEW.arrived_at := OLD.arrived_at; END IF;
      IF NEW.service_started_at IS DISTINCT FROM OLD.service_started_at THEN NEW.service_started_at := OLD.service_started_at; END IF;
      IF NEW.expected_end_at IS DISTINCT FROM OLD.expected_end_at THEN NEW.expected_end_at := OLD.expected_end_at; END IF;
    END IF;

    -- Require verified 4-digit client completion PIN & paid escrow before completing
    IF lower(coalesce(NEW.status, '')) = 'completed' AND lower(coalesce(OLD.status, '')) <> 'completed' THEN
      IF lower(coalesce(OLD.payment_status, '')) <> 'paid' THEN
        RAISE EXCEPTION 'Only paid bookings can be marked as completed.';
      END IF;

      IF coalesce(current_setting('eb.verified_completion_pin', true), '') <> 'true' THEN
        RAISE EXCEPTION 'Enter the client 4-digit completion code to finish this service.';
      END IF;

      NEW.completed_at := now();
    ELSIF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      NEW.completed_at := OLD.completed_at;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Automatically log status changes (accepted / cancelled) into booking_lifecycle_events
CREATE OR REPLACE FUNCTION public.log_booking_status_lifecycle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF lower(coalesce(NEW.status, '')) IS DISTINCT FROM lower(coalesce(OLD.status, '')) THEN
    IF lower(coalesce(NEW.status, '')) = 'confirmed' THEN
      INSERT INTO public.booking_lifecycle_events (booking_id, event_type, actor_id, actor_role, details)
      VALUES (NEW.id, 'booking_accepted', auth.uid(), 'AGENT', jsonb_build_object('accepted_at', coalesce(NEW.accepted_at, now())));
    ELSIF lower(coalesce(NEW.status, '')) = 'cancelled' THEN
      INSERT INTO public.booking_lifecycle_events (booking_id, event_type, actor_id, actor_role, details)
      VALUES (
        NEW.id,
        'booking_cancelled',
        auth.uid(),
        CASE WHEN auth.uid() = NEW.agent_id THEN 'AGENT' WHEN auth.uid() = NEW.customer_id THEN 'CUSTOMER' ELSE 'SYSTEM' END,
        jsonb_build_object('previous_status', OLD.status, 'payment_status', NEW.payment_status)
      );
    END IF;
  END IF;

  IF lower(coalesce(NEW.payment_status, '')) = 'paid'
     AND lower(coalesce(OLD.payment_status, '')) IS DISTINCT FROM 'paid'
  THEN
    INSERT INTO public.booking_lifecycle_events (booking_id, event_type, actor_id, actor_role, details)
    VALUES (
      NEW.id,
      'payment_verified',
      NEW.customer_id,
      'SYSTEM',
      jsonb_build_object(
        'reference', NEW.payment_reference,
        'amount_paid_kobo', NEW.amount_paid_kobo,
        'platform_fee_ngn', NEW.platform_fee_ngn
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_booking_status_lifecycle ON public.bookings;
CREATE TRIGGER trg_log_booking_status_lifecycle
  AFTER UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.log_booking_status_lifecycle();

-- Upgrade verify_booking_completion_code to also append a lifecycle event
CREATE OR REPLACE FUNCTION public.verify_booking_completion_code(
  p_booking_id UUID,
  p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_clean_code TEXT := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');
  v_booking RECORD;
  v_pin RECORD;
  v_now TIMESTAMPTZ := now();
  v_remaining INT;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Please sign in again to continue.');
  END IF;

  IF length(v_clean_code) <> 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Enter the full 4-digit code from your client.');
  END IF;

  SELECT id, agent_id, customer_id, status, payment_status, completed_at
    INTO v_booking
    FROM public.bookings
   WHERE id = p_booking_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'We could not find that booking.');
  END IF;

  IF v_booking.agent_id <> v_caller THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only the assigned specialist can verify this code.');
  END IF;

  IF lower(coalesce(v_booking.status, '')) = 'completed' THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_completed', true,
      'booking_id', v_booking.id,
      'completed_at', coalesce(v_booking.completed_at, v_now)
    );
  END IF;

  IF lower(coalesce(v_booking.status, '')) <> 'confirmed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Accept this booking before completing it.');
  END IF;

  IF lower(coalesce(v_booking.payment_status, '')) <> 'paid' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only paid bookings can be completed.');
  END IF;

  SELECT *
    INTO v_pin
    FROM public.booking_completion_codes
   WHERE booking_id = p_booking_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Tap "Service Completed — Request Code" first so we can send your client their 4-digit code.'
    );
  END IF;

  IF v_pin.used_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'This code has already been used.');
  END IF;

  IF v_pin.expires_at < v_now THEN
    RETURN jsonb_build_object(
      'success', false,
      'expired', true,
      'error', 'This code has expired. Tap Resend Code to send a fresh code to your client.'
    );
  END IF;

  IF v_pin.attempts >= v_pin.max_attempts THEN
    RETURN jsonb_build_object(
      'success', false,
      'locked', true,
      'attempts_remaining', 0,
      'error', 'Too many wrong attempts. Tap Resend Code to send your client a fresh 4-digit code.'
    );
  END IF;

  IF v_pin.code <> v_clean_code THEN
    UPDATE public.booking_completion_codes
       SET attempts = attempts + 1,
           updated_at = v_now
     WHERE booking_id = p_booking_id;

    v_remaining := GREATEST(0, v_pin.max_attempts - (v_pin.attempts + 1));

    RETURN jsonb_build_object(
      'success', false,
      'attempts_remaining', v_remaining,
      'error', CASE
        WHEN v_remaining = 0 THEN 'Too many wrong attempts. Tap Resend Code to send a fresh code.'
        WHEN v_remaining = 1 THEN 'That code does not match. 1 try left before requesting a new code.'
        ELSE format('That code does not match. Please double-check with your client (%s tries left).', v_remaining)
      END
    );
  END IF;

  PERFORM set_config('eb.verified_completion_pin', 'true', true);

  UPDATE public.booking_completion_codes
     SET used_at = v_now,
         updated_at = v_now
   WHERE booking_id = p_booking_id;

  UPDATE public.bookings
     SET status = 'completed',
         completed_at = v_now
   WHERE id = p_booking_id;

  INSERT INTO public.booking_lifecycle_events (booking_id, event_type, actor_id, actor_role, details)
  VALUES (
    p_booking_id,
    'completion_code_verified',
    v_caller,
    'AGENT',
    jsonb_build_object('completed_at', v_now, 'unlock_at', v_now + interval '2 hours')
  );

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'completed_at', v_now,
    'unlock_at', v_now + interval '2 hours'
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. AUTHENTICATED RPC: SPECIALIST "I HAVE ARRIVED & STARTED" CHECK-IN
-- Spoof-proof: verifies caller is assigned specialist on paid confirmed visit,
-- stamps arrived_at/service_started_at/expected_end_at, logs GPS & audit trail.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_specialist_arrival(
  p_booking_id UUID,
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_booking RECORD;
  v_duration_mins INT := 60;
  v_now TIMESTAMPTZ := now();
  v_expected_end TIMESTAMPTZ;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Please sign in again to check in.');
  END IF;

  SELECT b.id, b.agent_id, b.customer_id, b.service_id, b.status, b.payment_status, b.arrived_at, b.service_started_at, b.expected_end_at
    INTO v_booking
    FROM public.bookings b
   WHERE b.id = p_booking_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'We could not find that booking.');
  END IF;

  IF v_booking.agent_id <> v_caller THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only the assigned specialist can confirm arrival.');
  END IF;

  IF lower(coalesce(v_booking.status, '')) <> 'confirmed' OR lower(coalesce(v_booking.payment_status, '')) <> 'paid' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Arrival check-in is only available on confirmed paid bookings.');
  END IF;

  IF v_booking.arrived_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_checked_in', true,
      'arrived_at', v_booking.arrived_at,
      'service_started_at', coalesce(v_booking.service_started_at, v_booking.arrived_at),
      'expected_end_at', v_booking.expected_end_at
    );
  END IF;

  SELECT coalesce(duration_mins, 60) INTO v_duration_mins
    FROM public.services
   WHERE id = v_booking.service_id;

  v_duration_mins := GREATEST(30, LEAST(480, coalesce(v_duration_mins, 60)));
  v_expected_end := v_now + make_interval(mins => v_duration_mins);

  PERFORM set_config('eb.arrival_rpc', 'true', true);

  UPDATE public.bookings
     SET arrived_at = v_now,
         service_started_at = v_now,
         expected_end_at = v_expected_end,
         arrived_lat = p_lat,
         arrived_lng = p_lng
   WHERE id = p_booking_id;

  INSERT INTO public.booking_lifecycle_events (booking_id, event_type, actor_id, actor_role, lat, lng, details)
  VALUES (
    p_booking_id,
    'specialist_arrived_started',
    v_caller,
    'AGENT',
    p_lat,
    p_lng,
    jsonb_build_object(
      'arrived_at', v_now,
      'expected_end_at', v_expected_end,
      'duration_mins', v_duration_mins
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'arrived_at', v_now,
    'service_started_at', v_now,
    'expected_end_at', v_expected_end,
    'duration_mins', v_duration_mins
  );
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_specialist_arrival(UUID, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_specialist_arrival(UUID, DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. SPECIALIST PRIVATE KYC & GUARANTOR TABLE (STRICT OWNER + ADMIN RLS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.specialist_verifications (
  agent_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  id_type TEXT NOT NULL CHECK (id_type IN ('nin_slip', 'drivers_license', 'voters_card', 'intl_passport')),
  id_document_path TEXT NOT NULL,
  live_selfie_path TEXT NOT NULL,
  guarantor_name TEXT NOT NULL,
  guarantor_phone TEXT NOT NULL,
  guarantor_relationship TEXT NOT NULL,
  guarantor_address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('draft', 'submitted', 'approved', 'rejected')),
  admin_notes TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.specialist_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "specialist_verifications_select_owner_or_admin" ON public.specialist_verifications;
CREATE POLICY "specialist_verifications_select_owner_or_admin"
  ON public.specialist_verifications
  FOR SELECT
  TO authenticated
  USING (
    agent_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

DROP POLICY IF EXISTS "specialist_verifications_upsert_owner" ON public.specialist_verifications;
CREATE POLICY "specialist_verifications_upsert_owner"
  ON public.specialist_verifications
  FOR INSERT
  TO authenticated
  WITH CHECK (agent_id = auth.uid());

DROP POLICY IF EXISTS "specialist_verifications_update_owner_or_admin" ON public.specialist_verifications;
CREATE POLICY "specialist_verifications_update_owner_or_admin"
  ON public.specialist_verifications
  FOR UPDATE
  TO authenticated
  USING (
    agent_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- 7. SAFETY INCIDENTS TABLE (SOS / UNSAFE ARRIVAL / OVERDUE ESCALATION)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.safety_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  reporter_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reporter_role TEXT NOT NULL CHECK (reporter_role IN ('CUSTOMER', 'AGENT', 'SYSTEM')),
  incident_type TEXT NOT NULL CHECK (incident_type IN ('sos_emergency', 'unsafe_arrival', 'unsafe_decline', 'overdue_escalation')),
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  notes TEXT,
  dossier JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_safety_incidents_status_created
  ON public.safety_incidents (status, created_at DESC);

ALTER TABLE public.safety_incidents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "safety_incidents_select_reporter_or_admin" ON public.safety_incidents;
CREATE POLICY "safety_incidents_select_reporter_or_admin"
  ON public.safety_incidents
  FOR SELECT
  TO authenticated
  USING (
    reporter_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

DROP POLICY IF EXISTS "safety_incidents_update_admin_only" ON public.safety_incidents;
CREATE POLICY "safety_incidents_update_admin_only"
  ON public.safety_incidents
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- 8. EXPAND ADMIN ALERTS CATEGORIES FOR SAFETY & LIVE VISIT MONITORING
-- ----------------------------------------------------------------------------
ALTER TABLE public.admin_alerts DROP CONSTRAINT IF EXISTS admin_alerts_category_check;
ALTER TABLE public.admin_alerts
  ADD CONSTRAINT admin_alerts_category_check
  CHECK (
    category IN (
      'refund_unlocked',
      'refund_claimed',
      'booking_declined',
      'payout_requested',
      'dispute',
      'system',
      'safety_sos',
      'late_checkin',
      'overdue_visit',
      'verification_submitted',
      'unsafe_decline'
    )
  );

-- Seed daily digest tracking key in platform_settings
INSERT INTO public.platform_settings (key, value_json)
VALUES (
  'admin_digest_schedule',
  jsonb_build_object(
    'enabled', true,
    'recipient', 'ebeautyuniversal@gmail.com',
    'last_sent_at', null
  )
)
ON CONFLICT (key) DO NOTHING;
