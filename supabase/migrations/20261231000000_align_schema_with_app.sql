-- Align an existing AgriMart Supabase project with the current application.
-- Intended for projects that only have the early 20260810 baseline migrations applied.
-- Safe to re-run: columns, indexes, functions, triggers and policies are idempotent.

BEGIN;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. TABLES / COLUMNS
-- ============================================================

-- USERS
ALTER TABLE public.users ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.users ALTER COLUMN updated_at SET DEFAULT NOW();
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON public.users (email);
ALTER TABLE public.users ALTER COLUMN role SET DEFAULT 'buyer';

-- FARMERS
ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS trust_score NUMERIC(5, 2) DEFAULT 50.00;
ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS kyc_document_url TEXT;
ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS phone TEXT;
UPDATE public.farmers SET trust_score = 50.00 WHERE trust_score IS NULL;
ALTER TABLE public.farmers ALTER COLUMN trust_score SET DEFAULT 50.00;

-- BUYERS
ALTER TABLE public.buyers DROP CONSTRAINT IF EXISTS buyers_buyer_type_check;
ALTER TABLE public.buyers ALTER COLUMN buyer_type DROP NOT NULL;
ALTER TABLE public.buyers ALTER COLUMN address DROP NOT NULL;
ALTER TABLE public.buyers ADD COLUMN IF NOT EXISTS trust_score NUMERIC(5, 2) DEFAULT 50.00;
ALTER TABLE public.buyers ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE public.buyers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.buyers ALTER COLUMN trust_score SET DEFAULT 50.00;
ALTER TABLE public.buyers ALTER COLUMN is_verified SET DEFAULT FALSE;
ALTER TABLE public.buyers ALTER COLUMN updated_at SET DEFAULT NOW();
UPDATE public.buyers SET trust_score = 50.00 WHERE trust_score IS NULL;
UPDATE public.buyers SET is_verified = FALSE WHERE is_verified IS NULL;
UPDATE public.buyers
SET buyer_type = CASE lower(buyer_type)
    WHEN 'retailer' THEN 'Retailer'
    WHEN 'wholesaler' THEN 'Wholesaler'
    WHEN 'individual' THEN 'Consumer'
    WHEN 'exporter' THEN 'Wholesaler'
    ELSE COALESCE(buyer_type, 'Wholesaler')
END;

-- PRODUCE LISTINGS
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'produce_listings' AND column_name = 'qty_reserv'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'produce_listings' AND column_name = 'qty_reserved'
    ) THEN
        ALTER TABLE public.produce_listings RENAME COLUMN qty_reserv TO qty_reserved;
    END IF;
END $$;

ALTER TABLE public.produce_listings ADD COLUMN IF NOT EXISTS qty_reserved NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE public.produce_listings ALTER COLUMN qty_reserved SET DEFAULT 0;
UPDATE public.produce_listings SET qty_reserved = 0 WHERE qty_reserved IS NULL;
ALTER TABLE public.produce_listings ALTER COLUMN qty_reserved SET NOT NULL;
ALTER TABLE public.produce_listings ADD COLUMN IF NOT EXISTS images TEXT[];
ALTER TABLE public.produce_listings ADD COLUMN IF NOT EXISTS district VARCHAR(100);
ALTER TABLE public.produce_listings ADD COLUMN IF NOT EXISTS pooling_enabled BOOLEAN DEFAULT FALSE;
ALTER TABLE public.produce_listings ADD COLUMN IF NOT EXISTS pooling_threshold NUMERIC(10, 2);
ALTER TABLE public.produce_listings ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
ALTER TABLE public.produce_listings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.produce_listings ALTER COLUMN pooling_enabled SET DEFAULT FALSE;
ALTER TABLE public.produce_listings ALTER COLUMN is_active SET DEFAULT TRUE;
ALTER TABLE public.produce_listings ALTER COLUMN updated_at SET DEFAULT NOW();
UPDATE public.produce_listings SET pooling_enabled = FALSE WHERE pooling_enabled IS NULL;
UPDATE public.produce_listings SET is_active = TRUE WHERE is_active IS NULL;
ALTER TABLE public.produce_listings ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_ai_grade_check;
ALTER TABLE public.produce_listings ALTER COLUMN ai_grade DROP DEFAULT;

