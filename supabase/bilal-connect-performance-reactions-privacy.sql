-- Bilal Connect additive performance and chat-interaction migration.
-- Safe to re-run; no existing messages, users, or conversations are deleted.

create index if not exists bc_conversation_members_user_conversation_idx
  on public.bc_conversation_members(user_id, conversation_id);
create index if not exists bc_conversations_updated_at_idx
  on public.bc_conversations(updated_at desc);
create index if not exists bc_messages_conversation_sent_at_idx
  on public.bc_messages(conversation_id, sent_at desc);
create index if not exists bc_messages_sender_sent_at_idx
  on public.bc_messages(sender_id, sent_at desc);
create index if not exists bc_messages_reply_to_idx
  on public.bc_messages(reply_to) where reply_to is not null;
create index if not exists bc_devices_user_active_idx
  on public.bc_devices(user_id, last_seen_at desc) where revoked_at is null;
create index if not exists bc_message_envelopes_device_idx
  on public.bc_message_envelopes(recipient_device_id, message_id);
create index if not exists bc_statuses_user_created_idx
  on public.bc_statuses(user_id, created_at desc);
create index if not exists bc_statuses_expiry_idx
  on public.bc_statuses(expires_at);
create index if not exists bc_status_views_viewer_idx
  on public.bc_status_views(viewer_id, viewed_at desc);

alter table public.bc_conversation_members add column if not exists pinned_at timestamptz;

create table if not exists public.bc_message_reactions (
  message_id uuid not null references public.bc_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (char_length(reaction) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, reaction)
);
create index if not exists bc_message_reactions_message_idx
  on public.bc_message_reactions(message_id, created_at);
alter table public.bc_message_reactions enable row level security;

drop policy if exists "Conversation members can read message reactions" on public.bc_message_reactions;
create policy "Conversation members can read message reactions"
  on public.bc_message_reactions for select to authenticated
  using (exists (select 1 from public.bc_messages m where m.id = message_id and public.bc_is_member(m.conversation_id)));

drop policy if exists "Members can add own message reactions" on public.bc_message_reactions;
create policy "Members can add own message reactions"
  on public.bc_message_reactions for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.bc_messages m where m.id = message_id and public.bc_is_member(m.conversation_id)));

drop policy if exists "Users can remove own message reactions" on public.bc_message_reactions;
create policy "Users can remove own message reactions"
  on public.bc_message_reactions for delete to authenticated
  using (user_id = auth.uid());
grant select, insert, delete on public.bc_message_reactions to authenticated;

create table if not exists public.bc_user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  read_receipts_enabled boolean not null default true,
  last_seen_visibility text not null default 'contacts' check (last_seen_visibility in ('everyone','contacts','nobody')),
  profile_photo_visibility text not null default 'contacts' check (profile_photo_visibility in ('everyone','contacts','nobody')),
  about_visibility text not null default 'contacts' check (about_visibility in ('everyone','contacts','nobody')),
  updated_at timestamptz not null default now()
);
alter table public.bc_user_settings enable row level security;
drop policy if exists "Users can read own settings" on public.bc_user_settings;
create policy "Users can read own settings" on public.bc_user_settings for select to authenticated using (user_id = auth.uid());
drop policy if exists "Users can create own settings" on public.bc_user_settings;
create policy "Users can create own settings" on public.bc_user_settings for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Users can update own settings" on public.bc_user_settings;
create policy "Users can update own settings" on public.bc_user_settings for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.bc_user_settings to authenticated;

notify pgrst, 'reload schema';
