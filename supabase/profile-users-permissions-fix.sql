-- Bilal Connect: UUID profiles + BIGINT users permission and privacy repair.
-- Run in Supabase SQL Editor after deploying the matching index.html.
-- Does not expose public.users.password_hash to browser clients.

create extension if not exists pgcrypto;

-- Admin check is SECURITY DEFINER so profile RLS does not recurse.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select
    exists(select 1 from auth.users au where au.id=auth.uid()
           and lower(coalesce(au.email,''))='bilalchaudhery7@gmail.com'
           and au.email_confirmed_at is not null)
    or exists (
      select 1 from public.profiles p
      where p.id=auth.uid()
        and lower(coalesce(p.role,'')) in ('admin','super_admin')
    );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select
    exists(select 1 from auth.users au where au.id=auth.uid()
           and lower(coalesce(au.email,''))='bilalchaudhery7@gmail.com'
           and au.email_confirmed_at is not null)
    or exists (
      select 1 from public.profiles p
      where p.id=auth.uid()
        and lower(coalesce(p.role,''))='super_admin'
    );
$$;

-- Designated admin is promoted using the authenticated auth.users identity.
update public.profiles p
set role='super_admin'
from auth.users au
where p.id=au.id
  and lower(coalesce(au.email,''))='bilalchaudhery7@gmail.com'
  and au.email_confirmed_at is not null
  and lower(coalesce(p.role,''))<>'super_admin';

-- Mutual saved-contact check. contacts.contact_profile_id and contacts.user_id are UUIDs.
create or replace function public.are_mutual_contacts(p_other_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select p_other_profile_id is not null
    and exists (
      select 1
      from public.contacts mine
      join public.contacts theirs
        on theirs.user_id=mine.contact_profile_id
       and theirs.contact_profile_id=mine.user_id
      where mine.user_id=auth.uid()
        and mine.contact_profile_id=p_other_profile_id
    );
$$;

create or replace function public.can_view_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select p_profile_id=auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.profiles p
      where p.id=p_profile_id and coalesce(p.is_private,false)=false
    )
    or public.are_mutual_contacts(p_profile_id);
$$;

-- Resolve the signed-in auth user to the legacy BIGINT public.users row by verified email.
-- The browser never selects from public.users directly.
create or replace function public.get_my_legacy_user_id()
returns bigint
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select u.id
  from auth.users au
  join public.users u on lower(trim(u.email))=lower(trim(au.email))
  where au.id=auth.uid()
  order by u.id
  limit 1;
$$;

create or replace function public.can_view_legacy_post(p_owner_id bigint,p_privacy text)
returns boolean
language plpgsql
stable
security definer
set search_path=public,auth,pg_temp
as $$
declare owner_profile_id uuid;
begin
  if public.is_admin() then return true; end if;
  if p_owner_id=public.get_my_legacy_user_id() then return true; end if;
  if lower(coalesce(p_privacy,'public'))='public' then return true; end if;
  if lower(coalesce(p_privacy,'public'))<>'contacts' then return false; end if;

  select au.id into owner_profile_id
  from public.users u
  join auth.users au on lower(trim(au.email))=lower(trim(u.email))
  where u.id=p_owner_id
  limit 1;

  return owner_profile_id is not null and public.are_mutual_contacts(owner_profile_id);
end;
$$;

-- Feed RPC joins BIGINT users safely and returns no email/password fields.
create or replace function public.get_social_feed(p_limit integer default 60)
returns table(post jsonb,author jsonb)
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select
    to_jsonb(p),
    jsonb_build_object(
      'id',u.id,
      'full_name',u.full_name,
      'username',u.username,
      'profile_picture',u.profile_picture,
      'is_verified',u.is_verified
    )
  from public.posts p
  join public.users u on u.id=p.user_id
  where public.can_view_legacy_post(p.user_id,coalesce(to_jsonb(p)->>'privacy','public'))
    and coalesce((to_jsonb(p)->>'is_active')::boolean,true)=true
  order by p.created_at desc
  limit greatest(1,least(coalesce(p_limit,60),100));
$$;

-- Profile detail RPC. Email is returned only to admins or the profile owner.
create or replace function public.get_profile_details(p_profile_id uuid)
returns table(
  id uuid,display_name text,username text,bio text,avatar_url text,
  is_private boolean,role text,created_at timestamptz,email text
)
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select p.id,p.display_name,p.username,p.bio,p.avatar_url,
         coalesce(p.is_private,false),p.role,p.created_at,
         case when public.is_admin() or p.id=auth.uid() then au.email else null end
  from public.profiles p
  left join auth.users au on au.id=p.id
  where p.id=p_profile_id and public.can_view_profile(p.id);
