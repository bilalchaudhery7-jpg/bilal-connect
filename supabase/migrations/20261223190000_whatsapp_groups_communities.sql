alter table public.bc_conversations
 add column if not exists group_privacy text not null default 'admins',
 add column if not exists group_avatar_path text,
 add column if not exists group_description text not null default '';
alter table public.bc_conversations drop constraint if exists bc_conversations_group_privacy_check;
alter table public.bc_conversations add constraint bc_conversations_group_privacy_check check(group_privacy in ('admins','all_members'));

create table if not exists public.bc_communities(
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 2 and 60),
 description text not null default '',
 avatar_path text,
 created_by uuid not null references auth.users(id) on delete cascade,
 invite_code text not null unique default encode(gen_random_bytes(16),'hex'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.bc_community_members(
 community_id uuid not null references public.bc_communities(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 member_role text not null default 'member' check(member_role in ('owner','admin','member')),
 joined_at timestamptz not null default now(),
 primary key(community_id,user_id)
);
create index if not exists bc_community_members_user_idx on public.bc_community_members(user_id,joined_at desc);
create index if not exists bc_communities_creator_idx on public.bc_communities(created_by,created_at desc);
alter table public.bc_communities enable row level security;
alter table public.bc_community_members enable row level security;

create or replace function public.bc_is_community_member(p_community_id uuid)
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select exists(select 1 from public.bc_community_members where community_id=p_community_id and user_id=auth.uid())
$$;
create or replace function public.bc_is_community_admin(p_community_id uuid)
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select exists(select 1 from public.bc_community_members where community_id=p_community_id and user_id=auth.uid() and member_role in ('owner','admin'))
$$;
drop policy if exists bc_communities_read_member on public.bc_communities;
create policy bc_communities_read_member on public.bc_communities for select to authenticated using(public.bc_is_community_member(id));
drop policy if exists bc_community_members_read_member on public.bc_community_members;
create policy bc_community_members_read_member on public.bc_community_members for select to authenticated using(public.bc_is_community_member(community_id));
drop policy if exists bc_community_members_leave on public.bc_community_members;
create policy bc_community_members_leave on public.bc_community_members for delete to authenticated using(user_id=auth.uid() or public.bc_is_community_admin(community_id));

create or replace function public.bc_create_group_v2(p_title text,p_description text,p_privacy text,p_member_ids uuid[])
returns uuid language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_id uuid;v_member uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 if length(trim(coalesce(p_title,''))) not between 2 and 60 then raise exception 'Group name must be 2–60 characters';end if;
 if coalesce(p_privacy,'admins') not in ('admins','all_members') then raise exception 'Invalid group privacy';end if;
 if coalesce(array_length(p_member_ids,1),0)<1 then raise exception 'Select at least one saved contact';end if;
 if array_length(p_member_ids,1)>255 then raise exception 'Group size limit exceeded';end if;
 if exists(select 1 from unnest(p_member_ids) x where x is null or x=auth.uid()) then raise exception 'Invalid group member';end if;
 if exists(select 1 from unnest(p_member_ids) x where not exists(select 1 from public.bc_contacts c where c.user_id=auth.uid() and c.contact_id=x)) then raise exception 'You can only add saved contacts';end if;
 insert into public.bc_conversations(kind,title,description,created_by,group_privacy) values('group',trim(p_title),coalesce(p_description,''),auth.uid(),p_privacy) returning id into v_id;
 insert into public.bc_conversation_members(conversation_id,user_id,member_role) values(v_id,auth.uid(),'owner');
 foreach v_member in array(select array_agg(distinct x) from unnest(p_member_ids) x) loop
  insert into public.bc_conversation_members(conversation_id,user_id) values(v_id,v_member) on conflict do nothing;
 end loop;
 return v_id;
end $$;

create or replace function public.bc_create_community(p_name text,p_description text,p_member_ids uuid[])
returns table(community_id uuid,invite_code text)
language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_id uuid;v_code text;v_member uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 if length(trim(coalesce(p_name,''))) not between 2 and 60 then raise exception 'Community name must be 2–60 characters';end if;
 if coalesce(array_length(p_member_ids,1),0)>255 then raise exception 'Community size limit exceeded';end if;
 if exists(select 1 from unnest(coalesce(p_member_ids,'{}'::uuid[])) x where x is null or x=auth.uid()) then raise exception 'Invalid community member';end if;
 if exists(select 1 from unnest(coalesce(p_member_ids,'{}'::uuid[])) x where not exists(select 1 from public.bc_contacts c where c.user_id=auth.uid() and c.contact_id=x)) then raise exception 'You can only add saved contacts';end if;
 insert into public.bc_communities(name,description,created_by) values(trim(p_name),coalesce(p_description,''),auth.uid()) returning id,bc_communities.invite_code into v_id,v_code;
 insert into public.bc_community_members(community_id,user_id,member_role) values(v_id,auth.uid(),'owner');
 foreach v_member in array(select array_agg(distinct x) from unnest(coalesce(p_member_ids,'{}'::uuid[])) x) loop
  insert into public.bc_community_members(community_id,user_id) values(v_id,v_member) on conflict do nothing;
 end loop;
 return query select v_id,v_code;
end $$;
create or replace function public.bc_join_community(p_invite_code text)
returns uuid language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 select id into v_id from public.bc_communities where invite_code=trim(p_invite_code);
 if v_id is null then raise exception 'This community invite link is invalid or expired';end if;
 insert into public.bc_community_members(community_id,user_id,member_role) values(v_id,auth.uid(),'member') on conflict do nothing;
 return v_id;
end $$;
create or replace function public.bc_add_community_members(p_community_id uuid,p_member_ids uuid[])
returns integer language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_member uuid;v_count integer:=0;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 if not exists(select 1 from public.bc_community_members where community_id=p_community_id and user_id=auth.uid() and member_role in ('owner','admin')) then raise exception 'Only community admins can add members';end if;
 if exists(select 1 from unnest(coalesce(p_member_ids,'{}'::uuid[])) x where not exists(select 1 from public.bc_contacts c where c.user_id=auth.uid() and c.contact_id=x)) then raise exception 'You can only add saved contacts';end if;
 foreach v_member in array(select array_agg(distinct x) from unnest(coalesce(p_member_ids,'{}'::uuid[])) x) loop
  insert into public.bc_community_members(community_id,user_id) values(p_community_id,v_member) on conflict do nothing;
  if found then v_count:=v_count+1;end if;
 end loop;
 return v_count;
end $$;
create or replace function public.bc_set_community_avatar(p_community_id uuid,p_avatar_path text)
returns void language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 if not exists(select 1 from public.bc_community_members where community_id=p_community_id and user_id=auth.uid() and member_role in ('owner','admin')) then raise exception 'Only community admins can change the community photo';end if;
 update public.bc_communities set avatar_path=p_avatar_path,updated_at=now() where id=p_community_id;
end $$;
grant execute on function public.bc_is_community_member(uuid) to authenticated;
grant execute on function public.bc_is_community_admin(uuid) to authenticated;
grant execute on function public.bc_create_group_v2(text,text,text,uuid[]) to authenticated;
grant execute on function public.bc_create_community(text,text,uuid[]) to authenticated;
grant execute on function public.bc_join_community(text) to authenticated;
grant execute on function public.bc_add_community_members(uuid,uuid[]) to authenticated;
grant execute on function public.bc_set_community_avatar(uuid,text) to authenticated;
drop policy if exists bc_conversations_owner_update on public.bc_conversations;
create policy bc_conversations_owner_update on public.bc_conversations for update to authenticated
using(created_by=auth.uid() or (kind='group' and group_privacy='all_members' and public.bc_is_member(id)))
with check(created_by=auth.uid() or (kind='group' and group_privacy='all_members' and public.bc_is_member(id)));
drop policy if exists bc_group_community_media_read_members on storage.objects;
create policy bc_group_community_media_read_members on storage.objects for select to authenticated
using(bucket_id='bc-profile-media' and (
 exists(select 1 from public.bc_conversations c join public.bc_conversation_members m on m.conversation_id=c.id where c.group_avatar_path=name and m.user_id=auth.uid())
 or exists(select 1 from public.bc_communities c join public.bc_community_members m on m.community_id=c.id where c.avatar_path=name and m.user_id=auth.uid())
));