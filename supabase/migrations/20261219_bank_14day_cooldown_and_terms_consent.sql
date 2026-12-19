-- Universal company rules:
-- 1. 14-day cooldown between specialist payout bank account updates (server-enforced).
-- 2. Recorded Terms & Conditions consent timestamp and version on public.profiles.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS bank_details_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS terms_version text;

-- Helper: safely extract bankDetails JSON from profiles.push_token without throwing on plain strings
CREATE OR REPLACE FUNCTION public.extract_bank_details_json(raw_token text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF raw_token IS NULL OR btrim(raw_token) = '' THEN
    RETURN NULL;
  END IF;
  RETURN (raw_token::jsonb) -> 'bankDetails';
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

-- Enforce once-per-14-days payout bank account updates at the database layer.
-- Service-role (verified support/admin overrides) bypasses the cooldown.
CREATE OR REPLACE FUNCTION public.enforce_bank_details_14day_cooldown()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old_bank jsonb;
  new_bank jsonb;
  bank_changed boolean := false;
  old_acct text;
  new_acct text;
  old_name text;
  new_name text;
  old_bank_name text;
  new_bank_name text;
  next_allowed timestamptz;
  caller_role text;
BEGIN
  caller_role := COALESCE(current_setting('request.jwt.claim.role', true), '');
  IF caller_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  old_bank := public.extract_bank_details_json(OLD.push_token);
  new_bank := public.extract_bank_details_json(NEW.push_token);

  old_acct := COALESCE(btrim(old_bank ->> 'accountNumber'), '');
  new_acct := COALESCE(btrim(new_bank ->> 'accountNumber'), '');
  old_name := COALESCE(btrim(old_bank ->> 'accountName'), '');
  new_name := COALESCE(btrim(new_bank ->> 'accountName'), '');
  old_bank_name := COALESCE(btrim(old_bank ->> 'bankName'), '');
  new_bank_name := COALESCE(btrim(new_bank ->> 'bankName'), '');

  IF (new_acct <> '' OR new_name <> '' OR new_bank_name <> '')
     AND (
       old_acct IS DISTINCT FROM new_acct
       OR old_name IS DISTINCT FROM new_name
       OR old_bank_name IS DISTINCT FROM new_bank_name
     ) THEN
    bank_changed := true;
  END IF;

  IF bank_changed THEN
    IF OLD.bank_details_updated_at IS NOT NULL
       AND now() < (OLD.bank_details_updated_at + interval '14 days') THEN
      next_allowed := OLD.bank_details_updated_at + interval '14 days';
      RAISE EXCEPTION 'For your security, payout bank details can only be updated once every 14 days. You can update them again on %.',
        to_char(next_allowed AT TIME ZONE 'UTC', 'FMMonth DD, YYYY')
        USING ERRCODE = 'P0001';
    END IF;

    NEW.bank_details_updated_at := now();
  ELSE
    -- Prevent clients from manually forging/clearing the cooldown timestamp
    NEW.bank_details_updated_at := OLD.bank_details_updated_at;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_bank_details_14day_cooldown ON public.profiles;

CREATE TRIGGER trg_enforce_bank_details_14day_cooldown
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_bank_details_14day_cooldown();
