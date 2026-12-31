# Migration history — canonical map

This file is the single source of truth for which SQL to apply, in which
order, on an existing project vs a fresh one. `scripts/check_migrations.py`
validates this map against the files on disk (run it after adding a file).

## Rules

- Never re-apply a file a project already has; compare first
  (`select version, name from supabase_migrations.schema_migrations order by version;`).
- The standalone trio — [schema.sql](schema.sql), [functions.sql](functions.sql),
  [rls_policies.sql](rls_policies.sql) — mirrors the migration chain for
  **fresh projects only**. Do not apply both the trio and the chain.
- Nested `up.sql`/`down.sql` pairs are **not** picked up by `supabase db reset`;
  the flat `.sql` chain below is the CLI path. Pairs are kept as readable
  rollback/reference material.

## Existing project (has the August 2026 baseline)

Apply in exactly this order; skip anything already recorded:

| # | File | Purpose |
| --- | --- | --- |
| 1 | `20260810000001_create_users_table.sql` … `20260810000006_setup_rls_policies.sql` | Original core tables + RLS (superseded on fresh projects by the `20260819145000_init` pair). |
| 2 | `20260823000000_add_district_to_listings.sql`, `20260823000001_allow_email_auth.sql`, `20260823000002_allow_public_farmer_buyer_read.sql` | District column, email auth, public profile reads. |
| 3 | `20261231000000_align_schema_with_app.sql` | Aligns columns/types/triggers/policies with the apps; defines `is_admin()` and booking/trust functions. |
| 4 | `20261231000001_google_role_selection.sql` | Defers Google profile creation until role selection. |
| 5 | `20270115000001_create_forward_bookings.sql`, `20270115000002_forward_booking_escrow_and_trust.sql`, `20270115000003_create_pooled_listings.sql`, `20270115000004_create_notifications.sql`, `20270115000005_create_kyc_documents.sql`, `20270115000006_create_price_insights_cache.sql` | Forward bookings + escrow bridge, supply pools, notifications, KYC, price insights. Apply **in order** (2 depends on 1). |
| 6 | `20270116000001_payments_and_payouts.sql`, `20270116000002_transport_marketplace.sql`, `20270116000003_notifications_push_sms.sql`, `20270116000004_credit_scores.sql`, `20270116000005_realtime_publication.sql` | Razorpay ledger/payouts, transport marketplace + locations, push/SMS tables, credit scores, realtime publication sweep. Apply in order. |

After step 5/6, recompute the cache once with the service role (see
[START_HERE](../docs/START_HERE.md) deployment checklist).

## Fresh project

Either:

1. **CLI path**: `supabase db reset` applies the flat chain (steps 1–6 above,
   excluding the nested pairs). This is what disposable CI exercises.
2. **Standalone path**: apply [schema.sql](schema.sql), then
   [functions.sql](functions.sql), then [rls_policies.sql](rls_policies.sql).
   These already contain every table, function and policy above (including
   the January 2027 batches). Then seed auth/project settings per
   [README.md](README.md).

## Known overlaps (do not apply twice)

- `20260819145000_init/up.sql` bundles schema+functions+policies and overlaps
  the August 10 files. Pick one baseline.
- `20260819160000_sync_auth_user/up.sql` adds the signup trigger that the
  December alignment later rewrites; on the flat chain the alignment's
  trigger definition wins because it runs later.
- Standalone `add_insert_policies.sql` / `repair_admin_policies.sql` are
  targeted repairs for specific drifted projects, not part of either chain.

## Rollback

Most feature migrations carry inline `Down/rollback notes` in their headers.
The two August 19 pairs ship `down.sql`. There is no automated down-migration
runner; review the notes before rolling back in production.
