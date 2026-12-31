#!/usr/bin/env python3
"""Validate supabase/MIGRATIONS.md against the files on disk.

Checks: every flat migration is listed in the canonical map, filename
versions are unique and parseable, feature migrations (20270115*/20270116*)
carry rollback notes and a transaction wrapper, and the January batches are
complete and ordered. Exits non-zero on errors; warnings are printed only.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "supabase" / "migrations"
MANIFEST = ROOT / "supabase" / "MIGRATIONS.md"

CANONICAL = [
    "20260810000001_create_users_table.sql",
    "20260810000002_create_farmers_buyers.sql",
    "20260810000003_create_produce_listings.sql",
    "20260810000004_create_orders_table.sql",
    "20260810000005_create_transports_transactions.sql",
    "20260810000006_setup_rls_policies.sql",
    "20260823000000_add_district_to_listings.sql",
    "20260823000001_allow_email_auth.sql",
    "20260823000002_allow_public_farmer_buyer_read.sql",
    "20261231000000_align_schema_with_app.sql",
    "20261231000001_google_role_selection.sql",
    "20270115000001_create_forward_bookings.sql",
    "20270115000002_forward_booking_escrow_and_trust.sql",
    "20270115000003_create_pooled_listings.sql",
    "20270115000004_create_notifications.sql",
    "20270115000005_create_kyc_documents.sql",
    "20270115000006_create_price_insights_cache.sql",
    "20270116000001_payments_and_payouts.sql",
    "20270116000002_transport_marketplace.sql",
    "20270116000003_notifications_push_sms.sql",
    "20270116000004_credit_scores.sql",
    "20270116000005_realtime_publication.sql",
]

EXPECTED_PAIRS = {
    "20260819145000_init": "up.sql/down.sql",
    "20260819160000_sync_auth_user": "up.sql/down.sql",
}

NAME_RE = re.compile(r"^(\d{14})_([a-z0-9_]+)\.sql$")


def main() -> int:
    errors, warnings = [], []
    if not MIGRATIONS.is_dir():
        print(f"ERROR: {MIGRATIONS} not found")
        return 1

    flat = sorted(p.name for p in MIGRATIONS.glob("*.sql"))
    versions = {}
    for name in flat:
        match = NAME_RE.match(name)
        if not match:
            errors.append(f"unparseable migration filename: {name}")
            continue
        version = match.group(1)
        if version in versions:
            errors.append(f"duplicate migration version {version}: {versions[version]} and {name}")
        versions[version] = name

    for expected in CANONICAL:
        if expected not in flat:
            errors.append(f"canonical migration missing on disk: {expected}")
    for name in flat:
        if name not in CANONICAL:
            errors.append(f"migration on disk but not in canonical map (update supabase/MIGRATIONS.md): {name}")

    manifest_text = MANIFEST.read_text(encoding="utf-8") if MANIFEST.exists() else ""
    if not manifest_text:
        errors.append("supabase/MIGRATIONS.md is missing")
    else:
        for name in CANONICAL:
            if name not in manifest_text and name.split("_", 1)[-1] not in manifest_text:
                # The August 10 files are listed as a range in the manifest.
                if not name.startswith("2026081000000"):
                    warnings.append(f"migration not mentioned in MIGRATIONS.md: {name}")

    for name in flat:
        if name.startswith(("20270115", "20270116")):
            text = (MIGRATIONS / name).read_text(encoding="utf-8", errors="ignore")
            if "rollback" not in text.lower():
                errors.append(f"{name}: missing rollback notes in header")
            if not text.lstrip().endswith("COMMIT;") and "\nCOMMIT;" not in text:
                warnings.append(f"{name}: no COMMIT; terminator found")

    for dirname, expected_files in EXPECTED_PAIRS.items():
        pair_dir = MIGRATIONS / dirname
        present = sorted(p.name for p in pair_dir.glob("*.sql")) if pair_dir.is_dir() else []
        if present != ["down.sql", "up.sql"]:
            warnings.append(f"nested pair {dirname}: expected up.sql/down.sql, found {present or 'nothing'}")

    ordered_versions = [versions[v] for v in sorted(versions)]
    if ordered_versions != [n for n in CANONICAL if n in flat]:
        warnings.append("on-disk order differs from canonical order (check timestamps)")

    for warning in warnings:
        print(f"WARN: {warning}")
    for error in errors:
        print(f"ERROR: {error}")
    if errors:
        print(f"\n{len(errors)} migration problem(s) found.")
        return 1
    print(f"OK: {len(flat)} flat migrations match the canonical map in supabase/MIGRATIONS.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
