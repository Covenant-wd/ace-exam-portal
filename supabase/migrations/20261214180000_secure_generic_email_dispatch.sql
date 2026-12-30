CREATE OR REPLACE FUNCTION public.email_recipients_are_valid(
  _school_id uuid,
  _emails text[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    pg_catalog.cardinality(_emails) BETWEEN 1 AND 50
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.unnest(_emails) AS requested(email)
      WHERE NOT EXISTS (
        SELECT 1
        FROM auth.users AS recipient
        JOIN public.user_roles AS recipient_role
          ON recipient_role.user_id = recipient.id
        WHERE pg_catalog.lower(recipient.email) = pg_catalog.lower(pg_catalog.btrim(requested.email))
          AND recipient.deleted_at IS NULL
          AND (_school_id IS NULL OR recipient_role.school_id = _school_id)
      )
    );
$$;

REVOKE ALL ON FUNCTION public.email_recipients_are_valid(uuid, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_recipients_are_valid(uuid, text[]) TO service_role;
