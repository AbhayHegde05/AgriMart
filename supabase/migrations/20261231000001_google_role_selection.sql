-- Apply after 20261231000000_align_schema_with_app.sql on projects using its trigger.
-- Google does not supply an AgriMart role. Defer new Google profiles to the
-- authenticated onboarding flow instead of creating a buyer unconditionally.
-- Existing accounts (including linked identities) and their profiles stay intact.
BEGIN;

DROP TRIGGER IF EXISTS trg_sync_auth_user ON auth.users;
CREATE TRIGGER trg_sync_auth_user
AFTER INSERT ON auth.users
FOR EACH ROW
WHEN (
    (NEW.raw_app_meta_data ->> 'provider') IS DISTINCT FROM 'google'
    -- The sync function reads signup metadata. Only a trusted administrator
    -- can provision an admin account, never a self-service signup.
    AND (
        (NEW.raw_user_meta_data ->> 'role') IS DISTINCT FROM 'admin'
        OR NEW.raw_app_meta_data ->> 'role' = 'admin'
    )
)
EXECUTE FUNCTION public.sync_auth_user();

-- The existing own-row policies check the ID but do not constrain the role.
-- Enforce the same one-time marketplace choice for direct client writes.
CREATE OR REPLACE FUNCTION public.check_self_service_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon') AND NEW.id = auth.uid() THEN
        IF TG_OP = 'INSERT' AND NEW.role NOT IN ('farmer', 'buyer') THEN
            RAISE EXCEPTION 'Choose a farmer or buyer account' USING ERRCODE = '42501';
        ELSIF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
            RAISE EXCEPTION 'A saved role cannot be changed during sign-in' USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_self_service_role ON public.users;
CREATE TRIGGER check_self_service_role
BEFORE INSERT OR UPDATE OF role ON public.users
FOR EACH ROW EXECUTE FUNCTION public.check_self_service_role();

COMMIT;
