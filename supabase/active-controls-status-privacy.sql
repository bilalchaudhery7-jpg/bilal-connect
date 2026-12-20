-- Bilal Connect: active/deactivate controls + mandatory per-status privacy.
-- Run once in Supabase Dashboard > SQL Editor. Safe to re-run.

alter table public.posts add column if not exists is_active boolean not null default true;
alter table public.statuses add column if not exists is_active boolean not null default true;
alter table public.statuses add column if not exists privacy text not null default 'contacts';

alter table public.statuses drop constraint if exists statuses_privacy_check;
alter table public.statuses add constraint statuses_privacy_check
  check (privacy in ('public','contacts','private'));

-- Owners and admins may update the active flag on posts/statuses.
drop policy if exists "Owners and admins can moderate posts" on public.posts;
create policy "Owners and admins can moderate posts"
on public.posts for update to authenticated
using (
  user_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid()
            and lower(coalesce(p.role,'')) in ('admin','super_admin'))
)
with check (
  user_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid()
            and lower(coalesce(p.role,'')) in ('admin','super_admin'))
);

drop policy if exists "Owners and admins can moderate statuses" on public.statuses;
create policy "Owners and admins can moderate statuses"
on public.statuses for update to authenticated
using (
  user_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid()
            and lower(coalesce(p.role,'')) in ('admin','super_admin'))
)
with check (
  user_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid()
            and lower(coalesce(p.role,'')) in ('admin','super_admin'))
);

-- Restrictive SELECT policies ensure existing permissive SELECT policies cannot
-- expose inactive or private content to unrelated authenticated users.
drop policy if exists "Enforce post active state and privacy" on public.posts;
create policy "Enforce post active state and privacy"
on public.posts as restrictive for select to authenticated
using (
  (
    coalesce(is_active,true)=true
    or user_id=auth.uid()
    or exists(select 1 from public.profiles p where p.id=auth.uid()
              and lower(coalesce(p.role,'')) in ('admin','super_admin'))
  )
  and
  (
    lower(coalesce(privacy,'public'))='public'
    or user_id=auth.uid()
    or exists(select 1 from public.profiles p where p.id=auth.uid()
              and lower(coalesce(p.role,'')) in ('admin','super_admin'))
    or (
      lower(coalesce(privacy,''))='contacts'
      and exists(
        select 1 from public.contacts c
        where c.user_id=posts.user_id
          and lower(trim(coalesce(c.contact_phone,'')))=lower(trim(coalesce(auth.jwt()->>'email','')))
      )
    )
  )
);

drop policy if exists "Enforce status active state and privacy" on public.statuses;
create policy "Enforce status active state and privacy"
on public.statuses as restrictive for select to authenticated
using (
  (
    coalesce(is_active,true)=true
    or user_id=auth.uid()
    or exists(select 1 from public.profiles p where p.id=auth.uid()
              and lower(coalesce(p.role,'')) in ('admin','super_admin'))
  )
  and
  (
    lower(coalesce(privacy,'contacts'))='public'
    or user_id=auth.uid()
    or exists(select 1 from public.profiles p where p.id=auth.uid()
              and lower(coalesce(p.role,'')) in ('admin','super_admin'))
    or (
      lower(coalesce(privacy,''))='contacts'
      and exists(
        select 1 from public.contacts c
        where c.user_id=statuses.user_id
          and lower(trim(coalesce(c.contact_phone,'')))=lower(trim(coalesce(auth.jwt()->>'email','')))
      )
    )
  )
);

grant select on public.posts,public.statuses to authenticated;
grant update(is_active) on public.posts,public.statuses to authenticated;
notify pgrst,'reload schema';
