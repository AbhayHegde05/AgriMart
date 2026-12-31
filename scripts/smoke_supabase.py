#!/usr/bin/env python3
"""Smoke-check a disposable/local Supabase after `supabase db reset`.

Asserts the consolidated schema exists, RLS is on for the 2027 tables, the
realtime publication includes the subscribed tables, the credit-score range
check is present, and refresh_price_insights refuses non-service roles.
Connects via DATABASE_URL (default: local Supabase postgres).
"""
import os
import sys

EXPECTED_TABLES = [
    "users", "farmers", "buyers", "produce_listings", "orders", "transports",
    "transactions", "disputes", "pooled_contributions", "forward_bookings",
    "forward_booking_escrow", "pooled_listings", "pool_members", "notifications",
    "kyc_documents", "price_insights_cache", "payment_events", "payout_requests",
    "transport_jobs", "transport_offers", "transporter_profiles",
    "transport_locations", "push_subscriptions", "notification_preferences",
    "notification_deliveries", "credit_scores",
]

RLS_TABLES = [
    "payout_requests", "payment_events", "transport_jobs", "transport_offers",
    "transporter_profiles", "transport_locations", "push_subscriptions",
    "notification_preferences", "notification_deliveries", "credit_scores",
]

REALTIME_TABLES = [
    "orders", "transports", "transport_jobs", "transport_locations",
    "payout_requests", "notifications", "credit_scores",
]


def main() -> int:
    try:
        import psycopg
    except ImportError:
        print("ERROR: psycopg not installed (pip install 'psycopg[binary]')")
        return 1

    url = os.environ.get("DATABASE_URL") or "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
    failures = []

    def check(label, ok, detail=""):
        print(f"{'PASS' if ok else 'FAIL'}: {label}" + (f" — {detail}" if detail and not ok else ""))
        if not ok:
            failures.append(label)

    with psycopg.connect(url) as conn:
        with conn.cursor() as cur:
            cur.execute("select tablename from pg_tables where schemaname = 'public'")
            present = {row[0] for row in cur.fetchall()}
            missing = [t for t in EXPECTED_TABLES if t not in present]
            check("all expected tables exist", not missing, f"missing: {missing}")

            cur.execute(
                "select relname from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity"
            )
            rls_on = {row[0] for row in cur.fetchall()}
            missing_rls = [t for t in RLS_TABLES if t not in rls_on]
            check("RLS enabled on 2027 tables", not missing_rls, f"missing RLS: {missing_rls}")

            cur.execute(
                "select tablename from pg_publication_tables where pubname = 'supabase_realtime'"
            )
            published = {row[0] for row in cur.fetchall()}
            missing_rt = [t for t in REALTIME_TABLES if t not in published]
            check("realtime publication covers subscribed tables", not missing_rt, f"missing: {missing_rt}")

            cur.execute(
                "select count(*) from information_schema.check_constraints "
                "where constraint_schema = 'public' and check_clause like '%300%900%'"
            )
            check("credit score 300-900 check constraint exists", cur.fetchone()[0] >= 1)

            cur.execute("select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace "
                        "where n.nspname = 'public' and proname = 'refresh_price_insights'")
            check("refresh_price_insights function exists", cur.fetchone() is not None)
        conn.commit()

        # The refresh function must refuse non-service roles.
        try:
            with conn.cursor() as cur:
                cur.execute("set role authenticated")
                cur.execute("select public.refresh_price_insights('Tomato', 'Kolar')")
            conn.rollback()
            check("refresh_price_insights refuses authenticated role", False, "call unexpectedly succeeded")
        except Exception:
            conn.rollback()
            check("refresh_price_insights refuses authenticated role", True)

    if failures:
        print(f"\n{len(failures)} smoke check(s) failed.")
        return 1
    print("\nDisposable Supabase smoke checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
