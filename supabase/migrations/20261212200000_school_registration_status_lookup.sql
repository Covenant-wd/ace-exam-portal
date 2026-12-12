DROP FUNCTION IF EXISTS public.lookup_school_registration_status(TEXT);
DROP FUNCTION IF EXISTS public.lookup_school_registration_status(TEXT, TEXT);

CREATE FUNCTION public.lookup_school_registration_status(p_email TEXT, p_reference TEXT)
RETURNS TABLE (
  id UUID,
  school_name TEXT,
  status TEXT,
  rejection_reason TEXT,
  requested_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    request.id,
    request.school_name,
    request.status,
    request.rejection_reason,
    request.requested_at,
    request.reviewed_at
  FROM public.school_registration_requests AS request
  WHERE p_email IS NOT NULL
    AND pg_catalog.btrim(p_email) <> ''
    AND p_reference IS NOT NULL
    AND pg_catalog.btrim(p_reference) <> ''
    AND pg_catalog.lower(pg_catalog.btrim(request.email))
      = pg_catalog.lower(pg_catalog.btrim(p_email))
    AND pg_catalog.lower(request.id::pg_catalog.text)
      = pg_catalog.lower(pg_catalog.btrim(p_reference))
  ORDER BY request.requested_at DESC, request.id DESC
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.lookup_school_registration_status(TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_school_registration_status(TEXT, TEXT)
  TO anon, authenticated;