-- ORDERS
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'quantity'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'qty'
    ) THEN
        ALTER TABLE public.orders RENAME COLUMN quantity TO qty;
    END IF;
END $$;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS qty NUMERIC(10, 2);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS quantity NUMERIC(10, 2) GENERATED ALWAYS AS (qty) STORED;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS total_amt NUMERIC(12, 2);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS total_cost NUMERIC(12, 2) GENERATED ALWAYS AS (total_amt) STORED;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS quantity_kg NUMERIC(10, 2) GENERATED ALWAYS AS (qty) STORED;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS farmer_id UUID;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS is_pooled BOOLEAN DEFAULT FALSE;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.orders ALTER COLUMN is_pooled SET DEFAULT FALSE;
ALTER TABLE public.orders ALTER COLUMN updated_at SET DEFAULT NOW();

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'orders_farmer_id_fkey' AND conrelid = 'public.orders'::regclass
    ) THEN
        ALTER TABLE public.orders
            ADD CONSTRAINT orders_farmer_id_fkey
            FOREIGN KEY (farmer_id) REFERENCES public.farmers(farmer_id) ON DELETE SET NULL;
    END IF;
END $$;

UPDATE public.orders o
SET farmer_id = pl.farmer_id
FROM public.produce_listings pl
WHERE o.listing_id = pl.id AND o.farmer_id IS NULL;

UPDATE public.orders o
SET total_amt = o.qty * pl.price
FROM public.produce_listings pl
WHERE o.total_amt IS NULL AND o.listing_id = pl.id AND o.qty IS NOT NULL;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
UPDATE public.orders
SET status = CASE lower(status)
    WHEN 'pending' THEN 'Pending'
    WHEN 'confirmed' THEN 'Accepted'
    WHEN 'in_transit' THEN 'Dispatched'
    WHEN 'delivered' THEN 'Completed'
    WHEN 'cancelled' THEN 'Cancelled'
    ELSE status
END
WHERE status IS NOT NULL;
UPDATE public.orders
SET status = 'Pending'
WHERE status IS NULL OR status NOT IN ('Pending', 'Accepted', 'Dispatched', 'Completed', 'Cancelled', 'Disputed');
ALTER TABLE public.orders ALTER COLUMN status SET DEFAULT 'Pending';
ALTER TABLE public.orders
    ADD CONSTRAINT orders_status_check
    CHECK (status IN ('Pending', 'Accepted', 'Dispatched', 'Completed', 'Cancelled', 'Disputed'));

-- TRANSPORTS
ALTER TABLE public.transports ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.transports ALTER COLUMN updated_at SET DEFAULT NOW();

-- TRANSACTIONS
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.transactions ALTER COLUMN updated_at SET DEFAULT NOW();
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(100);
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(100);
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_status_check;
UPDATE public.transactions
SET status = CASE lower(status)
    WHEN 'held' THEN 'Locked'
    WHEN 'released_to_farmer' THEN 'Released'
    WHEN 'refunded_to_buyer' THEN 'Refunded'
    ELSE status
END
WHERE status IS NOT NULL;
UPDATE public.transactions
SET status = 'Locked'
WHERE status IS NULL OR status NOT IN ('Locked', 'Released', 'Refunded');
ALTER TABLE public.transactions ALTER COLUMN status SET DEFAULT 'Locked';
ALTER TABLE public.transactions
    ADD CONSTRAINT transactions_status_check
    CHECK (status IN ('Locked', 'Released', 'Refunded'));

-- DISPUTES
CREATE TABLE IF NOT EXISTS public.disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    raised_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    evidence_urls TEXT[],
    status VARCHAR(20) NOT NULL DEFAULT 'Open',
    resolution TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

ALTER TABLE public.disputes ADD COLUMN IF NOT EXISTS resolution TEXT;
ALTER TABLE public.disputes ADD COLUMN IF NOT EXISTS evidence_urls TEXT[];
ALTER TABLE public.disputes ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

