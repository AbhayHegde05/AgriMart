-- Create price_insights_cache and the service-role-only
-- public.refresh_price_insights(crop, district) recomputation.
-- Reads produce_listings.crop_type, district, price and is_active exactly as
-- aligned by 20261231000000_align_schema_with_app.sql and
-- 20260823000000_add_district_to_listings.sql.
--
-- Down/rollback notes (no paired down.sql exists for this migration):
--   DROP FUNCTION IF EXISTS public.refresh_price_insights(TEXT, TEXT);
--   DROP POLICY IF EXISTS price_insights_select_authenticated ON public.price_insights_cache;
--   ALTER TABLE public.price_insights_cache DISABLE ROW LEVEL SECURITY;
--   DROP TABLE IF EXISTS public.price_insights_cache;

BEGIN;

CREATE TABLE IF NOT EXISTS public.price_insights_cache (
    crop_type TEXT NOT NULL,
    district TEXT NOT NULL,
    median_price NUMERIC(10, 2),
    min_price NUMERIC(10, 2),
    max_price NUMERIC(10, 2),
    computed_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (crop_type, district)
);

CREATE OR REPLACE FUNCTION public.refresh_price_insights(p_crop TEXT, p_district TEXT)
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
    -- Service role only: the cache backs public analytics endpoints and must
    -- not be recomputed by anonymous or authenticated sessions.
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
    FROM public.produce_listings pl
    WHERE pl.crop_type IS NOT DISTINCT FROM p_crop
      AND pl.district IS NOT DISTINCT FROM p_district
      AND pl.is_active = TRUE;

    IF v_rows = 0 THEN
        -- Drop stale cache rows instead of serving outdated medians.
        DELETE FROM public.price_insights_cache
        WHERE crop_type IS NOT DISTINCT FROM p_crop
          AND district IS NOT DISTINCT FROM p_district;
        RETURN;
    END IF;

    INSERT INTO public.price_insights_cache
        (crop_type, district, median_price, min_price, max_price, computed_at)
    VALUES (p_crop, p_district, v_median, v_min, v_max, NOW())
    ON CONFLICT (crop_type, district) DO UPDATE
    SET median_price = EXCLUDED.median_price,
        min_price = EXCLUDED.min_price,
        max_price = EXCLUDED.max_price,
        computed_at = EXCLUDED.computed_at;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.refresh_price_insights(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_price_insights(TEXT, TEXT) TO service_role;

ALTER TABLE public.price_insights_cache ENABLE ROW LEVEL SECURITY;

-- Every authenticated role may read the cache; writes have no policy for
-- anon/authenticated, so only the service role (which bypasses row level
-- security) can insert or update rows.
DROP POLICY IF EXISTS price_insights_select_authenticated ON public.price_insights_cache;
CREATE POLICY price_insights_select_authenticated ON public.price_insights_cache
    FOR SELECT TO authenticated USING (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON public.price_insights_cache TO anon, authenticated, service_role;

COMMIT;
