-- Per-device key envelopes keep status content encrypted at rest and decryptable only by intended devices.
create table if not exists public.bc_status_envelopes(
 status_id uuid not null references public.bc_statuses(id) on delete cascade,
 recipient_device_id uuid not null references public.bc_devices(id) on delete cascade,
 envelope_ciphertext text not null,
 created_at timestamptz not null default now(),
 primary key(status_id,recipient_device_id)
);
alter table public.bc_status_envelopes enable row level security;
drop policy if exists bc_status_envelopes_owner_insert on public.bc_status_envelopes;
create policy bc_status_envelopes_owner_insert on public.bc_status_envelopes for insert to authenticated
with check(exists(select 1 from public.bc_statuses s where s.id=status_id and s.user_id=(select auth.uid())) and exists(select 1 from public.bc_devices d where d.id=recipient_device_id and d.revoked_at is null));
drop policy if exists bc_status_envelopes_recipient_read on public.bc_status_envelopes;
create policy bc_status_envelopes_recipient_read on public.bc_status_envelopes for select to authenticated
using(exists(select 1 from public.bc_devices d where d.id=recipient_device_id and d.user_id=(select auth.uid()) and d.revoked_at is null) or exists(select 1 from public.bc_statuses s where s.id=status_id and s.user_id=(select auth.uid())));
create index if not exists bc_status_envelopes_device_idx on public.bc_status_envelopes(recipient_device_id,status_id);
do $$ begin if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='bc_status_envelopes') then alter publication supabase_realtime add table public.bc_status_envelopes; end if; end $$;