BEGIN;

REVOKE EXECUTE ON FUNCTION public.get_user_school_id(uuid)
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_user_school_id(uuid)
TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role)
TO authenticated, service_role;

COMMIT;