CREATE TABLE IF NOT EXISTS public.request_email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_type text NOT NULL CHECK (request_type IN ('implementation', 'school_registration')),
  request_id uuid NOT NULL,
  delivery_type text NOT NULL CHECK (delivery_type IN ('admin_notification', 'requester_confirmation')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
  idempotency_key text NOT NULL UNIQUE,
  claim_token uuid,
  claimed_at timestamptz,
  last_attempt_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_type, request_id, delivery_type)
);

ALTER TABLE public.request_email_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.request_email_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.request_email_deliveries TO service_role;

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
      claimed_at = pg_catalog.now(),
      last_attempt_at = pg_catalog.now(),
      attempts = delivery.attempts + 1,
      last_error = NULL
  WHERE delivery.request_type = _request_type
    AND delivery.request_id = _request_id
    AND delivery.delivery_type = _delivery_type
    AND (
      delivery.status = 'pending'
      OR (
        delivery.status = 'failed'
        AND delivery.created_at >= pg_catalog.now() - interval '23 hours'
      )
      OR (
        delivery.status = 'processing'
        AND delivery.claimed_at <= pg_catalog.now() - interval '10 minutes'
        AND delivery.created_at >= pg_catalog.now() - interval '23 hours'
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

CREATE OR REPLACE FUNCTION public.complete_request_email_delivery(
  _request_type text,
  _request_id uuid,
  _delivery_type text,
  _claim_token uuid,
  _success boolean,
  _error text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.request_email_deliveries AS delivery
  SET status = CASE WHEN _success THEN 'sent' ELSE 'failed' END,
      sent_at = CASE WHEN _success THEN pg_catalog.now() ELSE NULL END,
      claim_token = NULL,
      last_error = CASE WHEN _success THEN NULL ELSE pg_catalog.left(_error, 1000) END
  WHERE delivery.request_type = _request_type
    AND delivery.request_id = _request_id
    AND delivery.delivery_type = _delivery_type
    AND delivery.claim_token = _claim_token
    AND delivery.status = 'processing';

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_request_email_delivery(text, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_request_email_delivery(text, uuid, text, uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_request_email_delivery(text, uuid, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_request_email_delivery(text, uuid, text, uuid, boolean, text) TO service_role;
