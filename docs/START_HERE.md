# Local setup

Use the repository root as your starting directory. The [CI workflow](../.github/workflows/ci.yml) targets Node.js 20 and Python 3.11. Use a development Supabase project and review the [SQL notes](../supabase/README.md) before making database changes.

## 1. Configure each component

For a new checkout, these PowerShell commands create only missing local files.

```powershell
if (!(Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

| File | What to supply |
| --- | --- |
| [Frontend template](../frontend/.env.example) | Put the project URL in `VITE_SUPABASE_URL` and its public anon or publishable key in `VITE_SUPABASE_ANON_KEY`. The API defaults to `http://localhost:8000` and the phone country code defaults to `91`. |
| [Backend template](../backend/.env.example) | Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY` and `JWT_SECRET`. Set `FRONTEND_URL` to the browser origin. Leave unused optional services blank. |

### Migrating from the shared root configuration

Keep the existing credential values in your private server configuration. Map the old root server settings to `backend/.env` or the corresponding runtime variables. Copy only the four names in the frontend template to `frontend/.env`. Remove any old browser-side provider key settings from local Vite configuration. Application code no longer supplies provider credentials.

For remote answers, configure `GEMINI_API_KEY` and a model available to your account in `GEMINI_MODEL`. Crop analysis uses `ROBOFLOW_API_KEY` and `WEATHER_API_KEY`. Streaming voice settings include `GROQ_API_KEY`, Ollama and text-to-speech options. See the [AI module guide](../backend/app/ai/README.md).

## 2. Choose a startup method

### Landing page media

The public route plays a short growth sequence before an interactive tomato plant. Scroll, choose **Scroll to grow**, or use **Add more water** and **Skip growth**; once mature, moving the pointer orbits the plant slightly. Use **Menu → Replay growth** to see the sequence again. Reduced motion opens a still version of the mature hero directly. Signed-in users go to their role dashboard.

The landing page uses the 82 numbered tomato growth frames (`0.avif` through `81.avif`) in `frontend/src/pages/auth/local-sequence/` from [Farm Minerals](https://www.farmminerals.com/promo). The project owner confirmed publication permission for these frames. Include them in source control and Docker builds. Production serves the frames as versioned assets. The local review preview additionally uses `maize.svg`. Keep it and `canopy.avif` out of releases.

The mature plant is a procedural WebGL mesh (`tomatoModel.js`) textured from the last frame; if WebGL is unavailable the mature frame stays visible. The two farm photos (`field.png`, `harvest.png`) are generated illustrations of the marketplace.

### Local development

In PowerShell, prepare the frontend and a Python environment once. Reuse an existing backend virtual environment if available.

```powershell
npm --prefix frontend ci
python -m venv backend/venv
.\backend\venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
```

In the activated terminal, use `npm run dev:backend`. In a second terminal at the repository root, use `npm run dev:frontend`. On macOS or Linux, activate Python with `source backend/venv/bin/activate`.

### Docker Compose

```sh
docker compose --env-file frontend/.env up --build
```

The [Compose file](../docker-compose.yml) passes the four public values to the Vite build and loads `backend/.env` only into FastAPI at runtime. Rebuild the frontend after changing browser settings. Both Vite and Nginx can also proxy the UI's requests when `VITE_API_URL=/api`.

## 3. Check the setup

Open [the app](http://localhost:5173), [API health](http://localhost:8000/health) or [API docs](http://localhost:8000/docs). For local diagnostics, use `npm run health` or `node scripts/check-health.js`. Diagnostics contact the configured services. Container-only setups can report missing host dependencies.

## 4. Feature tables in Supabase

A second pass of feature work is backed by database tables that live beside the marketplace core (`users`, `farmers`, `buyers`, `produce_listings`, `orders`, `transports`, `transactions`, `disputes`, `pooled_contributions`). Review the [SQL notes](../supabase/README.md) before applying anything.

| Table | Purpose | Endpoint surface it backs |
| --- | --- | --- |
| `forward_bookings` | Advance crop contracts between a buyer and a farmer, with quantity, unit, price per unit, delivery window and a `requested/accepted/rejected/fulfilled/cancelled` lifecycle. | Forward-booking request, accept/reject and fulfilment flows for buyers and farmers. |
| `forward_booking_escrow` | Escrow bridge ledger for bookings with the same `Locked/Released/Refunded` states as `transactions`. | Escrow status shown on booking detail screens. |
| `pooled_listings` and `pool_members` | Farmer-side supply pools (crop, quantity, unit, target price, `open/closed/fulfilled/cancelled`) and the farmers committed to each pool. | Pooling screens next to the existing buyer-side `pooled_contributions` group buying. |
| `notifications` | Per-user in-app messages with a read flag. | Notification inbox and unread counters. |
| `kyc_documents` | Verification submissions (`pending/verified/rejected`) with admin review fields. | KYC submission for users and the admin verification queue. |
| `price_insights_cache` | Median, minimum and maximum listing price per crop and district. | `GET /market/price-insights` (cache when populated, otherwise the shared reference table in `price_reference.py`), district trends and crop pricing answers served from [market.py](../backend/app/routers/market.py). |
| `transactions` (extended), `payment_events`, `payout_requests` | Razorpay order/payment/refund ids on the escrow ledger, idempotent webhook audit log, and weekday-scheduled farmer payouts. | `POST /payments/orders|verify|refunds`, `POST /payments/webhook`, payout schedule/list/cancel and admin `POST /payments/payouts/run-due`. |
| `transport_jobs`, `transport_offers`, `transporter_profiles`, `transport_locations` | Dispatch jobs with transporter bidding, vehicle profiles and append-only GPS pings (plus last-fix columns on `transports`). | `/transport/jobs`, `/transport/offers`, `/transport/transports/{id}/location`, `/transport/by-order/{orderId}` tracking. |
| `push_subscriptions`, `notification_preferences`, `notification_deliveries` | Web Push endpoints, per-channel opt-ins, and the push/SMS/email delivery audit (`sent`/`failed`/`skipped`). | Notification preferences + push registration, admin dispatch; in-app inbox stays on `notifications`. |
| `credit_scores` | Internal 300–900 credit-score snapshots (grade + indicative limit + factors). | `GET /credit/me`, `POST /credit/me/recompute`, history. |

Application order for these tables and their functions:

1. Ensure the December alignment pair is applied: `20261231000000_align_schema_with_app.sql`, then `20261231000001_google_role_selection.sql`.
2. Apply the January 2027 files in ascending order: `20270115000001_create_forward_bookings.sql`, `20270115000002_forward_booking_escrow_and_trust.sql`, `20270115000003_create_pooled_listings.sql`, `20270115000004_create_notifications.sql`, `20270115000005_create_kyc_documents.sql`, `20270115000006_create_price_insights_cache.sql`. Only the first two are strictly ordered; the rest are independent.
3. Then apply the second January batch in order: `20270116000001_payments_and_payouts.sql`, `20270116000002_transport_marketplace.sql`, `20270116000003_notifications_push_sms.sql`, `20270116000004_credit_scores.sql`, `20270116000005_realtime_publication.sql` (Razorpay/payouts, transport marketplace, push/SMS, credit, realtime). See [Migration history](../supabase/MIGRATIONS.md) for the canonical map.
4. For a fresh project, the standalone [schema.sql](../supabase/schema.sql), [functions.sql](../supabase/functions.sql) and [rls_policies.sql](../supabase/rls_policies.sql) already contain the same tables, functions and policies, so the migrations above are only for existing projects.

Behaviour worth knowing before wiring endpoints:

- Escrow linkage is bridged, not merged. The existing ledger `transactions` requires a non-null unique `order_id`, so a booking without an `orders` row keeps escrow in `forward_booking_escrow`. Locks happen when a booking becomes `accepted`, release when it becomes `fulfilled`, refunds when it becomes `cancelled`. When backend code converts a fulfilled booking into an order, it must mirror the bridge row into `transactions` or the settlement stays invisible to order escrow queries.
- Trust scores widen, they do not fork. `calculate_farmer_trust_score_with_bookings` and `calculate_buyer_trust_score_with_bookings` keep the existing score formula but count bookings alongside orders; triggers recalculate both parties when a booking becomes `fulfilled` or `cancelled`. A deal settled twice (fulfilled booking plus completed order) is counted twice, so pick one settlement pipeline per deal.
- KYC review flips `farmers.is_verified` / `buyers.is_verified` automatically when a document moves to `verified`; owners can insert and read their submissions but triggers block self-service review-field edits.
- `price_insights_cache` refresh runs only with the service role: call `refresh_price_insights(crop, district)` from backend service-role code after listing changes. Every authenticated role can read the cache.

## 5. Deployment checklist (before first production deploy)

1. **Apply migrations in order** on the production project (skip versions already recorded). After the December pair (`20261231000000_align_schema_with_app.sql`, `20261231000001_google_role_selection.sql`), apply the six January 2027 files **in order**: `20270115000001_create_forward_bookings.sql`, `20270115000002_forward_booking_escrow_and_trust.sql`, `20270115000003_create_pooled_listings.sql`, `20270115000004_create_notifications.sql`, `20270115000005_create_kyc_documents.sql`, `20270115000006_create_price_insights_cache.sql`. Then the five `20270116*` files (payments/payouts, transport marketplace, push/SMS, credit scores, realtime publication) in order. The canonical map for existing vs fresh projects is [supabase/MIGRATIONS.md](../supabase/MIGRATIONS.md); validate with `python scripts/check_migrations.py`.
2. **Refresh price insights** with the service role after listing changes (and once for every crop/district after step 1). The backend exposes this as `POST /market/price-insights/refresh` (farmer/admin session; the DB function itself only runs under the service role the backend uses), and the create-listing flow calls it best-effort. From SQL with the service role: `select public.refresh_price_insights('Tomato', 'Kolar');`
3. **Set `CORS_EXTRA_ORIGINS`** in the backend runtime environment to your production frontend origin (comma-separated if several, never `*`), e.g. `CORS_EXTRA_ORIGINS=https://app.example.com`. `FRONTEND_URL` remains the always-allowed primary origin.
4. **Optional provider keys** (each feature stays safely disabled until its keys exist): `RAZORPAY_KEY_ID/SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAYX_ACCOUNT_NUMBER`, `PAYOUT_WEEKDAY/PAYOUT_MIN_AMOUNT_INR/PAYOUT_HOLD_DAYS`; `VAPID_PUBLIC_KEY/PRIVATE_KEY` (+ `VITE_VAPID_PUBLIC_KEY` in the frontend) for push; `SMS_PROVIDER` (`msg91`/`twilio`/`mock`) + provider keys for SMS; `RESEND_API_KEY` for email; `SENTRY_DSN/SENTRY_ENVIRONMENT` (backend) and `VITE_SENTRY_DSN/VITE_SENTRY_ENVIRONMENT` (frontend) for error tracking. See [backend/.env.example](../backend/.env.example) and [frontend/.env.example](../frontend/.env.example).
5. **Payouts runbook**: scheduled payouts are processed by calling `POST /payments/payouts/run-due` (admin session) from your scheduler/cron on the payout weekday, or on demand. Webhooks (`payment.captured`, `refund.*`, `payout.*`) keep the ledger current between runs — point the Razorpay dashboard webhook at `/payments/webhook` with the configured secret.
6. **Verify on a disposable stack first**: the `Disposable Supabase` workflow (`.github/workflows/supabase-disposable.yml`) applies the full chain to a throwaway Supabase and smoke-checks it; run it (or `bash scripts/disposable-supabase-ci.sh` locally with Docker + the Supabase CLI) before applying anything to production.

See [troubleshooting](TROUBLESHOOTING.md) and the [repository map](../README.md).
