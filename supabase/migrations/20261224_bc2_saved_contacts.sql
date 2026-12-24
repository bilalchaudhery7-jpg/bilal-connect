-- Additive saved contacts feature for Bilal Connect.
create table if not exists public.bc2_contacts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  contact_user_id uuid not null references public.bc2_profiles(user_id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  primary key(owner_id, contact_user_id),
  constraint bc2_contacts_not_self check(owner_id <> contact_user_id),
  constraint bc2_contacts_name_length check(display_name is null or length(display_name) between 1 and 40)
);
create index if not exists bc2_contacts_owner_created_idx on public.bc2_contacts(owner_id, created_at desc);
alter table public.bc2_contacts enable row level security;
drop policy if exists bc2_contacts_select_own on public.bc2_contacts;
create policy bc2_contacts_select_own on public.bc2_contacts for select to authenticated using (owner_id = auth.uid());
drop policy if exists bc2_contacts_insert_own on public.bc2_contacts;
create policy bc2_contacts_insert_own on public.bc2_contacts for insert to authenticated with check (owner_id = auth.uid() and exists (select 1 from public.bc2_profiles p where p.user_id = contact_user_id));
drop policy if exists bc2_contacts_update_own on public.bc2_contacts;
create policy bc2_contacts_update_own on public.bc2_contacts for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists bc2_contacts_delete_own on public.bc2_contacts;
create policy bc2_contacts_delete_own on public.bc2_contacts for delete to authenticated using (owner_id = auth.uid());
grant select,insert,update,delete on public.bc2_contacts to authenticated;