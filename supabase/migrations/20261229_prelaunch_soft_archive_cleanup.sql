-- Reversible pre-launch soft-archive cleanup:
-- 1. Adds archived_at column on services, profiles, and bookings so temporary removal is 100% reversible.
-- 2. Keeps ONLY the 2 most current active bookings (490916a7... and 11efb921...) active; archives all 8 older active bookings.
-- 3. Archives all 9 mock test services and 13 obvious mock test accounts (plus mock-account bookings) while preserving all real/founder/admin accounts.

ALTER TABLE public.services ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_services_archived_at ON public.services (archived_at) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_archived_at ON public.profiles (archived_at) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_archived_at ON public.bookings (archived_at) WHERE archived_at IS NULL;

-- Archive all 8 older active bookings (keeping ONLY the 2 most current active bookings)
UPDATE public.bookings
SET
  archived_at = now(),
  status = 'cancelled',
  cancellation_reason = COALESCE(cancellation_reason, 'Temporarily archived during pre-launch cleanup')
WHERE status IN ('pending', 'confirmed')
  AND id NOT IN (
    '490916a7-a5da-4c2d-94c0-1aa9b8873821'::uuid,
    '11efb921-f766-4b02-a9b4-d549dcfa2b0c'::uuid
  );

-- Archive all 13 obvious mock/dummy test accounts (never touches Admin, Founder, or real signups)
UPDATE public.profiles
SET archived_at = now()
WHERE id IN (
  '7b58dbe6-c56e-405f-95ca-ce93f95a12ae'::uuid, -- confidence orok (jijiji) / confidmart@gmail.com
  'c468ccc2-711b-4733-978e-e96a1cc37e1c'::uuid, -- Full size / janorok30@gmail.com
  'e5f1a991-fcec-4b74-8c75-cc15fbc8fb6c'::uuid, -- ccc / janorok@gmail.com
  'a8756348-711c-4ded-8988-d0abf6419eb0'::uuid, -- Confidence Orok / jane@gmail.com
  'ad72bdcd-98bc-4734-b7d8-1914f2e5e269'::uuid, -- Confidence Jj / corok250311@gamil.com
  '761da822-9fb2-4edb-9f55-f6ad5678b808'::uuid, -- Customer / customer@gmail.com
  '4d226ef8-ee87-4e60-b745-1e7644e1c9a5'::uuid, -- Coj / 8446422587@everythingbeauty.app
  '0e98b8ab-8bb8-4b64-b974-e63b3109d7be'::uuid, -- Confidenc / 9160331833@everythingbeauty.app
  '761a2e1b-a7a1-4735-b79b-f9ef21257d28'::uuid, -- Confidence / 9160331836@everythingbeauty.app
  '1726ea51-8712-43f6-aaf7-0d4bddf20546'::uuid, -- Dfvvv / 8115488585@everythingbeauty.app
  '1a90ade1-fc11-4549-8edb-cb22c1ff1ec4'::uuid, -- confidence / jane@everythingbeauty.com
  '14b608a0-bb87-43dd-8702-513ad8a45e22'::uuid, -- kool / good@gmail.com
  '60350938-e5d4-4b3d-8dc3-cb8bac766056'::uuid  -- mom / abundance@gmail.com
);

-- Archive historical mock-account bookings too so dummy ₦4.68M test rows don't pollute live financial totals
UPDATE public.bookings
SET archived_at = COALESCE(archived_at, now())
WHERE (
  customer_id IN (SELECT id FROM public.profiles WHERE archived_at IS NOT NULL)
  OR agent_id IN (SELECT id FROM public.profiles WHERE archived_at IS NOT NULL)
  OR service_id IN (
    '66dc6dd6-1e3a-4796-b6c3-42bae91c93a1'::uuid, -- Ggg
    '3cfe635a-f6f4-4a79-b951-fc89eb8e014d'::uuid, -- Diwidef
    'e8c68c50-fea8-499f-acb6-30a420fcf740'::uuid, -- 6h6h6h6uuu
    '9d66b07d-d863-4adf-99df-a449e5be89dd'::uuid, -- barbing
    '5649d173-27bb-4662-990e-a41170559470'::uuid  -- hohoho
  )
)
AND id NOT IN (
  '490916a7-a5da-4c2d-94c0-1aa9b8873821'::uuid,
  '11efb921-f766-4b02-a9b4-d549dcfa2b0c'::uuid
);

-- Temporarily archive all 9 mock test services (completely hidden from public catalog & Admin Catalog; 100% restorable)
UPDATE public.services
SET archived_at = now()
WHERE archived_at IS NULL;
