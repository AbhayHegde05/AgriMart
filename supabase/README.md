# Supabase database files

The frontend uses Supabase Auth and queries tables with the public client. FastAPI also uses a private service-role client. Both components must target the same project.

## Google sign-in

The web app offers **Continue with Google** on `/login` and `/register`. Email and phone use the existing password form. The three demo buttons use local profiles and never create Supabase accounts. The standalone HTML review build has no OAuth callback server.

Before a live test, check the following with the project owner.

- The [Supabase Google provider](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) must be enabled. Its Google OAuth client uses the callback shown by Supabase, typically `https://<project-ref>.supabase.co/auth/v1/callback`. Keep the client secret in the provider configuration.
- The [Supabase redirect list](https://supabase.com/docs/guides/auth/redirect-urls) must include the exact AgriMart return URL, for example `http://localhost:5173/auth/callback` for Vite. Use the same origin and browser tab throughout the flow. Each deployed origin needs its own return URL.
- The [Google role migration](migrations/20261231000001_google_role_selection.sql) targets the auth trigger in the December 31 schema alignment. Review the current trigger before applying it. An unconditional signup trigger can assign Buyer before a new Google user gets to choose Farmer. The migration defers Google profile creation, restricts self-service role writes and leaves existing rows intact. It requires the aligned email column, nullable phone and own-row insert/read policies for `users`, `farmers` and `buyers`. Re-running the earlier alignment can restore the unconditional trigger and backfill pending users as buyers.

Supabase exchanges the one-time code for a session. For Google and linked accounts, FastAPI verifies the Supabase access token at `GET /auth/me` and reads `users.role` by the verified user ID. A missing role leads to workspace selection unless the user selected Farmer or Buyer on the registration form. The browser inserts missing rows through the existing Supabase client. A saved role takes priority. A 401 indicates missing or invalid authentication, and a 503 indicates that verification or account lookup is unavailable.

For offline checks from the repository root, run `npm --prefix frontend test` and `python -m pytest backend/tests/test_auth.py backend/tests/test_assistant.py` with the backend environment active. For an authorized live check, test cancellation, first login, refresh, logout and return with an existing account. Confirm that the same user ID and role survive sign-in and that a wrong password stays on the login page.

## Database files

| Files | Purpose |
| --- | --- |
| [migrations](migrations/) | Timestamped SQL files and two directories with paired `up.sql` and `down.sql` files. |
| [schema.sql](schema.sql) | Standalone table and index definitions. |
| [functions.sql](functions.sql) | Stock reservation, trust scores, order transitions, escrow and pooling logic. It also defines the forward-booking escrow bridge, booking-aware trust scores, notification/KYC self-service guards, KYC verification sync and the service-role-only `refresh_price_insights`, plus the `is_admin()` helper used by the December alignment migration. |
| [rls_policies.sql](rls_policies.sql) | Standalone row-level security policies. |
| [add_insert_policies.sql](add_insert_policies.sql) and [repair_admin_policies.sql](repair_admin_policies.sql) | Targeted policy changes for specific database states. |
| [2027 feature migrations](migrations/) | `20270115000001_create_forward_bookings.sql`, `20270115000002_forward_booking_escrow_and_trust.sql`, `20270115000003_create_pooled_listings.sql`, `20270115000004_create_notifications.sql`, `20270115000005_create_kyc_documents.sql` and `20270115000006_create_price_insights_cache.sql` add the forward bookings, booking escrow bridge, farmer supply pools, notifications, KYC and price-insights tables with their functions and policies. Each file header lists its rollback statements. |
| [20270116 migrations](migrations/) | `20270116000001_payments_and_payouts.sql` (Razorpay columns on `transactions`, `payment_events` webhook audit, `payout_requests`), `20270116000002_transport_marketplace.sql` (`transport_jobs`, `transport_offers`, `transporter_profiles`, `transport_locations`, last-fix columns on `transports`, assignment self-service guards), `20270116000003_notifications_push_sms.sql` (`push_subscriptions`, `notification_preferences`, `notification_deliveries`, `link`/`metadata` on `notifications` with widened guard), `20270116000004_credit_scores.sql` (score snapshots) and `20270116000005_realtime_publication.sql` (consolidated `supabase_realtime` membership). Apply in order after the 20270115 batch. The standalone [schema.sql](schema.sql) / [functions.sql](functions.sql) / [rls_policies.sql](rls_policies.sql) mirror them for fresh projects. |
| [MIGRATIONS.md](MIGRATIONS.md) | Canonical apply-order map for existing vs fresh projects. Validate with `python scripts/check_migrations.py`. |
| [config.toml](config.toml) and [seed.sql](seed.sql) | Empty placeholders in this checkout. |

## Before changing a database

The [August 19 initialization](migrations/20260819145000_init/up.sql) combines the standalone schema, functions and policies. It also overlaps the earlier August 10 migrations. The [auth sync migration](migrations/20260819160000_sync_auth_user/up.sql) adds a signup trigger. Later individual SQL files cover listing districts, email authentication and profile reads.

Compare the target project's applied migrations and existing objects before selecting SQL. Applying all copies in sequence can duplicate triggers or policies. Check which files the migration runner recognizes, especially nested pairs. Treat `down.sql` files as rollback material. Keep existing migration identifiers and paths stable.

Notes on the January 2027 feature migrations:

- Apply the six `2027011500000N` files only after `20261231000000_align_schema_with_app.sql` and `20261231000001_google_role_selection.sql`. They create `public.forward_bookings`, `public.forward_booking_escrow`, `public.pooled_listings`, `public.pool_members`, `public.notifications`, `public.kyc_documents` and `public.price_insights_cache`, and their policies call the alignment migration's `public.is_admin()` helper. Applying them to the early August baseline alone fails on that helper and on the aligned `users`/`farmers`/`buyers` columns.
- The order within the batch matters only between the first two files: `20270115000002` adds the escrow bridge keyed to the `forward_bookings` table created by `20270115000001`. The other four files are independent.
- The escrow ledger in `transactions` is keyed by `transactions.order_id` (UNIQUE NOT NULL) and cannot host rows for a booking with no `orders` row. Bookings therefore use the `forward_booking_escrow` bridge table with the same `Locked`/`Released`/`Refunded` statuses and lock-on-accept, release-on-fulfil, refund-on-cancel triggers. When settlement code converts a fulfilled booking into an `orders` row, it should mirror the bridge row into `transactions`; that conversion stays application-side and is documented, not implemented, in SQL.
- The booking-aware trust functions `calculate_farmer_trust_score_with_bookings` and `calculate_buyer_trust_score_with_bookings` count both `orders` and `forward_bookings` rows (fulfilled bookings credit completion, cancelled bookings add penalty). A deal that exists both as a fulfilled booking and a completed order is counted twice; prefer settling a converted booking through one pipeline.
- `refresh_price_insights(crop, district)` recomputes median/min/max from active `produce_listings` rows and refuses to run outside the service role. `price_insights_cache` is readable by every authenticated role and writable only by the service role, which bypasses row-level security.
- Notification and KYC self-service column guards are triggers (`check_notification_self_service`, `check_kyc_self_service`) in the style of the December Google-role guard, because policies cannot restrict which columns an UPDATE touches.

Notes on the January 2027 (`20270116`) batch:

- Payments extend the escrow ledger instead of forking it: Razorpay order/payment/refund ids live on `transactions`, webhook deliveries are audited (idempotently) in `payment_events`, and farmer payouts are rows in `payout_requests` (`scheduled → processing → paid/failed/cancelled`) scheduled by the backend on its payout weekday. A guard trigger limits browser clients to creating `scheduled` rows and cancelling their own; processing and marking paid stay with the service role/admins (`POST /payments/payouts/run-due` is the cron entry point).
- Transport jobs have the same shape: assignment columns (`assigned_transporter_id`, `assigned_offer_id`, `transport_id`) are writable only through the accepted-offer backend flow (guard triggers), offers can only be withdrawn by their transporter, and GPS pings append to `transport_locations` while updating `transports.current_lat/current_lng/last_location_at`.
- `notification_deliveries` records every channel attempt (`sent`/`failed`/`skipped` with reason); recipients can read but not forge delivery rows. `credit_scores` snapshots are service-role writes — browser clients can only read their own history.
- Realtime: tables are added to the `supabase_realtime` publication inside each migration and again by the idempotent sweep in `20270116000005`. Sensitive tables (`payment_events`, `push_subscriptions`, `kyc_documents`, `notification_deliveries`) are deliberately excluded.
- Disposable verification: `.github/workflows/supabase-disposable.yml` boots a throwaway Supabase, runs `supabase db reset` over the flat chain, smoke-checks tables/RLS/realtime (`scripts/smoke_supabase.py`) and runs the backend tests against it. See [MIGRATIONS.md](MIGRATIONS.md) for why the flat chain (not the nested pairs) is the CLI path.
