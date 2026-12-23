-- Finish FK indexing and consolidate overlapping permissive policies.
-- No user rows are inserted, updated, or deleted.
DO $$
DECLARE i record; fk record; idx_name text; table_name text; col_list text;
BEGIN
  FOR i IN SELECT n.nspname AS schema_name,c.relname AS index_name
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='i' AND c.relname LIKE 'idx_fk__%'
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS %I.%I',i.schema_name,i.index_name);
  END LOOP;
  FOR fk IN
    SELECT c.conrelid,c.conkey,c.conrelid::regclass AS table_ref,
      array_agg(a.attname ORDER BY k.ord) AS cols
    FROM pg_constraint c
    JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum,ord) ON true
    JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum
    WHERE c.contype='f' AND c.connamespace='public'::regnamespace
    GROUP BY c.conrelid,c.conkey
    HAVING NOT EXISTS (
      SELECT 1 FROM pg_index x WHERE x.indrelid=c.conrelid AND x.indisvalid
        AND x.indnkeyatts>=cardinality(c.conkey)
        AND ARRAY(SELECT x.indkey[z.ord-1]::smallint FROM generate_series(1,cardinality(c.conkey)) AS z(ord) ORDER BY z.ord)=c.conkey
    )
  LOOP
    SELECT relname INTO table_name FROM pg_class WHERE oid=fk.conrelid;
    SELECT string_agg(format('%I',col),', ') INTO col_list FROM unnest(fk.cols) AS col;
    idx_name:=left('idx_fk_'||table_name||'_'||array_to_string(fk.cols,'_'),54)||'_'||substr(md5(table_name||'|'||array_to_string(fk.cols,'|')),1,8);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %s (%s)',idx_name,fk.table_ref,col_list);
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_chat_messages_sender_created_at ON public.chat_messages(sender_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_receiver_created_at ON public.chat_messages(receiver_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_group_created_at ON public.chat_messages(group_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_message_receipts_user_message ON public.message_receipts(user_id,message_id);
CREATE INDEX IF NOT EXISTS idx_auth_notifications_user_created ON public.auth_notifications(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_post_comments_post_created ON public.post_comments(post_id,created_at);
CREATE INDEX IF NOT EXISTS idx_post_media_post_created ON public.post_media(post_id,created_at);
CREATE INDEX IF NOT EXISTS idx_statuses_user_created ON public.statuses(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_auth_user_created ON public.posts(auth_user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profile_access_owner_viewer ON public.profile_access_grants(owner_id,viewer_id);
CREATE INDEX IF NOT EXISTS idx_group_auth_members_user_group ON public.group_auth_members(user_id,group_id);
CREATE INDEX IF NOT EXISTS idx_status_views_viewer_status ON public.status_views(viewer_id,status_id);
CREATE INDEX IF NOT EXISTS idx_post_reactions_user_post ON public.post_reactions(user_id,post_id);
CREATE INDEX IF NOT EXISTS idx_profile_follows_following_follower ON public.profile_follows(following_id,follower_id);
CREATE INDEX IF NOT EXISTS idx_contacts_contact_profile_user ON public.contacts(contact_profile_id,user_id);
CREATE INDEX IF NOT EXISTS idx_blocked_users_blocked_user ON public.blocked_users(blocked_user_id,user_id);

DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('announcements','bc_announcements_admin','bc_announcements'),
    ('categories','bc_categories_admin','bc_categories'),
    ('feature_settings','bc_feature_settings_admin','bc_feature_settings'),
    ('portfolio','bc_portfolio_admin','bc_portfolio'),
    ('products','bc_products_admin','bc_products'),
    ('reviews','bc_reviews_admin','bc_reviews'),
    ('services','bc_services_admin','bc_services')
  ) AS x(table_name,old_policy,prefix)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',item.old_policy,item.table_name);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (is_admin())',item.prefix||'_admin_insert',item.table_name);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin())',item.prefix||'_admin_update',item.table_name);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (is_admin())',item.prefix||'_admin_delete',item.table_name);
  END LOOP;
END $$;

ALTER POLICY "Public can read maintenance flag" ON public.feature_settings
  USING (((feature_name)::text='maintenance_mode'::text) OR is_admin());

ALTER POLICY bc_reactions_read ON public.message_reactions USING (
  (user_id=(SELECT auth.uid())) OR EXISTS (
    SELECT 1 FROM public.chat_messages m WHERE m.id=message_reactions.message_id
      AND (m.sender_id=(SELECT auth.uid()) OR m.receiver_id=(SELECT auth.uid())
        OR (m.group_id IS NOT NULL AND public.is_group_member(m.group_id,(SELECT auth.uid()))))
  )
);
DROP POLICY IF EXISTS bc_reactions_own ON public.message_reactions;
CREATE POLICY bc_reactions_insert_own ON public.message_reactions FOR INSERT TO authenticated WITH CHECK(user_id=(SELECT auth.uid()));
CREATE POLICY bc_reactions_update_own ON public.message_reactions FOR UPDATE TO authenticated USING(user_id=(SELECT auth.uid())) WITH CHECK(user_id=(SELECT auth.uid()));
CREATE POLICY bc_reactions_delete_own ON public.message_reactions FOR DELETE TO authenticated USING(user_id=(SELECT auth.uid()));

DROP POLICY IF EXISTS bc_chat_messages_update_own ON public.chat_messages;
DROP POLICY IF EXISTS status_audience_owner_insert ON public.status_audience;
DROP POLICY IF EXISTS status_comments_insert_self_visible ON public.status_comments;
DROP POLICY IF EXISTS "Users can delete their own status comments" ON public.status_comments;
DROP POLICY IF EXISTS bc_status_comments_delete_owner_admin ON public.status_comments;
DROP POLICY IF EXISTS "Users can remove their own status likes" ON public.status_likes;
DROP POLICY IF EXISTS status_managers_select_owner_or_self ON public.status_managers;
DROP POLICY IF EXISTS status_views_insert_self_visible ON public.status_views;
DROP POLICY IF EXISTS status_views_select_owner_admin ON public.status_views;
DROP POLICY IF EXISTS "Admins can view all reports" ON public.user_reports;
