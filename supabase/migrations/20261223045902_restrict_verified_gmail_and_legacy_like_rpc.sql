CREATE OR REPLACE FUNCTION public.filter_verified_gmail_profiles(p_profile_ids uuid[])
RETURNS TABLE(profile_id uuid,email text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth','pg_temp'
AS $function$
  SELECT p.id,lower(a.email)
  FROM public.profiles p JOIN auth.users a ON a.id=p.id
  WHERE auth.uid() IS NOT NULL
    AND p.id=ANY(COALESCE(p_profile_ids,ARRAY[]::uuid[]))
    AND a.email_confirmed_at IS NOT NULL
    AND lower(trim(a.email)) ~ '^[a-z0-9._%+-]+@gmail[.]com$'
    AND (
      EXISTS (SELECT 1 FROM public.contacts c
        WHERE c.user_id=(SELECT auth.uid()) AND c.contact_profile_id=p.id)
      OR EXISTS (SELECT 1 FROM public.chat_messages m
        WHERE (m.sender_id=(SELECT auth.uid()) AND m.receiver_id=p.id)
           OR (m.receiver_id=(SELECT auth.uid()) AND m.sender_id=p.id))
    )
    AND NOT EXISTS (SELECT 1 FROM public.blocked_users b
      WHERE (b.user_id=(SELECT auth.uid()) AND b.blocked_user_id=p.id)
         OR (b.user_id=p.id AND b.blocked_user_id=(SELECT auth.uid())));
$function$;

CREATE OR REPLACE FUNCTION public.find_member_by_email(p_email text)
RETURNS TABLE(id uuid,display_name text,username text,bio text,avatar_url text,is_private boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','auth','pg_temp'
AS $function$
  SELECT p.id,
    CASE WHEN public.can_view_profile(p.id) THEN COALESCE(p.display_name,p.full_name,'Member') ELSE 'Private member' END,
    CASE WHEN public.can_view_profile(p.id) THEN p.username ELSE NULL END,
    CASE WHEN public.can_view_profile(p.id) THEN p.bio ELSE NULL END,
    CASE WHEN public.can_view_profile(p.id) THEN p.avatar_url ELSE NULL END,
    COALESCE(p.is_private,false)
  FROM auth.users a JOIN public.profiles p ON p.id=a.id
  WHERE auth.uid() IS NOT NULL
    AND lower(trim(a.email))=lower(trim(p_email))
    AND lower(trim(a.email)) ~ '^[a-z0-9._%+-]+@gmail[.]com$'
    AND a.email_confirmed_at IS NOT NULL
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_post_like_info(p_post_id bigint)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth','pg_temp'
AS $function$
DECLARE v_user_id bigint;v_count bigint;v_liked boolean:=false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required';END IF;
  IF NOT EXISTS(SELECT 1 FROM public.posts p WHERE p.id=p_post_id
    AND public.can_view_post(p.auth_user_id,p.user_id,COALESCE(p.privacy,'public')::text,COALESCE(p.is_active,true)))
  THEN RAISE EXCEPTION 'Post is not available';END IF;
  v_user_id:=public.get_my_legacy_user_id();
  SELECT COUNT(*) INTO v_count FROM public.post_likes WHERE post_id=p_post_id;
  IF v_user_id IS NOT NULL THEN
    SELECT EXISTS(SELECT 1 FROM public.post_likes WHERE post_id=p_post_id AND user_id=v_user_id) INTO v_liked;
  END IF;
  RETURN json_build_object('likes_count',v_count,'liked',v_liked);
END;
$function$;
