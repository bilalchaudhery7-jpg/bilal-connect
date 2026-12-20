-- Bilal Connect: allow owners and admins to edit status captions.
alter table public.statuses enable row level security;

drop policy if exists "Users and admins can edit statuses" on public.statuses;
create policy "Users and admins can edit statuses"
on public.statuses
for update
to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(coalesce(p.role,'')) in ('admin','super_admin')
  )
)
with check (
  user_id = auth.uid()
  or exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(coalesce(p.role,'')) in ('admin','super_admin')
  )
);

grant update on public.statuses to authenticated;
notify pgrst, 'reload schema';
