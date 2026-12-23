-- The primary key already covers (owner_id, viewer_id); remove the duplicate non-unique index.
DROP INDEX IF EXISTS public.idx_profile_access_owner_viewer;
