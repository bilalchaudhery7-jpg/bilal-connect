-- Scale Bilal Connect chat queries without deleting user data.
create index if not exists bc_admins_granted_by_idx on public.bc_admins(granted_by);
create index if not exists bc_attachments_message_id_idx on public.bc_attachments(message_id);
create index if not exists bc_attachments_uploader_id_idx on public.bc_attachments(uploader_id);
create index if not exists bc_blocks_blocked_id_idx on public.bc_blocks(blocked_id);
create index if not exists bc_call_participants_user_id_idx on public.bc_call_participants(user_id);
create index if not exists bc_call_sessions_initiated_by_idx on public.bc_call_sessions(initiated_by);
create index if not exists bc_call_signals_sender_id_idx on public.bc_call_signals(sender_id);
create index if not exists bc_conversations_created_by_idx on public.bc_conversations(created_by);
create index if not exists bc_message_reactions_user_id_idx on public.bc_message_reactions(user_id);
create index if not exists bc_message_receipts_user_id_idx on public.bc_message_receipts(user_id);
create index if not exists bc_messages_sender_device_id_idx on public.bc_messages(sender_device_id);
create index if not exists bc_reports_message_id_idx on public.bc_reports(message_id);
create index if not exists bc_reports_reporter_id_idx on public.bc_reports(reporter_id);
create index if not exists bc_reports_reviewed_by_idx on public.bc_reports(reviewed_by);
create index if not exists bc_reports_target_user_id_idx on public.bc_reports(target_user_id);

-- Avoid evaluating auth.uid() for every row while preserving existing policy logic.
drop policy if exists bc_community_members_leave on public.bc_community_members;
create policy bc_community_members_leave on public.bc_community_members
for delete to authenticated
using ((user_id = (select auth.uid())) or bc_is_community_admin(community_id));

drop policy if exists bc_conversations_owner_update on public.bc_conversations;
create policy bc_conversations_owner_update on public.bc_conversations
for update to authenticated
using ((created_by = (select auth.uid())) or ((kind = 'group'::text) and (group_privacy = 'all_members'::text) and bc_is_member(id)))
with check ((created_by = (select auth.uid())) or ((kind = 'group'::text) and (group_privacy = 'all_members'::text) and bc_is_member(id)));
