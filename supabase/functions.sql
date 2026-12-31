-- AgriMart PostgreSQL Functions
-- Atomic operations, triggers, and business logic

-- ============================================================
-- 1. Atomic Stock Reservation Function
-- Prevents double-selling under concurrency using SELECT FOR UPDATE
-- ============================================================
CREATE OR REPLACE FUNCTION reserve_stock(p_listing_id UUID, p_qty NUMERIC)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
    v_avail NUMERIC;
BEGIN
    -- Lock the listing row for update to prevent race conditions
    SELECT qty_avail INTO v_avail
    FROM produce_listings
    WHERE id = p_listing_id
    FOR UPDATE;

    IF v_avail IS NULL THEN
        RAISE EXCEPTION 'Listing not found';
    END IF;

    IF v_avail < p_qty THEN
        RETURN FALSE;
    END IF;

    UPDATE produce_listings
    SET qty_avail = qty_avail - p_qty,
        qty_reserved = qty_reserved + p_qty,
        updated_at = NOW()
    WHERE id = p_listing_id;

    RETURN TRUE;
END;
$$;

-- Function to release reserved stock (e.g., on order cancellation)
CREATE OR REPLACE FUNCTION release_stock(p_listing_id UUID, p_qty NUMERIC)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE produce_listings
    SET qty_avail = qty_avail + p_qty,
        qty_reserved = GREATEST(qty_reserved - p_qty, 0),
        updated_at = NOW()
    WHERE id = p_listing_id;
END;
$$;

-- ============================================================
-- 2. Trust Score Calculation
-- Recalculates trust_score when orders complete or are disputed
-- ============================================================
CREATE OR REPLACE FUNCTION calculate_farmer_trust_score(p_farmer_id UUID)
RETURNS NUMERIC
LANGUAGE plpgsql
AS $$
DECLARE
    v_completed INT;
    v_disputed INT;
    v_total INT;
    v_score NUMERIC;
BEGIN
    SELECT
        COUNT(*) FILTER (WHERE o.status = 'Completed'),
        COUNT(*) FILTER (WHERE o.status = 'Disputed'),
        COUNT(*)
    INTO v_completed, v_disputed, v_total
    FROM orders o
    JOIN produce_listings pl ON pl.id = o.listing_id
    WHERE pl.farmer_id = p_farmer_id;

    IF v_total = 0 THEN
        RETURN 50.00;
    END IF;

    -- Base score: 50 + completion_rate * 40 - dispute_penalty * 10
    v_score := 50.00 + (v_completed::NUMERIC / v_total * 40.00) - (v_disputed::NUMERIC / v_total * 10.00);
    v_score := GREATEST(LEAST(v_score, 100.00), 0.00);

    UPDATE farmers
    SET trust_score = ROUND(v_score, 2)
    WHERE farmer_id = p_farmer_id;

    RETURN ROUND(v_score, 2);
END;
$$;

CREATE OR REPLACE FUNCTION calculate_buyer_trust_score(p_buyer_id UUID)
RETURNS NUMERIC
LANGUAGE plpgsql
AS $$
DECLARE
    v_completed INT;
    v_disputed INT;
    v_total INT;
    v_score NUMERIC;
BEGIN
    SELECT
        COUNT(*) FILTER (WHERE status = 'Completed'),
        COUNT(*) FILTER (WHERE status = 'Disputed'),
        COUNT(*)
    INTO v_completed, v_disputed, v_total
    FROM orders
    WHERE buyer_id = p_buyer_id;

    IF v_total = 0 THEN
        RETURN 50.00;
    END IF;

    v_score := 50.00 + (v_completed::NUMERIC / v_total * 40.00) - (v_disputed::NUMERIC / v_total * 10.00);
    v_score := GREATEST(LEAST(v_score, 100.00), 0.00);

    UPDATE buyers
    SET trust_score = ROUND(v_score, 2)
    WHERE buyer_id = p_buyer_id;

    RETURN ROUND(v_score, 2);
END;
$$;

