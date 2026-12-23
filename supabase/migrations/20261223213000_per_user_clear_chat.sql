-- Per-user chat clearing: hide messages only for the requesting member.
-- This intentionally does not delete shared messages, envelopes, media, or group membership.
create table if not exists public.bc_chat_clears (
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.bc_conversations(id) on delete cascade,
  cleared_at timestamptz not null default now(),
  primary key (user_id, conversation_id)
);
create index if not exists bc_chat_clears_conversation_id_idx on public.bc_chat_clears(conversation_id);
alter table public.bc_chat_clears enable row level security;
drop policy if exists bc_chat_clears_select_own on public.bc_chat_clears;
create policy bc_chat_clears_select_own on public.bc_chat_clears
for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists bc_chat_clears_insert_own_member on public.bc_chat_clears;
create policy bc_chat_clears_insert_own_member on public.bc_chat_clears
for insert to authenticated with check (
  user_id = (select auth.uid()) and public.bc_is_member(conversation_id)
);
drop policy if exists bc_chat_clears_update_own_member on public.bc_chat_clears;
create policy bc_chat_clears_update_own_member on public.bc_chat_clears
for update to authenticated
using (user_id = (select auth.uid()) and public.bc_is_member(conversation_id))
with check (user_id = (select auth.uid()) and public.bc_is_member(conversation_id));
grant select, insert, update on public.bc_chat_clears to authenticated;
