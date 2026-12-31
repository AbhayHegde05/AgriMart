-- Create farmer-side supply pools: pooled_listings plus pool_members.
-- Apply after 20270115000001_create_forward_bookings.sql and the December
-- alignment migration. Uses the aligned users/farmers tables for keys.
-- Safe to re-run: tables, policies and triggers are created idempotently.
--
-- Down/rollback notes (no paired down.sql exists for this migration):
--   DROP POLICY IF EXISTS pool_members_admin_all ON public.pool_members;
--   DROP POLICY IF EXISTS pool_members_manage_creator ON public.pool_members;
--   DROP POLICY IF EXISTS pool_members_delete_own ON public.pool_members;
--   DROP POLICY IF EXISTS pool_members_update_own ON public.pool_members;
--   DROP POLICY IF EXISTS pool_members_insert_farmer ON public.pool_members;
--   DROP POLICY IF EXISTS pool_members_select_member ON public.pool_members;
--   DROP POLICY IF EXISTS pooled_listings_admin_all ON public.pooled_listings;
--   DROP POLICY IF EXISTS pooled_listings_delete_creator ON public.pooled_listings;
--   DROP POLICY IF EXISTS pooled_listings_update_creator ON public.pooled_listings;
--   DROP POLICY IF EXISTS pooled_listings_insert_creator ON public.pooled_listings;
--   DROP POLICY IF EXISTS pooled_listings_select_member ON public.pooled_listings;
--   ALTER TABLE public.pool_members DISABLE ROW LEVEL SECURITY;
--   ALTER TABLE public.pooled_listings DISABLE ROW LEVEL SECURITY;
--   DROP TABLE IF EXISTS public.pool_members;
--   DROP TABLE IF EXISTS public.pooled_listings;

BEGIN;

CREATE TABLE IF NOT EXISTS public.pooled_listings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    crop_type TEXT NOT NULL,
    quantity NUMERIC(10, 2) NOT NULL CHECK (quantity >= 0),
    unit TEXT NOT NULL,
    target_price NUMERIC(10, 2),
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'closed', 'fulfilled', 'cancelled')),
    created_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pool_members (
    pool_id UUID NOT NULL REFERENCES public.pooled_listings(id) ON DELETE CASCADE,
    farmer_id UUID NOT NULL REFERENCES public.farmers(farmer_id) ON DELETE CASCADE,
    committed_quantity NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (committed_quantity >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (pool_id, farmer_id)
);

CREATE INDEX IF NOT EXISTS idx_pooled_listings_status ON public.pooled_listings(status);
CREATE INDEX IF NOT EXISTS idx_pooled_listings_creator ON public.pooled_listings(created_by);
CREATE INDEX IF NOT EXISTS idx_pool_members_farmer ON public.pool_members(farmer_id);

ALTER TABLE public.pooled_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pool_members ENABLE ROW LEVEL SECURITY;

-- Farmers manage pools they created and read pools they belong to.
DROP POLICY IF EXISTS pooled_listings_select_member ON public.pooled_listings;
CREATE POLICY pooled_listings_select_member ON public.pooled_listings
    FOR SELECT USING (
        public.is_admin()
        OR created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.pool_members pm
            WHERE pm.pool_id = pooled_listings.id
            AND pm.farmer_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS pooled_listings_insert_creator ON public.pooled_listings;
CREATE POLICY pooled_listings_insert_creator ON public.pooled_listings
    FOR INSERT WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS pooled_listings_update_creator ON public.pooled_listings;
CREATE POLICY pooled_listings_update_creator ON public.pooled_listings
    FOR UPDATE USING (created_by = auth.uid() OR public.is_admin())
    WITH CHECK (created_by = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS pooled_listings_delete_creator ON public.pooled_listings;
CREATE POLICY pooled_listings_delete_creator ON public.pooled_listings
    FOR DELETE USING (created_by = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS pooled_listings_admin_all ON public.pooled_listings;
CREATE POLICY pooled_listings_admin_all ON public.pooled_listings
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS pool_members_select_member ON public.pool_members;
CREATE POLICY pool_members_select_member ON public.pool_members
    FOR SELECT USING (
        public.is_admin()
        OR farmer_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.pooled_listings p
            WHERE p.id = pool_members.pool_id
            AND p.created_by = auth.uid()
        )
    );

DROP POLICY IF EXISTS pool_members_insert_farmer ON public.pool_members;
CREATE POLICY pool_members_insert_farmer ON public.pool_members
    FOR INSERT WITH CHECK (
        farmer_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.pooled_listings p
            WHERE p.id = pool_members.pool_id
            AND p.status = 'open'
        )
    );

DROP POLICY IF EXISTS pool_members_update_own ON public.pool_members;
CREATE POLICY pool_members_update_own ON public.pool_members
    FOR UPDATE USING (farmer_id = auth.uid() OR public.is_admin())
    WITH CHECK (farmer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS pool_members_delete_own ON public.pool_members;
CREATE POLICY pool_members_delete_own ON public.pool_members
    FOR DELETE USING (farmer_id = auth.uid() OR public.is_admin());

-- Pool creators manage the member list of their pools.
DROP POLICY IF EXISTS pool_members_manage_creator ON public.pool_members;
CREATE POLICY pool_members_manage_creator ON public.pool_members
    FOR ALL USING (
        public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.pooled_listings p
            WHERE p.id = pool_members.pool_id
            AND p.created_by = auth.uid()
        )
    )
    WITH CHECK (
        public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.pooled_listings p
            WHERE p.id = pool_members.pool_id
            AND p.created_by = auth.uid()
        )
    );

DROP POLICY IF EXISTS pool_members_admin_all ON public.pool_members;
CREATE POLICY pool_members_admin_all ON public.pool_members
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

COMMIT;
