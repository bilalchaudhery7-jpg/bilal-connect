-- Bilal Connect production permission repair
-- Applied to Supabase project prsephsbnjfyruyotvxx on 2026-12-23.
-- RLS stays enabled. This migration adds the table privileges required by
-- PostgREST and replaces the broad profile-read policy with privacy-aware access.

grant select, insert, update, delete on table public.bc_profiles to authenticated;

drop policy if exists bc_profiles_read_auth on public.bc_profiles;
drop policy if exists bc_profiles_read_visible on public.bc_profiles;
create policy bc_profiles_read_visible
on public.bc_profiles
for select
to authenticated
using (
  user_id = (select auth.uid())
  or public.bc_is_admin()
  or exists (
    select 1
    from public.bc_contacts c
    where c.user_id = (select auth.uid())
      and c.contact_id = bc_profiles.user_id
  )
  or exists (
    select 1
    from public.bc_user_settings s
    where s.user_id = bc_profiles.user_id
      and (
        s.profile_photo_visibility = 'everyone'
        or s.about_visibility = 'everyone'
      )
  )
);

grant execute on function public.bc_is_admin() to authenticated;
grant execute on function public.bc_get_profile(uuid) to authenticated;

-- Feature table grants; existing RLS policies remain the row-level gate.
grant select, insert, update, delete on public.bc_call_participants to authenticated;
grant select, insert, update on public.bc_call_sessions to authenticated;
grant select, insert, update on public.bc_call_signals to authenticated;

grant select, insert, delete on public.bc_starred_messages to authenticated;
grant select, insert, update, delete on public.bc_status_audience to authenticated;
grant select, insert on public.bc_status_envelopes to authenticated;

notify pgrst, 'reload schema';
