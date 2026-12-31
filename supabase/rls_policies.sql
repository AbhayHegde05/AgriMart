-- AgriMart Row Level Security Policies
-- Run AFTER schema.sql

-- Enable RLS on all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE produce_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE transports ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE pooled_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE forward_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE forward_booking_escrow ENABLE ROW LEVEL SECURITY;
ALTER TABLE pooled_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE pool_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE kyc_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_insights_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE transport_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE transport_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE transporter_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE transport_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_scores ENABLE ROW LEVEL SECURITY;

-- USERS TABLE
-- Users can read their own row
CREATE POLICY "Users can read own profile" ON users
    FOR SELECT USING (auth.uid() = id);

-- Farmers can insert their own profile (on signup)
CREATE POLICY "Users can insert own profile" ON users
    FOR INSERT WITH CHECK (auth.uid() = id);

-- FARMERS TABLE
-- Farmers can read/update their own profile
CREATE POLICY "Farmers can read own profile" ON farmers
    FOR SELECT USING (auth.uid() = farmer_id);

CREATE POLICY "Farmers can update own profile" ON farmers
    FOR UPDATE USING (auth.uid() = farmer_id);

-- BUYERS TABLE
-- Buyers can read/update their own profile
CREATE POLICY "Buyers can read own profile" ON buyers
    FOR SELECT USING (auth.uid() = buyer_id);

CREATE POLICY "Buyers can update own profile" ON buyers
    FOR UPDATE USING (auth.uid() = buyer_id);

-- PRODUCE LISTINGS
-- Farmers can CRUD their own listings
CREATE POLICY "Farmers can read own listings" ON produce_listings
    FOR SELECT USING (auth.uid() = farmer_id);

CREATE POLICY "Farmers can insert own listings" ON produce_listings
    FOR INSERT WITH CHECK (auth.uid() = farmer_id);

CREATE POLICY "Farmers can update own listings" ON produce_listings
    FOR UPDATE USING (auth.uid() = farmer_id);

CREATE POLICY "Farmers can delete own listings" ON produce_listings
    FOR DELETE USING (auth.uid() = farmer_id);

-- All authenticated users can read ACTIVE listings (for marketplace)
CREATE POLICY "Anyone can read active listings" ON produce_listings
    FOR SELECT USING (is_active = TRUE);

-- ORDERS
-- Buyers can read their own orders
CREATE POLICY "Buyers can read own orders" ON orders
    FOR SELECT USING (auth.uid() = buyer_id);

-- Farmers can read orders for their listings
CREATE POLICY "Farmers can read orders for own listings" ON orders
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM produce_listings pl
            WHERE pl.id = orders.listing_id
            AND pl.farmer_id = auth.uid()
        )
    );

-- Buyers can create orders
CREATE POLICY "Buyers can create orders" ON orders
    FOR INSERT WITH CHECK (auth.uid() = buyer_id);

-- Farmers can update order status (Accept/Dispatch) for their listings
CREATE POLICY "Farmers can update order status" ON orders
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM produce_listings pl
            WHERE pl.id = orders.listing_id
            AND pl.farmer_id = auth.uid()
        )
    );

-- TRANSPORTS
-- Farmers can manage transports for their orders
CREATE POLICY "Farmers can manage transports" ON transports
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM orders o
            JOIN produce_listings pl ON pl.id = o.listing_id
            WHERE o.id = transports.order_id
            AND pl.farmer_id = auth.uid()
        )
    );

-- Buyers can read transports for their orders
CREATE POLICY "Buyers can read transports" ON transports
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM orders o
            WHERE o.id = transports.order_id
            AND o.buyer_id = auth.uid()
        )
    );

-- TRANSACTIONS
-- Parties on an order can read the transaction
CREATE POLICY "Order parties can read transactions" ON transactions
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM orders o
            WHERE o.id = transactions.order_id
            AND (o.buyer_id = auth.uid() OR EXISTS (
                SELECT 1 FROM produce_listings pl
                WHERE pl.id = o.listing_id AND pl.farmer_id = auth.uid()
            ))
        )
    );

