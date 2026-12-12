BEGIN;

-- 1. Preserve attendance records when the person who marked attendance
-- has their account deleted. The marked_by value becomes NULL.

ALTER TABLE public.attendance
DROP CONSTRAINT attendance_marked_by_fkey;

ALTER TABLE public.attendance
ADD CONSTRAINT attendance_marked_by_fkey
FOREIGN KEY (marked_by)
REFERENCES auth.users(id)
ON DELETE SET NULL;


-- 2. Secure the account deletion function while preserving its signature.
-- Existing frontend calls to supabase.rpc('delete_school_user', ...)
-- do not need to change.

CREATE OR REPLACE FUNCTION public.delete_school_user(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_caller_id uuid := auth.uid();
    v_is_super_admin boolean := false;
    v_caller_school_id uuid;
    v_caller_role_count integer;
    v_target_role_count integer;
BEGIN
    -- Require an authenticated caller.
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF _user_id IS NULL THEN
        RAISE EXCEPTION 'User ID is required';
    END IF;

    -- Prevent self deletion.
    IF v_caller_id = _user_id THEN
        RAISE EXCEPTION 'You cannot delete your own account';
    END IF;

    -- Check whether the caller is a super administrator.
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id = v_caller_id
          AND role = 'super_admin'
    )
    INTO v_is_super_admin;

    -- A school administrator must have exactly one role
    -- and that role must be admin.
    IF NOT v_is_super_admin THEN
        SELECT COUNT(*)
        INTO v_caller_role_count
        FROM public.user_roles
        WHERE user_id = v_caller_id;

        IF v_caller_role_count <> 1
           OR NOT EXISTS (
               SELECT 1
               FROM public.user_roles
               WHERE user_id = v_caller_id
                 AND role = 'admin'
           )
        THEN
            RAISE EXCEPTION 'You are not authorized to delete users';
        END IF;

        SELECT school_id
        INTO v_caller_school_id
        FROM public.user_roles
        WHERE user_id = v_caller_id
          AND role = 'admin';

        IF v_caller_school_id IS NULL THEN
            RAISE EXCEPTION 'Administrator school not found';
        END IF;
    END IF;

    -- Confirm the target account exists.
    IF NOT EXISTS (
        SELECT 1
        FROM auth.users
        WHERE id = _user_id
    ) THEN
        RAISE EXCEPTION 'User not found';
    END IF;

    -- Never allow deletion of a super administrator.
    IF EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id = _user_id
          AND role = 'super_admin'
    ) THEN
        RAISE EXCEPTION 'Super administrator accounts cannot be deleted';
    END IF;

    -- Refuse ambiguous or unexpected target role configurations.
    SELECT COUNT(*)
    INTO v_target_role_count
    FROM public.user_roles
    WHERE user_id = _user_id;

    IF v_target_role_count <> 1 THEN
        RAISE EXCEPTION 'Target account has an invalid role configuration';
    END IF;

    IF v_is_super_admin THEN
        -- Super administrators can delete school users and outreach
        -- officers across all schools.
        IF NOT EXISTS (
            SELECT 1
            FROM public.user_roles
            WHERE user_id = _user_id
              AND role IN (
                  'admin',
                  'instructor',
                  'student',
                  'parent',
                  'outreach_officer'
              )
        ) THEN
            RAISE EXCEPTION 'Target account is not eligible for deletion';
        END IF;
    ELSE
        -- School administrators can delete only students, instructors,
        -- and parents belonging to their own school.
        IF NOT EXISTS (
            SELECT 1
            FROM public.user_roles
            WHERE user_id = _user_id
              AND role IN ('student', 'instructor', 'parent')
              AND school_id = v_caller_school_id
        ) THEN
            RAISE EXCEPTION
                'You can only delete students, instructors and parents in your school';
        END IF;
    END IF;

    -- Delete only after all authorization checks pass.
    DELETE FROM auth.users
    WHERE id = _user_id;
END;
$function$;


-- 3. Remove execution from PUBLIC and anonymous users.
-- Keep any existing service_role grant intact for trusted backend workflows.

REVOKE ALL ON FUNCTION public.delete_school_user(uuid)
FROM PUBLIC, anon;

-- Authenticated users may call the function, but its internal checks
-- determine whether the caller is authorized to delete the target.
GRANT EXECUTE ON FUNCTION public.delete_school_user(uuid)
TO authenticated;

COMMIT;
