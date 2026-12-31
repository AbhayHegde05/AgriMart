-- Transport marketplace (jobs/offers/transporter profiles) and live tracking
-- (GPS pings + last-fix columns on the existing transports row).
-- Apply after 20270116000001_payments_and_payouts.sql. Safe to re-run.
--
-- Down/rollback notes:
--   DROP TABLE IF EXISTS public.transport_locations;
--   DROP TABLE IF EXISTS public.transport_offers;
--   DROP TABLE IF EXISTS public.transporter_profiles;
--   DROP TABLE IF EXISTS public.transport_jobs;
--   ALTER TABLE public.transports DROP COLUMN IF EXISTS driver_phone,
--     DROP COLUMN IF EXISTS destination, DROP COLUMN IF EXISTS origin,
--     DROP COLUMN IF EXISTS last_location_at, DROP COLUMN IF EXISTS current_lng,
--     DROP COLUMN IF EXISTS current_lat, DROP COLUMN IF EXISTS transporter_id,
--     DROP COLUMN IF EXISTS job_id;

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.transport_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    posted_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,
    vehicle_type TEXT,
    capacity_kg NUMERIC(12, 2),
    scheduled_for DATE,
    expected_price NUMERIC(12, 2),
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'assigned', 'in_transit', 'delivered', 'cancelled')),
    assigned_transporter_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    assigned_offer_id UUID,
    transport_id UUID,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transport_jobs_status ON public.transport_jobs(status);
CREATE INDEX IF NOT EXISTS idx_transport_jobs_poster ON public.transport_jobs(posted_by);
CREATE INDEX IF NOT EXISTS idx_transport_jobs_order ON public.transport_jobs(order_id);

