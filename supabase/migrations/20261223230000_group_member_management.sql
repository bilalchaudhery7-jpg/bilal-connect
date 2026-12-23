create or replace function public.bc_add_group_members(p_conversation_id uuid,p_member_ids uuid[])
returns integer
language plpgsql
security definer
set search_path=public,auth,pg_temp
as $$
declare
 v_member uuid;
 v_added integer:=0;
 v_existing integer;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not exists (
   select 1 from public.bc_conversations c
   join public.bc_conversation_members m on m.conversation_id=c.id
   where c.id=p_conversation_id and c.kind='group'
     and m.user_id=auth.uid() and m.member_role in ('owner','admin')
 ) then raise exception 'Only group admins can add members'; end if;
 if coalesce(array_length(p_member_ids,1),0)=0 then raise exception 'Select at least one contact'; end if;
 if array_length(p_member_ids,1)>255 then raise exception 'Group size limit exceeded'; end if;
 if exists (
   select 1 from unnest(p_member_ids) x
   where x is null or x=auth.uid()
      or not exists(select 1 from public.bc_contacts c where c.user_id=auth.uid() and c.contact_id=x)
 ) then raise exception 'You can only add your saved contacts'; end if;
 select count(*) into v_existing from public.bc_conversation_members where conversation_id=p_conversation_id;
 if v_existing + (select count(distinct x) from unnest(p_member_ids) x where not exists(
   select 1 from public.bc_conversation_members m where m.conversation_id=p_conversation_id and m.user_id=x
 )) > 256 then raise exception 'Group size limit exceeded'; end if;
 foreach v_member in array(select array_agg(distinct x) from unnest(p_member_ids) x) loop
   insert into public.bc_conversation_members(conversation_id,user_id,member_role)
   values(p_conversation_id,v_member,'member') on conflict do nothing;
   if found then v_added:=v_added+1; end if;
 end loop;
 return v_added;
end $$;
revoke all on function public.bc_add_group_members(uuid,uuid[]) from public;
grant execute on function public.bc_add_group_members(uuid,uuid[]) to authenticated;