-- DISPUTES
-- Parties on an order can read/create disputes
CREATE POLICY "Order parties can read disputes" ON disputes
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM orders o
            WHERE o.id = disputes.order_id
            AND (o.buyer_id = auth.uid() OR EXISTS (
                SELECT 1 FROM produce_listings pl
                WHERE pl.id = o.listing_id AND pl.farmer_id = auth.uid()
            ))
        )
    );

CREATE POLICY "Order parties can create disputes" ON disputes
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM orders o
            WHERE o.id = disputes.order_id
            AND (o.buyer_id = auth.uid() OR EXISTS (
                SELECT 1 FROM produce_listings pl
                WHERE pl.id = o.listing_id AND pl.farmer_id = auth.uid()
            ))
        )
    );

-- Admins can read all disputes
CREATE POLICY "Admins can read all disputes" ON disputes
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );

-- Admins can resolve disputes
CREATE POLICY "Admins can update disputes" ON disputes
    FOR UPDATE USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );

-- POOLED CONTRIBUTIONS
-- Buyers can read their own contributions
CREATE POLICY "Buyers can read own contributions" ON pooled_contributions
    FOR SELECT USING (auth.uid() = buyer_id);

-- Buyers can join pools
CREATE POLICY "Buyers can join pools" ON pooled_contributions
    FOR INSERT WITH CHECK (auth.uid() = buyer_id);

-- Farmers can read contributions for their listings
CREATE POLICY "Farmers can read pool contributions" ON pooled_contributions
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM produce_listings pl
            WHERE pl.id = pooled_contributions.listing_id
            AND pl.farmer_id = auth.uid()
        )
    );

-- ADMIN BYPASS POLICIES
-- Admins have full access to all tables
DO $$
DECLARE
    tbl text;
BEGIN
    FOR tbl IN SELECT unnest(ARRAY['users','farmers','buyers','produce_listings','orders','transports','transactions','disputes','pooled_contributions','forward_bookings','forward_booking_escrow','pooled_listings','pool_members','notifications','kyc_documents','payment_events','payout_requests','transport_jobs','transport_offers','transporter_profiles','transport_locations','push_subscriptions','notification_preferences','notification_deliveries','credit_scores'])
    LOOP
        EXECUTE format('CREATE POLICY "Admin full access" ON %I FOR ALL USING (EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = ''admin''))', tbl);
    END LOOP;
END $$;

-- CROSS-PROFILE VIEWING (after order acceptance)
-- Buyers can see minimal farmer info once order is Accepted
CREATE POLICY "Buyers can view farmer profile after acceptance" ON farmers
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM orders o
            JOIN produce_listings pl ON pl.id = o.listing_id
            WHERE pl.farmer_id = farmers.farmer_id
            AND o.buyer_id = auth.uid()
            AND o.status IN ('Accepted', 'Dispatched', 'Completed')
        )
    );

-- Farmers can see minimal buyer info once order is Accepted
CREATE POLICY "Farmers can view buyer profile after acceptance" ON buyers
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM orders o
            JOIN produce_listings pl ON pl.id = o.listing_id
            WHERE pl.farmer_id = auth.uid()
            AND o.buyer_id = buyers.buyer_id
            AND o.status IN ('Accepted', 'Dispatched', 'Completed')
        )
    );

-- ============================================================
-- FEATURE TABLES (price insights, forward bookings, pooling,
-- notifications, KYC). Policy names below are re-runnable.
-- ============================================================

-- PRICE INSIGHTS CACHE
-- Every authenticated role can read the cache; writes have no policy for
-- anon/authenticated, so only the service role (which bypasses row level
-- security) can insert or update rows.
DROP POLICY IF EXISTS "Authenticated users can read price insights" ON price_insights_cache;
CREATE POLICY "Authenticated users can read price insights" ON price_insights_cache
    FOR SELECT TO authenticated USING (true);

-- FORWARD BOOKINGS
-- Buyers own their booking rows; farmers appear as the counterparty either
-- through farmer_id or through the listing the booking references.
DROP POLICY IF EXISTS "Buyers can read own forward bookings" ON forward_bookings;
CREATE POLICY "Buyers can read own forward bookings" ON forward_bookings
    FOR SELECT USING (auth.uid() = buyer_id);