-- Trigger function to auto-update trust scores
CREATE OR REPLACE FUNCTION update_trust_scores_on_order_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_farmer_id UUID;
BEGIN
    -- Only act on status changes to Completed or Disputed
    IF NEW.status IN ('Completed', 'Disputed') AND NEW.status != OLD.status THEN
        -- Get farmer_id from listing
        SELECT pl.farmer_id INTO v_farmer_id
        FROM produce_listings pl
        WHERE pl.id = NEW.listing_id;

        IF v_farmer_id IS NOT NULL THEN
            PERFORM calculate_farmer_trust_score(v_farmer_id);
        END IF;

        PERFORM calculate_buyer_trust_score(NEW.buyer_id);
    END IF;

    RETURN NEW;
END;
$$;

-- Attach trigger to orders table
DROP TRIGGER IF EXISTS trigger_update_trust_scores ON orders;
CREATE TRIGGER trigger_update_trust_scores
AFTER UPDATE OF status ON orders
FOR EACH ROW
EXECUTE FUNCTION update_trust_scores_on_order_change();

-- ============================================================
-- 3. Order State Machine Validation
-- Enforces valid status transitions at DB level
-- ============================================================
CREATE OR REPLACE FUNCTION validate_order_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Define valid transitions
    IF OLD.status = 'Pending' AND NEW.status NOT IN ('Accepted', 'Disputed') THEN
        RAISE EXCEPTION 'Invalid transition: Pending -> %', NEW.status;
    END IF;

    IF OLD.status = 'Accepted' AND NEW.status NOT IN ('Dispatched', 'Disputed') THEN
        RAISE EXCEPTION 'Invalid transition: Accepted -> %', NEW.status;
    END IF;

    IF OLD.status = 'Dispatched' AND NEW.status NOT IN ('Completed', 'Disputed') THEN
        RAISE EXCEPTION 'Invalid transition: Dispatched -> %', NEW.status;
    END IF;

    IF OLD.status IN ('Completed', 'Disputed') THEN
        RAISE EXCEPTION 'Cannot transition from terminal state: %', OLD.status;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_validate_order_transition ON orders;
CREATE TRIGGER trigger_validate_order_transition
BEFORE UPDATE OF status ON orders
FOR EACH ROW
EXECUTE FUNCTION validate_order_transition();

-- ============================================================
-- 4. Auto-create Transaction on Order Acceptance (Escrow Lock)
-- ============================================================
CREATE OR REPLACE FUNCTION create_escrow_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.status = 'Pending' AND NEW.status = 'Accepted' THEN
        INSERT INTO transactions (order_id, amount, status)
        VALUES (NEW.id, NEW.total_cost, 'Locked');
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_create_escrow ON orders;
CREATE TRIGGER trigger_create_escrow
AFTER UPDATE OF status ON orders
FOR EACH ROW
EXECUTE FUNCTION create_escrow_transaction();

-- ============================================================
-- 5. Auto-release escrow on completion
-- ============================================================
CREATE OR REPLACE FUNCTION release_escrow_on_completion()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.status = 'Dispatched' AND NEW.status = 'Completed' THEN
        UPDATE transactions
        SET status = 'Released', updated_at = NOW()
        WHERE order_id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_release_escrow ON orders;
CREATE TRIGGER trigger_release_escrow
AFTER UPDATE OF status ON orders
FOR EACH ROW
EXECUTE FUNCTION release_escrow_on_completion();

-- ============================================================
-- 6. Refund escrow on dispute resolution
-- ============================================================
CREATE OR REPLACE FUNCTION handle_dispute_resolution()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.status = 'Open' AND NEW.status = 'Resolved' THEN
        -- Resolution logic: 'refund' or 'release'
        IF NEW.resolution = 'refund' THEN
            UPDATE transactions
            SET status = 'Refunded', updated_at = NOW()
            WHERE order_id = NEW.order_id;

            -- Release reserved stock back to available
            PERFORM release_stock(
                (SELECT listing_id FROM orders WHERE id = NEW.order_id),
                (SELECT quantity FROM orders WHERE id = NEW.order_id)
            );
        ELSIF NEW.resolution = 'release' THEN
            UPDATE transactions
            SET status = 'Released', updated_at = NOW()
            WHERE order_id = NEW.order_id;

            -- Mark order as completed
            UPDATE orders
            SET status = 'Completed', updated_at = NOW()
            WHERE id = NEW.order_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_dispute_resolution ON disputes;
