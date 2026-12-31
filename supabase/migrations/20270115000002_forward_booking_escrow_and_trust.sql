-- Escrow milestone ledger and trust-score path for forward bookings.
-- Apply after 20270115000001_create_forward_bookings.sql, which creates
-- public.forward_bookings, and after 20261231000000_align_schema_with_app.sql,
-- which defines the orders-keyed transactions escrow ledger.
--
-- The existing escrow ledger (public.transactions) is keyed by
-- transactions.order_id UUID UNIQUE NOT NULL, so it cannot host rows for a
-- forward booking that has no orders row. Instead of guessing an order id,
-- this migration adds a bridge ledger, public.forward_booking_escrow, that uses
-- the same status vocabulary ('Locked', 'Released', 'Refunded') and the same
-- lock-on-accept / release-on-complete / refund-on-cancel pattern as
-- create_escrow_transaction() and release_escrow_on_completion(). When a
-- booking is later converted into a real orders row, the settlement code can
-- mirror this bridge row into public.transactions; that linkage is documented,
-- not implemented here, because the conversion is application flow.
--
-- Trust scores follow the existing calculate_farmer_trust_score /
-- calculate_buyer_trust_score signatures and update pattern; the booking-aware
-- variants fold forward_bookings rows (fulfilled -> completion credit,
-- cancelled -> penalty) into the same 50 + completion*40 - penalty*10 score.
--
-- Down/rollback notes (no paired down.sql exists for this migration):
--   DROP TRIGGER IF EXISTS trigger_release_forward_booking_escrow ON public.forward_bookings;
--   DROP TRIGGER IF EXISTS trigger_create_forward_booking_escrow ON public.forward_bookings;
--   DROP TRIGGER IF EXISTS update_forward_booking_escrow_updated_at ON public.forward_booking_escrow;
--   DROP TRIGGER IF EXISTS trigger_update_trust_scores_on_booking ON public.forward_bookings;
--   DROP FUNCTION IF EXISTS public.release_forward_booking_escrow();
--   DROP FUNCTION IF EXISTS public.create_forward_booking_escrow();
--   DROP FUNCTION IF EXISTS public.update_trust_scores_on_booking_change();
--   DROP FUNCTION IF EXISTS public.calculate_buyer_trust_score_with_bookings(UUID);
--   DROP FUNCTION IF EXISTS public.calculate_farmer_trust_score_with_bookings(UUID);
--   DROP POLICY IF EXISTS forward_booking_escrow_admin_all ON public.forward_booking_escrow;
--   DROP POLICY IF EXISTS forward_booking_escrow_select_party ON public.forward_booking_escrow;
--   ALTER TABLE public.forward_booking_escrow DISABLE ROW LEVEL SECURITY;
--   DROP TABLE IF EXISTS public.forward_booking_escrow;

BEGIN;

