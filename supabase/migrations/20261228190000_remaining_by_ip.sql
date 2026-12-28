-- "checks" is what is really left: the smaller one of the two daily limits (browser or account, and IP address).
-- Before, visitors behind a busy address read "3 left" and were refused. The limits stay the same.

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
  v_ip_checks integer := 0;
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
  IF v_ip IS NOT NULL THEN
    SELECT checks INTO v_ip_checks FROM public.usage_days WHERE subject = v_ip AND day = v_day;
  END IF;

  IF p_is_pro THEN
    SELECT COALESCE(SUM(chars), 0) INTO v_month FROM public.usage_days
      WHERE subject = p_subject AND day >= date_trunc('month', v_day)::date;
    IF v_month + p_chars > PRO_MONTHLY THEN v_reason := 'monthly'; END IF;
  ELSIF v_checks >= FREE_DAILY THEN
    v_reason := 'daily';
  ELSIF v_ip_checks >= IP_DAILY THEN
    v_reason := 'daily';
  END IF;

  IF v_reason IS NULL THEN
    UPDATE public.usage_days SET checks = checks + 1, chars = chars + p_chars
      WHERE day = v_day AND subject IN (p_subject, v_ip);
    v_checks := v_checks + 1;
    v_ip_checks := v_ip_checks + 1;
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_reason IS NULL,
    'reason',  v_reason,
    'checks',  GREATEST(0, LEAST(FREE_DAILY - v_checks, IP_DAILY - v_ip_checks)),
    'resetAt', (v_day + 1)::timestamp AT TIME ZONE 'Europe/Sofia'
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.use_check(text, text, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.use_check(text, text, integer, boolean) TO service_role;
