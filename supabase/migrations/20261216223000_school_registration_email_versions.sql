ALTER TABLE public.school_registration_requests
  ADD COLUMN IF NOT EXISTS submission_version integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.school_registration_requests'::regclass
      AND conname = 'school_registration_requests_submission_version_check'
  ) THEN
    ALTER TABLE public.school_registration_requests
      ADD CONSTRAINT school_registration_requests_submission_version_check
      CHECK (submission_version > 0) NOT VALID;
  END IF;
END;
$$;

ALTER TABLE public.school_registration_requests
  VALIDATE CONSTRAINT school_registration_requests_submission_version_check;

ALTER TABLE public.request_email_deliveries
  ADD COLUMN IF NOT EXISTS delivery_version integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.request_email_deliveries'::regclass
      AND conname = 'request_email_deliveries_delivery_version_check'
  ) THEN
    ALTER TABLE public.request_email_deliveries
      ADD CONSTRAINT request_email_deliveries_delivery_version_check
      CHECK (delivery_version > 0) NOT VALID;
  END IF;
END;
$$;

ALTER TABLE public.request_email_deliveries
  VALIDATE CONSTRAINT request_email_deliveries_delivery_version_check;

DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT constraint_row.conname::text
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.request_email_deliveries'::regclass
      AND constraint_row.contype = 'u'
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) =
        'UNIQUE (request_type, request_id, delivery_type)'
  LOOP
    EXECUTE pg_catalog.format(
      'ALTER TABLE public.request_email_deliveries DROP CONSTRAINT %I',
      v_constraint_name
    );
  END LOOP;
END;
$$;

ALTER TABLE public.request_email_deliveries
  DROP CONSTRAINT IF EXISTS request_email_deliveries_version_unique;

ALTER TABLE public.request_email_deliveries
  ADD CONSTRAINT request_email_deliveries_version_unique
  UNIQUE (request_type, request_id, delivery_type, delivery_version);

DROP FUNCTION IF EXISTS public.claim_request_email_delivery(text, uuid, text, uuid);
DROP FUNCTION IF EXISTS public.complete_request_email_delivery(text, uuid, text, uuid, boolean, text);

CREATE OR REPLACE FUNCTION public.claim_request_email_delivery(
  _request_type text,
  _request_id uuid,
  _delivery_type text,
  _claim_token uuid,
  _delivery_version integer DEFAULT 1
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
  IF _request_type IS NULL
     OR _request_type NOT IN ('implementation', 'school_registration')
     OR _request_id IS NULL
     OR _delivery_type IS NULL
     OR _delivery_type NOT IN ('admin_notification', 'requester_confirmation')
     OR _claim_token IS NULL
     OR _delivery_version IS NULL
     OR _delivery_version < 1 THEN
    RAISE EXCEPTION 'Invalid request email delivery claim';
  END IF;

  v_idempotency_key := 'academiahq-request-email/' || _request_type || '/' ||
    _request_id::text || '/' || _delivery_type ||
    CASE WHEN _delivery_version = 1 THEN '' ELSE '/v' || _delivery_version::text END;

  INSERT INTO public.request_email_deliveries (
    request_type,
    request_id,
    delivery_type,
    delivery_version,
    idempotency_key
  )
  VALUES (
    _request_type,
    _request_id,
    _delivery_type,
    _delivery_version,
    v_idempotency_key
  )
  ON CONFLICT (request_type, request_id, delivery_type, delivery_version) DO NOTHING;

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
    AND delivery.delivery_version = _delivery_version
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
    AND delivery.delivery_type = _delivery_type
    AND delivery.delivery_version = _delivery_version;

  RETURN QUERY SELECT false, v_status, v_idempotency_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_request_email_delivery(
  _request_type text,
  _request_id uuid,
  _delivery_type text,
  _claim_token uuid,
  _success boolean,
  _error text DEFAULT NULL,
  _delivery_version integer DEFAULT 1
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _request_type IS NULL
     OR _request_type NOT IN ('implementation', 'school_registration')
     OR _request_id IS NULL
     OR _delivery_type IS NULL
     OR _delivery_type NOT IN ('admin_notification', 'requester_confirmation')
     OR _claim_token IS NULL
     OR _success IS NULL
     OR _delivery_version IS NULL
     OR _delivery_version < 1 THEN
    RAISE EXCEPTION 'Invalid request email delivery completion';
  END IF;

  UPDATE public.request_email_deliveries AS delivery
  SET status = CASE WHEN _success THEN 'sent' ELSE 'failed' END,
      sent_at = CASE WHEN _success THEN pg_catalog.now() ELSE NULL END,
      claim_token = NULL,
      last_error = CASE WHEN _success THEN NULL ELSE pg_catalog.left(_error, 1000) END
  WHERE delivery.request_type = _request_type
    AND delivery.request_id = _request_id
    AND delivery.delivery_type = _delivery_type
    AND delivery.delivery_version = _delivery_version
    AND delivery.claim_token = _claim_token
    AND delivery.status = 'processing';

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_request_email_delivery(text, uuid, text, uuid, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_request_email_delivery(text, uuid, text, uuid, boolean, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_request_email_delivery(text, uuid, text, uuid, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_request_email_delivery(text, uuid, text, uuid, boolean, text, integer)
  TO service_role;
