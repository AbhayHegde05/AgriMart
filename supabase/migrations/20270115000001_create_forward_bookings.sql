-- Create forward_bookings (advance crop contracts between buyers and farmers).
-- Apply after 20261231000000_align_schema_with_app.sql and
-- 20261231000001_google_role_selection.sql. Requires the aligned columns
-- users.email/updated_at, farmers/buyers profile tables and produce_listings.
-- Safe to re-run: tables, triggers and policies are created idempotently.
--
-- Down/rollback notes (no paired down.sql exists for this migration):
--   DROP TRIGGER IF EXISTS trg_prepare_forward_booking_row ON public.forward_bookings;
--   DROP FUNCTION IF EXISTS public.prepare_forward_booking_row();
--   DROP TRIGGER IF EXISTS update_forward_bookings_updated_at ON public.forward_bookings;
--   DROP POLICY IF EXISTS forward_bookings_admin_all ON public.forward_bookings;
--   DROP POLICY IF EXISTS forward_bookings_delete_own ON public.forward_bookings;
--   DROP POLICY IF EXISTS forward_bookings_update_party ON public.forward_bookings;
--   DROP POLICY IF EXISTS forward_bookings_insert_buyer ON public.forward_bookings;
--   DROP POLICY IF EXISTS forward_bookings_select_party ON public.forward_bookings;
--   ALTER TABLE public.forward_bookings DISABLE ROW LEVEL SECURITY;
--   DROP TABLE IF EXISTS public.forward_bookings;

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.forward_bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id UUID NOT NULL REFERENCES public.buyers(buyer_id) ON DELETE CASCADE,
    farmer_id UUID REFERENCES public.farmers(farmer_id) ON DELETE SET NULL,
    listing_id UUID REFERENCES public.produce_listings(id) ON DELETE SET NULL,
    crop_type TEXT NOT NULL,
    quantity NUMERIC(10, 2) NOT NULL CHECK (quantity > 0),
    unit TEXT NOT NULL,
    price_per_unit NUMERIC(10, 2) NOT NULL CHECK (price_per_unit >= 0),
    delivery_window_start DATE,
    delivery_window_end DATE,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'requested'
        CHECK (status IN ('requested', 'accepted', 'rejected', 'fulfilled', 'cancelled')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT forward_bookings_window_check
        CHECK (delivery_window_start IS NULL OR delivery_window_end IS NULL
               OR delivery_window_end >= delivery_window_start)
);

CREATE INDEX IF NOT EXISTS idx_forward_bookings_buyer ON public.forward_bookings(buyer_id);
CREATE INDEX IF NOT EXISTS idx_forward_bookings_farmer ON public.forward_bookings(farmer_id);
CREATE INDEX IF NOT EXISTS idx_forward_bookings_status ON public.forward_bookings(status);

-- Fill farmer_id from the referenced listing when the app does not supply it,
-- mirroring public.prepare_order_row() for orders.
CREATE OR REPLACE FUNCTION public.prepare_forward_booking_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_farmer UUID;
    v_price NUMERIC;
BEGIN
    IF NEW.listing_id IS NOT NULL THEN
        SELECT pl.farmer_id, pl.price
        INTO v_farmer, v_price
        FROM public.produce_listings pl
        WHERE pl.id = NEW.listing_id;

        IF NEW.farmer_id IS NULL AND v_farmer IS NOT NULL THEN
            NEW.farmer_id := v_farmer;
        END IF;

        IF NEW.price_per_unit IS NULL AND v_price IS NOT NULL THEN
            NEW.price_per_unit := v_price;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prepare_forward_booking_row ON public.forward_bookings;
CREATE TRIGGER trg_prepare_forward_booking_row
BEFORE INSERT ON public.forward_bookings
FOR EACH ROW EXECUTE FUNCTION public.prepare_forward_booking_row();

DROP TRIGGER IF EXISTS update_forward_bookings_updated_at ON public.forward_bookings;
CREATE TRIGGER update_forward_bookings_updated_at
BEFORE UPDATE ON public.forward_bookings
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.forward_bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS forward_bookings_select_party ON public.forward_bookings;
CREATE POLICY forward_bookings_select_party ON public.forward_bookings
    FOR SELECT USING (
        auth.uid() = buyer_id
        OR auth.uid() = farmer_id
        OR public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.produce_listings pl
            WHERE pl.id = forward_bookings.listing_id
            AND pl.farmer_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS forward_bookings_insert_buyer ON public.forward_bookings;
CREATE POLICY forward_bookings_insert_buyer ON public.forward_bookings
    FOR INSERT WITH CHECK (auth.uid() = buyer_id);

DROP POLICY IF EXISTS forward_bookings_update_party ON public.forward_bookings;
CREATE POLICY forward_bookings_update_party ON public.forward_bookings
    FOR UPDATE
    USING (
        auth.uid() = buyer_id
        OR auth.uid() = farmer_id
        OR public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.produce_listings pl
            WHERE pl.id = forward_bookings.listing_id
            AND pl.farmer_id = auth.uid()
        )
    )
    WITH CHECK (
        auth.uid() = buyer_id
        OR auth.uid() = farmer_id
        OR public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.produce_listings pl
            WHERE pl.id = forward_bookings.listing_id
            AND pl.farmer_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS forward_bookings_delete_own ON public.forward_bookings;
CREATE POLICY forward_bookings_delete_own ON public.forward_bookings
    FOR DELETE USING (auth.uid() = buyer_id OR public.is_admin());

DROP POLICY IF EXISTS forward_bookings_admin_all ON public.forward_bookings;
CREATE POLICY forward_bookings_admin_all ON public.forward_bookings
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

COMMIT;
