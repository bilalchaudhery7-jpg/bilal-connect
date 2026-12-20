-- Bilal Connect: secure Community Feed publishing.
-- Uses the authenticated Supabase UUID to map to the private legacy users row.
-- Run in Supabase SQL Editor. Never expose public.users to anon/authenticated.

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
set search_path = public, auth, pg_temp
set row_security = off
as $$
declare
  v_user_id bigint;
  v_post_id bigint;
  v_item jsonb;
  v_media jsonb := coalesce(p_media, '[]'::jsonb);
begin
  if auth.uid() is null then
    raise exception 'Pehle login karein.';
  end if;

  select u.id
    into v_user_id
  from public.users u
  where u.auth_user_id = auth.uid()
  order by u.id
  limit 1;

  if v_user_id is null then
    raise exception 'Aapka Supabase account public.users ke saath link nahi hai. Admin se auth_user_id link karwayein.';
  end if;

  if coalesce(trim(p_caption), '') = ''
     and coalesce(trim(p_media_url), '') = ''
     and (jsonb_typeof(v_media) <> 'array' or jsonb_array_length(v_media) = 0) then
    raise exception 'Post ke liye text ya photo/video select karein.';
  end if;

  if lower(coalesce(p_privacy, 'public')) not in ('public', 'contacts', 'private') then
    raise exception 'Invalid post privacy setting.';
  end if;

  if jsonb_typeof(v_media) <> 'array' then
    raise exception 'Invalid media payload. Media must be a JSON array.';
  end if;

  insert into public.posts(
    user_id, auth_user_id, caption, content, media_url, media_type, privacy
  )
  values (
    v_user_id,
    auth.uid(),
    coalesce(p_caption, ''),
    coalesce(p_caption, ''),
    nullif(trim(p_media_url), ''),
    coalesce(nullif(trim(p_media_type), ''), 'text'),
    lower(coalesce(p_privacy, 'public'))
  )
  returning id into v_post_id;

  for v_item in
    select value from jsonb_array_elements(v_media)
  loop
    if nullif(trim(v_item->>'url'), '') is not null then
      insert into public.post_media(post_id, media_url, media_type)
      values (
        v_post_id,
        trim(v_item->>'url'),
        coalesce(nullif(trim(v_item->>'type'), ''), 'image')
      );
    end if;
  end loop;

  return v_post_id;
end;
$$;

alter function public.create_social_post(text, text, text, text, jsonb) owner to postgres;
revoke all on function public.create_social_post(text, text, text, text, jsonb) from public, anon;
grant execute on function public.create_social_post(text, text, text, text, jsonb) to authenticated;