$$;

-- Resolve BIGINT post-author IDs back to UUID profiles for profile-card clicks.
create or replace function public.get_profile_by_legacy_user_id(p_user_id bigint)
returns table(
  id uuid,display_name text,username text,bio text,avatar_url text,
  is_private boolean,role text,created_at timestamptz
)
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select p.id,p.display_name,p.username,p.bio,p.avatar_url,
         coalesce(p.is_private,false),p.role,p.created_at
  from public.users u
  join auth.users au on lower(trim(au.email))=lower(trim(u.email))
  join public.profiles p on p.id=au.id
  where u.id=p_user_id and public.can_view_profile(p.id);
$$;

-- Exact-email discovery reveals no email address to ordinary users.
create or replace function public.find_member_by_email(p_email text)
returns table(
  id uuid,display_name text,username text,bio text,avatar_url text,is_private boolean
)
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select p.id,
    case when public.can_view_profile(p.id) then p.display_name else 'Private member' end,
    case when public.can_view_profile(p.id) then p.username else null end,
    case when public.can_view_profile(p.id) then p.bio else null end,
    case when public.can_view_profile(p.id) then p.avatar_url else null end,
    coalesce(p.is_private,false)
  from auth.users au
  join public.profiles p on p.id=au.id
  where lower(trim(au.email))=lower(trim(p_email))
  limit 1;
$$;

