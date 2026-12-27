-- The history is free now: every account may keep, read and delete its own corrections.
DO $$
BEGIN
  IF to_regclass('public.history') IS NULL THEN RETURN; END IF;
  ALTER TABLE public.history ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Users read own history"   ON public.history;
  DROP POLICY IF EXISTS "Users add own history"    ON public.history;
  DROP POLICY IF EXISTS "Users delete own history" ON public.history;
  CREATE POLICY "Users read own history"   ON public.history FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
  CREATE POLICY "Users add own history"    ON public.history FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);
  CREATE POLICY "Users delete own history" ON public.history FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);
END;
$$;