CREATE TRIGGER trigger_dispute_resolution
AFTER UPDATE OF status ON disputes
FOR EACH ROW
EXECUTE FUNCTION handle_dispute_resolution();

-- ============================================================
-- 7. Group Buying / Pooling: Auto-convert when threshold met
-- ============================================================
CREATE OR REPLACE FUNCTION check_pool_threshold()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_total_qty NUMERIC;
    v_threshold NUMERIC;
    v_farmer_id UUID;
    v_price NUMERIC;
    v_crop_type VARCHAR;
BEGIN
    IF NEW.quantity > 0 THEN
        -- Get pooling threshold and listing details
        SELECT pl.pooling_threshold, pl.farmer_id, pl.price, pl.crop_type
        INTO v_threshold, v_farmer_id, v_price, v_crop_type
        FROM produce_listings pl
        WHERE pl.id = NEW.listing_id;

        IF v_threshold IS NOT NULL THEN
            -- Sum all contributions
            SELECT COALESCE(SUM(quantity), 0) INTO v_total_qty
            FROM pooled_contributions
            WHERE listing_id = NEW.listing_id;

            -- If threshold met, create a pooled order
            IF v_total_qty >= v_threshold THEN
                INSERT INTO orders (buyer_id, listing_id, quantity, total_cost, is_pooled, status)
                VALUES (NEW.buyer_id, NEW.listing_id, v_total_qty, v_total_qty * v_price, TRUE, 'Pending');

                -- Reserve stock for the full pooled quantity
                PERFORM reserve_stock(NEW.listing_id, v_total_qty);

                -- Disable pooling on listing
                UPDATE produce_listings
                SET pooling_enabled = FALSE, updated_at = NOW()
                WHERE id = NEW.listing_id;

                -- Clear contributions (optional: keep for audit)
                DELETE FROM pooled_contributions WHERE listing_id = NEW.listing_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_check_pool_threshold ON pooled_contributions;
CREATE TRIGGER trigger_check_pool_threshold
AFTER INSERT ON pooled_contributions
FOR EACH ROW
EXECUTE FUNCTION check_pool_threshold();

-- ============================================================
-- 8. Updated_at auto-update trigger (generic)
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- Apply to tables with updated_at
DROP TRIGGER IF EXISTS update_produce_listings_updated_at ON produce_listings;
CREATE TRIGGER update_produce_listings_updated_at
BEFORE UPDATE ON produce_listings
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_orders_updated_at ON orders;
CREATE TRIGGER update_orders_updated_at
BEFORE UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_transports_updated_at ON transports;
CREATE TRIGGER update_transports_updated_at
BEFORE UPDATE ON transports
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_transactions_updated_at ON transactions;
CREATE TRIGGER update_transactions_updated_at
BEFORE UPDATE ON transactions
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- 9. Admin role helper (standalone counterpart of the helper in
--    migrations/20261231000000_align_schema_with_app.sql)
-- ============================================================
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM users
        WHERE id = auth.uid() AND role = 'admin'
    );
$$;

-- ============================================================
-- 10. Forward bookings: fill farmer_id from the listing,
--     mirroring prepare_order_row()
-- ============================================================
CREATE OR REPLACE FUNCTION prepare_forward_booking_row()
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
        FROM produce_listings pl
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

DROP TRIGGER IF EXISTS trg_prepare_forward_booking_row ON forward_bookings;
CREATE TRIGGER trg_prepare_forward_booking_row
BEFORE INSERT ON forward_bookings
FOR EACH ROW EXECUTE FUNCTION prepare_forward_booking_row();

