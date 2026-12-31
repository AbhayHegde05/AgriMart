-- Create per-user notifications with an update-read-state-only guard.
-- Apply after the December alignment migration (users.id keys) and the
-- 20270115 forward-booking migrations. Safe to re-run.
--
-- Down/rollback notes (no paired down.sql exists for this migration):
--   DROP TRIGGER IF EXISTS check_notification_self_service ON public.notifications;
--   DROP FUNCTION IF EXISTS public.check_notification_self_service();
--   DROP POLICY IF EXISTS notifications_admin_all ON public.notifications;
--   DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
--   DROP POLICY IF EXISTS notifications_insert_own ON public.notifications;
--   DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
--   ALTER TABLE public.notifications DISABLE ROW LEVEL SECURITY;
--   DROP INDEX IF EXISTS idx_notifications_recipient_read;
--   DROP TABLE IF EXISTS public.notifications;

BEGIN;

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT,
    type TEXT,
    read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_read
    ON public.notifications(recipient, read);

-- Row level security cannot restrict which columns an UPDATE touches, so a
-- BEFORE UPDATE trigger keeps self-service writes limited to the read flag,
-- in the style of public.check_self_service_role() from
-- 20261231000001_google_role_selection.sql. The service role (which bypasses
-- row level security) and admin sessions can still write every column.
CREATE OR REPLACE FUNCTION public.check_notification_self_service()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon')
       AND NOT public.is_admin()
       AND NEW.recipient = auth.uid() THEN
        IF NEW.title IS DISTINCT FROM OLD.title
           OR NEW.body IS DISTINCT FROM OLD.body
           OR NEW.type IS DISTINCT FROM OLD.type
           OR NEW.recipient IS DISTINCT FROM OLD.recipient THEN
            RAISE EXCEPTION 'Notifications can only be marked read by their recipient'
            USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_notification_self_service ON public.notifications;
CREATE TRIGGER check_notification_self_service
BEFORE UPDATE ON public.notifications
FOR EACH ROW EXECUTE FUNCTION public.check_notification_self_service();

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
    FOR SELECT USING (auth.uid() = recipient OR public.is_admin());

DROP POLICY IF EXISTS notifications_insert_own ON public.notifications;
CREATE POLICY notifications_insert_own ON public.notifications
    FOR INSERT WITH CHECK (auth.uid() = recipient);

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
    FOR UPDATE USING (auth.uid() = recipient OR public.is_admin())
    WITH CHECK (auth.uid() = recipient OR public.is_admin());

-- No DELETE policy: recipients do not erase delivery history; the service role
-- and admins handle cleanup.
DROP POLICY IF EXISTS notifications_admin_all ON public.notifications;
CREATE POLICY notifications_admin_all ON public.notifications
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

COMMIT;
