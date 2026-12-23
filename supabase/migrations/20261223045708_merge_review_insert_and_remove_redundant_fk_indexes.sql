ALTER POLICY bc_reviews_insert ON public.reviews
  WITH CHECK ((user_id=(SELECT auth.uid())) OR is_admin());
DROP POLICY IF EXISTS bc_reviews_admin_insert ON public.reviews;

DO $$
DECLARE x record;
BEGIN
  FOR x IN
    SELECT ni.nspname AS schema_name,ic.relname AS index_name
    FROM pg_index i
    JOIN pg_class ic ON ic.oid=i.indexrelid
    JOIN pg_namespace ni ON ni.oid=ic.relnamespace
    WHERE ni.nspname='public' AND ic.relname LIKE 'idx_fk_%'
      AND i.indnkeyatts=1
      AND EXISTS (
        SELECT 1 FROM pg_index j
        WHERE j.indrelid=i.indrelid AND j.indexrelid<>i.indexrelid
          AND j.indisvalid AND j.indpred IS NULL AND j.indexprs IS NULL
          AND j.indnkeyatts>1 AND j.indkey[0]=i.indkey[0]
      )
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS %I.%I',x.schema_name,x.index_name);
  END LOOP;
END $$;