DROP TRIGGER IF EXISTS update_forward_bookings_updated_at ON forward_bookings;
CREATE TRIGGER update_forward_bookings_updated_at
BEFORE UPDATE ON forward_bookings
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_forward_booking_escrow_updated_at ON forward_booking_escrow;
CREATE TRIGGER update_forward_booking_escrow_updated_at
BEFORE UPDATE ON forward_booking_escrow
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- 11. Forward booking escrow bridge.
-- The transactions escrow ledger is keyed by orders.order_id (UNIQUE NOT
-- NULL), so bookings without an orders row cannot live there. The bridge
-- ledger forward_booking_escrow reuses the Locked/Released/Refunded states
-- and the lock/release/refund timing of the order escrow triggers above.
-- When settlement code converts a booking into an orders row, it should
-- mirror this bridge row into transactions; that linkage is documented
-- rather than implemented because the conversion is application flow.
-- ============================================================
CREATE OR REPLACE FUNCTION create_forward_booking_escrow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' THEN
        INSERT INTO forward_booking_escrow (booking_id, amount, status)
        VALUES (NEW.id, ROUND(NEW.quantity * NEW.price_per_unit, 2), 'Locked')
        ON CONFLICT (booking_id) DO NOTHING;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_create_forward_booking_escrow ON forward_bookings;
CREATE TRIGGER trigger_create_forward_booking_escrow
AFTER UPDATE OF status ON forward_bookings
FOR EACH ROW EXECUTE FUNCTION create_forward_booking_escrow();

CREATE OR REPLACE FUNCTION release_forward_booking_escrow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'fulfilled' AND OLD.status IS DISTINCT FROM 'fulfilled' THEN
        UPDATE forward_booking_escrow
        SET status = 'Released', updated_at = NOW()
        WHERE booking_id = NEW.id AND status = 'Locked';

        INSERT INTO forward_booking_escrow (booking_id, amount, status)
        VALUES (NEW.id, ROUND(NEW.quantity * NEW.price_per_unit, 2), 'Released')
        ON CONFLICT (booking_id) DO NOTHING;
    ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
        UPDATE forward_booking_escrow
        SET status = 'Refunded', updated_at = NOW()
        WHERE booking_id = NEW.id AND status = 'Locked';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_release_forward_booking_escrow ON forward_bookings;
CREATE TRIGGER trigger_release_forward_booking_escrow
AFTER UPDATE OF status ON forward_bookings
FOR EACH ROW EXECUTE FUNCTION release_forward_booking_escrow();

-- ============================================================
-- 12. Booking-aware trust scores. Same signatures and update
--     pattern as calculate_farmer_trust_score /
--     calculate_buyer_trust_score, folding forward bookings
--     (fulfilled -> completion credit, cancelled -> penalty)
--     into the same 50 + completion*40 - penalty*10 score.
-- ============================================================
CREATE OR REPLACE FUNCTION calculate_farmer_trust_score_with_bookings(p_farmer_id UUID)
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
        FROM orders o
        JOIN produce_listings pl ON pl.id = o.listing_id
        WHERE pl.farmer_id = p_farmer_id
        UNION ALL
        SELECT CASE fb.status
                   WHEN 'fulfilled' THEN 'Completed'
                   WHEN 'cancelled' THEN 'Disputed'
                   ELSE fb.status
               END AS status
        FROM forward_bookings fb
        WHERE fb.farmer_id = p_farmer_id
    ) d;

    IF v_total = 0 THEN
        RETURN 50.00;
    END IF;

    v_score := 50.00 + (v_completed::NUMERIC / v_total * 40.00)
                     - (v_disputed::NUMERIC / v_total * 10.00);
    v_score := GREATEST(LEAST(v_score, 100.00), 0.00);

    UPDATE farmers
    SET trust_score = ROUND(v_score, 2)
    WHERE farmer_id = p_farmer_id;

    RETURN ROUND(v_score, 2);
END;
$$;

