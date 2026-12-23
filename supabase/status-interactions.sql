-- Bilal Connect status interactions: likes + comments.
-- The same schema is applied to the connected Supabase project by migration add_status_likes_and_comments.
create table if not exists public.status_likes (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.bc_statuses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(status_id,user_id)
);
create table if not exists public.status_comments (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.bc_statuses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  comment text not null check (char_length(trim(comment)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists status_likes_status_id_idx on public.status_likes(status_id);
create index if not exists status_comments_status_created_idx on public.status_comments(status_id,created_at);
alter table public.status_likes enable row level security;
alter table public.status_comments enable row level security;
drop policy if exists status_likes_read_visible on public.status_likes;
create policy status_likes_read_visible on public.status_likes for select to authenticated using (
  exists(select 1 from public.bc_statuses s where s.id=status_likes.status_id and s.expires_at>now()
    and (s.user_id=(select auth.uid()) or s.audience='all'
      or exists(select 1 from public.bc_status_audience a where a.status_id=s.id and a.viewer_id=(select auth.uid()))
      or (s.audience='contacts' and exists(select 1 from public.bc_contacts c where c.user_id=s.user_id and c.contact_id=(select auth.uid()))))
));
drop policy if exists status_likes_insert_self_visible on public.status_likes;
create policy status_likes_insert_self_visible on public.status_likes for insert to authenticated with check (
  user_id=(select auth.uid()) and exists(select 1 from public.bc_statuses s where s.id=status_likes.status_id and s.expires_at>now()
    and (s.user_id=(select auth.uid()) or s.audience='all'
      or exists(select 1 from public.bc_status_audience a where a.status_id=s.id and a.viewer_id=(select auth.uid()))
      or (s.audience='contacts' and exists(select 1 from public.bc_contacts c where c.user_id=s.user_id and c.contact_id=(select auth.uid()))))
));
drop policy if exists status_likes_delete_self on public.status_likes;
create policy status_likes_delete_self on public.status_likes for delete to authenticated using (user_id=(select auth.uid()));
drop policy if exists status_comments_read_visible on public.status_comments;
create policy status_comments_read_visible on public.status_comments for select to authenticated using (
  exists(select 1 from public.bc_statuses s where s.id=status_comments.status_id and s.expires_at>now()
    and (s.user_id=(select auth.uid()) or s.audience='all'
      or exists(select 1 from public.bc_status_audience a where a.status_id=s.id and a.viewer_id=(select auth.uid()))
      or (s.audience='contacts' and exists(select 1 from public.bc_contacts c where c.user_id=s.user_id and c.contact_id=(select auth.uid()))))
));
drop policy if exists status_comments_insert_self_visible on public.status_comments;
create policy status_comments_insert_self_visible on public.status_comments for insert to authenticated with check (
  user_id=(select auth.uid()) and exists(select 1 from public.bc_statuses s where s.id=status_comments.status_id and s.expires_at>now()
    and (s.user_id=(select auth.uid()) or s.audience='all'
      or exists(select 1 from public.bc_status_audience a where a.status_id=s.id and a.viewer_id=(select auth.uid()))
      or (s.audience='contacts' and exists(select 1 from public.bc_contacts c where c.user_id=s.user_id and c.contact_id=(select auth.uid()))))
));
drop policy if exists status_comments_delete_self on public.status_comments;
create policy status_comments_delete_self on public.status_comments for delete to authenticated using (user_id=(select auth.uid()));
grant select,insert,delete on public.status_likes to authenticated;
grant select,insert,delete on public.status_comments to authenticated;