-- POOLED CONTRIBUTIONS (group buying)
CREATE TABLE IF NOT EXISTS public.pooled_contributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id UUID NOT NULL REFERENCES public.produce_listings(id) ON DELETE CASCADE,
    buyer_id UUID NOT NULL REFERENCES public.buyers(buyer_id) ON DELETE CASCADE,
    quantity NUMERIC(10, 2) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (listing_id, buyer_id)
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_listings_farmer ON public.produce_listings(farmer_id);
CREATE INDEX IF NOT EXISTS idx_listings_crop ON public.produce_listings(crop_type);
CREATE INDEX IF NOT EXISTS idx_listings_active ON public.produce_listings(is_active);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON public.orders(buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_farmer ON public.orders(farmer_id);
CREATE INDEX IF NOT EXISTS idx_orders_listing ON public.orders(listing_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_transactions_order ON public.transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_disputes_order ON public.disputes(order_id);
CREATE INDEX IF NOT EXISTS idx_pooled_listing ON public.pooled_contributions(listing_id);

-- ============================================================
-- 2. FUNCTIONS & TRIGGERS
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users
        WHERE id = auth.uid() AND role = 'admin'
    );
$$;

CREATE OR REPLACE FUNCTION public.is_order_party(p_order_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = p_order_id
          AND (o.buyer_id = auth.uid() OR o.farmer_id = auth.uid())
    );
$$;

-- Sync auth.users -> public.users + role profile
CREATE OR REPLACE FUNCTION public.sync_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role TEXT;
    v_phone TEXT;
    v_name TEXT;
BEGIN
    v_role := COALESCE(NULLIF(NEW.raw_user_meta_data->>'role', ''), 'buyer');
    IF v_role NOT IN ('farmer', 'buyer', 'admin') THEN
        v_role := 'buyer';
    END IF;
    v_phone := NULLIF(COALESCE(NEW.phone, NEW.raw_user_meta_data->>'phone'), '');

    INSERT INTO public.users (id, phone, email, role, created_at, updated_at)
    VALUES (NEW.id, v_phone, NEW.email, v_role, NOW(), NOW())
    ON CONFLICT (id) DO UPDATE
    SET phone = COALESCE(EXCLUDED.phone, public.users.phone),
        email = COALESCE(EXCLUDED.email, public.users.email),
        updated_at = NOW();

    IF v_role = 'farmer' THEN
        v_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), 'Farmer Partner');
        INSERT INTO public.farmers (farmer_id, full_name, district, phone, land_size, is_verified, trust_score)
        VALUES (
            NEW.id,
            v_name,
            COALESCE(NULLIF(NEW.raw_user_meta_data->>'district', ''), 'Bangalore Urban'),
            v_phone,
            NULL,
            FALSE,
            50.00
        )
        ON CONFLICT (farmer_id) DO NOTHING;
    ELSIF v_role = 'buyer' THEN
        v_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), 'Wholesale Buyer');
        INSERT INTO public.buyers (buyer_id, full_name, buyer_type, biz_name, gstin, address, is_verified, trust_score)
        VALUES (
            NEW.id,
            v_name,
            COALESCE(NULLIF(NEW.raw_user_meta_data->>'buyer_type', ''), 'Wholesaler'),
            NULLIF(NEW.raw_user_meta_data->>'biz_name', ''),
            NULLIF(NEW.raw_user_meta_data->>'gstin', ''),
            COALESCE(NULLIF(NEW.raw_user_meta_data->>'address', ''), 'Karnataka'),
            FALSE,
            50.00
        )
        ON CONFLICT (buyer_id) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_auth_user ON auth.users;
CREATE TRIGGER trg_sync_auth_user
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.sync_auth_user();

-- Backfill any auth users that were created before the trigger existed
INSERT INTO public.users (id, phone, email, role, created_at, updated_at)
SELECT
    au.id,
    NULLIF(COALESCE(au.phone, au.raw_user_meta_data->>'phone'), ''),
    au.email,
    CASE
        WHEN au.raw_user_meta_data->>'role' IN ('farmer', 'buyer', 'admin')
            THEN au.raw_user_meta_data->>'role'
        ELSE 'buyer'
    END,
    COALESCE(au.created_at, NOW()),
    NOW()
FROM auth.users au
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.farmers (farmer_id, full_name, district, phone, is_verified, trust_score)
SELECT
    au.id,
    COALESCE(NULLIF(au.raw_user_meta_data->>'full_name', ''), 'Farmer Partner'),
    COALESCE(NULLIF(au.raw_user_meta_data->>'district', ''), 'Bangalore Urban'),
    NULLIF(COALESCE(au.phone, au.raw_user_meta_data->>'phone'), ''),
    FALSE,
    50.00
