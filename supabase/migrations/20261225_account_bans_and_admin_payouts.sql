-- ============================================================================
-- Everything Beauty: Account Bans, Admin Manual Transfers, Dynamic Percentage
-- Fee Settings, and Hourly Booking Reminder Cron
-- ============================================================================

-- 1. Account Ban Columns on Profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS banned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS banned_reason TEXT,
  ADD COLUMN IF NOT EXISTS banned_by UUID REFERENCES auth.users(id);

CREATE INDEX IF NOT EXISTS idx_profiles_is_banned
  ON public.profiles (is_banned)
  WHERE is_banned = true;

-- 2. Immutable Admin Manual Transfers Audit Ledger
CREATE TABLE IF NOT EXISTS public.admin_manual_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES auth.users(id),
  recipient_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_name TEXT NOT NULL,
  recipient_role TEXT NOT NULL,
  transfer_type TEXT NOT NULL CHECK (transfer_type IN ('refund', 'payout', 'goodwill')),
  amount_ngn INTEGER NOT NULL CHECK (amount_ngn >= 100),
  bank_name TEXT NOT NULL,
  account_number_masked TEXT NOT NULL,
  account_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  paystack_reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'initiated',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_manual_transfers ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'admin_manual_transfers'
      AND policyname = 'admin_only_manual_transfers'
  ) THEN
    CREATE POLICY "admin_only_manual_transfers"
      ON public.admin_manual_transfers
      FOR ALL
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
  END IF;
END $$;

-- 3. Block Banned Users From Creating Bookings At Database Level
CREATE OR REPLACE FUNCTION public.enforce_not_banned_on_booking()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_customer_banned BOOLEAN := false;
  v_agent_banned BOOLEAN := false;
BEGIN
  SELECT coalesce(is_banned, false) INTO v_customer_banned
  FROM public.profiles WHERE id = NEW.customer_id;

  IF v_customer_banned THEN
    RAISE EXCEPTION 'Your account has been suspended. Please contact Everything Beauty Customer Service.';
  END IF;

  SELECT coalesce(is_banned, false) INTO v_agent_banned
  FROM public.profiles WHERE id = NEW.agent_id;

  IF v_agent_banned THEN
    RAISE EXCEPTION 'This beauty agent is currently unavailable for bookings.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_not_banned_on_booking ON public.bookings;
CREATE TRIGGER trg_enforce_not_banned_on_booking
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_not_banned_on_booking();

-- 4. Upgrade platform_settings.booking_fee to Dynamic Percentage + 3-Part Breakdown
INSERT INTO public.platform_settings (key, value_json, updated_at)
VALUES (
  'booking_fee',
  jsonb_build_object(
    'fee_percent', 25.73,
    'min_fee_ngn', 1273,
    'max_fee_ngn', 12573,
    'amount_ngn', 2573,
    'label', 'Service & Doorstep Cover',
    'subtitle', 'Travel & logistics, hygiene kit, and escrow protection'
  ),
  now()
)
ON CONFLICT (key) DO UPDATE
SET value_json = jsonb_build_object(
      'fee_percent', coalesce((public.platform_settings.value_json->>'fee_percent')::numeric, 25.73),
      'min_fee_ngn', coalesce((public.platform_settings.value_json->>'min_fee_ngn')::integer, 1273),
      'max_fee_ngn', coalesce((public.platform_settings.value_json->>'max_fee_ngn')::integer, 12573),
      'amount_ngn', 2573,
      'label', coalesce(public.platform_settings.value_json->>'label', 'Service & Doorstep Cover'),
      'subtitle', 'Travel & logistics, hygiene kit, and escrow protection'
    ),
    updated_at = now();

-- 5. Schedule Hourly Booking Reminders Cron Job (reusing secure x-monitor-secret from job #1)
DO $$
DECLARE
  v_cmd TEXT;
  v_rem_cmd TEXT;
BEGIN
  SELECT command INTO v_cmd FROM cron.job WHERE jobname = 'eb-monitor-live-visits-5m' LIMIT 1;
  IF v_cmd IS NOT NULL THEN
    v_rem_cmd := replace(v_cmd, '/functions/v1/monitor-live-visits', '/functions/v1/send-booking-reminders');
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'eb-hourly-booking-reminders';
    PERFORM cron.schedule('eb-hourly-booking-reminders', '0 * * * *', v_rem_cmd);
  END IF;
END $$;
