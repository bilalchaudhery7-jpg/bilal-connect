-- Make recipient key-envelope inserts observable by open chat clients.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='bc_message_envelopes'
  ) then
    alter publication supabase_realtime add table public.bc_message_envelopes;
  end if;
end $$;

-- Exact Gmail discovery respects the recipient's privacy opt-in.
create or replace function public.bc_find_user_by_email(p_email text)
returns table(user_id uuid, display_name text, username text, about text)
language plpgsql
stable
security definer
set search_path to 'public','auth','pg_temp'
as $function$
declare
  v_caller_email text;
  v_target_email text := lower(trim(coalesce(p_email,'')));
begin
  if auth.uid() is null then
    raise exception 'Sign in with a verified Gmail account to find contacts';
  end if;
  select lower(email) into v_caller_email
  from auth.users
  where id=auth.uid() and email_confirmed_at is not null;
  if v_caller_email is null or v_caller_email !~ '^[^@]+@gmail\.com$' then
    raise exception 'Only users with a verified Gmail account can find contacts';
  end if;
  if v_target_email !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@gmail\.com$' then
    raise exception 'Enter an exact Gmail address';
  end if;
  return query
  select p.user_id,p.display_name,p.username,p.about
  from auth.users u
  join public.bc_profiles p on p.user_id=u.id
  join public.bc_user_settings s on s.user_id=u.id
  where lower(u.email)=v_target_email
    and u.email_confirmed_at is not null
    and u.id<>auth.uid()
    and s.allow_email_discovery=true
  limit 1;
end;
$function$;
