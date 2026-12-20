-- Bilal Connect status interactions: likes + comments
-- Supabase Dashboard > SQL Editor > New Query > Run
create extension if not exists pgcrypto;
create table if not exists public.status_likes (
  id uuid primary key default gen_random_uuid(),
  status_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint status_likes_status_user_unique unique (status_id,user_id)
);
create table if not exists public.status_comments (
  id uuid primary key default gen_random_uuid(),
  status_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  comment text not null check (char_length(trim(comment)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists status_likes_status_id_idx on public.status_likes(status_id);
create index if not exists status_comments_status_created_idx on public.status_comments(status_id,created_at);
alter table public.status_likes enable row level security;
alter table public.status_comments enable row level security;
drop policy if exists "Authenticated users can read status likes" on public.status_likes;
create policy "Authenticated users can read status likes" on public.status_likes for select to authenticated using (true);
drop policy if exists "Users can like statuses as themselves" on public.status_likes;
create policy "Users can like statuses as themselves" on public.status_likes for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "Users can remove their own status likes" on public.status_likes;
create policy "Users can remove their own status likes" on public.status_likes for delete to authenticated using (auth.uid()=user_id);
drop policy if exists "Authenticated users can read status comments" on public.status_comments;
create policy "Authenticated users can read status comments" on public.status_comments for select to authenticated using (true);
drop policy if exists "Users can add status comments as themselves" on public.status_comments;
create policy "Users can add status comments as themselves" on public.status_comments for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "Users can delete their own status comments" on public.status_comments;
create policy "Users can delete their own status comments" on public.status_comments for delete to authenticated using (auth.uid()=user_id);
grant select,insert,delete on public.status_likes to authenticated;
grant select,insert,delete on public.status_comments to authenticated;
