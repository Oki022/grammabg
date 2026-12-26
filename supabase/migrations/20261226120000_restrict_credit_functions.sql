-- Usage and credit functions are only ever called by edge functions with the
-- service key. Postgres grants EXECUTE to PUBLIC by default, which would let a
-- browser call them directly through PostgREST, so remove that access.
DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN (
         'add_extra_text_credits',
         'add_extra_word_credits',
         'add_extra_pdf_credits',
         'reset_monthly_usage',
         'check_and_increment_usage',
         'check_anonymous_usage'
       )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;
END;
$$;

-- Credits and counters change only through those functions. The browser reads
-- this table but never writes to it, so users must not be able to update their
-- own row either.
DROP POLICY IF EXISTS "Users can update own credits" ON public.user_credits;
