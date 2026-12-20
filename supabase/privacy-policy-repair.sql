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
