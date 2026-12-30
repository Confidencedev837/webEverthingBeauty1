-- Allow verified Admin accounts to UPDATE public.profiles (e.g., Approve/Decline Beauty Agent verification)
-- without causing RLS self-reference recursion, and prevent non-admin users from self-escalating privileged fields.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND lower(COALESCE(p.user_type, '')) = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;

DROP POLICY IF EXISTS "profiles_admin_update" ON public.profiles;
CREATE POLICY "profiles_admin_update"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS "bookings_update_agent_direct" ON public.bookings;
CREATE POLICY "bookings_update_agent_direct"
  ON public.bookings
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = agent_id)
  WITH CHECK ((SELECT auth.uid()) = agent_id);

-- Protect privileged profile fields against non-admin self-escalation
CREATE OR REPLACE FUNCTION private.protect_profile_privileged_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF v_jwt_role = 'service_role'
     OR (v_jwt_role = '' AND current_user IN ('postgres', 'supabase_admin')) THEN
    RETURN NEW;
  END IF;

  IF private.is_admin() THEN
    RETURN NEW;
  END IF;

  -- Non-admins can never assign themselves 'admin'
  IF lower(COALESCE(NEW.user_type, '')) = 'admin' THEN
    RAISE EXCEPTION 'Insufficient permissions to assign admin role.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- New agent signups always start pending verification; never banned/archived by self
    IF lower(COALESCE(NEW.user_type, '')) = 'agent' THEN
      NEW.verification_status := 'pending';
    END IF;
    NEW.is_banned := false;
    NEW.banned_at := NULL;
    NEW.banned_reason := NULL;
    NEW.archived_at := NULL;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE' by non-admin user:
  -- Allow first-time onboarding role selection (when OLD.user_type was null/empty), otherwise lock role
  IF OLD.user_type IS NOT NULL AND btrim(OLD.user_type) <> '' THEN
    NEW.user_type := OLD.user_type;
  END IF;

  -- Non-admin agents can never self-verify or overwrite moderation status
  IF lower(COALESCE(NEW.user_type, OLD.user_type, '')) = 'agent' THEN
    NEW.verification_status := COALESCE(OLD.verification_status, 'pending');
  END IF;

  -- Lock moderation and soft-archive columns
  NEW.is_banned := OLD.is_banned;
  NEW.banned_at := OLD.banned_at;
  NEW.banned_reason := OLD.banned_reason;
  NEW.archived_at := OLD.archived_at;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.protect_profile_privileged_fields();

GRANT USAGE ON SCHEMA private TO anon;
GRANT EXECUTE ON FUNCTION private.protect_profile_privileged_fields() TO authenticated, anon;
