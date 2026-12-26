-- One daily counter for everything: text, Word and PDF.
--
-- Free: 10 checks a day per account or per browser, and 40 a day for all visitors
-- behind one IP address. Pro: no daily limit, 1000 pages of 1800 characters a month.
-- A day starts at midnight in Bulgaria.

CREATE TABLE IF NOT EXISTS public.usage_days (
  -- 'u:<user id>', 'f:<browser fingerprint>' or 'i:<ip address>'
  subject text    NOT NULL,
  day     date    NOT NULL,
  checks  integer NOT NULL DEFAULT 0,
  chars   bigint  NOT NULL DEFAULT 0,
  PRIMARY KEY (subject, day)
);
CREATE INDEX IF NOT EXISTS usage_days_day_idx ON public.usage_days (day);

-- Only the functions below touch the table.
ALTER TABLE public.usage_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.usage_days FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.use_check(
  p_subject text,
  p_ip      text,
  p_chars   integer,
  p_is_pro  boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  FREE_DAILY   constant integer := 10;
  IP_DAILY     constant integer := 40;
  PRO_MONTHLY  constant bigint  := 1000 * 1800;

  v_day     date := (now() AT TIME ZONE 'Europe/Sofia')::date;
  v_ip      text := 'i:' || NULLIF(NULLIF(p_ip, ''), 'unknown');
  v_checks  integer;
  v_month   bigint;
  v_reason  text;
BEGIN
  -- Visitors are counted for one day only, so their addresses are not kept.
  DELETE FROM public.usage_days WHERE day < v_day AND subject NOT LIKE 'u:%';

  INSERT INTO public.usage_days (subject, day)
    SELECT s, v_day FROM unnest(ARRAY[p_subject, v_ip]) AS s WHERE s IS NOT NULL
    ORDER BY s
    ON CONFLICT DO NOTHING;
  -- Requests of the same visitor wait for each other here, always in the same order.
  PERFORM 1 FROM public.usage_days
    WHERE day = v_day AND subject IN (p_subject, v_ip) ORDER BY subject FOR UPDATE;

  SELECT checks INTO v_checks FROM public.usage_days WHERE subject = p_subject AND day = v_day;

  IF p_is_pro THEN
    SELECT COALESCE(SUM(chars), 0) INTO v_month FROM public.usage_days
      WHERE subject = p_subject AND day >= date_trunc('month', v_day)::date;
    IF v_month + p_chars > PRO_MONTHLY THEN v_reason := 'monthly'; END IF;
  ELSIF v_checks >= FREE_DAILY THEN
    v_reason := 'daily';
  ELSIF v_ip IS NOT NULL AND
        (SELECT checks FROM public.usage_days WHERE subject = v_ip AND day = v_day) >= IP_DAILY THEN
    v_reason := 'daily';
  END IF;

  IF v_reason IS NULL THEN
    UPDATE public.usage_days SET checks = checks + 1, chars = chars + p_chars
      WHERE day = v_day AND subject IN (p_subject, v_ip);
    v_checks := v_checks + 1;
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_reason IS NULL,
    'reason',  v_reason,
    'checks',  GREATEST(0, FREE_DAILY - v_checks),
    'resetAt', (v_day + 1)::timestamp AT TIME ZONE 'Europe/Sofia'
  );
END;
$$;

-- Gives a check back when the correction failed, so that nobody pays for our error.
CREATE OR REPLACE FUNCTION public.release_check(p_subject text, p_ip text, p_chars integer)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.usage_days
     SET checks = GREATEST(0, checks - 1), chars = GREATEST(0, chars - p_chars)
   WHERE day = (now() AT TIME ZONE 'Europe/Sofia')::date
     AND subject IN (p_subject, 'i:' || p_ip);
$$;

-- What the signed-in user has left. It can only ever answer about the caller.
CREATE OR REPLACE FUNCTION public.get_my_usage()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH today AS (SELECT (now() AT TIME ZONE 'Europe/Sofia')::date AS day)
  SELECT jsonb_build_object(
    'checks',  GREATEST(0, 10 - COALESCE(SUM(u.checks) FILTER (WHERE u.day = t.day), 0)),
    'pages',   CEIL(COALESCE(SUM(u.chars), 0) / 1800.0),
    'resetAt', (t.day + 1)::timestamp AT TIME ZONE 'Europe/Sofia'
  )
  FROM today t
  LEFT JOIN public.usage_days u
    ON u.subject = 'u:' || auth.uid()::text AND u.day >= date_trunc('month', t.day)::date
  GROUP BY t.day;
$$;

REVOKE EXECUTE ON FUNCTION public.use_check(text, text, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.release_check(text, text, integer)      FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_my_usage()                          FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.use_check(text, text, integer, boolean) TO service_role;
GRANT  EXECUTE ON FUNCTION public.release_check(text, text, integer)      TO service_role;
GRANT  EXECUTE ON FUNCTION public.get_my_usage()                          TO authenticated;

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
