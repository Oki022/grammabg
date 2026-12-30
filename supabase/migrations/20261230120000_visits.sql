-- Visits of the site, without names: when, how long, from where, and what was done.
-- No account, no internet address and no text of a visitor is kept here. A visit is deleted after 90 days.
-- Runs after 20261229120000_limits_per_address.sql.
CREATE TABLE IF NOT EXISTS public.visits (
  -- A random number of one opened page. The browser does not keep it.
  id         uuid        PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_at    timestamptz NOT NULL DEFAULT now(),
  -- How long the page was really in front of the visitor.
  seconds    integer     NOT NULL DEFAULT 0,
  device     text,
  language   text,
  source     text,
  country    text,
  -- [{ "at": seconds after the start, "what": "/pricing" or "text" }]
  steps      jsonb       NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS visits_started_idx ON public.visits (started_at);

-- Only the functions below touch the table.
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.visits FROM PUBLIC, anon, authenticated;

-- The browser sends the whole visit again whenever something happened.
CREATE OR REPLACE FUNCTION public.record_visit(
  p_id uuid, p_ip text, p_seconds integer, p_device text, p_language text, p_source text, p_country text, p_steps jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ADDRESS_DAILY constant integer := 200;
  SITE_DAILY    constant integer := 5000;
  v_day     date := (now() AT TIME ZONE 'Europe/Sofia')::date;
  v_address text := 'v:' || COALESCE(public.visitor_address(p_ip), 'unknown');
  v_address_count integer;
  v_site_count    integer;
BEGIN
  UPDATE public.visits
     SET last_at = now(), seconds = GREATEST(seconds, p_seconds), steps = p_steps
   WHERE id = p_id AND started_at > now() - interval '1 day' AND jsonb_array_length(p_steps) >= jsonb_array_length(steps);
  IF FOUND THEN RETURN true; END IF;
  IF EXISTS (SELECT 1 FROM public.visits WHERE id = p_id) THEN RETURN false; END IF;

  INSERT INTO public.usage_days (subject, day)
    VALUES ('a:visits', v_day), (v_address, v_day) ON CONFLICT DO NOTHING;
  -- Everybody waits for the row of the site first, so two requests cannot block each other.
  SELECT checks INTO v_site_count    FROM public.usage_days WHERE subject = 'a:visits' AND day = v_day FOR UPDATE;
  SELECT checks INTO v_address_count FROM public.usage_days WHERE subject = v_address  AND day = v_day FOR UPDATE;
  IF v_address_count >= ADDRESS_DAILY OR v_site_count >= SITE_DAILY THEN RETURN false; END IF;
  UPDATE public.usage_days SET checks = checks + 1 WHERE day = v_day AND subject IN ('a:visits', v_address);

  -- Addresses are needed for one day only, visits for 90.
  DELETE FROM public.usage_days WHERE day < v_day AND subject LIKE 'v:%';
  DELETE FROM public.visits WHERE started_at < now() - interval '90 days';

  INSERT INTO public.visits (id, seconds, device, language, source, country, steps)
    VALUES (p_id, p_seconds, p_device, p_language, p_source, p_country, p_steps)
    ON CONFLICT (id) DO NOTHING;
  RETURN true;
END;
$$;

-- What the owner of the site sees. The mark "is_owner" stands in app_metadata, which no user can write.
CREATE OR REPLACE FUNCTION public.owner_report(p_days integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_from date := (now() AT TIME ZONE 'Europe/Sofia')::date - (LEAST(GREATEST(COALESCE(p_days, 1), 1), 90) - 1);
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM auth.users WHERE id = auth.uid() AND raw_app_meta_data -> 'is_owner' = 'true'::jsonb
  ) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'visits', (
      SELECT COALESCE(jsonb_agg(to_jsonb(v) ORDER BY v.started_at DESC), '[]'::jsonb)
      FROM (
        SELECT * FROM public.visits
        WHERE started_at >= v_from::timestamp AT TIME ZONE 'Europe/Sofia'
        ORDER BY started_at DESC LIMIT 1000
      ) v
    ),
    'accounts', (
      SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a.last_check DESC NULLS LAST, a.created_at DESC), '[]'::jsonb)
      FROM (
        SELECT u.email, u.created_at, u.last_sign_in_at,
               COALESCE(u.raw_app_meta_data ->> 'plan', 'free') AS plan,
               MAX(d.day) FILTER (WHERE d.checks > 0) AS last_check,
               COALESCE(SUM(d.checks) FILTER (WHERE d.day >= v_from), 0) AS checks
        FROM auth.users u
        LEFT JOIN public.usage_days d ON d.subject = 'u:' || u.id::text
        GROUP BY u.id
        ORDER BY u.created_at DESC LIMIT 1000
      ) a
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_visit(uuid, text, integer, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.record_visit(uuid, text, integer, text, text, text, text, jsonb) TO service_role;
REVOKE EXECUTE ON FUNCTION public.owner_report(integer) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.owner_report(integer) TO authenticated;