DROP POLICY IF EXISTS "Farmers can read forward bookings" ON forward_bookings;
CREATE POLICY "Farmers can read forward bookings" ON forward_bookings
    FOR SELECT USING (
        auth.uid() = farmer_id
        OR EXISTS (
            SELECT 1 FROM produce_listings pl
            WHERE pl.id = forward_bookings.listing_id
            AND pl.farmer_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Buyers can create forward bookings" ON forward_bookings;
CREATE POLICY "Buyers can create forward bookings" ON forward_bookings
    FOR INSERT WITH CHECK (auth.uid() = buyer_id);

DROP POLICY IF EXISTS "Booking parties can update forward bookings" ON forward_bookings;
CREATE POLICY "Booking parties can update forward bookings" ON forward_bookings
    FOR UPDATE
    USING (
        auth.uid() = buyer_id
        OR auth.uid() = farmer_id
        OR EXISTS (
            SELECT 1 FROM produce_listings pl
            WHERE pl.id = forward_bookings.listing_id
            AND pl.farmer_id = auth.uid()
        )
    )
    WITH CHECK (
        auth.uid() = buyer_id
        OR auth.uid() = farmer_id
        OR EXISTS (
            SELECT 1 FROM produce_listings pl
            WHERE pl.id = forward_bookings.listing_id
            AND pl.farmer_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Buyers can delete own forward bookings" ON forward_bookings;
CREATE POLICY "Buyers can delete own forward bookings" ON forward_bookings
    FOR DELETE USING (auth.uid() = buyer_id);

-- FORWARD BOOKING ESCROW
-- Booking parties can read the escrow bridge row; writes are limited to the
-- service-role triggers in functions.sql and admins.
DROP POLICY IF EXISTS "Booking parties can read forward booking escrow" ON forward_booking_escrow;
CREATE POLICY "Booking parties can read forward booking escrow" ON forward_booking_escrow
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM forward_bookings fb
            WHERE fb.id = forward_booking_escrow.booking_id
            AND (
                fb.buyer_id = auth.uid()
                OR fb.farmer_id = auth.uid()
                OR EXISTS (
                    SELECT 1 FROM produce_listings pl
                    WHERE pl.id = fb.listing_id
                    AND pl.farmer_id = auth.uid()
                )
            )
        )
    );

-- POOLED LISTINGS (farmer-side supply pools)
-- Farmers manage pools they created and read pools they belong to.
DROP POLICY IF EXISTS "Farmers can read pools they belong to" ON pooled_listings;
CREATE POLICY "Farmers can read pools they belong to" ON pooled_listings
    FOR SELECT USING (
        created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM pool_members pm
            WHERE pm.pool_id = pooled_listings.id
            AND pm.farmer_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Farmers can create pools" ON pooled_listings;
CREATE POLICY "Farmers can create pools" ON pooled_listings
    FOR INSERT WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Farmers can update own pools" ON pooled_listings;
CREATE POLICY "Farmers can update own pools" ON pooled_listings
    FOR UPDATE USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Farmers can delete own pools" ON pooled_listings;
CREATE POLICY "Farmers can delete own pools" ON pooled_listings
    FOR DELETE USING (created_by = auth.uid());

-- POOL MEMBERS
DROP POLICY IF EXISTS "Farmers can read own pool memberships" ON pool_members;
CREATE POLICY "Farmers can read own pool memberships" ON pool_members
    FOR SELECT USING (
        farmer_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM pooled_listings p
            WHERE p.id = pool_members.pool_id
            AND p.created_by = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Farmers can join open pools" ON pool_members;
CREATE POLICY "Farmers can join open pools" ON pool_members
    FOR INSERT WITH CHECK (
        farmer_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM pooled_listings p
            WHERE p.id = pool_members.pool_id
            AND p.status = 'open'
        )
    );

DROP POLICY IF EXISTS "Farmers can update own pool commitments" ON pool_members;
CREATE POLICY "Farmers can update own pool commitments" ON pool_members
    FOR UPDATE USING (farmer_id = auth.uid()) WITH CHECK (farmer_id = auth.uid());

DROP POLICY IF EXISTS "Farmers can leave pools" ON pool_members;
CREATE POLICY "Farmers can leave pools" ON pool_members
    FOR DELETE USING (farmer_id = auth.uid());

DROP POLICY IF EXISTS "Pool creators can manage members" ON pool_members;
CREATE POLICY "Pool creators can manage members" ON pool_members
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM pooled_listings p
            WHERE p.id = pool_members.pool_id
            AND p.created_by = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM pooled_listings p
            WHERE p.id = pool_members.pool_id
            AND p.created_by = auth.uid()
        )
    );

-- NOTIFICATIONS
DROP POLICY IF EXISTS "Users can read own notifications" ON notifications;
CREATE POLICY "Users can read own notifications" ON notifications
    FOR SELECT USING (auth.uid() = recipient);

DROP POLICY IF EXISTS "Users can create own notifications" ON notifications;
CREATE POLICY "Users can create own notifications" ON notifications
    FOR INSERT WITH CHECK (auth.uid() = recipient);

-- Update is limited to the read flag by the check_notification_self_service
-- trigger in functions.sql; delivery history is never deleted by recipients.
DROP POLICY IF EXISTS "Users can update own notifications" ON notifications;
CREATE POLICY "Users can update own notifications" ON notifications
    FOR UPDATE USING (auth.uid() = recipient) WITH CHECK (auth.uid() = recipient);

-- KYC DOCUMENTS
DROP POLICY IF EXISTS "Users can read own KYC documents" ON kyc_documents;
CREATE POLICY "Users can read own KYC documents" ON kyc_documents
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can submit own KYC documents" ON kyc_documents;
CREATE POLICY "Users can submit own KYC documents" ON kyc_documents
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Admins list and review any KYC submission; review-field edits by the owner
-- are blocked by the check_kyc_self_service trigger in functions.sql.
DROP POLICY IF EXISTS "Admins can list all KYC documents" ON kyc_documents;
CREATE POLICY "Admins can list all KYC documents" ON kyc_documents
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );

