-- Anonymous usage limits: per-fingerprint quota + aggregate per-IP cap.
--
-- Replaces the previous rule, which had two defects:
--   1. Too strict for honest users. It blocked a visitor outright when ANY other
--      fingerprint on the same IP had reached its quota. Offices, households and
--      mobile carriers behind CGNAT share one IP, so a single visitor using five
--      corrections locked out everyone else on that address.
--   2. Trivially bypassable. The IP check inspected only the most recent other
--      row (ORDER BY last_reset DESC LIMIT 1). Creating two fresh fingerprints in
--      a row made that most recent row a brand new one with a zero counter, so the
--      exhausted row was never seen and the limit never applied.
--
-- New rule: each fingerprint keeps its own daily quota, and all fingerprints on
-- one IP share a larger aggregate cap. Shared addresses get room to work while
-- fingerprint rotation stays bounded by the IP total.

CREATE INDEX IF NOT EXISTS anonymous_usage_ip_last_reset_idx
  ON public.anonymous_usage (ip_address, last_reset);

CREATE OR REPLACE FUNCTION public.check_anonymous_usage(
  p_fingerprint text,
  p_ip          text,
  p_type        text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_record      public.anonymous_usage%ROWTYPE;
  v_ip_text     integer := 0;
  v_ip_word     integer := 0;
  v_check_ip    boolean := false;
  v_allowed     boolean := false;
  v_reason      text    := '';

  FP_TEXT_DAILY constant integer := 5;   -- per fingerprint, per 24h
  FP_WORD_DAILY constant integer := 1;
  IP_TEXT_DAILY constant integer := 15;  -- all fingerprints on one IP, per 24h
  IP_WORD_DAILY constant integer := 3;
BEGIN
  v_check_ip := p_ip IS NOT NULL AND p_ip <> '' AND p_ip <> 'unknown';

  -- Find or create this fingerprint's row.
  SELECT * INTO v_record
    FROM public.anonymous_usage
   WHERE fingerprint = p_fingerprint
     FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.anonymous_usage (fingerprint, ip_address, text_count, word_count, last_reset)
    VALUES (p_fingerprint, p_ip, 0, 0, now())
    ON CONFLICT (fingerprint) DO NOTHING;

    SELECT * INTO v_record
      FROM public.anonymous_usage
     WHERE fingerprint = p_fingerprint
       FOR UPDATE;
  END IF;

  -- Roll the window over after 24 hours.
  IF v_record.last_reset < now() - interval '24 hours' THEN
    UPDATE public.anonymous_usage
       SET text_count = 0,
           word_count = 0,
           last_reset = now(),
           ip_address = p_ip
     WHERE fingerprint = p_fingerprint;

    SELECT * INTO v_record
      FROM public.anonymous_usage
     WHERE fingerprint = p_fingerprint
       FOR UPDATE;
  END IF;

  -- Aggregate usage across every fingerprint seen on this IP in the window.
  IF v_check_ip THEN
    SELECT COALESCE(SUM(text_count), 0), COALESCE(SUM(word_count), 0)
      INTO v_ip_text, v_ip_word
      FROM public.anonymous_usage
     WHERE ip_address = p_ip
       AND last_reset > now() - interval '24 hours';
  END IF;

  IF p_type = 'text' THEN
    IF v_record.text_count >= FP_TEXT_DAILY THEN
      v_reason := 'anon_text_limit';
    ELSIF v_check_ip AND v_ip_text >= IP_TEXT_DAILY THEN
      v_reason := 'anon_ip_text_limit';
    ELSE
      UPDATE public.anonymous_usage
         SET text_count = text_count + 1,
             ip_address = p_ip
       WHERE fingerprint = p_fingerprint
       RETURNING text_count INTO v_record.text_count;
      v_allowed := true;
    END IF;

  ELSIF p_type = 'word' THEN
    IF v_record.word_count >= FP_WORD_DAILY THEN
      v_reason := 'anon_word_limit';
    ELSIF v_check_ip AND v_ip_word >= IP_WORD_DAILY THEN
      v_reason := 'anon_ip_word_limit';
    ELSE
      UPDATE public.anonymous_usage
         SET word_count = word_count + 1,
             ip_address = p_ip
       WHERE fingerprint = p_fingerprint
       RETURNING word_count INTO v_record.word_count;
      v_allowed := true;
    END IF;

  ELSE
    v_reason := 'unsupported_type';
  END IF;

  RETURN jsonb_build_object(
    'allowed',    v_allowed,
    'reason',     v_reason,
    'text_count', v_record.text_count,
    'word_count', v_record.word_count,
    'reset_at',   v_record.last_reset + interval '24 hours'
  );
END;
$$;
