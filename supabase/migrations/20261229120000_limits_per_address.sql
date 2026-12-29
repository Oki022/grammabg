-- 1. Free accounts count towards the limit of their internet address too. Before, only visitors did,
--    so ten accounts of one person had a hundred checks a day.
-- 2. A ceiling for all free checks of the whole site, so that a network of bots cannot empty the budget.
-- 3. At most 5 new accounts a day from one address. The hook has to be switched on in the dashboard:
--    Authentication, Hooks, "Before User Created", function public.limit_new_accounts.
-- 4. The history remembers whether a text came from a document, and its name.

-- One home has one address. In IPv6 it has a whole network (/64), so that network is counted.
CREATE OR REPLACE FUNCTION public.visitor_address(p_ip text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_text text := regexp_replace(COALESCE(btrim(p_ip), ''), '^::ffff:(?=\d+\.)', '', 'i');
  v_ip   inet;
BEGIN
  IF v_text IN ('', 'unknown') THEN RETURN NULL; END IF;
  v_ip := v_text::inet;
  RETURN CASE family(v_ip) WHEN 6 THEN host(network(set_masklen(v_ip, 64))) ELSE host(v_ip) END;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN left(v_text, 64);
END;
$$;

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
  SITE_DAILY   constant integer := 1000;
  PRO_MONTHLY  constant bigint  := 1000 * 1800;

  v_day     date := (now() AT TIME ZONE 'Europe/Sofia')::date;
  -- Pro is paid for, so it neither uses up nor feels the limits of an address or of the site.
  v_ip      text := CASE WHEN p_is_pro THEN NULL ELSE 'i:' || public.visitor_address(p_ip) END;
  v_site    text := CASE WHEN p_is_pro THEN NULL ELSE 'a:site' END;
  v_checks  integer;
  v_ip_checks integer := 0;
  v_site_checks integer := 0;
  v_month   bigint;
  v_reason  text;
BEGIN
  -- Visitors are counted for one day only, so their addresses are not kept.
  DELETE FROM public.usage_days WHERE day < v_day AND subject NOT LIKE 'u:%';

  INSERT INTO public.usage_days (subject, day)
    SELECT s, v_day FROM unnest(ARRAY[p_subject, v_ip, v_site]) AS s WHERE s IS NOT NULL
    ORDER BY s
    ON CONFLICT DO NOTHING;
  -- Requests wait for each other here, always in the same order.
  PERFORM 1 FROM public.usage_days
    WHERE day = v_day AND subject IN (p_subject, v_ip, v_site) ORDER BY subject FOR UPDATE;

  SELECT checks INTO v_checks FROM public.usage_days WHERE subject = p_subject AND day = v_day;
  IF v_ip IS NOT NULL THEN
    SELECT checks INTO v_ip_checks FROM public.usage_days WHERE subject = v_ip AND day = v_day;
  END IF;
  IF v_site IS NOT NULL THEN
    SELECT checks INTO v_site_checks FROM public.usage_days WHERE subject = v_site AND day = v_day;
  END IF;

  IF p_is_pro THEN
    SELECT COALESCE(SUM(chars), 0) INTO v_month FROM public.usage_days
      WHERE subject = p_subject AND day >= date_trunc('month', v_day)::date;
    IF v_month + p_chars > PRO_MONTHLY THEN v_reason := 'monthly'; END IF;
  ELSIF v_checks >= FREE_DAILY OR v_ip_checks >= IP_DAILY THEN
    v_reason := 'daily';
  ELSIF v_site_checks >= SITE_DAILY THEN
    v_reason := 'busy';
  END IF;

  IF v_reason IS NULL THEN
    UPDATE public.usage_days SET checks = checks + 1, chars = chars + p_chars
      WHERE day = v_day AND subject IN (p_subject, v_ip, v_site);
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

-- Gives a check back when the correction failed. For Pro the server sends no address.
CREATE OR REPLACE FUNCTION public.release_check(p_subject text, p_ip text, p_chars integer)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.usage_days
     SET checks = GREATEST(0, checks - 1), chars = GREATEST(0, chars - p_chars)
   WHERE day = (now() AT TIME ZONE 'Europe/Sofia')::date
     AND subject IN (p_subject, 'i:' || public.visitor_address(p_ip), CASE WHEN p_ip IS NULL THEN NULL ELSE 'a:site' END);
$$;

-- Supabase asks this before it creates an account.
CREATE OR REPLACE FUNCTION public.limit_new_accounts(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ACCOUNTS_DAILY constant integer := 5;
  v_day     date := (now() AT TIME ZONE 'Europe/Sofia')::date;
  v_address text := public.visitor_address(event #>> '{metadata,ip_address}');
  v_count   integer;
BEGIN
  IF v_address IS NULL THEN RETURN '{}'::jsonb; END IF;

  INSERT INTO public.usage_days AS u (subject, day, checks) VALUES ('s:' || v_address, v_day, 1)
    ON CONFLICT (subject, day) DO UPDATE SET checks = u.checks + 1
    RETURNING checks INTO v_count;

  IF v_count > ACCOUNTS_DAILY THEN
    RETURN jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'too_many_accounts'));
  END IF;
  RETURN '{}'::jsonb;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.visitor_address(text)                   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.use_check(text, text, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.release_check(text, text, integer)      FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.limit_new_accounts(jsonb)               FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.use_check(text, text, integer, boolean) TO service_role;
GRANT  EXECUTE ON FUNCTION public.release_check(text, text, integer)      TO service_role;
GRANT  USAGE   ON SCHEMA public                                           TO supabase_auth_admin;
GRANT  EXECUTE ON FUNCTION public.limit_new_accounts(jsonb)               TO supabase_auth_admin;

ALTER TABLE IF EXISTS public.history
  ADD COLUMN IF NOT EXISTS kind  text,
  ADD COLUMN IF NOT EXISTS title text;
