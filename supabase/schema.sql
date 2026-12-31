-- AgriMart Database Schema
-- PostgreSQL / Supabase compatible

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table (core auth table)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    phone VARCHAR(20) UNIQUE NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('farmer', 'buyer', 'admin')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Farmers profile table
CREATE TABLE farmers (
    farmer_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    full_name VARCHAR(255) NOT NULL,
    district VARCHAR(100) NOT NULL,
    land_size NUMERIC(10, 2),
    is_verified BOOLEAN DEFAULT FALSE,
    trust_score NUMERIC(5, 2) DEFAULT 50.00,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Buyers profile table
CREATE TABLE buyers (
    buyer_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    full_name VARCHAR(255) NOT NULL,
    buyer_type VARCHAR(20) NOT NULL CHECK (buyer_type IN ('Consumer', 'Retailer', 'Wholesaler')),
    biz_name VARCHAR(255),
    gstin VARCHAR(15) UNIQUE,
    address TEXT,
    trust_score NUMERIC(5, 2) DEFAULT 50.00,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Produce listings table
CREATE TABLE produce_listings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    farmer_id UUID NOT NULL REFERENCES farmers(farmer_id) ON DELETE CASCADE,
    crop_type VARCHAR(100) NOT NULL,
    qty_avail NUMERIC(10, 2) NOT NULL DEFAULT 0,
    qty_reserved NUMERIC(10, 2) NOT NULL DEFAULT 0,
    price NUMERIC(10, 2) NOT NULL,
    ai_grade VARCHAR(10) CHECK (ai_grade IN ('A', 'B', 'C')),
    is_active BOOLEAN DEFAULT TRUE,
    pooling_enabled BOOLEAN DEFAULT FALSE,
    pooling_threshold NUMERIC(10, 2),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Orders table
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    buyer_id UUID NOT NULL REFERENCES buyers(buyer_id) ON DELETE CASCADE,
    listing_id UUID NOT NULL REFERENCES produce_listings(id) ON DELETE CASCADE,
    quantity NUMERIC(10, 2) NOT NULL,
    total_cost NUMERIC(12, 2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Accepted', 'Dispatched', 'Completed', 'Disputed')),
    is_pooled BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transports table
CREATE TABLE transports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    driver VARCHAR(255),
    plate_num VARCHAR(20),
    dispatch VARCHAR(20) DEFAULT 'Picked Up' CHECK (dispatch IN ('Picked Up', 'In Transit', 'Arrived')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transactions table (escrow)
CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Locked' CHECK (status IN ('Locked', 'Released', 'Refunded')),
    razorpay_order_id VARCHAR(100),
    razorpay_payment_id VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Disputes table
CREATE TABLE disputes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    raised_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    evidence_urls TEXT[],
    status VARCHAR(20) NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Resolved')),
    resolution TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

-- Pooled contributions table (group buying)
CREATE TABLE pooled_contributions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    listing_id UUID NOT NULL REFERENCES produce_listings(id) ON DELETE CASCADE,
    buyer_id UUID NOT NULL REFERENCES buyers(buyer_id) ON DELETE CASCADE,
    quantity NUMERIC(10, 2) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(listing_id, buyer_id)
);

-- Indexes for performance
CREATE INDEX idx_listings_farmer ON produce_listings(farmer_id);
CREATE INDEX idx_listings_crop ON produce_listings(crop_type);
CREATE INDEX idx_listings_active ON produce_listings(is_active);
CREATE INDEX idx_orders_buyer ON orders(buyer_id);
CREATE INDEX idx_orders_listing ON orders(listing_id);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_transactions_order ON transactions(order_id);
CREATE INDEX idx_disputes_order ON disputes(order_id);
CREATE INDEX idx_pooled_listing ON pooled_contributions(listing_id);

-- Forward bookings table (advance crop contracts)
CREATE TABLE forward_bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id UUID NOT NULL REFERENCES buyers(buyer_id) ON DELETE CASCADE,
    farmer_id UUID REFERENCES farmers(farmer_id) ON DELETE SET NULL,
    listing_id UUID REFERENCES produce_listings(id) ON DELETE SET NULL,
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

-- Forward booking escrow bridge ledger. The transactions table is keyed by
-- orders.order_id (UNIQUE NOT NULL), so bookings without an orders row keep
-- their escrow here using the same Locked/Released/Refunded vocabulary.
CREATE TABLE forward_booking_escrow (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID UNIQUE NOT NULL REFERENCES forward_bookings(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    status TEXT NOT NULL DEFAULT 'Locked'
        CHECK (status IN ('Locked', 'Released', 'Refunded')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Pooled listings table (farmer-side supply pools)
CREATE TABLE pooled_listings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    crop_type TEXT NOT NULL,
    quantity NUMERIC(10, 2) NOT NULL CHECK (quantity >= 0),
    unit TEXT NOT NULL,
    target_price NUMERIC(10, 2),
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'closed', 'fulfilled', 'cancelled')),
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Pool members table (farmers committed to a pooled listing)
CREATE TABLE pool_members (
    pool_id UUID NOT NULL REFERENCES pooled_listings(id) ON DELETE CASCADE,
    farmer_id UUID NOT NULL REFERENCES farmers(farmer_id) ON DELETE CASCADE,
    committed_quantity NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (committed_quantity >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (pool_id, farmer_id)
);

-- Notifications table (per-user in-app messages)
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT,
    type TEXT,
    read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- KYC documents table (verification submissions and admin review)
CREATE TABLE kyc_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL,
    reference TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'verified', 'rejected')),
    review_reason TEXT,
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Price insights cache table (median/min/max per crop and district)
CREATE TABLE price_insights_cache (
    crop_type TEXT NOT NULL,
    district TEXT NOT NULL,
    median_price NUMERIC(10, 2),
    min_price NUMERIC(10, 2),
    max_price NUMERIC(10, 2),
    computed_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (crop_type, district)
);

-- Indexes for the feature tables
CREATE INDEX idx_forward_bookings_buyer ON forward_bookings(buyer_id);
CREATE INDEX idx_forward_bookings_farmer ON forward_bookings(farmer_id);
CREATE INDEX idx_forward_bookings_status ON forward_bookings(status);
CREATE INDEX idx_forward_booking_escrow_status ON forward_booking_escrow(status);
CREATE INDEX idx_pooled_listings_status ON pooled_listings(status);
CREATE INDEX idx_pooled_listings_creator ON pooled_listings(created_by);
CREATE INDEX idx_pool_members_farmer ON pool_members(farmer_id);
CREATE INDEX idx_notifications_recipient_read ON notifications(recipient, read);
CREATE INDEX idx_kyc_documents_status ON kyc_documents(status);
CREATE INDEX idx_kyc_documents_user ON kyc_documents(user_id);

-- Payments (Razorpay) extensions + payout scheduling (20270116000001)
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'INR';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS refund_id VARCHAR(100);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS payment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL DEFAULT 'razorpay',
    event_id TEXT NOT NULL,
    event_type TEXT,
    razorpay_payment_id VARCHAR(100),
    razorpay_order_id VARCHAR(100),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    processed_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT payment_events_provider_event_unique UNIQUE (provider, event_id)
);
CREATE INDEX IF NOT EXISTS idx_payment_events_payment ON payment_events(razorpay_payment_id);

CREATE TABLE IF NOT EXISTS payout_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'processing', 'paid', 'failed', 'cancelled')),
    scheduled_for DATE NOT NULL,
    payout_mode TEXT NOT NULL DEFAULT 'bank' CHECK (payout_mode IN ('bank', 'upi')),
    destination_label TEXT,
    account_holder TEXT,
    account_number TEXT,
    ifsc TEXT,
    bank_name TEXT,
    upi_id TEXT,
    razorpay_payout_id VARCHAR(100),
    failure_reason TEXT,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payout_requests_farmer ON payout_requests(farmer_id);
