-- Bilal Connect: admin access for reports and moderation of posts.
-- Run in Supabase SQL Editor. Assumes public.user_reports, public.posts and public.profiles exist.

alter table public.user_reports enable row level security;
alter table public.posts enable row level security;

-- A signed-in user may submit a report only as themselves.
drop policy if exists "Users can submit their own reports" on public.user_reports;
create policy "Users can submit their own reports"
on public.user_reports for insert to authenticated
with check (reporter_id = auth.uid());

-- Only admins/super admins can review reports.
drop policy if exists "Admins can view all reports" on public.user_reports;
create policy "Admins can view all reports"
on public.user_reports for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(coalesce(p.role,'')) in ('admin','super_admin')
  )
);

drop policy if exists "Admins can update reports" on public.user_reports;
create policy "Admins can update reports"
on public.user_reports for update to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(coalesce(p.role,'')) in ('admin','super_admin')
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(coalesce(p.role,'')) in ('admin','super_admin')
  )
);

-- Admins can edit any post; normal users remain limited by existing owner policies.
drop policy if exists "Admins can edit any post" on public.posts;
create policy "Admins can edit any post"
on public.posts for update to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(coalesce(p.role,'')) in ('admin','super_admin')
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(coalesce(p.role,'')) in ('admin','super_admin')
  )
);

grant select, insert, update on public.user_reports to authenticated;
grant update on public.posts to authenticated;

notify pgrst, 'reload schema';