FROM auth.users au
JOIN public.users pu ON pu.id = au.id
WHERE pu.role = 'farmer'
ON CONFLICT (farmer_id) DO NOTHING;

INSERT INTO public.buyers (buyer_id, full_name, buyer_type, biz_name, gstin, address, is_verified, trust_score)
SELECT
    au.id,
    COALESCE(NULLIF(au.raw_user_meta_data->>'full_name', ''), 'Wholesale Buyer'),
    COALESCE(NULLIF(au.raw_user_meta_data->>'buyer_type', ''), 'Wholesaler'),
    NULLIF(au.raw_user_meta_data->>'biz_name', ''),
    NULLIF(au.raw_user_meta_data->>'gstin', ''),
    COALESCE(NULLIF(au.raw_user_meta_data->>'address', ''), 'Karnataka'),
    FALSE,
    50.00
FROM auth.users au
JOIN public.users pu ON pu.id = au.id
WHERE pu.role = 'buyer'
ON CONFLICT (buyer_id) DO NOTHING;

-- Generic updated_at trigger
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'users', 'buyers', 'produce_listings', 'orders', 'transports', 'transactions'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS update_%s_updated_at ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE TRIGGER update_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()',
            tbl, tbl
        );
    END LOOP;
END $$;

-- Auto-fill denormalized order fields from listing
CREATE OR REPLACE FUNCTION public.prepare_order_row()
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

        IF v_farmer IS NOT NULL THEN
            NEW.farmer_id := v_farmer;
        END IF;
        IF (NEW.total_amt IS NULL OR NEW.total_amt = 0)
           AND NEW.qty IS NOT NULL AND v_price IS NOT NULL THEN
            NEW.total_amt := NEW.qty * v_price;
        END IF;
    END IF;

    IF NEW.total_amt IS NOT NULL AND NEW.qty IS NOT NULL THEN
        NEW.total_amt := ROUND(NEW.total_amt, 2);
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prepare_order_row ON public.orders;
CREATE TRIGGER trg_prepare_order_row
BEFORE INSERT OR UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.prepare_order_row();

-- Stock reservation / release
CREATE OR REPLACE FUNCTION public.reserve_stock(p_listing_id UUID, p_qty NUMERIC)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
    v_avail NUMERIC;
BEGIN
    SELECT qty_avail INTO v_avail
    FROM public.produce_listings
    WHERE id = p_listing_id
    FOR UPDATE;

    IF v_avail IS NULL THEN
        RAISE EXCEPTION 'Listing not found';
    END IF;

    IF v_avail < p_qty THEN
        RETURN FALSE;
    END IF;

    UPDATE public.produce_listings
    SET qty_avail = qty_avail - p_qty,
        qty_reserved = qty_reserved + p_qty,
        updated_at = NOW()
    WHERE id = p_listing_id;

    RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_stock(p_listing_id UUID, p_qty NUMERIC)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_reserved NUMERIC;
BEGIN
    SELECT qty_reserved INTO v_reserved
    FROM public.produce_listings
    WHERE id = p_listing_id
    FOR UPDATE;

    IF v_reserved IS NULL THEN
        RETURN;
    END IF;

    v_reserved := LEAST(GREATEST(p_qty, 0), v_reserved);

    UPDATE public.produce_listings
    SET qty_avail = qty_avail + v_reserved,
        qty_reserved = qty_reserved - v_reserved,
        updated_at = NOW()
    WHERE id = p_listing_id;
END;
$$;

-- Trust score calculations
CREATE OR REPLACE FUNCTION public.calculate_farmer_trust_score(p_farmer_id UUID)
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
    FROM public.orders o
    JOIN public.produce_listings pl ON pl.id = o.listing_id
    WHERE pl.farmer_id = p_farmer_id;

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

CREATE OR REPLACE FUNCTION public.calculate_buyer_trust_score(p_buyer_id UUID)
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
    FROM public.orders
    WHERE buyer_id = p_buyer_id;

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

