DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.implementation_requests
    WHERE school_type NOT IN ('Academy', 'College', 'University', 'Other')
  ) THEN
    RAISE EXCEPTION 'Cannot replace implementation_requests_school_type_check: existing rows use retired school types.';
  END IF;
END;
$$;

ALTER TABLE public.implementation_requests
  DROP CONSTRAINT IF EXISTS implementation_requests_school_type_check;

ALTER TABLE public.implementation_requests
  ADD CONSTRAINT implementation_requests_school_type_check
  CHECK (school_type IN ('Academy', 'College', 'University', 'Other'));