CREATE INDEX IF NOT EXISTS idx_payout_requests_due
    ON payout_requests(scheduled_for) WHERE status = 'scheduled';

-- Transport marketplace & live tracking (20270116000002)
CREATE TABLE IF NOT EXISTS transport_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    posted_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,
    vehicle_type TEXT,
    capacity_kg NUMERIC(12, 2),
    scheduled_for DATE,
    expected_price NUMERIC(12, 2),
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'assigned', 'in_transit', 'delivered', 'cancelled')),
    assigned_transporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_offer_id UUID,
    transport_id UUID,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transport_jobs_status ON transport_jobs(status);
CREATE INDEX IF NOT EXISTS idx_transport_jobs_poster ON transport_jobs(posted_by);
CREATE INDEX IF NOT EXISTS idx_transport_jobs_order ON transport_jobs(order_id);

CREATE TABLE IF NOT EXISTS transporter_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    vehicle_type TEXT,
    plate_num VARCHAR(30),
    capacity_kg NUMERIC(12, 2),
    phone VARCHAR(30),
    service_area TEXT,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES transport_jobs(id) ON DELETE CASCADE,
    transporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    vehicle_type TEXT,
    plate_num VARCHAR(30),
    driver_name TEXT,
    driver_phone VARCHAR(30),
    eta_hours NUMERIC(8, 2),
    message TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transport_offers_job ON transport_offers(job_id);