CREATE OR REPLACE FUNCTION public.update_trust_scores_on_order_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_farmer_id UUID;
BEGIN
    IF NEW.status IN ('Completed', 'Disputed') AND NEW.status IS DISTINCT FROM OLD.status THEN
        SELECT pl.farmer_id INTO v_farmer_id
        FROM public.produce_listings pl
        WHERE pl.id = NEW.listing_id;

        IF v_farmer_id IS NOT NULL THEN
            PERFORM public.calculate_farmer_trust_score(v_farmer_id);
        END IF;

        PERFORM public.calculate_buyer_trust_score(NEW.buyer_id);
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_update_trust_scores ON public.orders;
CREATE TRIGGER trigger_update_trust_scores
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.update_trust_scores_on_order_change();

-- Order status transitions (permissive enough for farmer/buyer/admin app flows)
CREATE OR REPLACE FUNCTION public.validate_order_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
    END IF;

    IF NEW.status NOT IN ('Pending', 'Accepted', 'Dispatched', 'Completed', 'Cancelled', 'Disputed') THEN
        RAISE EXCEPTION 'Invalid order status: %', NEW.status;
    END IF;

    IF OLD.status IN ('Completed', 'Cancelled') THEN
        RAISE EXCEPTION 'Cannot transition from terminal state: %', OLD.status;
    END IF;

    IF OLD.status = 'Pending'
       AND NEW.status NOT IN ('Accepted', 'Dispatched', 'Completed', 'Cancelled', 'Disputed') THEN
        RAISE EXCEPTION 'Invalid transition: Pending -> %', NEW.status;
    END IF;

    IF OLD.status = 'Accepted'
       AND NEW.status NOT IN ('Dispatched', 'Completed', 'Cancelled', 'Disputed') THEN
        RAISE EXCEPTION 'Invalid transition: Accepted -> %', NEW.status;
    END IF;

    IF OLD.status = 'Dispatched'
       AND NEW.status NOT IN ('Completed', 'Cancelled', 'Disputed') THEN
        RAISE EXCEPTION 'Invalid transition: Dispatched -> %', NEW.status;
    END IF;

    IF OLD.status = 'Disputed'
       AND NEW.status NOT IN ('Completed', 'Cancelled', 'Disputed') THEN
        RAISE EXCEPTION 'Invalid transition: Disputed -> %', NEW.status;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_validate_order_transition ON public.orders;
CREATE TRIGGER trigger_validate_order_transition
BEFORE UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.validate_order_transition();

-- Escrow transaction creation
CREATE OR REPLACE FUNCTION public.create_escrow_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.total_amt IS NOT NULL THEN
            INSERT INTO public.transactions (order_id, amount, status)
            VALUES (NEW.id, NEW.total_amt, 'Locked')
            ON CONFLICT (order_id) DO NOTHING;
        END IF;
    ELSIF OLD.status = 'Pending' AND NEW.status = 'Accepted' THEN
        INSERT INTO public.transactions (order_id, amount, status)
        VALUES (NEW.id, NEW.total_amt, 'Locked')
        ON CONFLICT (order_id) DO NOTHING;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_create_escrow ON public.orders;
DROP TRIGGER IF EXISTS trigger_create_escrow_insert ON public.orders;
CREATE TRIGGER trigger_create_escrow_insert
AFTER INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.create_escrow_transaction();

CREATE TRIGGER trigger_create_escrow
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.create_escrow_transaction();

-- Escrow release / refund on terminal order status
CREATE OR REPLACE FUNCTION public.release_escrow_on_completion()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'Completed' AND OLD.status IS DISTINCT FROM 'Completed' THEN
        UPDATE public.transactions
        SET status = 'Released', updated_at = NOW()
        WHERE order_id = NEW.id;
    ELSIF NEW.status = 'Cancelled' AND OLD.status IS DISTINCT FROM 'Cancelled' THEN
        UPDATE public.transactions
        SET status = 'Refunded', updated_at = NOW()
        WHERE order_id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_release_escrow ON public.orders;
CREATE TRIGGER trigger_release_escrow
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.release_escrow_on_completion();

-- Dispute resolution
CREATE OR REPLACE FUNCTION public.handle_dispute_resolution()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_listing_id UUID;
    v_qty NUMERIC;