DROP POLICY IF EXISTS "Admins can review KYC documents" ON kyc_documents;
CREATE POLICY "Admins can review KYC documents" ON kyc_documents
    FOR UPDATE
    USING (EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin'))
    WITH CHECK (EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin'));
-- ============================================================
-- PAYMENTS / PAYOUTS (20270116000001)
-- ============================================================
DROP POLICY IF EXISTS "payout_requests_select_own" ON payout_requests;
CREATE POLICY "payout_requests_select_own" ON payout_requests
    FOR SELECT USING (farmer_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "payout_requests_insert_own" ON payout_requests;
CREATE POLICY "payout_requests_insert_own" ON payout_requests
    FOR INSERT WITH CHECK (farmer_id = auth.uid() AND status = 'scheduled');
DROP POLICY IF EXISTS "payout_requests_update_own" ON payout_requests;
CREATE POLICY "payout_requests_update_own" ON payout_requests
    FOR UPDATE USING (farmer_id = auth.uid() OR public.is_admin())
    WITH CHECK (farmer_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "payment_events_admin_select" ON payment_events;
CREATE POLICY "payment_events_admin_select" ON payment_events
    FOR SELECT USING (public.is_admin());

-- ============================================================
-- TRANSPORT MARKETPLACE & TRACKING (20270116000002)
-- ============================================================
DROP POLICY IF EXISTS "transport_jobs_select_party_or_open" ON transport_jobs;
CREATE POLICY "transport_jobs_select_party_or_open" ON transport_jobs
    FOR SELECT TO authenticated USING (
        public.is_admin() OR status = 'open' OR posted_by = auth.uid() OR assigned_transporter_id = auth.uid()
        OR EXISTS (SELECT 1 FROM orders o JOIN produce_listings pl ON pl.id = o.listing_id
                   WHERE o.id = transport_jobs.order_id AND (o.buyer_id = auth.uid() OR pl.farmer_id = auth.uid()))
    );
DROP POLICY IF EXISTS "transport_jobs_insert_own" ON transport_jobs;
CREATE POLICY "transport_jobs_insert_own" ON transport_jobs
    FOR INSERT WITH CHECK (posted_by = auth.uid());
DROP POLICY IF EXISTS "transport_jobs_update_poster" ON transport_jobs;
CREATE POLICY "transport_jobs_update_poster" ON transport_jobs
    FOR UPDATE USING (posted_by = auth.uid() OR public.is_admin())
    WITH CHECK (posted_by = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "transport_offers_select_party" ON transport_offers;
CREATE POLICY "transport_offers_select_party" ON transport_offers
    FOR SELECT USING (
        public.is_admin() OR transporter_id = auth.uid()
        OR EXISTS (SELECT 1 FROM transport_jobs j WHERE j.id = transport_offers.job_id AND j.posted_by = auth.uid())
    );
DROP POLICY IF EXISTS "transport_offers_insert_own" ON transport_offers;
CREATE POLICY "transport_offers_insert_own" ON transport_offers
    FOR INSERT WITH CHECK (
        transporter_id = auth.uid()
        AND EXISTS (SELECT 1 FROM transport_jobs j WHERE j.id = transport_offers.job_id AND j.status = 'open')
    );
DROP POLICY IF EXISTS "transport_offers_update_own" ON transport_offers;
CREATE POLICY "transport_offers_update_own" ON transport_offers
    FOR UPDATE USING (transporter_id = auth.uid() OR public.is_admin())
    WITH CHECK (transporter_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "transporter_profiles_select_authenticated" ON transporter_profiles;
CREATE POLICY "transporter_profiles_select_authenticated" ON transporter_profiles
    FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "transporter_profiles_insert_own" ON transporter_profiles;
CREATE POLICY "transporter_profiles_insert_own" ON transporter_profiles
    FOR INSERT WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "transporter_profiles_update_own" ON transporter_profiles;
CREATE POLICY "transporter_profiles_update_own" ON transporter_profiles
    FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
    WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "transport_locations_select_party" ON transport_locations;
CREATE POLICY "transport_locations_select_party" ON transport_locations
    FOR SELECT USING (
        public.is_admin()
        OR EXISTS (SELECT 1 FROM transport_jobs j WHERE j.id = transport_locations.job_id
                   AND (j.posted_by = auth.uid() OR j.assigned_transporter_id = auth.uid()))
        OR EXISTS (SELECT 1 FROM transports t JOIN orders o ON o.id = t.order_id
                   JOIN produce_listings pl ON pl.id = o.listing_id
                   WHERE t.id = transport_locations.transport_id
                     AND (o.buyer_id = auth.uid() OR pl.farmer_id = auth.uid() OR t.transporter_id = auth.uid()))
    );
DROP POLICY IF EXISTS "transport_locations_insert_own" ON transport_locations;
CREATE POLICY "transport_locations_insert_own" ON transport_locations
    FOR INSERT WITH CHECK (recorded_by = auth.uid());

-- ============================================================
-- PUSH/SMS NOTIFICATIONS (20270116000003)
-- ============================================================
DROP POLICY IF EXISTS "push_subscriptions_select_own" ON push_subscriptions;
CREATE POLICY "push_subscriptions_select_own" ON push_subscriptions
    FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "push_subscriptions_insert_own" ON push_subscriptions;
CREATE POLICY "push_subscriptions_insert_own" ON push_subscriptions
    FOR INSERT WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "push_subscriptions_update_own" ON push_subscriptions;
CREATE POLICY "push_subscriptions_update_own" ON push_subscriptions
    FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
    WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "push_subscriptions_delete_own" ON push_subscriptions;
CREATE POLICY "push_subscriptions_delete_own" ON push_subscriptions
    FOR DELETE USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "notification_preferences_select_own" ON notification_preferences;
CREATE POLICY "notification_preferences_select_own" ON notification_preferences
    FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "notification_preferences_insert_own" ON notification_preferences;
CREATE POLICY "notification_preferences_insert_own" ON notification_preferences
    FOR INSERT WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "notification_preferences_update_own" ON notification_preferences;
CREATE POLICY "notification_preferences_update_own" ON notification_preferences
    FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
    WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "notification_deliveries_select_own" ON notification_deliveries;
CREATE POLICY "notification_deliveries_select_own" ON notification_deliveries
    FOR SELECT USING (recipient = auth.uid() OR public.is_admin());

-- ============================================================
-- CREDIT SCORES (20270116000004)
-- ============================================================
DROP POLICY IF EXISTS "credit_scores_select_own" ON credit_scores;
CREATE POLICY "credit_scores_select_own" ON credit_scores
    FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
