-- Private encrypted attachment storage. Client encrypts each file before upload.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('bc-encrypted-media','bc-encrypted-media',false,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','audio/webm','audio/ogg','audio/mpeg','application/pdf','text/plain','application/octet-stream'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists bc_media_member_read on storage.objects;
create policy bc_media_member_read on storage.objects for select to authenticated using(bucket_id='bc-encrypted-media' and public.bc_is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists bc_media_member_upload on storage.objects;
create policy bc_media_member_upload on storage.objects for insert to authenticated with check(bucket_id='bc-encrypted-media' and (storage.foldername(name))[2]=(select auth.uid())::text and public.bc_is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists bc_media_owner_delete on storage.objects;
create policy bc_media_owner_delete on storage.objects for delete to authenticated using(bucket_id='bc-encrypted-media' and (storage.foldername(name))[2]=(select auth.uid())::text and public.bc_is_member(((storage.foldername(name))[1])::uuid));