CREATE OR REPLACE FUNCTION calculate_buyer_trust_score_with_bookings(p_buyer_id UUID)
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
        FROM orders o
        WHERE o.buyer_id = p_buyer_id
        UNION ALL
        SELECT CASE fb.status
                   WHEN 'fulfilled' THEN 'Completed'
                   WHEN 'cancelled' THEN 'Disputed'
                   ELSE fb.status
               END AS status
        FROM forward_bookings fb
        WHERE fb.buyer_id = p_buyer_id
    ) d;

    IF v_total = 0 THEN
        RETURN 50.00;
    END IF;

    v_score := 50.00 + (v_completed::NUMERIC / v_total * 40.00)
                     - (v_disputed::NUMERIC / v_total * 10.00);
    v_score := GREATEST(LEAST(v_score, 100.00), 0.00);

    UPDATE buyers
    SET trust_score = ROUND(v_score, 2)
    WHERE buyer_id = p_buyer_id;

    RETURN ROUND(v_score, 2);
END;
$$;

CREATE OR REPLACE FUNCTION update_trust_scores_on_booking_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status IN ('fulfilled', 'cancelled') AND NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.farmer_id IS NOT NULL THEN
            PERFORM calculate_farmer_trust_score_with_bookings(NEW.farmer_id);
        END IF;

        PERFORM calculate_buyer_trust_score_with_bookings(NEW.buyer_id);
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_update_trust_scores_on_booking ON forward_bookings;
CREATE TRIGGER trigger_update_trust_scores_on_booking
AFTER UPDATE OF status ON forward_bookings
FOR EACH ROW EXECUTE FUNCTION update_trust_scores_on_booking_change();

-- ============================================================
-- 13. Notifications: self-service updates may only flip `read`
-- ============================================================
CREATE OR REPLACE FUNCTION check_notification_self_service()
RETURNS TRIGGER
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

DROP TRIGGER IF EXISTS check_notification_self_service ON notifications;
CREATE TRIGGER check_notification_self_service
BEFORE UPDATE ON notifications
FOR EACH ROW EXECUTE FUNCTION check_notification_self_service();

-- ============================================================
-- 14. KYC documents: review fields are admin-only, verification
--     flips farmers.is_verified / buyers.is_verified
-- ============================================================
CREATE OR REPLACE FUNCTION check_kyc_self_service()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon')
       AND NOT public.is_admin()
       AND (TG_OP = 'INSERT' OR NEW.user_id = auth.uid()) THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.status IS DISTINCT FROM 'pending'
               OR NEW.review_reason IS NOT NULL
               OR NEW.reviewed_by IS NOT NULL
               OR NEW.reviewed_at IS NOT NULL THEN
                RAISE EXCEPTION 'KYC submissions start as pending until reviewed'
                USING ERRCODE = '42501';
            END IF;
        ELSIF NEW.status IS DISTINCT FROM OLD.status
              OR NEW.document_type IS DISTINCT FROM OLD.document_type
              OR NEW.reference IS DISTINCT FROM OLD.reference
              OR NEW.user_id IS DISTINCT FROM OLD.user_id
              OR NEW.review_reason IS DISTINCT FROM OLD.review_reason
              OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
              OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
            RAISE EXCEPTION 'KYC documents are reviewed by admins only'
            USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_kyc_self_service ON kyc_documents;
CREATE TRIGGER check_kyc_self_service
BEFORE INSERT OR UPDATE ON kyc_documents
FOR EACH ROW EXECUTE FUNCTION check_kyc_self_service();

CREATE OR REPLACE FUNCTION sync_kyc_verification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role TEXT;
BEGIN
    IF NEW.status = 'verified' AND OLD.status IS DISTINCT FROM 'verified' THEN
        SELECT u.role INTO v_role
        FROM users u
        WHERE u.id = NEW.user_id;

        IF v_role = 'farmer' THEN
            UPDATE farmers
            SET is_verified = TRUE
            WHERE farmer_id = NEW.user_id;
        ELSIF v_role = 'buyer' THEN
            UPDATE buyers
            SET is_verified = TRUE
            WHERE buyer_id = NEW.user_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_sync_kyc_verification ON kyc_documents;
CREATE TRIGGER trigger_sync_kyc_verification
AFTER UPDATE OF status ON kyc_documents
FOR EACH ROW EXECUTE FUNCTION sync_kyc_verification();