BEGIN
    IF OLD.status = 'Open' AND NEW.status = 'Resolved' THEN
        SELECT o.listing_id, o.qty
        INTO v_listing_id, v_qty
        FROM public.orders o
        WHERE o.id = NEW.order_id;

        IF NEW.resolution ILIKE '%refund%' THEN
            UPDATE public.transactions
            SET status = 'Refunded', updated_at = NOW()
            WHERE order_id = NEW.order_id;

            IF v_listing_id IS NOT NULL AND v_qty IS NOT NULL THEN
                PERFORM public.release_stock(v_listing_id, v_qty);
            END IF;

            UPDATE public.orders
            SET status = 'Cancelled', updated_at = NOW()
            WHERE id = NEW.order_id AND status NOT IN ('Cancelled', 'Completed');

        ELSIF NEW.resolution ILIKE '%releas%' OR NEW.resolution ILIKE '%farmer%' THEN
            UPDATE public.transactions
            SET status = 'Released', updated_at = NOW()
            WHERE order_id = NEW.order_id;

            UPDATE public.orders
            SET status = 'Completed', updated_at = NOW()
            WHERE id = NEW.order_id AND status NOT IN ('Completed', 'Cancelled');
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_dispute_resolution ON public.disputes;
CREATE TRIGGER trigger_dispute_resolution
AFTER UPDATE OF status ON public.disputes
FOR EACH ROW EXECUTE FUNCTION public.handle_dispute_resolution();

-- Group buying pool threshold
CREATE OR REPLACE FUNCTION public.check_pool_threshold()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_total_qty NUMERIC;
    v_threshold NUMERIC;
    v_farmer_id UUID;
    v_price NUMERIC;
BEGIN
    IF NEW.quantity > 0 THEN
        SELECT pl.pooling_threshold, pl.farmer_id, pl.price
        INTO v_threshold, v_farmer_id, v_price
        FROM public.produce_listings pl
        WHERE pl.id = NEW.listing_id;

        IF v_threshold IS NOT NULL THEN
            SELECT COALESCE(SUM(quantity), 0) INTO v_total_qty
            FROM public.pooled_contributions
            WHERE listing_id = NEW.listing_id;

            IF v_total_qty >= v_threshold THEN
                INSERT INTO public.orders (buyer_id, farmer_id, listing_id, qty, total_amt, is_pooled, status)
                VALUES (NEW.buyer_id, v_farmer_id, NEW.listing_id, v_total_qty, v_total_qty * v_price, TRUE, 'Pending');

                PERFORM public.reserve_stock(NEW.listing_id, v_total_qty);

                UPDATE public.produce_listings
                SET pooling_enabled = FALSE, updated_at = NOW()
                WHERE id = NEW.listing_id;

                DELETE FROM public.pooled_contributions WHERE listing_id = NEW.listing_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_check_pool_threshold ON public.pooled_contributions;
CREATE TRIGGER trigger_check_pool_threshold
AFTER INSERT ON public.pooled_contributions
FOR EACH ROW EXECUTE FUNCTION public.check_pool_threshold();

-- ============================================================
-- 3. ROW LEVEL SECURITY
-- ============================================================

DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname, tablename
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = ANY (ARRAY[
              'users', 'farmers', 'buyers', 'produce_listings', 'orders',
              'transports', 'transactions', 'disputes', 'pooled_contributions'
          ])
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
    END LOOP;
END $$;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produce_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pooled_contributions ENABLE ROW LEVEL SECURITY;

-- USERS
CREATE POLICY "users_select_own" ON public.users
    FOR SELECT USING (auth.uid() = id);
CREATE POLICY "users_insert_own" ON public.users
    FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "users_update_own" ON public.users
    FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "users_admin_all" ON public.users
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- FARMERS
CREATE POLICY "farmers_select_all" ON public.farmers
    FOR SELECT USING (true);
CREATE POLICY "farmers_insert_own" ON public.farmers
    FOR INSERT WITH CHECK (auth.uid() = farmer_id);
CREATE POLICY "farmers_update_own" ON public.farmers
    FOR UPDATE USING (auth.uid() = farmer_id) WITH CHECK (auth.uid() = farmer_id);
CREATE POLICY "farmers_admin_all" ON public.farmers
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- BUYERS
CREATE POLICY "buyers_select_all" ON public.buyers
    FOR SELECT USING (true);
CREATE POLICY "buyers_insert_own" ON public.buyers
    FOR INSERT WITH CHECK (auth.uid() = buyer_id);
