CREATE TABLE IF NOT EXISTS public.public_request_rate_limits (
  scope text NOT NULL CHECK (scope IN ('public_request_ip', 'implementation_email', 'school_registration_email')),
  key_hash text NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (scope, key_hash)
);

CREATE INDEX IF NOT EXISTS public_request_rate_limits_window_idx
  ON public.public_request_rate_limits (window_started_at);

ALTER TABLE public.public_request_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_request_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.public_request_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_public_request_rate_limit(
  _request_type text,
  _ip_hash text,
  _email_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_scope text;
  v_count integer;
BEGIN
  IF _request_type NOT IN ('implementation', 'school_registration')
     OR _ip_hash !~ '^[0-9a-f]{64}$'
     OR _email_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid public request rate-limit input';
  END IF;

  DELETE FROM public.public_request_rate_limits AS old_limit
  WHERE old_limit.window_started_at < v_now - interval '24 hours';

  INSERT INTO public.public_request_rate_limits (scope, key_hash, window_started_at, request_count)
  VALUES ('public_request_ip', _ip_hash, v_now, 1)
  ON CONFLICT (scope, key_hash) DO UPDATE
  SET window_started_at = CASE
        WHEN public.public_request_rate_limits.window_started_at <= v_now - interval '1 hour'
          THEN v_now
        ELSE public.public_request_rate_limits.window_started_at
      END,
      request_count = CASE
        WHEN public.public_request_rate_limits.window_started_at <= v_now - interval '1 hour'
          THEN 1
        ELSE LEAST(public.public_request_rate_limits.request_count + 1, 6)
      END
  RETURNING request_count INTO v_count;

  IF v_count > 5 THEN
    RETURN false;
  END IF;

  v_scope := CASE
    WHEN _request_type = 'implementation' THEN 'implementation_email'
    ELSE 'school_registration_email'
  END;

  INSERT INTO public.public_request_rate_limits (scope, key_hash, window_started_at, request_count)
  VALUES (v_scope, _email_hash, v_now, 1)
  ON CONFLICT (scope, key_hash) DO UPDATE
  SET window_started_at = CASE
        WHEN public.public_request_rate_limits.window_started_at <= v_now - interval '1 hour'
          THEN v_now
        ELSE public.public_request_rate_limits.window_started_at
      END,
      request_count = CASE
        WHEN public.public_request_rate_limits.window_started_at <= v_now - interval '1 hour'
          THEN 1
        ELSE LEAST(public.public_request_rate_limits.request_count + 1, 2)
      END
  RETURNING request_count INTO v_count;

  RETURN v_count <= 1;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_public_request_rate_limit(text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_public_request_rate_limit(text, text, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.check_impl_request_rate_limit(text)
  FROM PUBLIC, anon, authenticated;

REVOKE INSERT ON TABLE public.implementation_requests FROM PUBLIC, anon, authenticated;
REVOKE INSERT ON TABLE public.school_registration_requests FROM PUBLIC, anon, authenticated;
GRANT INSERT ON TABLE public.implementation_requests TO service_role;
GRANT INSERT ON TABLE public.school_registration_requests TO service_role;

DROP POLICY IF EXISTS "Anyone can submit implementation request"
  ON public.implementation_requests;
DROP POLICY IF EXISTS "Schools can insert their registration"
  ON public.school_registration_requests;
