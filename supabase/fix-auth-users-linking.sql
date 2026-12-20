-- Bilal Connect: repair Auth UUID <-> legacy BIGINT user mapping.
-- Run this file in Supabase SQL Editor AFTER profile-users-permissions-fix.sql.
-- It creates safe legacy rows with unusable random passwords; Supabase Auth remains
-- the only login provider. public.users.password_hash is never exposed to clients.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Keep the existing BIGINT post ownership model, but link each legacy row to Auth UUID.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS auth_user_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS users_auth_user_id_uidx
  ON public.users(auth_user_id)
  WHERE auth_user_id IS NOT NULL;

-- The existing users.id column is BIGINT NOT NULL but has no default.
CREATE SEQUENCE IF NOT EXISTS public.users_id_seq AS bigint;
ALTER TABLE public.users
  ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);
ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;

SELECT setval(
  'public.users_id_seq',
  GREATEST(COALESCE((SELECT MAX(id) FROM public.users), 0) + 1, 1),
  false
);

-- Link any existing legacy rows to Auth by exact normalized email.
UPDATE public.users u
SET auth_user_id = au.id
FROM auth.users au
WHERE u.auth_user_id IS NULL
  AND au.email IS NOT NULL
  AND lower(trim(u.email)) = lower(trim(au.email));

-- Create one legacy BIGINT row for each Auth account that does not have one.
-- Phone-only Auth accounts receive a non-deliverable internal email identity.
WITH source_users AS (
  SELECT
    au.id AS auth_id,
    lower(coalesce(
      nullif(trim(au.email), ''),
      CASE
        WHEN nullif(trim(au.phone), '') IS NOT NULL
          THEN 'phone.' || regexp_replace(au.phone, '[^0-9]', '', 'g') || '@login.bilalconnect.invalid'
        ELSE 'user.' || replace(au.id::text, '-', '') || '@login.bilalconnect.invalid'
      END
    )) AS login_email,
    coalesce(
      nullif(trim(p.full_name), ''),
      nullif(trim(p.display_name), ''),
      nullif(trim(au.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(au.raw_user_meta_data->>'name'), ''),
      split_part(coalesce(au.email, au.phone, 'Bilal Connect User'), '@', 1),
      'Bilal Connect User'
    ) AS display_name,
    'bc_' || substr(replace(au.id::text, '-', ''), 1, 16) AS legacy_username,
    (au.email_confirmed_at IS NOT NULL OR au.phone_confirmed_at IS NOT NULL) AS verified,
    coalesce(p.is_private, false) AS private_profile,
    (
      lower(coalesce(p.role, '')) IN ('admin', 'super_admin')
      OR lower(coalesce(au.email, '')) = 'bilalchaudhery7@gmail.com'
    ) AS admin_user,
    coalesce(p.avatar_url, null) AS avatar
  FROM auth.users au
  LEFT JOIN public.profiles p ON p.id = au.id
)
INSERT INTO public.users (
  auth_user_id, full_name, username, email, password_hash,
  is_verified, is_private, is_admin, created_at,
  avatar_url, profile_picture
)
SELECT
  s.auth_id,
  s.display_name,
  s.legacy_username,
  s.login_email,
  'SUPABASE_AUTH_ONLY$' || gen_random_uuid()::text,
  s.verified,
  s.private_profile,
  s.admin_user,
  now()::timestamp,
  s.avatar,
  s.avatar
FROM source_users s
WHERE NOT EXISTS (
  SELECT 1 FROM public.users u WHERE u.auth_user_id = s.auth_id
)
AND NOT EXISTS (
  SELECT 1 FROM public.users u WHERE lower(trim(u.email)) = s.login_email
)
ON CONFLICT DO NOTHING;

-- Make the designated account the only initial Super Admin.
-- Temporarily bypass the role-protection trigger only for this exact Auth UUID.
DO $$
DECLARE
  v_auth_id uuid;
  v_has_trigger boolean;
BEGIN
  SELECT id INTO v_auth_id
  FROM auth.users
  WHERE lower(coalesce(email, '')) = 'bilalchaudhery7@gmail.com'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_auth_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgrelid = 'public.profiles'::regclass
        AND tgname = 'protect_profile_role_trigger'
        AND NOT tgisinternal
    ) INTO v_has_trigger;

    IF v_has_trigger THEN
      EXECUTE 'ALTER TABLE public.profiles DISABLE TRIGGER protect_profile_role_trigger';
    END IF;

    UPDATE public.profiles
    SET role = 'super_admin'
    WHERE id = v_auth_id;

    IF v_has_trigger THEN
      EXECUTE 'ALTER TABLE public.profiles ENABLE TRIGGER protect_profile_role_trigger';
    END IF;

    UPDATE public.users
    SET is_admin = true
    WHERE auth_user_id = v_auth_id;
  END IF;
