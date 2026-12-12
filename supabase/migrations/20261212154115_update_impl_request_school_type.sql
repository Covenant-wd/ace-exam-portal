ALTER TABLE public.implementation_requests
  DROP CONSTRAINT IF EXISTS implementation_requests_school_type_check;

ALTER TABLE public.implementation_requests
  ADD CONSTRAINT implementation_requests_school_type_check
  CHECK (school_type IN ('Academy', 'Primary', 'Secondary', 'College', 'University', 'Other'));