CREATE INDEX IF NOT EXISTS idx_transport_offers_transporter ON transport_offers(transporter_id);

ALTER TABLE transports ADD COLUMN IF NOT EXISTS job_id UUID REFERENCES transport_jobs(id) ON DELETE SET NULL;
ALTER TABLE transports ADD COLUMN IF NOT EXISTS transporter_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE transports ADD COLUMN IF NOT EXISTS current_lat NUMERIC(9, 6);
ALTER TABLE transports ADD COLUMN IF NOT EXISTS current_lng NUMERIC(10, 6);
ALTER TABLE transports ADD COLUMN IF NOT EXISTS last_location_at TIMESTAMPTZ;
ALTER TABLE transports ADD COLUMN IF NOT EXISTS origin TEXT;
ALTER TABLE transports ADD COLUMN IF NOT EXISTS destination TEXT;
ALTER TABLE transports ADD COLUMN IF NOT EXISTS driver_phone VARCHAR(30);

ALTER TABLE transport_jobs DROP CONSTRAINT IF EXISTS transport_jobs_transport_fk;
ALTER TABLE transport_jobs ADD CONSTRAINT transport_jobs_transport_fk
    FOREIGN KEY (transport_id) REFERENCES transports(id) ON DELETE SET NULL;
ALTER TABLE transport_jobs DROP CONSTRAINT IF EXISTS transport_jobs_offer_fk;
ALTER TABLE transport_jobs ADD CONSTRAINT transport_jobs_offer_fk
    FOREIGN KEY (assigned_offer_id) REFERENCES transport_offers(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS transport_locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transport_id UUID REFERENCES transports(id) ON DELETE CASCADE,
    job_id UUID REFERENCES transport_jobs(id) ON DELETE CASCADE,
    lat NUMERIC(9, 6) NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng NUMERIC(10, 6) NOT NULL CHECK (lng BETWEEN -180 AND 180),
    speed_kmh NUMERIC(7, 2),
    heading NUMERIC(6, 2),
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('driver_app', 'manual', 'browser')),
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    recorded_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transport_locations_transport
    ON transport_locations(transport_id, recorded_at DESC);

-- Push/SMS notifications (20270116000003)
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    last_seen_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    push_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    sms_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    phone VARCHAR(30),
    email VARCHAR(254),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id UUID REFERENCES notifications(id) ON DELETE CASCADE,
    recipient UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel TEXT NOT NULL CHECK (channel IN ('in_app', 'push', 'sms', 'email')),
    status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'failed', 'skipped')),
    provider_id TEXT,
    error TEXT,
    attempted_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_recipient
    ON notification_deliveries(recipient, attempted_at DESC);

-- Credit scores (20270116000004)
CREATE TABLE IF NOT EXISTS credit_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
    ON credit_scores(user_id, computed_at DESC);