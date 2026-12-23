-- Bilal Connect: admin call-history management.
-- Deleting a call session cascades to its call signals and participant rows.
create or replace function public.bc_admin_list_calls(p_limit integer default 100)
returns table(id uuid,call_type text,status text,initiator_name text,created_at timestamptz)
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
  if not public.bc_is_admin() then
    raise exception 'admin access required' using errcode='42501';
  end if;
  return query
    select c.id,c.call_type,c.status,
      coalesce(p.display_name,p.username,'Unknown user')::text,
      c.created_at
    from public.bc_call_sessions c
    left join public.bc_profiles p on p.user_id=c.initiated_by
    order by c.created_at desc
    limit greatest(1,least(coalesce(p_limit,100),500));
end $$;

create or replace function public.bc_admin_delete_call(p_call_id uuid)
returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.bc_is_admin() then
    raise exception 'admin access required' using errcode='42501';
  end if;
  delete from public.bc_call_sessions where id=p_call_id;
  return found;
end $$;

create or replace function public.bc_admin_delete_all_calls()
returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare deleted_count integer;
begin
  if not public.bc_is_admin() then
    raise exception 'admin access required' using errcode='42501';
  end if;
  delete from public.bc_call_sessions;
  get diagnostics deleted_count = row_count;
  return deleted_count;
end $$;

revoke all on function public.bc_admin_list_calls(integer) from public;
revoke all on function public.bc_admin_delete_call(uuid) from public;
revoke all on function public.bc_admin_delete_all_calls() from public;
grant execute on function public.bc_admin_list_calls(integer) to authenticated;
grant execute on function public.bc_admin_delete_call(uuid) to authenticated;
grant execute on function public.bc_admin_delete_all_calls() to authenticated;
