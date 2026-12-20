-- Bilal Connect: secure Community Feed publishing.
-- Authenticated UUID is mapped to the private legacy public.users row.
-- public.users remains inaccessible to anon/authenticated clients.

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
begin
  if auth.uid() is null then
    raise exception 'Pehle login karein.';
  end if;

  select u.id into v_user_id
  from public.users as u
  where u.auth_user_id = auth.uid()
  limit 1;

  if v_user_id is null then
    raise exception 'Account link nahi mila. Admin se contact karein.';
  end if;

  if jsonb_typeof(v_media) is distinct from 'array' then
    raise exception 'Invalid media data.';
  end if;

  if coalesce(btrim(p_caption), '') = ''
     and coalesce(btrim(p_media_url), '') = ''
     and not exists (
       select 1
       from jsonb_array_elements(v_media) as media_item(value)
       where nullif(btrim(media_item.value->>'url'), '') is not null
     ) then
    raise exception 'Post text ya media zaroori hai.';
  end if;

  if lower(coalesce(p_privacy, 'public')) not in ('public', 'contacts', 'private') then
    raise exception 'Invalid privacy setting.';
  end if;

  insert into public.posts (
    user_id, auth_user_id, caption, content, media_url, media_type, privacy
  )
  values (
    v_user_id,
    auth.uid(),
    coalesce(p_caption, ''),
    coalesce(p_caption, ''),
    nullif(btrim(p_media_url), ''),
    coalesce(nullif(btrim(p_media_type), ''), 'text'),
    lower(coalesce(p_privacy, 'public'))
  )
  returning id into v_post_id;

  for v_item in select value from jsonb_array_elements(v_media)
  loop
    if nullif(btrim(v_item->>'url'), '') is not null then
      insert into public.post_media (post_id, media_url, media_type)
      values (
        v_post_id,
        btrim(v_item->>'url'),
        coalesce(nullif(btrim(v_item->>'type'), ''), 'image')
      );
    end if;
  end loop;

  return v_post_id;
end;
$function$;

alter function public.create_social_post(text, text, text, text, jsonb) owner to postgres;
revoke all on function public.create_social_post(text, text, text, text, jsonb) from public, anon;
grant execute on function public.create_social_post(text, text, text, text, jsonb) to authenticated;
