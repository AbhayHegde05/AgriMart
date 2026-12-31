-- Internal credit-score snapshots. The score itself is computed by the
-- backend (app.services.credit_scoring) from marketplace signals; this table
-- persists recomputations for history/audit. Writes are service-role/admin
-- only so browser clients cannot forge a score.
-- Apply after 20270116000001..03. Safe to re-run.
--
-- Down/rollback:
--   ALTER PUBLICATION supabase_realtime DROP TABLE public.credit_scores; -- if a member
--   DROP TABLE IF EXISTS public.credit_scores;

BEGIN;

CREATE TABLE IF NOT EXISTS public.credit_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role TEXT,
    score INTEGER NOT NULL CHECK (score BETWEEN 300 AND 900),
    grade TEXT NOT NULL CHECK (grade IN ('A', 'B', 'C', 'D', 'E', 'THIN')),
    credit_limit_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (credit_limit_inr >= 0),
    reason_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
    factors JSONB NOT NULL DEFAULT '{}'::jsonb,
    computed_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_credit_scores_user_computed
    ON public.credit_scores(user_id, computed_at DESC);

ALTER TABLE public.credit_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS credit_scores_select_own ON public.credit_scores;
CREATE POLICY credit_scores_select_own ON public.credit_scores
    FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS credit_scores_admin_all ON public.credit_scores;
CREATE POLICY credit_scores_admin_all ON public.credit_scores
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.credit_scores;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
    END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

COMMIT;
