-- What the model costs every day, and how many requests were refused. Only sums: nobody can be found in them.
-- Runs after 20261230120000_visits.sql.
CREATE TABLE IF NOT EXISTS public.spending (
  day           date    NOT NULL,
  -- text, document, letter, translation; "refused" by a limit, "failed" after a check had begun
  kind          text    NOT NULL,
  checks        integer NOT NULL DEFAULT 0,
  calls         integer NOT NULL DEFAULT 0,
  input_tokens  bigint  NOT NULL DEFAULT 0,
  output_tokens bigint  NOT NULL DEFAULT 0,
  -- In dollars, with the prices of that day.
  cost          numeric NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);

-- Only the functions below touch the table.
ALTER TABLE public.spending ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.spending FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_spending(
  p_kind text, p_checks integer, p_calls integer, p_input bigint, p_output bigint, p_cost numeric
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.spending AS s (day, kind, checks, calls, input_tokens, output_tokens, cost)
    VALUES ((now() AT TIME ZONE 'Europe/Sofia')::date, p_kind, p_checks, p_calls, p_input, p_output, p_cost)
    ON CONFLICT (day, kind) DO UPDATE SET
      checks        = s.checks        + EXCLUDED.checks,
      calls         = s.calls         + EXCLUDED.calls,
      input_tokens  = s.input_tokens  + EXCLUDED.input_tokens,
      output_tokens = s.output_tokens + EXCLUDED.output_tokens,
      cost          = s.cost          + EXCLUDED.cost;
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
    ),
    'spending', (
      SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.day, s.kind), '[]'::jsonb)
      FROM public.spending s WHERE s.day >= v_from
    ),
    'spending_since', (SELECT MIN(day) FROM public.spending),
    -- How close today is to the limits of use_check and limit_new_accounts. No address leaves the database.
    'today', (
      SELECT jsonb_build_object(
        'site',     COALESCE(MAX(checks) FILTER (WHERE subject = 'a:site'), 0),
        'address',  COALESCE(MAX(checks) FILTER (WHERE subject LIKE 'i:%'), 0),
        'accounts', COALESCE(MAX(checks) FILTER (WHERE subject LIKE 's:%'), 0)
      )
      FROM public.usage_days WHERE day = (now() AT TIME ZONE 'Europe/Sofia')::date
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_spending(text, integer, integer, bigint, bigint, numeric) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.record_spending(text, integer, integer, bigint, bigint, numeric) TO service_role;
REVOKE EXECUTE ON FUNCTION public.owner_report(integer) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.owner_report(integer) TO authenticated;
