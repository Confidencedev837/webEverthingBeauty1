-- Dual-party strategic booking reminders (24h, 2h, 30m for both Customer and Beauty Agent)
-- + fast partial index for 15-minute cron scans + automatic expiry of stale past-date unpaid bookings.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS reminder_30m_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS agent_reminder_24h_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS agent_reminder_2h_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS agent_reminder_30m_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_bookings_active_schedule_reminders
  ON public.bookings (date, status, payment_status)
  WHERE archived_at IS NULL AND status IN ('pending', 'confirmed');

-- Immediately expire any active unpaid bookings whose Africa/Lagos scheduled time passed > 30 mins ago
UPDATE public.bookings
SET
  status = 'cancelled',
  cancelled_at = COALESCE(cancelled_at, now()),
  cancellation_reason = COALESCE(
    cancellation_reason,
    'Expired automatically after scheduled date passed without payment'
  ),
  updated_at = now()
WHERE archived_at IS NULL
  AND status IN ('pending', 'confirmed')
  AND COALESCE(LOWER(payment_status), 'unpaid') <> 'paid'
  AND (
    (date + COALESCE(time, time '23:59:00')) AT TIME ZONE 'Africa/Lagos'
  ) < (now() - interval '30 minutes');

-- Tighten pg_cron booking reminder & auto-expiry cadence from hourly to every 15 minutes
-- so 30-minute heads-up alerts always fire accurately on time.
DO $$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid INTO v_job_id
  FROM cron.job
  WHERE jobname = 'eb-hourly-booking-reminders'
  LIMIT 1;

  IF v_job_id IS NOT NULL THEN
    PERFORM cron.alter_job(
      job_id => v_job_id,
      schedule => '*/15 * * * *'
    );
  END IF;
END $$;
