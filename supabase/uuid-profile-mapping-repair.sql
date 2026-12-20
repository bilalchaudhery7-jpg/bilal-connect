-- Bilal Connect: replace legacy email joins with the canonical auth UUID link.
-- public.users.auth_user_id is the only mapping used for legacy user/profile joins.

create or replace function public.can_view_legacy_post(p_owner_id bigint, p_privacy text)
returns boolean
language plpgsql stable security definer
set search_path = pg_catalog, public, auth, pg_temp
as $function$
declare owner_profile_id uuid;
begin
  if auth.uid() is null then return false; end if;
  if public.is_admin() then return true; end if;
  if p_owner_id = public.get_my_legacy_user_id() then return true; end if;
  if lower(coalesce(p_privacy, 'public')) = 'public' then return true; end if;
  if lower(coalesce(p_privacy, 'public')) <> 'contacts' then return false; end if;

  select u.auth_user_id into owner_profile_id
  from public.users u
  where u.id = p_owner_id and u.auth_user_id is not null
  limit 1;

  return owner_profile_id is not null
     and public.are_mutual_contacts(owner_profile_id);
end;
$function$;

create or replace function public.get_profile_by_legacy_user_id(p_user_id bigint)
returns table(id uuid, display_name text, username text, bio text, avatar_url text,
              is_private boolean, role text, created_at timestamptz)
language sql stable security definer
set search_path = pg_catalog, public, auth, pg_temp
as $function$
  select p.id, p.display_name, p.username, p.bio, p.avatar_url,
         coalesce(p.is_private, false), p.role, p.created_at
  from public.users u
  join public.profiles p on p.id = u.auth_user_id
  where u.id = p_user_id and public.can_view_profile(p.id);
$function$;

create or replace function public.admin_user_directory()
returns table(profile_id uuid, legacy_user_id bigint, display_name text, username text,
              bio text, avatar_url text, is_private boolean, role text, email text,
              created_at timestamptz)
language sql stable security definer
set search_path = pg_catalog, public, auth, pg_temp
as $function$
  select p.id, u.id,
    coalesce(nullif(p.display_name, ''), nullif(u.full_name, ''),
             au.raw_user_meta_data->>'full_name', 'User'),
    coalesce(p.username, u.username),
    coalesce(p.bio, u.bio),
    coalesce(p.avatar_url, u.profile_picture),
    coalesce(p.is_private, u.is_private, false),
    coalesce(p.role, case when coalesce(u.is_admin, false) then 'admin' else 'customer' end),
    au.email, coalesce(p.created_at, au.created_at)
  from auth.users au
  left join public.profiles p on p.id = au.id
  left join public.users u on u.auth_user_id = au.id
  where public.is_admin()
  order by coalesce(p.created_at, au.created_at) desc;
$function$;

revoke all on function public.can_view_legacy_post(bigint, text) from public, anon;
grant execute on function public.can_view_legacy_post(bigint, text) to authenticated;
revoke all on function public.get_profile_by_legacy_user_id(bigint) from public, anon;
grant execute on function public.get_profile_by_legacy_user_id(bigint) to authenticated;
revoke all on function public.admin_user_directory() from public, anon;
grant execute on function public.admin_user_directory() to authenticated;

-- Helper RPC arguments must not let one member inspect another member's group access.
create or replace function public.is_group_member(p_group_id bigint, p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public, auth, pg_temp
as $function$
  select p_user_id is not null
    and (p_user_id = auth.uid() or public.is_admin())
    and exists (
      select 1 from public.group_auth_members gm
      where gm.group_id = p_group_id and gm.user_id = p_user_id
    );
$function$;

create or replace function public.can_manage_group(p_group_id bigint, p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public, auth, pg_temp
as $function$
  select auth.uid() is not null
    and p_user_id = auth.uid()
    and (
      exists (
        select 1 from public.groups g
        where g.id = p_group_id and g.creator_id = auth.uid()
      )
      or public.is_admin()
    );
$function$;

revoke all on function public.is_group_member(bigint, uuid) from public, anon;
grant execute on function public.is_group_member(bigint, uuid) to authenticated;
revoke all on function public.can_manage_group(bigint, uuid) from public, anon;
grant execute on function public.can_manage_group(bigint, uuid) to authenticated;