END $$;

-- Correct admin identity; the previous migration had a Gmail spelling mismatch.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM auth.users au
      WHERE au.id = auth.uid()
        AND lower(coalesce(au.email, '')) = 'bilalchaudhery7@gmail.com'
        AND au.email_confirmed_at IS NOT NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin')
    );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM auth.users au
      WHERE au.id = auth.uid()
        AND lower(coalesce(au.email, '')) = 'bilalchaudhery7@gmail.com'
        AND au.email_confirmed_at IS NOT NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND lower(coalesce(p.role, '')) = 'super_admin'
    );
$$;

-- Use the stable Auth UUID first; email is only a fallback for old unlinked rows.
CREATE OR REPLACE FUNCTION public.get_my_legacy_user_id()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT u.id
  FROM public.users u
  WHERE u.auth_user_id = auth.uid()
     OR (
       u.auth_user_id IS NULL
       AND EXISTS (
         SELECT 1 FROM auth.users au
         WHERE au.id = auth.uid()
           AND lower(trim(u.email)) = lower(trim(au.email))
       )
     )
  ORDER BY CASE WHEN u.auth_user_id = auth.uid() THEN 0 ELSE 1 END, u.id
  LIMIT 1;
$$;

-- Resolve legacy BIGINT post owners to UUID profiles without comparing UUID to BIGINT.
CREATE OR REPLACE FUNCTION public.can_view_legacy_post(
  p_owner_id bigint,
  p_privacy text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_profile_id uuid;
BEGIN
  IF public.is_admin() THEN RETURN true; END IF;
  IF p_owner_id = public.get_my_legacy_user_id() THEN RETURN true; END IF;
  IF lower(coalesce(p_privacy, 'public')) = 'public' THEN RETURN true; END IF;
  IF lower(coalesce(p_privacy, 'public')) <> 'contacts' THEN RETURN false; END IF;

  SELECT coalesce(u.auth_user_id, au.id)
  INTO owner_profile_id
  FROM public.users u
  LEFT JOIN auth.users au ON lower(trim(au.email)) = lower(trim(u.email))
  WHERE u.id = p_owner_id
  LIMIT 1;

  RETURN owner_profile_id IS NOT NULL
    AND public.are_mutual_contacts(owner_profile_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_profile_by_legacy_user_id(p_user_id bigint)
RETURNS TABLE(
  id uuid,
  display_name text,
  username text,
  bio text,
  avatar_url text,
  is_private boolean,
  role text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    p.id, p.display_name, p.username, p.bio, p.avatar_url,
    coalesce(p.is_private, false), p.role, p.created_at
  FROM public.users u
  JOIN auth.users au
    ON au.id = coalesce(
      u.auth_user_id,
      (SELECT au2.id FROM auth.users au2
       WHERE lower(trim(au2.email)) = lower(trim(u.email))
       LIMIT 1)
    )
  JOIN public.profiles p ON p.id = au.id
  WHERE u.id = p_user_id
    AND public.can_view_profile(p.id);
$$;

-- The current frontend calls find_profile_by_email; older code calls find_member_by_email.
CREATE OR REPLACE FUNCTION public.find_profile_by_email(p_email text)
RETURNS TABLE(
  id uuid,
  full_name text,
  username text,
  email text,
  avatar_url text,
  bio text,
  is_private boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    p.id,
    CASE WHEN public.can_view_profile(p.id)
      THEN coalesce(nullif(p.full_name, ''), nullif(p.display_name, ''), 'Member')
      ELSE 'Private member'
    END,
    CASE WHEN public.can_view_profile(p.id) THEN p.username ELSE NULL END,
    CASE WHEN public.is_admin() OR p.id = auth.uid() THEN au.email ELSE NULL END,
    CASE WHEN public.can_view_profile(p.id) THEN p.avatar_url ELSE NULL END,
    CASE WHEN public.can_view_profile(p.id) THEN p.bio ELSE NULL END,
    coalesce(p.is_private, false)
  FROM auth.users au
  JOIN public.profiles p ON p.id = au.id
  WHERE lower(trim(au.email)) = lower(trim(p_email))
  LIMIT 1;
$$;

-- Keep new Auth signups linked automatically, including future Gmail and phone accounts.
CREATE OR REPLACE FUNCTION public.sync_auth_user_to_legacy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_email text;
  v_name text;
  v_username text;
  v_verified boolean;
BEGIN
  v_email := lower(coalesce(
    nullif(trim(NEW.email), ''),
    CASE
      WHEN nullif(trim(NEW.phone), '') IS NOT NULL
        THEN 'phone.' || regexp_replace(NEW.phone, '[^0-9]', '', 'g') || '@login.bilalconnect.invalid'
      ELSE 'user.' || replace(NEW.id::text, '-', '') || '@login.bilalconnect.invalid'
    END
  ));
  v_name := coalesce(
    nullif(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(NEW.raw_user_meta_data->>'name'), ''),
    split_part(v_email, '@', 1),
    'Bilal Connect User'
  );
  v_username := 'bc_' || substr(replace(NEW.id::text, '-', ''), 1, 16);
  v_verified := NEW.email_confirmed_at IS NOT NULL OR NEW.phone_confirmed_at IS NOT NULL;

  UPDATE public.users
  SET email = v_email,
      full_name = v_name,
      is_verified = v_verified,
      is_admin = (v_email = 'bilalchaudhery7@gmail.com')
  WHERE auth_user_id = NEW.id;

  IF NOT FOUND THEN
    UPDATE public.users
    SET auth_user_id = NEW.id,
        full_name = v_name,
        is_verified = v_verified,
        is_admin = (v_email = 'bilalchaudhery7@gmail.com')
    WHERE auth_user_id IS NULL
      AND lower(trim(email)) = v_email;
  END IF;

  IF NOT FOUND THEN
    INSERT INTO public.users (
      auth_user_id, full_name, username, email, password_hash,
      is_verified, is_private, is_admin, created_at
    )
    VALUES (
      NEW.id, v_name, v_username, v_email,
      'SUPABASE_AUTH_ONLY$' || gen_random_uuid()::text,
      v_verified, false,
      (v_email = 'bilalchaudhery7@gmail.com'),
      coalesce(NEW.created_at, now())::timestamp
    )
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bilal_connect_sync_legacy_user ON auth.users;
CREATE TRIGGER bilal_connect_sync_legacy_user
AFTER INSERT OR UPDATE OF email, phone, email_confirmed_at, phone_confirmed_at
ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.sync_auth_user_to_legacy();

-- Do not let browser clients read public.users or its password_hash column.
DROP POLICY IF EXISTS bc_users_safe_read ON public.users;
REVOKE ALL ON TABLE public.users FROM anon, authenticated;

-- Explicit function permissions for the profile RLS policies and frontend RPCs.
REVOKE ALL ON FUNCTION public.find_profile_by_email(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sync_auth_user_to_legacy() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.are_mutual_contacts(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_legacy_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_profile_by_legacy_user_id(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.find_profile_by_email(text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
