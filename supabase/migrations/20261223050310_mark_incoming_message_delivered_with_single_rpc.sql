CREATE OR REPLACE FUNCTION public.mark_message_delivered(p_message_id bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'pg_catalog','public','auth','pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.chat_messages m
    WHERE m.id=p_message_id
      AND m.receiver_id=(SELECT auth.uid())
      AND m.group_id IS NULL
      AND m.deleted_at IS NULL
  ) THEN
    RETURN false;
  END IF;
  INSERT INTO public.message_receipts(message_id,user_id,status,read_at)
  VALUES(p_message_id,(SELECT auth.uid()),'delivered',NULL)
  ON CONFLICT (message_id,user_id)
  DO UPDATE SET status='delivered',read_at=NULL
  WHERE public.message_receipts.status IS DISTINCT FROM 'read'
    AND public.message_receipts.status IS DISTINCT FROM 'delivered';
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.mark_message_delivered(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_message_delivered(bigint) TO authenticated;
