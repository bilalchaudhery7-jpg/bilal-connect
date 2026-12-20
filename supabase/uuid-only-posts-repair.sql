-- Bilal Connect: UUID-first posts for every authenticated profile.
-- New members do not need a row in the private legacy public.users table.
-- Existing legacy rows remain supported.

create or replace function public.can_view_post(
  p_owner_auth_id uuid,
  p_owner_legacy_id bigint,
  p_privacy text,
  p_is_active boolean
)
returns boolean
language plpgsql stable security definer
set search_path = pg_catalog, public, auth, pg_temp
as $function$
declare v_owner_auth_id uuid;
begin
  if auth.uid() is null then return false; end if;
  if public.is_admin() then return true; end if;
  if p_owner_auth_id = auth.uid()
     or (p_owner_auth_id is null and p_owner_legacy_id is not null
         and p_owner_legacy_id = public.get_my_legacy_user_id()) then
    return true;
  end if;
  if coalesce(p_is_active, true) = false then return false; end if;
  if lower(coalesce(p_privacy, 'public')) = 'public' then return true; end if;
  if lower(coalesce(p_privacy, 'public')) <> 'contacts' then return false; end if;

  v_owner_auth_id := p_owner_auth_id;
  if v_owner_auth_id is null and p_owner_legacy_id is not null then
    select u.auth_user_id into v_owner_auth_id
    from public.users u where u.id = p_owner_legacy_id limit 1;
  end if;
  return v_owner_auth_id is not null and public.are_mutual_contacts(v_owner_auth_id);
end;
$function$;

create or replace function public.get_social_feed(p_limit integer default 60)
returns table(post jsonb, author jsonb)
language sql stable security definer
set search_path = pg_catalog, public, auth, pg_temp
as $function$
  select to_jsonb(p),
    jsonb_build_object(
      'id', pr.id,
      'full_name', coalesce(nullif(pr.full_name, ''), nullif(pr.display_name, ''), u.full_name, 'Member'),
      'display_name', coalesce(nullif(pr.display_name, ''), nullif(pr.full_name, ''), u.full_name, 'Member'),
      'username', coalesce(pr.username, u.username),
      'profile_picture', coalesce(pr.avatar_url, u.profile_picture),
      'avatar_url', coalesce(pr.avatar_url, u.profile_picture)
    )
  from public.posts p
  left join public.users u on u.id = p.user_id
  left join public.profiles pr on pr.id = coalesce(p.auth_user_id, u.auth_user_id)
  where public.can_view_post(
    coalesce(p.auth_user_id, u.auth_user_id),
    p.user_id,
    coalesce(p.privacy, 'public')::text,
    coalesce(p.is_active, true)
  )
  order by p.created_at desc
  limit greatest(1, least(coalesce(p_limit, 60), 100));
$function$;

drop policy if exists posts_select_privacy on public.posts;
create policy posts_select_privacy on public.posts
for select to authenticated
using (
  public.can_view_post(
    coalesce(posts.auth_user_id, (select u.auth_user_id from public.users u where u.id=posts.user_id)),
    posts.user_id,
    coalesce(posts.privacy, 'public')::text,
    coalesce(posts.is_active, true)
  )
);

drop policy if exists posts_update_owner_admin on public.posts;
create policy posts_update_owner_admin on public.posts
for update to authenticated
using (posts.auth_user_id=auth.uid() or posts.user_id=public.get_my_legacy_user_id() or public.is_admin())
with check (posts.auth_user_id=auth.uid() or posts.user_id=public.get_my_legacy_user_id() or public.is_admin());

drop policy if exists posts_delete_owner_admin on public.posts;
create policy posts_delete_owner_admin on public.posts
for delete to authenticated
using (posts.auth_user_id=auth.uid() or posts.user_id=public.get_my_legacy_user_id() or public.is_admin());

drop policy if exists bc_post_comments_read on public.post_comments;
create policy bc_post_comments_read on public.post_comments
for select to authenticated
using (
  exists (
    select 1 from public.posts p left join public.users u on u.id=p.user_id
    where p.id=post_comments.post_id
      and public.can_view_post(coalesce(p.auth_user_id,u.auth_user_id),p.user_id,
        coalesce(p.privacy,'public')::text,coalesce(p.is_active,true))
  )
);

drop policy if exists bc_post_media_read on public.post_media;
create policy bc_post_media_read on public.post_media
for select to authenticated
using (
  exists (
    select 1 from public.posts p left join public.users u on u.id=p.user_id
    where p.id=post_media.post_id
      and public.can_view_post(coalesce(p.auth_user_id,u.auth_user_id),p.user_id,
        coalesce(p.privacy,'public')::text,coalesce(p.is_active,true))
  )
);

drop policy if exists bc_post_reactions_read on public.post_reactions;
create policy bc_post_reactions_read on public.post_reactions
for select to authenticated
using (
  exists (
    select 1 from public.posts p left join public.users u on u.id=p.user_id
    where p.id=post_reactions.post_id
      and public.can_view_post(coalesce(p.auth_user_id,u.auth_user_id),p.user_id,
        coalesce(p.privacy,'public')::text,coalesce(p.is_active,true))
  )
);

revoke all on function public.can_view_post(uuid,bigint,text,boolean) from public, anon;
grant execute on function public.can_view_post(uuid,bigint,text,boolean) to authenticated;
revoke all on function public.get_social_feed(integer) from public, anon;
grant execute on function public.get_social_feed(integer) to authenticated;