CREATE TABLE IF NOT EXISTS public.transporter_profiles (
    user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    vehicle_type TEXT,
    plate_num VARCHAR(30),
    capacity_kg NUMERIC(12, 2),
    phone VARCHAR(30),
    service_area TEXT,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transport_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES public.transport_jobs(id) ON DELETE CASCADE,
    transporter_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    vehicle_type TEXT,
    plate_num VARCHAR(30),
    driver_name TEXT,
    driver_phone VARCHAR(30),
    eta_hours NUMERIC(8, 2),
    message TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transport_offers_job ON public.transport_offers(job_id);
CREATE INDEX IF NOT EXISTS idx_transport_offers_transporter ON public.transport_offers(transporter_id);

ALTER TABLE public.transport_jobs ADD COLUMN IF NOT EXISTS transport_id UUID;
ALTER TABLE public.transports ADD COLUMN IF NOT EXISTS job_id UUID REFERENCES public.transport_jobs(id) ON DELETE SET NULL;
ALTER TABLE public.transports ADD COLUMN IF NOT EXISTS transporter_id UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.transports ADD COLUMN IF NOT EXISTS current_lat NUMERIC(9, 6);
ALTER TABLE public.transports ADD COLUMN IF NOT EXISTS current_lng NUMERIC(10, 6);
ALTER TABLE public.transports ADD COLUMN IF NOT EXISTS last_location_at TIMESTAMPTZ;
ALTER TABLE public.transports ADD COLUMN IF NOT EXISTS origin TEXT;
ALTER TABLE public.transports ADD COLUMN IF NOT EXISTS destination TEXT;
ALTER TABLE public.transports ADD COLUMN IF NOT EXISTS driver_phone VARCHAR(30);

ALTER TABLE public.transport_jobs DROP CONSTRAINT IF EXISTS transport_jobs_transport_fk;
ALTER TABLE public.transport_jobs ADD CONSTRAINT transport_jobs_transport_fk
    FOREIGN KEY (transport_id) REFERENCES public.transports(id) ON DELETE SET NULL;
ALTER TABLE public.transport_jobs DROP CONSTRAINT IF EXISTS transport_jobs_offer_fk;
ALTER TABLE public.transport_jobs ADD CONSTRAINT transport_jobs_offer_fk
    FOREIGN KEY (assigned_offer_id) REFERENCES public.transport_offers(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.transport_locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transport_id UUID REFERENCES public.transports(id) ON DELETE CASCADE,
    job_id UUID REFERENCES public.transport_jobs(id) ON DELETE CASCADE,
    lat NUMERIC(9, 6) NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng NUMERIC(10, 6) NOT NULL CHECK (lng BETWEEN -180 AND 180),
    speed_kmh NUMERIC(7, 2),
    heading NUMERIC(6, 2),
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('driver_app', 'manual', 'browser')),
    recorded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    recorded_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transport_locations_transport
    ON public.transport_locations(transport_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_transport_locations_job
    ON public.transport_locations(job_id, recorded_at DESC);

-- touch_updated_at() is created by 20270116000001; recreate defensively.
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS touch_transport_jobs_updated_at ON public.transport_jobs;
CREATE TRIGGER touch_transport_jobs_updated_at
BEFORE UPDATE ON public.transport_jobs FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_transport_offers_updated_at ON public.transport_offers;
CREATE TRIGGER touch_transport_offers_updated_at
BEFORE UPDATE ON public.transport_offers FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_transporter_profiles_updated_at ON public.transporter_profiles;
CREATE TRIGGER touch_transporter_profiles_updated_at
BEFORE UPDATE ON public.transporter_profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Assignment fields, offer acceptance and prices are backend/admin writes;
-- browser clients may only post own jobs/offers and withdraw own offers.
CREATE OR REPLACE FUNCTION public.check_transport_job_self_service()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon')
       AND NOT public.is_admin()
       AND NEW.posted_by = auth.uid() THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.status IS DISTINCT FROM 'open'
               OR NEW.assigned_transporter_id IS NOT NULL
               OR NEW.assigned_offer_id IS NOT NULL
               OR NEW.transport_id IS NOT NULL THEN
                RAISE EXCEPTION 'Jobs start open and unassigned' USING ERRCODE = '42501';
            END IF;
        ELSIF NEW.assigned_transporter_id IS DISTINCT FROM OLD.assigned_transporter_id
              OR NEW.assigned_offer_id IS DISTINCT FROM OLD.assigned_offer_id
              OR NEW.transport_id IS DISTINCT FROM OLD.transport_id
              OR NEW.posted_by IS DISTINCT FROM OLD.posted_by THEN
            RAISE EXCEPTION 'Job assignment is handled by the accepted offer flow' USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_transport_job_self_service ON public.transport_jobs;
CREATE TRIGGER check_transport_job_self_service
BEFORE INSERT OR UPDATE ON public.transport_jobs
FOR EACH ROW EXECUTE FUNCTION public.check_transport_job_self_service();

CREATE OR REPLACE FUNCTION public.check_transport_offer_self_service()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon') AND NOT public.is_admin() THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.transporter_id <> auth.uid() OR NEW.status IS DISTINCT FROM 'pending' THEN
                RAISE EXCEPTION 'Offers start pending for their transporter' USING ERRCODE = '42501';
            END IF;
        ELSIF NEW.transporter_id = auth.uid() THEN
            IF NOT (NEW.status = 'withdrawn' AND OLD.status = 'pending')
               OR NEW.price IS DISTINCT FROM OLD.price
               OR NEW.job_id IS DISTINCT FROM OLD.job_id THEN
                RAISE EXCEPTION 'Transporters can only withdraw their own pending offers' USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_transport_offer_self_service ON public.transport_offers;
CREATE TRIGGER check_transport_offer_self_service
BEFORE INSERT OR UPDATE ON public.transport_offers
FOR EACH ROW EXECUTE FUNCTION public.check_transport_offer_self_service();

ALTER TABLE public.transport_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS transport_jobs_select_party_or_open ON public.transport_jobs;
CREATE POLICY transport_jobs_select_party_or_open ON public.transport_jobs
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR status = 'open'
        OR posted_by = auth.uid()
        OR assigned_transporter_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.orders o
            JOIN public.produce_listings pl ON pl.id = o.listing_id
            WHERE o.id = transport_jobs.order_id
              AND (o.buyer_id = auth.uid() OR pl.farmer_id = auth.uid())
        )
    );

