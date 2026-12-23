create or replace function public.can_view_post(
  p_owner_auth_id uuid,
  p_owner_legacy_id bigint,
  p_privacy text,
  p_is_active boolean
)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $function$
declare
  v_owner_profile_id uuid := p_owner_auth_id;
  v_privacy text := lower(coalesce(nullif(btrim(p_privacy), ''), 'public'));
begin
  if auth.uid() is null or not coalesce(p_is_active, true) then
    return false;
  end if;

  if public.is_admin() then
    return true;
  end if;

  if v_owner_profile_id is null and p_owner_legacy_id is not null then
    select u.auth_user_id into v_owner_profile_id
    from public.users u where u.id = p_owner_legacy_id limit 1;
  end if;

  if v_owner_profile_id = auth.uid()
     or (v_owner_profile_id is null and p_owner_legacy_id = public.get_my_legacy_user_id()) then
    return true;
  end if;

  if v_privacy in ('public', 'everyone') then return true; end if;
  if v_privacy = 'contacts' then
    return v_owner_profile_id is not null and public.are_mutual_contacts(v_owner_profile_id);
  end if;
  return false;
end;
$function$;

create or replace function public.create_social_post(
  p_caption text default '',
  p_media_url text default null,
  p_media_type text default 'text',
  p_privacy text default 'public',
  p_media jsonb default '[]'::jsonb
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
set row_security = off
as $function$
declare
  v_user_id bigint;
  v_post_id bigint;
  v_item jsonb;
  v_media jsonb := coalesce(p_media, '[]'::jsonb);
  v_privacy text := lower(coalesce(nullif(btrim(p_privacy), ''), 'public'));
begin
  if auth.uid() is null then raise exception 'Pehle login karein.'; end if;
  if v_privacy = 'everyone' then v_privacy := 'public'; end if;
  if v_privacy not in ('public', 'contacts', 'private') then
    raise exception 'Invalid post privacy setting.';
  end if;
  if jsonb_typeof(v_media) is distinct from 'array' then
    raise exception 'Invalid media data.';
  end if;

  select u.id into v_user_id from public.users u where u.auth_user_id = auth.uid() limit 1;

  if coalesce(btrim(p_caption), '') = ''
     and coalesce(btrim(p_media_url), '') = ''
     and not exists (
       select 1 from jsonb_array_elements(v_media) m(value)
       where nullif(btrim(m.value->>'url'), '') is not null
     )
  then raise exception 'Post text ya media zaroori hai.'; end if;

  insert into public.posts(user_id, auth_user_id, caption, content, media_url, media_type, privacy)
  values(v_user_id, auth.uid(), coalesce(p_caption, ''), coalesce(p_caption, ''),
    nullif(btrim(p_media_url), ''), coalesce(nullif(btrim(p_media_type), ''), 'text'), v_privacy)
  returning id into v_post_id;

  for v_item in select value from jsonb_array_elements(v_media) loop
    if nullif(btrim(v_item->>'url'), '') is not null then
      insert into public.post_media(post_id, media_url, media_type)
      values(v_post_id, btrim(v_item->>'url'), coalesce(nullif(btrim(v_item->>'type'), ''), 'image'));
    end if;
  end loop;
  return v_post_id;
end;
$function$;

-- Retain the single authoritative Super Admin guard.
drop trigger if exists bilal_prevent_profile_role_self_change on public.profiles;
drop trigger if exists profiles_guard_role_changes on public.profiles;
drop function if exists public.prevent_profile_role_self_change();
drop function if exists public.guard_profile_role_changes();
