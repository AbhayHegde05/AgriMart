-- Create kyc_documents with self-service insert/read, admin review, and a
-- verification trigger that flips farmers.is_verified / buyers.is_verified
-- (columns added by 20261231000000_align_schema_with_app.sql).
-- Apply after the December alignment migration and the 20270115 migrations
-- above. Safe to re-run.
--
-- Down/rollback notes (no paired down.sql exists for this migration):
--   DROP TRIGGER IF EXISTS trigger_sync_kyc_verification ON public.kyc_documents;
--   DROP FUNCTION IF EXISTS public.sync_kyc_verification();
--   DROP TRIGGER IF EXISTS check_kyc_self_service ON public.kyc_documents;
--   DROP FUNCTION IF EXISTS public.check_kyc_self_service();
--   DROP POLICY IF EXISTS kyc_documents_admin_all ON public.kyc_documents;
--   DROP POLICY IF EXISTS kyc_documents_admin_update ON public.kyc_documents;
--   DROP POLICY IF EXISTS kyc_documents_admin_list ON public.kyc_documents;
--   DROP POLICY IF EXISTS kyc_documents_insert_own ON public.kyc_documents;
--   DROP POLICY IF EXISTS kyc_documents_select_own ON public.kyc_documents;
--   ALTER TABLE public.kyc_documents DISABLE ROW LEVEL SECURITY;
--   DROP INDEX IF EXISTS idx_kyc_documents_user;
--   DROP INDEX IF EXISTS idx_kyc_documents_status;
--   DROP TABLE IF EXISTS public.kyc_documents;

BEGIN;

CREATE TABLE IF NOT EXISTS public.kyc_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL,
    reference TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'verified', 'rejected')),
    review_reason TEXT,
    reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kyc_documents_status ON public.kyc_documents(status);
CREATE INDEX IF NOT EXISTS idx_kyc_documents_user ON public.kyc_documents(user_id);

-- Block self-service edits of review fields, mirroring
-- public.check_self_service_role() from 20261231000001_google_role_selection.sql.
CREATE OR REPLACE FUNCTION public.check_kyc_self_service()
RETURNS trigger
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

DROP TRIGGER IF EXISTS check_kyc_self_service ON public.kyc_documents;
CREATE TRIGGER check_kyc_self_service
BEFORE INSERT OR UPDATE ON public.kyc_documents
FOR EACH ROW EXECUTE FUNCTION public.check_kyc_self_service();

-- Mark the profile verified when a document is approved.
CREATE OR REPLACE FUNCTION public.sync_kyc_verification()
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
        FROM public.users u
        WHERE u.id = NEW.user_id;

        IF v_role = 'farmer' THEN
            UPDATE public.farmers
            SET is_verified = TRUE
            WHERE farmer_id = NEW.user_id;
        ELSIF v_role = 'buyer' THEN
            UPDATE public.buyers
            SET is_verified = TRUE
            WHERE buyer_id = NEW.user_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_sync_kyc_verification ON public.kyc_documents;
CREATE TRIGGER trigger_sync_kyc_verification
AFTER UPDATE OF status ON public.kyc_documents
FOR EACH ROW EXECUTE FUNCTION public.sync_kyc_verification();

ALTER TABLE public.kyc_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS kyc_documents_select_own ON public.kyc_documents;
CREATE POLICY kyc_documents_select_own ON public.kyc_documents
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS kyc_documents_insert_own ON public.kyc_documents;
CREATE POLICY kyc_documents_insert_own ON public.kyc_documents
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Admins can list every submission and update any row (approve/reject review).
-- The predicate mirrors rls_policies.sql: an EXISTS lookup on users.role.
DROP POLICY IF EXISTS kyc_documents_admin_list ON public.kyc_documents;
CREATE POLICY kyc_documents_admin_list ON public.kyc_documents
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
    );

DROP POLICY IF EXISTS kyc_documents_admin_update ON public.kyc_documents;
CREATE POLICY kyc_documents_admin_update ON public.kyc_documents
    FOR UPDATE
    USING (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'))
    WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS kyc_documents_admin_all ON public.kyc_documents;
CREATE POLICY kyc_documents_admin_all ON public.kyc_documents
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

COMMIT;
