-- Bilal Connect: secure Community Feed post publishing
-- Run this SQL once in Supabase SQL Editor after the profile/users permission repair.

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
begin
  if auth.uid() is null then
    raise exception 'Pehle login karein.';
  end if;

  select u.id
    into v_user_id
  from public.users u
  join auth.users au
    on au.id = auth.uid()
   and lower(trim(au.email)) = lower(trim(u.email))
  order by u.id
  limit 1;

  if v_user_id is null then
    raise exception 'Aapka account public.users ke saath link nahi hai. Admin se account link karwayein.';
  end if;

  if coalesce(trim(p_caption), '') = '' and coalesce(trim(p_media_url), '') = '' then
    raise exception 'Post ke liye text ya photo/video select karein.';
  end if;

  if lower(coalesce(p_privacy, 'public')) not in ('public','contacts','private') then
    raise exception 'Invalid post privacy setting.';
  end if;

  insert into public.posts(user_id, caption, media_url, media_type, privacy)
  values (
    v_user_id,
    coalesce(p_caption, ''),
    nullif(trim(p_media_url), ''),
    coalesce(nullif(trim(p_media_type), ''), 'text'),
    lower(coalesce(p_privacy, 'public'))
  )
  returning id into v_post_id;

  if jsonb_typeof(coalesce(p_media, '[]'::jsonb)) = 'array' then
    for v_item in
      select value from jsonb_array_elements(coalesce(p_media, '[]'::jsonb))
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
  end if;

  return v_post_id;
end;
$$;

alter function public.create_social_post(text,text,text,text,jsonb) owner to postgres;
revoke all on function public.create_social_post(text,text,text,text,jsonb) from public, anon;
grant execute on function public.create_social_post(text,text,text,text,jsonb) to authenticated;
