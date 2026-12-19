
BEGIN;

-- 1. Secure school fee debtors
CREATE OR REPLACE FUNCTION public.get_school_fee_debtors(
    _school_id uuid,
    _term_id uuid DEFAULT NULL,
    _class_id uuid DEFAULT NULL
)
RETURNS TABLE(
    student_id uuid,
    full_name text,
    class_id uuid,
    class_name text,
    total_fees numeric,
    total_paid numeric,
    balance numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
        AND (
            ur.role = 'super_admin'::public.app_role
            OR (
                ur.role = 'admin'::public.app_role
                AND ur.school_id = _school_id
            )
        )
    ) THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    RETURN QUERY
    WITH students AS (
        SELECT
            p.user_id,
            p.full_name,
            p.class_id,
            c.name AS class_name
        FROM public.profiles p
        JOIN public.user_roles ur
            ON ur.user_id = p.user_id
            AND ur.role = 'student'::public.app_role
            AND ur.school_id = _school_id
        LEFT JOIN public.classes c
            ON c.id = p.class_id
        WHERE p.school_id = _school_id
          AND (_class_id IS NULL OR p.class_id = _class_id)
    ),
    applicable_fees AS (
        SELECT
            ft.id AS fee_type_id,
            ft.amount,
            ft.class_id AS fee_class_id
        FROM public.fee_types ft
        WHERE ft.school_id = _school_id
          AND ft.is_active = true
          AND (
              _term_id IS NULL
              OR ft.term_id IS NULL
              OR ft.term_id = _term_id
          )
    ),
    student_fees AS (
        SELECT
            s.user_id,
            COALESCE(SUM(af.amount), 0)::numeric AS total_fees
        FROM students s
        LEFT JOIN applicable_fees af
            ON af.fee_class_id IS NULL
            OR af.fee_class_id = s.class_id
        GROUP BY s.user_id
    ),
    student_payments AS (
        SELECT
            fp.student_id,
            COALESCE(SUM(fp.amount_paid), 0)::numeric AS total_paid
        FROM public.fee_payments fp
        WHERE fp.school_id = _school_id
          AND fp.fee_type_id IN (
              SELECT fee_type_id FROM applicable_fees
          )
        GROUP BY fp.student_id
    )
    SELECT
        s.user_id,
        s.full_name,
        s.class_id,
        s.class_name,
        sf.total_fees,
        COALESCE(sp.total_paid, 0),
        sf.total_fees - COALESCE(sp.total_paid, 0)
    FROM students s
    JOIN student_fees sf
        ON sf.user_id = s.user_id
    LEFT JOIN student_payments sp
        ON sp.student_id = s.user_id
    ORDER BY
        (sf.total_fees - COALESCE(sp.total_paid, 0)) DESC,
        s.full_name;
END;
$function$;


-- 2. Secure school fee totals
CREATE OR REPLACE FUNCTION public.get_school_fee_totals(
    _school_id uuid,
    _term_id uuid DEFAULT NULL
)
RETURNS TABLE(
    total_expected numeric,
    total_collected numeric,
    total_outstanding numeric,
    student_count integer,
    paid_in_full integer,
    partial_payers integer,
    non_payers integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
        AND (
            ur.role = 'super_admin'::public.app_role
            OR (
                ur.role = 'admin'::public.app_role
                AND ur.school_id = _school_id
            )
        )
    ) THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    RETURN QUERY
    WITH summary AS (
        SELECT
            d.balance,
            d.total_fees,
            d.total_paid
        FROM public.get_school_fee_debtors(
            _school_id,
            _term_id,
            NULL
        ) d
    )
    SELECT
        COALESCE(SUM(total_fees), 0)::numeric,
        COALESCE(SUM(total_paid), 0)::numeric,
        COALESCE(SUM(GREATEST(balance, 0)), 0)::numeric,
        COUNT(*)::integer,
        COUNT(*) FILTER (WHERE balance <= 0)::integer,
        COUNT(*) FILTER (
            WHERE total_paid > 0 AND balance > 0
        )::integer,
        COUNT(*) FILTER (
            WHERE total_paid = 0 AND total_fees > 0
        )::integer
    FROM summary;
END;
$function$;


-- 3. Restrict execution privileges
REVOKE EXECUTE ON FUNCTION
    public.get_school_fee_debtors(uuid, uuid, uuid)
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION
    public.get_school_fee_totals(uuid, uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.get_school_fee_debtors(uuid, uuid, uuid)
TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.get_school_fee_totals(uuid, uuid)
TO authenticated, service_role;

COMMIT;
