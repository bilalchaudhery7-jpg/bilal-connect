-- Bilal Connect: repair social privacy policy bypasses.
-- Safe to re-run. Keeps the strict policies and removes permissive bypass policies.

drop policy if exists posts_select_base on public.posts;
drop policy if exists "comments read" on public.post_comments;
drop policy if exists "messages insert sender" on public.chat_messages;
drop policy if exists "messages read participants" on public.chat_messages;
drop policy if exists posts_insert_owner on public.posts;

drop policy if exists bc_post_comments_read on public.post_comments;
create policy bc_post_comments_read
on public.post_comments
for select to authenticated
using (
  exists (
    select 1 from public.posts p
    where p.id = post_comments.post_id
      and public.can_view_legacy_post(p.user_id, coalesce(p.privacy, 'public')::text)
      and (
        coalesce(p.is_active, true) = true
        or p.user_id = public.get_my_legacy_user_id()
        or public.is_admin()
      )
  )
);

drop policy if exists bc_post_media_read on public.post_media;
create policy bc_post_media_read
on public.post_media
for select to authenticated
using (
  exists (
    select 1 from public.posts p
    where p.id = post_media.post_id
      and public.can_view_legacy_post(p.user_id, coalesce(p.privacy, 'public')::text)
      and (
        coalesce(p.is_active, true) = true
        or p.user_id = public.get_my_legacy_user_id()
        or public.is_admin()
      )
  )
);

drop policy if exists bc_post_reactions_read on public.post_reactions;
create policy bc_post_reactions_read
on public.post_reactions
for select to authenticated
using (
  exists (
    select 1 from public.posts p
    where p.id = post_reactions.post_id
      and public.can_view_legacy_post(p.user_id, coalesce(p.privacy, 'public')::text)
      and (
        coalesce(p.is_active, true) = true
        or p.user_id = public.get_my_legacy_user_id()
        or public.is_admin()
      )
  )
);

-- Remove exact duplicate permissive policies; canonical policies remain.
drop policy if exists "Read own admin record" on public.admin_users;
drop policy if exists bc_groups_read_member on public.groups;
drop policy if exists bc_groups_delete_creator on public.groups;
drop policy if exists bc_groups_insert_creator on public.groups;
drop policy if exists bc_groups_update_creator on public.groups;
drop policy if exists "comments delete owner admin" on public.post_comments;
drop policy if exists "comments insert self" on public.post_comments;
drop policy if exists "Bilal admin can manage feature settings" on public.feature_settings;
drop policy if exists bc_feature_settings_admin_write on public.feature_settings;
drop policy if exists bc_feature_settings_admin_read on public.feature_settings;
drop index if exists public.feature_settings_feature_name_uidx;

-- Do not expose SECURITY DEFINER RPCs to anonymous users.
revoke all on function public.can_manage_group(bigint, uuid) from public, anon;
grant execute on function public.can_manage_group(bigint, uuid) to authenticated;
revoke all on function public.find_profile_by_email(text) from public, anon;
grant execute on function public.find_profile_by_email(text) to authenticated;
revoke all on function public.get_post_like_info(bigint) from public, anon;
grant execute on function public.get_post_like_info(bigint) to authenticated;
revoke all on function public.is_bilal_admin() from public, anon;
grant execute on function public.is_bilal_admin() to authenticated;
revoke all on function public.is_group_member(bigint, uuid) from public, anon;
grant execute on function public.is_group_member(bigint, uuid) to authenticated;
revoke all on function public.toggle_post_like(bigint) from public, anon;
grant execute on function public.toggle_post_like(bigint) to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.prevent_profile_role_self_change() from public, anon, authenticated;

-- Status content also inherits its parent status privacy.
drop policy if exists statuses_select_base on public.statuses;

drop policy if exists "Authenticated users can read status comments" on public.status_comments;
create policy "Authenticated users can read status comments"
on public.status_comments
for select to authenticated
using (
  exists (
    select 1 from public.statuses s
    where s.id::text = status_comments.status_id
      and (coalesce(s.is_active, true) = true or s.user_id = auth.uid() or public.is_admin())
      and (
        lower(coalesce(s.privacy, 'contacts')) = 'public'
        or s.user_id = auth.uid()
        or public.is_admin()
        or (lower(coalesce(s.privacy, 'contacts')) = 'contacts' and public.are_mutual_contacts(s.user_id))
      )
  )
);

drop policy if exists "Authenticated users can read status likes" on public.status_likes;
create policy "Authenticated users can read status likes"
on public.status_likes
for select to authenticated
using (
  exists (
    select 1 from public.statuses s
    where s.id::text = status_likes.status_id
      and (coalesce(s.is_active, true) = true or s.user_id = auth.uid() or public.is_admin())
      and (
        lower(coalesce(s.privacy, 'contacts')) = 'public'
        or s.user_id = auth.uid()
        or public.is_admin()
        or (lower(coalesce(s.privacy, 'contacts')) = 'contacts' and public.are_mutual_contacts(s.user_id))
      )
  )
);

-- Legacy social tables: comments and likes follow the parent post visibility.
drop policy if exists "Read comments" on public.social_comments;
create policy "Read comments"
on public.social_comments
for select to authenticated
using (
  exists (
    select 1 from public.social_posts p
    where p.id = social_comments.post_id
      and (p.privacy = 'public' or p.user_id = auth.uid() or public.is_bilal_admin())
  )
);

drop policy if exists "Read likes" on public.social_likes;
create policy "Read likes"
on public.social_likes
for select to authenticated
using (
  exists (
    select 1 from public.social_posts p
    where p.id = social_likes.post_id
      and (p.privacy = 'public' or p.user_id = auth.uid() or public.is_bilal_admin())
  )
);
