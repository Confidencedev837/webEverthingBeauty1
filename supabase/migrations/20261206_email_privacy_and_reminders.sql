-- 1. Add idempotent reminder tracking columns on bookings
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS reminder_24h_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reminder_2h_sent_at TIMESTAMPTZ;

-- 2. Backfill missing emails on older profiles from auth.users
UPDATE public.profiles p
SET email = u.email
FROM auth.users u
WHERE p.id = u.id
  AND (p.email IS NULL OR p.email = '')
  AND u.email IS NOT NULL;

-- 3. Remove bloated base64 test rows from services (keep clean storage URLs only)
DELETE FROM public.services
WHERE id IN (
  '8a4ba44e-313e-4a22-b893-8c05b234d42c',
  '9c13ef2a-0db9-40d3-89e7-38bff5b8a9cc'
);

-- 4. Optional pg_cron schedule for hourly booking reminders
-- Enable pg_cron and pg_net in Supabase Dashboard -> Database -> Extensions first, then run:
-- SELECT cron.schedule(
--   'eb-hourly-booking-reminders',
--   '0 * * * *',
--   $$
--   SELECT net.http_post(
--     url := 'https://oldcuvmiwnvrtypnxwou.supabase.co/functions/v1/send-booking-reminders',
--     headers := '{"Content-Type": "application/json", "Authorization": "Bearer YOUR_SERVICE_ROLE_KEY"}'::jsonb,
--     body := '{}'::jsonb
--   );
--   $$
-- );
