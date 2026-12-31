-- Realtime publication sweep: make sure every table the web app subscribes to
-- is in supabase_realtime (individual feature migrations already add their
-- own tables; this is the consolidated, idempotent guarantee for projects
-- that applied older files standalone). Sensitive tables (payment_events,
-- push_subscriptions, kyc_documents, notification_deliveries) are excluded.
-- Apply last in the 20270116 batch. Safe to re-run.
--
-- Down/rollback: remove individual tables with
--   ALTER PUBLICATION supabase_realtime DROP TABLE public.<table>;

BEGIN;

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

COMMIT;
