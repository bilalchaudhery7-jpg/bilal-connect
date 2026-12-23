-- Performance hardening for Bilal Connect.
-- Data is not modified. Existing access rules are retained; exact duplicate policies
-- are removed only when their role, command, USING and WITH CHECK expressions match.
DO $$
DECLARE p record; v_using text; v_check text; v_marker constant text := '__BC_AUTH_UID_SCALAR__';
BEGIN
  FOR p IN SELECT schemaname,tablename,policyname,qual,with_check
    FROM pg_policies WHERE schemaname='public'
      AND (coalesce(qual,'') LIKE '%auth.uid()%' OR coalesce(with_check,'') LIKE '%auth.uid()%')
  LOOP
    v_using:=p.qual;v_check:=p.with_check;
    IF v_using IS NOT NULL THEN
      v_using:=replace(v_using,'( SELECT auth.uid() AS uid)',v_marker);
      v_using:=replace(v_using,'(select auth.uid())',v_marker);
      v_using:=replace(v_using,'auth.uid()','(select auth.uid())');
      v_using:=replace(v_using,v_marker,'( SELECT auth.uid() AS uid)');
      IF v_using IS DISTINCT FROM p.qual THEN
        EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)',p.policyname,p.schemaname,p.tablename,v_using);
      END IF;
    END IF;
    IF v_check IS NOT NULL THEN
      v_check:=replace(v_check,'( SELECT auth.uid() AS uid)',v_marker);
      v_check:=replace(v_check,'(select auth.uid())',v_marker);
      v_check:=replace(v_check,'auth.uid()','(select auth.uid())');
      v_check:=replace(v_check,v_marker,'( SELECT auth.uid() AS uid)');
      IF v_check IS DISTINCT FROM p.with_check THEN
        EXECUTE format('ALTER POLICY %I ON %I.%I WITH CHECK (%s)',p.policyname,p.schemaname,p.tablename,v_check);
      END IF;
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE d record;
BEGIN
  FOR d IN
    SELECT schemaname,tablename,policyname FROM (
      SELECT schemaname,tablename,policyname,
        row_number() OVER (PARTITION BY schemaname,tablename,permissive,roles,cmd,qual,with_check ORDER BY policyname) AS rn
      FROM pg_policies WHERE schemaname='public'
    ) ranked WHERE rn>1
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I',d.policyname,d.schemaname,d.tablename);
  END LOOP;
END $$;

DO $$
DECLARE fk record; idx_name text; col_list text; table_name text;
BEGIN
  FOR fk IN
    SELECT c.conrelid,c.conrelid::regclass AS table_ref,c.conkey,
      array_agg(a.attname ORDER BY k.ord) AS cols,min(c.conname) AS constraint_name
    FROM pg_constraint c
    JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum,ord) ON true
    JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum
    WHERE c.contype='f' AND c.connamespace='public'::regnamespace
    GROUP BY c.conrelid,c.conname,c.conkey
    HAVING NOT EXISTS (
      SELECT 1 FROM pg_index i WHERE i.indrelid=c.conrelid AND i.indisvalid
        AND i.indnkeyatts>=cardinality(c.conkey)
        AND (SELECT array_agg(i.indkey[x.ord-1]::smallint ORDER BY x.ord)
          FROM generate_series(1,cardinality(c.conkey)) AS x(ord))=c.conkey
    )
  LOOP
    table_name:=split_part(fk.table_ref::text,'.',2);
    idx_name:=left('idx_fk_'||table_name||'_'||array_to_string(fk.cols,'_'),63);
    SELECT string_agg(format('%I',col),', ') INTO col_list FROM unnest(fk.cols) AS col;
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %s (%s)',idx_name,fk.table_ref,col_list);
  END LOOP;
END $$;
