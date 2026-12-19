-- Clean BewdyBook-style URLs:
--   Specialist profile: https://www.everythingbeauty.app/<slug>  (root handle, NO /artists/ prefix)
--   Service detail:     https://www.everythingbeauty.app/services/<slug>
-- Legacy UUID links continue working as automatic fallbacks.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS slug text;

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS slug text;

-- Helper: turn any human name into a clean URL slug (lowercase alphanumeric + hyphens)
CREATE OR REPLACE FUNCTION public.slugify_text(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT trim(both '-' from regexp_replace(lower(COALESCE(raw, '')), '[^a-z0-9]+', '-', 'g'));
$$;

-- Reserved root paths that no specialist may claim as their public handle
CREATE OR REPLACE FUNCTION public.is_reserved_profile_slug(candidate text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(COALESCE(candidate, '')) = ANY (ARRAY[
    'admin', 'agent', 'agents', 'artist', 'artists',
    'service', 'services', 'book', 'booking', 'bookings',
    'about', 'faq', 'faqs', 'contact', 'support', 'help',
    'terms', 'privacy', 'legal', 'partner-agreement', 'cookies',
    'auth', 'login', 'signin', 'signup', 'register', 'logout',
    'reset-password', 'forgot-password', 'onboarding',
    'customer', 'customers', 'profile', 'dashboard', 'settings',
    'create-service', 'new-service', 'messages', 'chat', 'payouts',
    'api', 's', 'a', 'images', 'assets', 'static', 'public',
    'robots', 'sitemap', 'favicon', 'index', 'home', 'discover',
    'everythingbeauty', 'everything-beauty', 'official'
  ]);
$$;

-- Unique slug generator for profiles
CREATE OR REPLACE FUNCTION public.generate_unique_profile_slug(base_name text, exclude_id uuid)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  base text;
  candidate text;
  counter int := 1;
BEGIN
  base := public.slugify_text(base_name);
  IF base = '' OR length(base) < 2 THEN
    base := 'specialist';
  END IF;
  -- Truncate long handles cleanly
  base := left(trim(both '-' from base), 42);
  IF public.is_reserved_profile_slug(base) THEN
    base := base || '-beauty';
  END IF;

  candidate := base;
  WHILE EXISTS (
    SELECT 1 FROM public.profiles
    WHERE lower(slug) = lower(candidate)
      AND (exclude_id IS NULL OR id <> exclude_id)
  ) LOOP
    counter := counter + 1;
    candidate := left(base, 36) || '-' || counter::text;
  END LOOP;

  RETURN candidate;
END;
$$;

-- Unique slug generator for services
CREATE OR REPLACE FUNCTION public.generate_unique_service_slug(base_name text, exclude_id uuid)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  base text;
  candidate text;
  counter int := 1;
BEGIN
  base := public.slugify_text(base_name);
  IF base = '' OR length(base) < 2 THEN
    base := 'beauty-service';
  END IF;
  base := left(trim(both '-' from base), 56);

  candidate := base;
  WHILE EXISTS (
    SELECT 1 FROM public.services
    WHERE lower(slug) = lower(candidate)
      AND (exclude_id IS NULL OR id <> exclude_id)
  ) LOOP
    counter := counter + 1;
    candidate := left(base, 48) || '-' || counter::text;
  END LOOP;

  RETURN candidate;
END;
$$;

-- Trigger on profiles: auto-populate slug on insert/update when missing, and enforce reserved/format rules if explicitly updated
CREATE OR REPLACE FUNCTION public.ensure_profile_slug()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
    IF COALESCE(lower(NEW.user_type), '') = 'agent' THEN
      NEW.slug := public.generate_unique_profile_slug(NEW.full_name, NEW.id);
    ELSE
      NEW.slug := NULL;
    END IF;
  ELSIF TG_OP = 'INSERT' OR NEW.slug IS DISTINCT FROM OLD.slug THEN
    NEW.slug := public.slugify_text(NEW.slug);
    IF length(NEW.slug) < 2 THEN
      NEW.slug := public.generate_unique_profile_slug(NEW.full_name, NEW.id);
    ELSIF public.is_reserved_profile_slug(NEW.slug) THEN
      RAISE EXCEPTION 'That profile link is reserved. Please pick another name.'
        USING ERRCODE = 'P0001';
    ELSIF EXISTS (
      SELECT 1 FROM public.profiles
      WHERE lower(slug) = lower(NEW.slug)
        AND id <> NEW.id
    ) THEN
      RAISE EXCEPTION 'That profile link is already taken. Please pick another name.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_profile_slug ON public.profiles;
CREATE TRIGGER trg_ensure_profile_slug
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_profile_slug();

-- Trigger on services: auto-populate unique slug from name when missing
CREATE OR REPLACE FUNCTION public.ensure_service_slug()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
    NEW.slug := public.generate_unique_service_slug(NEW.name, NEW.id);
  ELSIF TG_OP = 'INSERT' OR NEW.slug IS DISTINCT FROM OLD.slug THEN
    NEW.slug := public.generate_unique_service_slug(NEW.slug, NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_service_slug ON public.services;
CREATE TRIGGER trg_ensure_service_slug
  BEFORE INSERT OR UPDATE ON public.services
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_service_slug();

-- Backfill existing agents with clean unique slugs (one by one for collision safety)
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT id, full_name
    FROM public.profiles
    WHERE lower(COALESCE(user_type, '')) = 'agent'
      AND (slug IS NULL OR btrim(slug) = '')
    ORDER BY id
  LOOP
    UPDATE public.profiles
    SET slug = public.generate_unique_profile_slug(rec.full_name, rec.id)
    WHERE id = rec.id;
  END LOOP;
END $$;

-- Backfill existing services with clean unique slugs
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT id, name
    FROM public.services
    WHERE slug IS NULL OR btrim(slug) = ''
    ORDER BY created_at NULLS LAST, id
  LOOP
    UPDATE public.services
    SET slug = public.generate_unique_service_slug(rec.name, rec.id)
    WHERE id = rec.id;
  END LOOP;
END $$;

-- Fast case-insensitive unique indexes for O(1) root handle & service slug lookups
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_slug_unique
  ON public.profiles (lower(slug))
  WHERE slug IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_services_slug_unique
  ON public.services (lower(slug))
  WHERE slug IS NOT NULL;
