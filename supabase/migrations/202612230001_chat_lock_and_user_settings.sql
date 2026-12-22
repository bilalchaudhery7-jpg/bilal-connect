-- Bilal Connect: per-user chat lock metadata and settings
-- Safe additive migration: preserves all existing rows and values.
alter table public.chat_preferences
  add column if not exists is_locked boolean not null default false;

create table if not exists public.chat_lock_credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_salt text not null,
  pin_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.chat_lock_credentials enable row level security;
drop policy if exists bc_chat_lock_credentials_own on public.chat_lock_credentials;
create policy bc_chat_lock_credentials_own
  on public.chat_lock_credentials
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create table if not exists public.user_app_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  notifications_enabled boolean not null default true,
  call_notifications_enabled boolean not null default true,
  background_activity_enabled boolean not null default true,
  appearance text not null default 'system' check (appearance in ('system','light','dark')),
  updated_at timestamptz not null default now()
);
alter table public.user_app_settings enable row level security;
drop policy if exists bc_user_app_settings_own on public.user_app_settings;
create policy bc_user_app_settings_own
  on public.user_app_settings
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