DROP POLICY IF EXISTS transport_jobs_insert_own ON public.transport_jobs;
CREATE POLICY transport_jobs_insert_own ON public.transport_jobs
    FOR INSERT WITH CHECK (posted_by = auth.uid());

DROP POLICY IF EXISTS transport_jobs_update_poster ON public.transport_jobs;
CREATE POLICY transport_jobs_update_poster ON public.transport_jobs
    FOR UPDATE USING (posted_by = auth.uid() OR public.is_admin())
    WITH CHECK (posted_by = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS transport_jobs_admin_all ON public.transport_jobs;
CREATE POLICY transport_jobs_admin_all ON public.transport_jobs
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS transport_offers_select_party ON public.transport_offers;
CREATE POLICY transport_offers_select_party ON public.transport_offers
    FOR SELECT USING (
        public.is_admin()
        OR transporter_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.transport_jobs j WHERE j.id = transport_offers.job_id AND j.posted_by = auth.uid())
    );

DROP POLICY IF EXISTS transport_offers_insert_own ON public.transport_offers;
CREATE POLICY transport_offers_insert_own ON public.transport_offers
    FOR INSERT WITH CHECK (
        transporter_id = auth.uid()
        AND EXISTS (SELECT 1 FROM public.transport_jobs j WHERE j.id = transport_offers.job_id AND j.status = 'open')
    );

DROP POLICY IF EXISTS transport_offers_update_own ON public.transport_offers;
CREATE POLICY transport_offers_update_own ON public.transport_offers
    FOR UPDATE USING (transporter_id = auth.uid() OR public.is_admin())
    WITH CHECK (transporter_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS transport_offers_admin_all ON public.transport_offers;
CREATE POLICY transport_offers_admin_all ON public.transport_offers
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS transporter_profiles_select_authenticated ON public.transporter_profiles;
CREATE POLICY transporter_profiles_select_authenticated ON public.transporter_profiles
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS transporter_profiles_insert_own ON public.transporter_profiles;
CREATE POLICY transporter_profiles_insert_own ON public.transporter_profiles
    FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS transporter_profiles_update_own ON public.transporter_profiles;
CREATE POLICY transporter_profiles_update_own ON public.transporter_profiles
    FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
    WITH CHECK (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS transporter_profiles_admin_all ON public.transporter_profiles;
CREATE POLICY transporter_profiles_admin_all ON public.transporter_profiles
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS transport_locations_select_party ON public.transport_locations;
CREATE POLICY transport_locations_select_party ON public.transport_locations
    FOR SELECT USING (
        public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.transport_jobs j
            WHERE j.id = transport_locations.job_id
              AND (j.posted_by = auth.uid() OR j.assigned_transporter_id = auth.uid())
        )
        OR EXISTS (
            SELECT 1 FROM public.transports t
            JOIN public.orders o ON o.id = t.order_id
            JOIN public.produce_listings pl ON pl.id = o.listing_id
            WHERE t.id = transport_locations.transport_id
              AND (o.buyer_id = auth.uid() OR pl.farmer_id = auth.uid() OR t.transporter_id = auth.uid())
        )
    );

DROP POLICY IF EXISTS transport_locations_insert_own ON public.transport_locations;
CREATE POLICY transport_locations_insert_own ON public.transport_locations
    FOR INSERT WITH CHECK (recorded_by = auth.uid());

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.transport_jobs, public.transport_offers, public.transport_locations, public.transports;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
    END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

COMMIT;
