ALTER TABLE public.public_request_rate_limits
  DROP CONSTRAINT IF EXISTS public_request_rate_limits_scope_check;

ALTER TABLE public.public_request_rate_limits
  ADD CONSTRAINT public_request_rate_limits_scope_check
  CHECK (scope IN (
    'public_request_ip',
    'implementation_email',
    'school_registration_email',
    'notification_retry_ip',
    'notification_retry_request'
  )) NOT VALID;

ALTER TABLE public.public_request_rate_limits
  VALIDATE CONSTRAINT public_request_rate_limits_scope_check;

CREATE OR REPLACE FUNCTION public.consume_public_notification_retry_rate_limit(
  _request_type text,
  _ip_hash text,
  _request_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_count integer;
BEGIN
  IF _request_type IS NULL
     OR _request_type NOT IN ('implementation', 'school_registration')
     OR _ip_hash IS NULL
     OR _ip_hash !~ '^[0-9a-f]{64}$'
     OR _request_hash IS NULL
     OR _request_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid public notification retry rate-limit input';
  END IF;

  DELETE FROM public.public_request_rate_limits AS old_limit
  WHERE old_limit.window_started_at < v_now - interval '24 hours';

  INSERT INTO public.public_request_rate_limits (scope, key_hash, window_started_at, request_count)
  VALUES ('notification_retry_ip', _ip_hash, v_now, 1)
  ON CONFLICT (scope, key_hash) DO UPDATE
  SET window_started_at = CASE
        WHEN public.public_request_rate_limits.window_started_at <= v_now - interval '1 hour'
          THEN v_now
        ELSE public.public_request_rate_limits.window_started_at
      END,
      request_count = CASE
        WHEN public.public_request_rate_limits.window_started_at <= v_now - interval '1 hour'
          THEN 1
        ELSE LEAST(public.public_request_rate_limits.request_count + 1, 11)
      END
  RETURNING request_count INTO v_count;

  IF v_count > 10 THEN
    RETURN false;
  END IF;

  INSERT INTO public.public_request_rate_limits (scope, key_hash, window_started_at, request_count)
  VALUES ('notification_retry_request', _request_hash, v_now, 1)
  ON CONFLICT (scope, key_hash) DO UPDATE
  SET window_started_at = CASE
        WHEN public.public_request_rate_limits.window_started_at <= v_now - interval '23 hours'
          THEN v_now
        ELSE public.public_request_rate_limits.window_started_at
      END,
      request_count = CASE
        WHEN public.public_request_rate_limits.window_started_at <= v_now - interval '23 hours'
          THEN 1
        ELSE LEAST(public.public_request_rate_limits.request_count + 1, 6)
      END
  RETURNING request_count INTO v_count;

  RETURN v_count <= 5;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_public_notification_retry_rate_limit(text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_public_notification_retry_rate_limit(text, text, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.claim_request_email_delivery(
  _request_type text,
  _request_id uuid,
  _delivery_type text,
  _claim_token uuid
)
RETURNS TABLE(claimed boolean, current_status text, idempotency_key text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_idempotency_key text;
  v_status text;
  v_now timestamptz := pg_catalog.now();
BEGIN
  IF _request_type NOT IN ('implementation', 'school_registration')
     OR _delivery_type NOT IN ('admin_notification', 'requester_confirmation') THEN
    RAISE EXCEPTION 'Invalid request email delivery type';
  END IF;

  v_idempotency_key := 'academiahq-request-email/' || _request_type || '/' ||
    _request_id::text || '/' || _delivery_type;

  INSERT INTO public.request_email_deliveries (
    request_type,
    request_id,
    delivery_type,
    idempotency_key
  )
  VALUES (_request_type, _request_id, _delivery_type, v_idempotency_key)
  ON CONFLICT (request_type, request_id, delivery_type) DO NOTHING;

  UPDATE public.request_email_deliveries AS delivery
  SET status = 'processing',
      claim_token = _claim_token,
      claimed_at = v_now,
      last_attempt_at = v_now,
      attempts = delivery.attempts + 1,
      last_error = NULL
  WHERE delivery.request_type = _request_type
    AND delivery.request_id = _request_id
    AND delivery.delivery_type = _delivery_type
    AND delivery.attempts < 5
    AND (
      delivery.status = 'pending'
      OR (
        delivery.status = 'failed'
        AND delivery.created_at >= v_now - interval '23 hours'
        AND COALESCE(delivery.last_attempt_at, delivery.created_at) <= v_now - CASE delivery.attempts
          WHEN 1 THEN interval '1 minute'
          WHEN 2 THEN interval '5 minutes'
          WHEN 3 THEN interval '30 minutes'
          WHEN 4 THEN interval '2 hours'
          ELSE interval '23 hours'
        END
      )
      OR (
        delivery.status = 'processing'
        AND delivery.claimed_at <= v_now - interval '10 minutes'
        AND delivery.created_at >= v_now - interval '23 hours'
        AND COALESCE(delivery.last_attempt_at, delivery.claimed_at) <= v_now - CASE delivery.attempts
          WHEN 1 THEN interval '1 minute'
          WHEN 2 THEN interval '5 minutes'
          WHEN 3 THEN interval '30 minutes'
          WHEN 4 THEN interval '2 hours'
          ELSE interval '23 hours'
        END
      )
    )
  RETURNING delivery.idempotency_key INTO v_idempotency_key;

  IF FOUND THEN
    RETURN QUERY SELECT true, 'processing'::text, v_idempotency_key;
    RETURN;
  END IF;

  SELECT delivery.status, delivery.idempotency_key
  INTO v_status, v_idempotency_key
  FROM public.request_email_deliveries AS delivery
  WHERE delivery.request_type = _request_type
    AND delivery.request_id = _request_id
    AND delivery.delivery_type = _delivery_type;

  RETURN QUERY SELECT false, v_status, v_idempotency_key;
END;
$$;