-- ============================================================
-- 15. Price insights cache refresh (service role only)
-- ============================================================
CREATE OR REPLACE FUNCTION refresh_price_insights(p_crop TEXT, p_district TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rows INT;
    v_median NUMERIC;
    v_min NUMERIC;
    v_max NUMERIC;
BEGIN
    IF current_user <> 'service_role'
       AND COALESCE(current_setting('role', TRUE), '') <> 'service_role' THEN
        RAISE EXCEPTION 'refresh_price_insights may only run with the service role'
        USING ERRCODE = '42501';
    END IF;

    SELECT COUNT(*),
           MIN(pl.price),
           MAX(pl.price),
           ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY pl.price))::NUMERIC, 2)
    INTO v_rows, v_min, v_max, v_median
    FROM produce_listings pl
    WHERE pl.crop_type IS NOT DISTINCT FROM p_crop
      AND pl.district IS NOT DISTINCT FROM p_district
      AND pl.is_active = TRUE;

    IF v_rows = 0 THEN
        DELETE FROM price_insights_cache
        WHERE crop_type IS NOT DISTINCT FROM p_crop
          AND district IS NOT DISTINCT FROM p_district;
        RETURN;
    END IF;

    INSERT INTO price_insights_cache
        (crop_type, district, median_price, min_price, max_price, computed_at)
    VALUES (p_crop, p_district, v_median, v_min, v_max, NOW())
    ON CONFLICT (crop_type, district) DO UPDATE
    SET median_price = EXCLUDED.median_price,
        min_price = EXCLUDED.min_price,
        max_price = EXCLUDED.max_price,
        computed_at = EXCLUDED.computed_at;
END;
$$;

REVOKE EXECUTE ON FUNCTION refresh_price_insights(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION refresh_price_insights(TEXT, TEXT) TO service_role;
-- ============================================================
-- Payments / transport / notifications / credit (20270116 batch)
-- Mirrors migrations 20270116000001..05 for standalone installs.
-- ============================================================
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS touch_payout_requests_updated_at ON public.payout_requests;
CREATE TRIGGER touch_payout_requests_updated_at
BEFORE UPDATE ON public.payout_requests FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_transport_jobs_updated_at ON public.transport_jobs;
CREATE TRIGGER touch_transport_jobs_updated_at
BEFORE UPDATE ON public.transport_jobs FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_transport_offers_updated_at ON public.transport_offers;
CREATE TRIGGER touch_transport_offers_updated_at
BEFORE UPDATE ON public.transport_offers FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_transporter_profiles_updated_at ON public.transporter_profiles;
CREATE TRIGGER touch_transporter_profiles_updated_at
BEFORE UPDATE ON public.transporter_profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER touch_push_subscriptions_updated_at
BEFORE UPDATE ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER touch_notification_preferences_updated_at
BEFORE UPDATE ON public.notification_preferences FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

-- Widened notification guard covering link/metadata (overrides the earlier
-- definition in this file for standalone installs).
CREATE OR REPLACE FUNCTION public.check_notification_self_service()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon')
       AND NOT public.is_admin()
       AND NEW.recipient = auth.uid() THEN
        IF NEW.title IS DISTINCT FROM OLD.title
           OR NEW.body IS DISTINCT FROM OLD.body
           OR NEW.type IS DISTINCT FROM OLD.type
           OR NEW.link IS DISTINCT FROM OLD.link
           OR NEW.metadata IS DISTINCT FROM OLD.metadata
           OR NEW.recipient IS DISTINCT FROM OLD.recipient THEN
            RAISE EXCEPTION 'Notifications can only be marked read by their recipient'
            USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    v_table TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        FOREACH v_table IN ARRAY ARRAY[
            'orders', 'transports', 'transport_jobs', 'transport_offers',
            'transport_locations', 'transactions', 'payout_requests',
            'notifications', 'forward_bookings', 'pooled_listings',
            'produce_listings', 'credit_scores'
        ]
        LOOP
            BEGIN
                EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
            EXCEPTION WHEN duplicate_object THEN NULL;
            END;
        END LOOP;
    END IF;
END $$;
