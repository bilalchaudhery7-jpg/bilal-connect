DROP POLICY IF EXISTS bc_receipts_own ON public.message_receipts;

CREATE POLICY bc_receipts_read ON public.message_receipts
  FOR SELECT TO authenticated
  USING (
    user_id=(SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.chat_messages m
      WHERE m.id=message_receipts.message_id
        AND m.sender_id=(SELECT auth.uid())
    )
  );

CREATE POLICY bc_receipts_insert_own ON public.message_receipts
  FOR INSERT TO authenticated
  WITH CHECK (user_id=(SELECT auth.uid()));

CREATE POLICY bc_receipts_update_own ON public.message_receipts
  FOR UPDATE TO authenticated
  USING (user_id=(SELECT auth.uid()))
  WITH CHECK (user_id=(SELECT auth.uid()));

CREATE POLICY bc_receipts_delete_own ON public.message_receipts
  FOR DELETE TO authenticated
  USING (user_id=(SELECT auth.uid()));
