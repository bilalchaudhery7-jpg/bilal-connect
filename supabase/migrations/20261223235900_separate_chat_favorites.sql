-- Store chat favorites separately from chat pinning.
alter table public.bc_conversation_members
  add column if not exists favorite_at timestamptz;

create index if not exists bc_conversation_members_user_favorite_idx
  on public.bc_conversation_members (user_id, favorite_at)
  where favorite_at is not null;
