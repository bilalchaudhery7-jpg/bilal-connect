-- Bilal Connect: admin call-history management.
-- Deleting a call session cascades to its call signals and participant rows.
create or replace function public.bc_admin_delete_call(p_call_id uuid)
returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not public.bc_is_admin() then
    raise exception 'admin access required' using errcode='42501';
  end if;
  delete from public.bc_call_sessions where id=p_call_id;
  return found;
end $$;

create or replace function public.bc_admin_delete_all_calls()
returns integer
language plpgsql security definer set search_path='' as $$
declare deleted_count integer;
begin
  if not public.bc_is_admin() then
    raise exception 'admin access required' using errcode='42501';
  end if;
  delete from public.bc_call_sessions;
  get diagnostics deleted_count = row_count;
  return deleted_count;
end $$;

revoke all on function public.bc_admin_delete_call(uuid) from public;
revoke all on function public.bc_admin_delete_all_calls() from public;
grant execute on function public.bc_admin_delete_call(uuid) to authenticated;
grant execute on function public.bc_admin_delete_all_calls() to authenticated;