CREATE TABLE IF NOT EXISTS public.forward_booking_escrow (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID UNIQUE NOT NULL REFERENCES public.forward_bookings(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    status TEXT NOT NULL DEFAULT 'Locked'
        CHECK (status IN ('Locked', 'Released', 'Refunded')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_forward_booking_escrow_status ON public.forward_booking_escrow(status);

-- Lock escrow when a booking is accepted, mirroring create_escrow_transaction().
CREATE OR REPLACE FUNCTION public.create_forward_booking_escrow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' THEN
        INSERT INTO public.forward_booking_escrow (booking_id, amount, status)
        VALUES (NEW.id, ROUND(NEW.quantity * NEW.price_per_unit, 2), 'Locked')
        ON CONFLICT (booking_id) DO NOTHING;
    END IF;
    RETURN NEW;
END;
$$;

-- Release on fulfilment, refund on cancellation, and record the milestone even
-- when no lock row existed, mirroring release_escrow_on_completion().
CREATE OR REPLACE FUNCTION public.release_forward_booking_escrow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'fulfilled' AND OLD.status IS DISTINCT FROM 'fulfilled' THEN
        UPDATE public.forward_booking_escrow
        SET status = 'Released', updated_at = NOW()
        WHERE booking_id = NEW.id AND status = 'Locked';

        INSERT INTO public.forward_booking_escrow (booking_id, amount, status)
        VALUES (NEW.id, ROUND(NEW.quantity * NEW.price_per_unit, 2), 'Released')
        ON CONFLICT (booking_id) DO NOTHING;
    ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
        UPDATE public.forward_booking_escrow
        SET status = 'Refunded', updated_at = NOW()
        WHERE booking_id = NEW.id AND status = 'Locked';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_create_forward_booking_escrow ON public.forward_bookings;
CREATE TRIGGER trigger_create_forward_booking_escrow
AFTER UPDATE OF status ON public.forward_bookings
FOR EACH ROW EXECUTE FUNCTION public.create_forward_booking_escrow();

DROP TRIGGER IF EXISTS trigger_release_forward_booking_escrow ON public.forward_bookings;
CREATE TRIGGER trigger_release_forward_booking_escrow
AFTER UPDATE OF status ON public.forward_bookings
FOR EACH ROW EXECUTE FUNCTION public.release_forward_booking_escrow();

DROP TRIGGER IF EXISTS update_forward_booking_escrow_updated_at ON public.forward_booking_escrow;
CREATE TRIGGER update_forward_booking_escrow_updated_at
BEFORE UPDATE ON public.forward_booking_escrow
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Booking-aware trust scores (same signature and update pattern as the
-- existing order-based trust score functions).
CREATE OR REPLACE FUNCTION public.calculate_farmer_trust_score_with_bookings(p_farmer_id UUID)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_completed INT;
    v_disputed INT;
    v_total INT;
    v_score NUMERIC;
BEGIN
    SELECT
        COUNT(*) FILTER (WHERE d.status = 'Completed'),
        COUNT(*) FILTER (WHERE d.status = 'Disputed'),
        COUNT(*)
    INTO v_completed, v_disputed, v_total
    FROM (
        SELECT o.status AS status
        FROM public.orders o
        JOIN public.produce_listings pl ON pl.id = o.listing_id
        WHERE pl.farmer_id = p_farmer_id
        UNION ALL
        SELECT CASE fb.status
                   WHEN 'fulfilled' THEN 'Completed'
                   WHEN 'cancelled' THEN 'Disputed'
                   ELSE fb.status
               END AS status
        FROM public.forward_bookings fb
        WHERE fb.farmer_id = p_farmer_id
    ) d;

    IF v_total = 0 THEN
        RETURN 50.00;
    END IF;

    v_score := 50.00 + (v_completed::NUMERIC / v_total * 40.00)
                     - (v_disputed::NUMERIC / v_total * 10.00);
    v_score := GREATEST(LEAST(v_score, 100.00), 0.00);

    UPDATE public.farmers
    SET trust_score = ROUND(v_score, 2)
    WHERE farmer_id = p_farmer_id;

    RETURN ROUND(v_score, 2);
END;
$$;

CREATE OR REPLACE FUNCTION public.calculate_buyer_trust_score_with_bookings(p_buyer_id UUID)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_completed INT;
    v_disputed INT;
    v_total INT;
    v_score NUMERIC;
BEGIN
    SELECT
        COUNT(*) FILTER (WHERE d.status = 'Completed'),
        COUNT(*) FILTER (WHERE d.status = 'Disputed'),
        COUNT(*)
    INTO v_completed, v_disputed, v_total
    FROM (
        SELECT o.status AS status
        FROM public.orders o
        WHERE o.buyer_id = p_buyer_id
        UNION ALL
        SELECT CASE fb.status
                   WHEN 'fulfilled' THEN 'Completed'
                   WHEN 'cancelled' THEN 'Disputed'
                   ELSE fb.status
               END AS status
        FROM public.forward_bookings fb
        WHERE fb.buyer_id = p_buyer_id
    ) d;

    IF v_total = 0 THEN
        RETURN 50.00;
    END IF;

    v_score := 50.00 + (v_completed::NUMERIC / v_total * 40.00)
                     - (v_disputed::NUMERIC / v_total * 10.00);
    v_score := GREATEST(LEAST(v_score, 100.00), 0.00);

    UPDATE public.buyers
    SET trust_score = ROUND(v_score, 2)
    WHERE buyer_id = p_buyer_id;

    RETURN ROUND(v_score, 2);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_trust_scores_on_booking_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status IN ('fulfilled', 'cancelled') AND NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.farmer_id IS NOT NULL THEN
            PERFORM public.calculate_farmer_trust_score_with_bookings(NEW.farmer_id);
        END IF;

        PERFORM public.calculate_buyer_trust_score_with_bookings(NEW.buyer_id);
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_update_trust_scores_on_booking ON public.forward_bookings;
CREATE TRIGGER trigger_update_trust_scores_on_booking
AFTER UPDATE OF status ON public.forward_bookings
FOR EACH ROW EXECUTE FUNCTION public.update_trust_scores_on_booking_change();

ALTER TABLE public.forward_booking_escrow ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS forward_booking_escrow_select_party ON public.forward_booking_escrow;
CREATE POLICY forward_booking_escrow_select_party ON public.forward_booking_escrow
    FOR SELECT USING (
        public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.forward_bookings fb
            WHERE fb.id = forward_booking_escrow.booking_id
            AND (
                fb.buyer_id = auth.uid()
                OR fb.farmer_id = auth.uid()
                OR EXISTS (
                    SELECT 1 FROM public.produce_listings pl
                    WHERE pl.id = fb.listing_id
                    AND pl.farmer_id = auth.uid()
                )
            )
        )
    );

-- No insert/update/delete policies: rows are written by the service-role
-- triggers above and by admins. The admin policy mirrors the December
-- alignment style (public.is_admin()) and rls_policies.sql's admin predicate.
DROP POLICY IF EXISTS forward_booking_escrow_admin_all ON public.forward_booking_escrow;
CREATE POLICY forward_booking_escrow_admin_all ON public.forward_booking_escrow
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

COMMIT;
