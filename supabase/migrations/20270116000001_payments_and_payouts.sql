-- Razorpay gateway ledger extensions, webhook audit log and payout scheduling.
-- Apply after 20270115000006_create_price_insights_cache.sql (and the December
-- alignment pair). Extends public.transactions instead of forking the escrow
-- ledger: checkout orders store razorpay_order_id there, capture sets
-- razorpay_payment_id/paid_at, refunds set refund_*.
-- Safe to re-run: columns, tables, triggers and policies are idempotent.
--
-- Down/rollback notes:
--   DROP TRIGGER IF EXISTS check_payout_self_service ON public.payout_requests;
--   DROP FUNCTION IF EXISTS public.check_payout_self_service();
--   DROP TRIGGER IF EXISTS touch_payout_requests_updated_at ON public.payout_requests;
--   ALTER PUBLICATION supabase_realtime DROP TABLE public.payout_requests; -- if a member
--   DROP TABLE IF EXISTS public.payout_requests;
--   DROP TABLE IF EXISTS public.payment_events;
--   ALTER TABLE public.transactions DROP COLUMN IF EXISTS paid_at,
--     DROP COLUMN IF EXISTS refund_amount, DROP COLUMN IF EXISTS refund_id,
--     DROP COLUMN IF EXISTS currency;

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'INR';
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS refund_id VARCHAR(100);
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.payment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL DEFAULT 'razorpay',
    event_id TEXT NOT NULL,
    event_type TEXT,
    razorpay_payment_id VARCHAR(100),
    razorpay_order_id VARCHAR(100),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    processed_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT payment_events_provider_event_unique UNIQUE (provider, event_id)
);
CREATE INDEX IF NOT EXISTS idx_payment_events_payment ON public.payment_events(razorpay_payment_id);

CREATE TABLE IF NOT EXISTS public.payout_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'processing', 'paid', 'failed', 'cancelled')),
    scheduled_for DATE NOT NULL,
    payout_mode TEXT NOT NULL DEFAULT 'bank' CHECK (payout_mode IN ('bank', 'upi')),
    destination_label TEXT,
    account_holder TEXT,
    account_number TEXT,
    ifsc TEXT,
    bank_name TEXT,
    upi_id TEXT,
    razorpay_payout_id VARCHAR(100),
    failure_reason TEXT,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payout_requests_farmer ON public.payout_requests(farmer_id);
CREATE INDEX IF NOT EXISTS idx_payout_requests_due
    ON public.payout_requests(scheduled_for) WHERE status = 'scheduled';
CREATE INDEX IF NOT EXISTS idx_payout_requests_razorpay ON public.payout_requests(razorpay_payout_id);

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS touch_payout_requests_updated_at ON public.payout_requests;
CREATE TRIGGER touch_payout_requests_updated_at
BEFORE UPDATE ON public.payout_requests
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Self-service guard (policies cannot limit which columns an UPDATE touches):
-- a farmer scheduling/cancelling through the browser client may only create
-- 'scheduled' rows and cancel their own scheduled row. Processing, marking
-- paid and editing destinations stay with the service role / admins.
CREATE OR REPLACE FUNCTION public.check_payout_self_service()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon') AND NOT public.is_admin() THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.farmer_id <> auth.uid() OR NEW.status IS DISTINCT FROM 'scheduled' THEN
                RAISE EXCEPTION 'Payouts start as scheduled for their owner' USING ERRCODE = '42501';
            END IF;
        ELSIF NEW.farmer_id = auth.uid() THEN
            IF NOT (NEW.status = 'cancelled' AND OLD.status = 'scheduled')
               OR NEW.amount IS DISTINCT FROM OLD.amount
               OR NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for
               OR NEW.account_number IS DISTINCT FROM OLD.account_number
               OR NEW.upi_id IS DISTINCT FROM OLD.upi_id THEN
                RAISE EXCEPTION 'Scheduled payouts can only be cancelled by their owner' USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_payout_self_service ON public.payout_requests;
CREATE TRIGGER check_payout_self_service
BEFORE INSERT OR UPDATE ON public.payout_requests
FOR EACH ROW EXECUTE FUNCTION public.check_payout_self_service();

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payout_requests_select_own ON public.payout_requests;
CREATE POLICY payout_requests_select_own ON public.payout_requests
    FOR SELECT USING (farmer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS payout_requests_insert_own ON public.payout_requests;
CREATE POLICY payout_requests_insert_own ON public.payout_requests
    FOR INSERT WITH CHECK (farmer_id = auth.uid() AND status = 'scheduled');

DROP POLICY IF EXISTS payout_requests_update_own ON public.payout_requests;
CREATE POLICY payout_requests_update_own ON public.payout_requests
    FOR UPDATE USING (farmer_id = auth.uid() OR public.is_admin())
    WITH CHECK (farmer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS payout_requests_admin_all ON public.payout_requests;
CREATE POLICY payout_requests_admin_all ON public.payout_requests
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Webhook audit rows are service-role writes; admins may read them.
DROP POLICY IF EXISTS payment_events_admin_select ON public.payment_events;
CREATE POLICY payment_events_admin_select ON public.payment_events
    FOR SELECT USING (public.is_admin());

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.payout_requests;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
    END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

COMMIT;