CREATE POLICY "buyers_update_own" ON public.buyers
    FOR UPDATE USING (auth.uid() = buyer_id) WITH CHECK (auth.uid() = buyer_id);
CREATE POLICY "buyers_admin_all" ON public.buyers
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- PRODUCE LISTINGS
CREATE POLICY "listings_select_visible" ON public.produce_listings
    FOR SELECT USING (is_active = TRUE OR auth.uid() = farmer_id OR public.is_admin());
CREATE POLICY "listings_insert_own" ON public.produce_listings
    FOR INSERT WITH CHECK (auth.uid() = farmer_id);
CREATE POLICY "listings_update_own" ON public.produce_listings
    FOR UPDATE USING (auth.uid() = farmer_id OR public.is_admin())
    WITH CHECK (auth.uid() = farmer_id OR public.is_admin());
CREATE POLICY "listings_delete_own" ON public.produce_listings
    FOR DELETE USING (auth.uid() = farmer_id OR public.is_admin());
CREATE POLICY "listings_admin_all" ON public.produce_listings
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ORDERS
CREATE POLICY "orders_select_party" ON public.orders
    FOR SELECT USING (auth.uid() = buyer_id OR auth.uid() = farmer_id OR public.is_admin());
CREATE POLICY "orders_insert_buyer" ON public.orders
    FOR INSERT WITH CHECK (auth.uid() = buyer_id);
CREATE POLICY "orders_update_party" ON public.orders
    FOR UPDATE USING (auth.uid() = buyer_id OR auth.uid() = farmer_id OR public.is_admin())
    WITH CHECK (auth.uid() = buyer_id OR auth.uid() = farmer_id OR public.is_admin());
CREATE POLICY "orders_admin_all" ON public.orders
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- TRANSACTIONS
CREATE POLICY "transactions_select_party" ON public.transactions
    FOR SELECT USING (public.is_admin() OR public.is_order_party(order_id));
CREATE POLICY "transactions_admin_all" ON public.transactions
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- TRANSPORTS
CREATE POLICY "transports_select_party" ON public.transports
    FOR SELECT USING (public.is_admin() OR public.is_order_party(order_id));
CREATE POLICY "transports_farmer_manage" ON public.transports
    FOR ALL USING (
        public.is_admin() OR EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = transports.order_id AND o.farmer_id = auth.uid()
        )
    ) WITH CHECK (
        public.is_admin() OR EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = transports.order_id AND o.farmer_id = auth.uid()
        )
    );
CREATE POLICY "transports_admin_all" ON public.transports
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- DISPUTES
CREATE POLICY "disputes_select_party" ON public.disputes
    FOR SELECT USING (public.is_admin() OR raised_by = auth.uid() OR public.is_order_party(order_id));
CREATE POLICY "disputes_insert_party" ON public.disputes
    FOR INSERT WITH CHECK (auth.uid() = raised_by AND public.is_order_party(order_id));
CREATE POLICY "disputes_admin_all" ON public.disputes
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- POOLED CONTRIBUTIONS
CREATE POLICY "pooled_select_party" ON public.pooled_contributions
    FOR SELECT USING (
        auth.uid() = buyer_id OR public.is_admin() OR EXISTS (
            SELECT 1 FROM public.produce_listings pl
            WHERE pl.id = pooled_contributions.listing_id AND pl.farmer_id = auth.uid()
        )
    );
CREATE POLICY "pooled_insert_buyer" ON public.pooled_contributions
    FOR INSERT WITH CHECK (auth.uid() = buyer_id);
CREATE POLICY "pooled_delete_own" ON public.pooled_contributions
    FOR DELETE USING (auth.uid() = buyer_id);
CREATE POLICY "pooled_admin_all" ON public.pooled_contributions
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================
-- 4. GRANTS & STORAGE
-- ============================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', FALSE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "documents_insert_own" ON storage.objects;
DROP POLICY IF EXISTS "documents_select_own" ON storage.objects;
CREATE POLICY "documents_insert_own" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'documents'
        AND (storage.foldername(name))[1] = 'kyc'
        AND (storage.foldername(name))[2] = auth.uid()::text
    );
CREATE POLICY "documents_select_own" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'documents'
        AND (storage.foldername(name))[1] = 'kyc'
        AND (storage.foldername(name))[2] = auth.uid()::text
    );

COMMIT;
