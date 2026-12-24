create table if not exists public.bc2_status_likes (
 id uuid primary key default gen_random_uuid(),
 status_id uuid not null references public.bc2_statuses(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique(status_id,user_id)
);
create table if not exists public.bc2_status_comments (
 id uuid primary key default gen_random_uuid(),
 status_id uuid not null references public.bc2_statuses(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 comment text not null check (char_length(trim(comment)) between 1 and 1000),
 created_at timestamptz not null default now()
);
create index if not exists bc2_status_likes_status_idx on public.bc2_status_likes(status_id);
create index if not exists bc2_status_comments_status_created_idx on public.bc2_status_comments(status_id,created_at);
alter table public.bc2_status_likes enable row level security;
alter table public.bc2_status_comments enable row level security;
drop policy if exists bc2_status_likes_read on public.bc2_status_likes;
create policy bc2_status_likes_read on public.bc2_status_likes for select to authenticated using (exists(select 1 from public.bc2_statuses s where s.id=status_id and s.expires_at>now()));
drop policy if exists bc2_status_likes_insert on public.bc2_status_likes;
create policy bc2_status_likes_insert on public.bc2_status_likes for insert to authenticated with check (user_id=auth.uid() and exists(select 1 from public.bc2_statuses s where s.id=status_id and s.expires_at>now()));
drop policy if exists bc2_status_likes_delete on public.bc2_status_likes;
create policy bc2_status_likes_delete on public.bc2_status_likes for delete to authenticated using (user_id=auth.uid());
drop policy if exists bc2_status_comments_read on public.bc2_status_comments;
create policy bc2_status_comments_read on public.bc2_status_comments for select to authenticated using (exists(select 1 from public.bc2_statuses s where s.id=status_id and s.expires_at>now()));
drop policy if exists bc2_status_comments_insert on public.bc2_status_comments;
create policy bc2_status_comments_insert on public.bc2_status_comments for insert to authenticated with check (user_id=auth.uid() and exists(select 1 from public.bc2_statuses s where s.id=status_id and s.expires_at>now()));
grant select,insert,delete on public.bc2_status_likes to authenticated;
grant select,insert on public.bc2_status_comments to authenticated;