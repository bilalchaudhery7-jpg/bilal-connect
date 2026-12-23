-- Bilal Connect: status media is encrypted in the browser before Storage upload.
-- Therefore the uploaded object is application/octet-stream regardless of the
-- original photo/video MIME type stored inside the encrypted status payload.
-- Keep the bucket private and preserve its existing size/MIME restrictions.
update storage.buckets
set allowed_mime_types = case
  when allowed_mime_types is null then array['application/octet-stream']::text[]
  when 'application/octet-stream' = any(allowed_mime_types) then allowed_mime_types
  else array_append(allowed_mime_types, 'application/octet-stream')
end
where id = 'bc-status-media';

notify pgrst, 'reload schema';