create or replace function public.can_open_direct_chat(p_other_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select p_other_profile_id=auth.uid() or public.are_mutual_contacts(p_other_profile_id);
$$;

-- Admin-only directory joins Auth, UUID profiles and legacy BIGINT users.
create or replace function public.admin_user_directory()
returns table(
  profile_id uuid,legacy_user_id bigint,display_name text,username text,
  bio text,avatar_url text,is_private boolean,role text,email text,created_at timestamptz
)
language sql
stable
security definer
set search_path=public,auth,pg_temp
as $$
  select p.id,u.id,
    coalesce(nullif(p.display_name,''),nullif(u.full_name,''),au.raw_user_meta_data->>'full_name','User'),
    coalesce(p.username,u.username),
    coalesce(p.bio,u.bio),
    coalesce(p.avatar_url,u.profile_picture),
    coalesce(p.is_private,u.is_private,false),
    coalesce(p.role,case when coalesce(u.is_admin,false) then 'admin' else 'customer' end),
    au.email,
    coalesce(p.created_at,au.created_at)
  from auth.users au
  left join public.profiles p on p.id=au.id
  left join public.users u on lower(trim(u.email))=lower(trim(au.email))
  where public.is_admin()
  order by coalesce(p.created_at,au.created_at) desc;
$$;

create or replace function public.admin_set_profile_role(p_profile_id uuid,p_role text)
returns boolean
language plpgsql
security definer
set search_path=public,auth,pg_temp
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Only Super Admin can change user roles';
  end if;
  if p_role not in ('customer','admin','super_admin') then
    raise exception 'Invalid role';
  end if;
  update public.profiles set role=p_role where id=p_profile_id;
  if not found then raise exception 'Profile not found'; end if;
  return true;
end;
$$;

-- Restrict profile visibility and prevent users from assigning themselves admin roles.
alter table public.profiles enable row level security;
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='profiles'
  loop execute format('drop policy if exists %I on public.profiles',pol.policyname); end loop;
end $$;

create policy profiles_visible_select
on public.profiles for select to authenticated
using (public.can_view_profile(id));

create policy profiles_owner_insert
on public.profiles for insert to authenticated
with check (id=auth.uid() and lower(coalesce(role,'customer'))='customer');

create policy profiles_owner_update
on public.profiles for update to authenticated
using (id=auth.uid() or public.is_admin())
with check (id=auth.uid() or public.is_admin());

create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path=public,auth,pg_temp
as $$
begin
  if tg_op='INSERT' then
    if not public.is_admin() then new.role:='customer'; end if;
  elsif new.role is distinct from old.role and not public.is_super_admin() then
    raise exception 'Only Super Admin can change profile roles';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_role_trigger on public.profiles;
create trigger protect_profile_role_trigger
before insert or update of role on public.profiles
for each row execute function public.protect_profile_role();

-- Do not expose public.users, especially password_hash, through PostgREST.
revoke all on table public.users from anon,authenticated;

-- Correct posts ownership: posts.user_id is BIGINT, not auth.uid() UUID.
alter table public.posts add column if not exists is_active boolean not null default true;
alter table public.posts add column if not exists privacy text not null default 'public';
alter table public.posts enable row level security;
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='posts'
  loop execute format('drop policy if exists %I on public.posts',pol.policyname); end loop;
end $$;

create policy posts_select_base
on public.posts for select to authenticated using (true);
create policy posts_select_privacy
on public.posts as restrictive for select to authenticated
using (
  public.can_view_legacy_post(user_id,coalesce(privacy,'public'))
  and (coalesce(is_active,true)=true or user_id=public.get_my_legacy_user_id() or public.is_admin())
);
create policy posts_insert_owner
on public.posts for insert to authenticated
with check (user_id=public.get_my_legacy_user_id());
create policy posts_update_owner_admin
on public.posts for update to authenticated
using (user_id=public.get_my_legacy_user_id() or public.is_admin())
with check (user_id=public.get_my_legacy_user_id() or public.is_admin());
create policy posts_delete_owner_admin
on public.posts for delete to authenticated
using (user_id=public.get_my_legacy_user_id() or public.is_admin());

-- Statuses and their UUID owner continue to use auth.uid()/profiles.id.
alter table public.statuses enable row level security;
alter table public.statuses add column if not exists is_active boolean not null default true;
alter table public.statuses add column if not exists privacy text not null default 'contacts';
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='statuses'
  loop execute format('drop policy if exists %I on public.statuses',pol.policyname); end loop;
end $$;

create policy statuses_select_base
on public.statuses for select to authenticated using (true);
create policy statuses_select_privacy
on public.statuses as restrictive for select to authenticated
using (
  (coalesce(is_active,true)=true or user_id=auth.uid() or public.is_admin())
  and (
    lower(coalesce(privacy,'contacts'))='public'
    or user_id=auth.uid()
    or public.is_admin()
    or (lower(coalesce(privacy,'contacts'))='contacts' and public.are_mutual_contacts(user_id))
  )
);
create policy statuses_insert_owner
on public.statuses for insert to authenticated
with check (user_id=auth.uid());
create policy statuses_update_owner_admin
on public.statuses for update to authenticated
using (user_id=auth.uid() or public.is_admin())
with check (user_id=auth.uid() or public.is_admin());
create policy statuses_delete_owner_admin
on public.statuses for delete to authenticated
using (user_id=auth.uid() or public.is_admin());

-- Prevent anonymous/public invocation of account lookup and admin RPCs.
revoke all on function public.is_admin() from public,anon;
revoke all on function public.is_super_admin() from public,anon;
revoke all on function public.are_mutual_contacts(uuid) from public,anon;
revoke all on function public.can_view_profile(uuid) from public,anon;
revoke all on function public.get_my_legacy_user_id() from public,anon;
revoke all on function public.can_view_legacy_post(bigint,text) from public,anon;
revoke all on function public.get_social_feed(integer) from public,anon;
revoke all on function public.get_profile_details(uuid) from public,anon;
revoke all on function public.get_profile_by_legacy_user_id(bigint) from public,anon;
revoke all on function public.find_member_by_email(text) from public,anon;
revoke all on function public.can_open_direct_chat(uuid) from public,anon;
revoke all on function public.admin_user_directory() from public,anon;
revoke all on function public.admin_set_profile_role(uuid,text) from public,anon;
revoke all on function public.protect_profile_role() from public,anon;

-- Minimum table grants; RLS remains the actual access control.
grant select,insert,update,delete on public.profiles to authenticated;
grant select,insert,update,delete on public.posts to authenticated;
grant select,insert,update,delete on public.statuses to authenticated;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.get_my_legacy_user_id() to authenticated;
grant execute on function public.get_social_feed(integer) to authenticated;
grant execute on function public.get_profile_details(uuid) to authenticated;
grant execute on function public.get_profile_by_legacy_user_id(bigint) to authenticated;
grant execute on function public.find_member_by_email(text) to authenticated;
grant execute on function public.can_open_direct_chat(uuid) to authenticated;
grant execute on function public.admin_user_directory() to authenticated;
grant execute on function public.admin_set_profile_role(uuid,text) to authenticated;

notify pgrst,'reload schema';
