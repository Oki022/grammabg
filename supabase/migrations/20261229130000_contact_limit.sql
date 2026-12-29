-- The contact form: at most 5 messages a day from one address and 40 for the whole site.
-- The mails share the daily limit of the mail service with the password mails.
-- Runs after 20261229120000_limits_per_address.sql.
CREATE OR REPLACE FUNCTION public.allow_message(p_ip text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ADDRESS_DAILY constant integer := 5;
  SITE_DAILY    constant integer := 40;
  v_day     date := (now() AT TIME ZONE 'Europe/Sofia')::date;
  v_address text := 'm:' || COALESCE(public.visitor_address(p_ip), 'unknown');
  v_address_count integer;
  v_site_count    integer;
BEGIN
  INSERT INTO public.usage_days (subject, day)
    VALUES ('a:messages', v_day), (v_address, v_day) ON CONFLICT DO NOTHING;
  -- Everybody waits for the row of the site first, so two requests cannot block each other.
  SELECT checks INTO v_site_count    FROM public.usage_days WHERE subject = 'a:messages' AND day = v_day FOR UPDATE;
  SELECT checks INTO v_address_count FROM public.usage_days WHERE subject = v_address    AND day = v_day FOR UPDATE;
  -- A refused message is not counted, so one sender cannot close the form for everybody.
  IF v_address_count >= ADDRESS_DAILY OR v_site_count >= SITE_DAILY THEN RETURN false; END IF;
  UPDATE public.usage_days SET checks = checks + 1 WHERE day = v_day AND subject IN ('a:messages', v_address);
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.allow_message(text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.allow_message(text) TO service_role;
