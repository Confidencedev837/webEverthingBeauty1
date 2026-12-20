-- ============================================================================
-- Everything Beauty: 4-Digit Completion Code (PIN), Paid-Only Escrow Gate,
-- and Admin Operations Alerts
-- Migration: 20261219_completion_pin_and_admin_alerts.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. 4-DIGIT COMPLETION CODES TABLE (STRICTLY CUSTOMER-ONLY READABLE)
-- Specialists can NEVER read the code via RLS; only the customer (and admins)
-- can view the active code in their dashboard, and the Edge Function emails it.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.booking_completion_codes (
  booking_id UUID PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (code ~ '^[0-9]{4}$'),
  attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INT NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_completion_codes_customer_active
  ON public.booking_completion_codes (customer_id, expires_at DESC)
  WHERE used_at IS NULL;

ALTER TABLE public.booking_completion_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "completion_codes_select_customer_or_admin" ON public.booking_completion_codes;
CREATE POLICY "completion_codes_select_customer_or_admin"
  ON public.booking_completion_codes
  FOR SELECT
  TO authenticated
  USING (
    customer_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

-- Zero client INSERT / UPDATE / DELETE policies: all writes go through
-- service_role Edge Function `completion-code` or SECURITY DEFINER RPC below.

-- ----------------------------------------------------------------------------
-- 2. HARDEN BOOKINGS TRIGGER: PAID-ONLY ACCEPT & PIN-VERIFIED COMPLETION
-- Preserves ON DELETE SET NULL fix for services deletion and prevents any
-- unpaid or unverified completion from ever triggering the 2-hour escrow clock.
-- ----------------------------------------------------------------------------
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
       OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.agent_id IS DISTINCT FROM OLD.agent_id
       OR (NEW.service_id IS DISTINCT FROM OLD.service_id AND NEW.service_id IS NOT NULL)
       OR NEW.address IS DISTINCT FROM OLD.address
    THEN
      RAISE EXCEPTION 'Protected booking financial or address columns can only be updated by the server.';
    END IF;

    -- Block accepting/confirming an unpaid booking
    IF lower(coalesce(NEW.status, '')) = 'confirmed'
       AND lower(coalesce(OLD.status, '')) <> 'confirmed'
       AND lower(coalesce(OLD.payment_status, '')) <> 'paid'
    THEN
      RAISE EXCEPTION 'This booking has not been paid yet and cannot be confirmed.';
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

-- ----------------------------------------------------------------------------
-- 3. SECURE RPC: VERIFY 4-DIGIT COMPLETION CODE & START 2-HOUR ESCROW TIMER
-- ----------------------------------------------------------------------------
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

  -- Valid 4-digit code matched -> authorize trigger, mark used, complete booking, start 2-hour escrow timer
  PERFORM set_config('eb.verified_completion_pin', 'true', true);

  UPDATE public.booking_completion_codes
     SET used_at = v_now,
         updated_at = v_now
   WHERE booking_id = p_booking_id;

  UPDATE public.bookings
     SET status = 'completed',
         completed_at = v_now
   WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'completed_at', v_now,
    'unlock_at', v_now + interval '2 hours'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_booking_completion_code(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_booking_completion_code(UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. ADMIN OPERATIONS ALERTS TABLE (REFUNDS, DECLINES, PAYOUTS)
-- Written by service_role Edge Functions & read/acknowledged strictly by admins.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (
    category IN ('refund_unlocked', 'refund_claimed', 'booking_declined', 'payout_requested', 'dispute', 'system')
  ),
  severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'urgent')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  agent_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  amount_ngn NUMERIC(12, 2),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_alerts_unread_created
  ON public.admin_alerts (is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_alerts_created
  ON public.admin_alerts (created_at DESC);

ALTER TABLE public.admin_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_alerts_select_admin_only" ON public.admin_alerts;
CREATE POLICY "admin_alerts_select_admin_only"
  ON public.admin_alerts
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

DROP POLICY IF EXISTS "admin_alerts_update_admin_only" ON public.admin_alerts;
CREATE POLICY "admin_alerts_update_admin_only"
  ON public.admin_alerts
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );
