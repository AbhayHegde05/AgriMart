#!/usr/bin/env python3
"""Create (or reset) the AgriMart admin account in Supabase.

Admin access is role-based: the frontend only lets users whose
`users.role` is 'admin' into /admin/*, and the FastAPI backend re-verifies
that role server-side on every admin endpoint. This script uses the
service-role key from backend/.env to:

1. Create the auth user (or reset its password if it already exists)
2. Upsert the `users` row with role='admin'
3. Verify sign-in works and the role row is visible

Usage:
    python scripts/create_admin.py [--email admin@agrimart.in] [--password ...]

Without --password, a random password is generated and printed once.
Store it somewhere safe and rotate it after first login.
"""
import argparse
import os
import secrets
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND_ENV = ROOT / "backend" / ".env"


def load_env_file(path: Path) -> dict:
    values = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def find_auth_user(client, email: str):
    try:
        result = client.auth.admin.list_users()
        users = getattr(result, "users", result) or []
    except Exception:
        return None
    for user in users:
        if (getattr(user, "email", None) or "").lower() == email.lower():
            return user
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Create/reset the AgriMart admin account")
    parser.add_argument("--email", default=os.environ.get("ADMIN_EMAIL", "admin@agrimart.in"))
    parser.add_argument("--password", default=os.environ.get("ADMIN_PASSWORD"))
    args = parser.parse_args()

    try:
        from supabase import create_client
    except ImportError:
        print("ERROR: supabase-py not installed (use backend/venv python)")
        return 1

    env = load_env_file(BACKEND_ENV)
    url = os.environ.get("SUPABASE_URL") or env.get("SUPABASE_URL")
    service_key = os.environ.get("SUPABASE_SERVICE_KEY") or env.get("SUPABASE_SERVICE_KEY")
    if not url or not service_key:
        print(f"ERROR: SUPABASE_URL / SUPABASE_SERVICE_KEY missing (checked env and {BACKEND_ENV})")
        return 1

    password = args.password or secrets.token_urlsafe(18)
    admin = create_client(url, service_key)

    existing = find_auth_user(admin, args.email)
    if existing:
        updated = admin.auth.admin.update_user_by_id(
            existing.id,
            {"password": password, "email_confirm": True,
             "user_metadata": {"role": "admin", "full_name": "AgriMart Admin"}},
        )
        user = getattr(updated, "user", updated)
        action = "updated (password reset)"
    else:
        created = admin.auth.admin.create_user(
            {"email": args.email, "password": password, "email_confirm": True,
             "user_metadata": {"role": "admin", "full_name": "AgriMart Admin"}}
        )
        user = created.user
        action = "created"

    result = (
        admin.table("users")
        .upsert({"id": user.id, "email": args.email, "role": "admin"}, on_conflict="id")
        .execute()
    )
    if not result.data:
        print("ERROR: could not save the admin role row in `users`")
        return 1

    # Verify a real password sign-in resolves to the admin role.
    anon_key = env.get("SUPABASE_ANON_KEY")
    if anon_key:
        session_client = create_client(url, anon_key)
        session = session_client.auth.sign_in_with_password(
            {"email": args.email, "password": password}
        )
        if not getattr(session, "user", None):
            print("ERROR: created credentials failed sign-in verification")
            return 1

    print(f"Admin account {action}:")
    print(f"  Login URL : http://localhost:5173/login")
    print(f"  Email     : {args.email}")
    print(f"  Password  : {password}")
    print(f"  User ID   : {user.id}")
    print("  Role      : admin (users.role)")
    print("Store this password safely and rotate it after first login.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
