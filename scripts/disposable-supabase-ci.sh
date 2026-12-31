#!/usr/bin/env bash
# Disposable Supabase CI: boot a throwaway local Supabase, apply the flat
# migration chain with `supabase db reset`, smoke-check the schema, then run
# the backend tests against it. Always tears the stack down.
#
# Prerequisites: Docker, Supabase CLI (`npm i -g supabase`), Python 3.11 with
# psycopg (`pip install 'psycopg[binary]'`). The repo's supabase/config.toml
# is an empty placeholder in this checkout, so a generated config is used
# for the run and the original file is restored afterwards.
set -euo pipefail

cd "$(dirname "$0")/.."
RUN_BACKEND_TESTS="${RUN_BACKEND_TESTS:-1}"

cleanup() {
  echo "== stopping disposable supabase =="
  supabase stop --no-backup >/dev/null 2>&1 || true
  if [ -n "${CONFIG_BACKUP:-}" ] && [ -f "$CONFIG_BACKUP" ]; then
    mv "$CONFIG_BACKUP" supabase/config.toml
  fi
}
trap cleanup EXIT

if ! command -v supabase >/dev/null 2>&1; then
  echo "ERROR: supabase CLI not found (npm i -g supabase)" >&2
  exit 1
fi
if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: docker not found" >&2
  exit 1
fi

# The checked-in config.toml is empty; generate a real one for local Supabase.
CONFIG_BACKUP=""
if [ ! -s supabase/config.toml ]; then
  if [ -f supabase/config.toml ]; then
    CONFIG_BACKUP="$(mktemp)"
    cp supabase/config.toml "$CONFIG_BACKUP"
    rm supabase/config.toml
  fi
  supabase init >/dev/null
fi

echo "== supabase start =="
supabase start

echo "== migration map check =="
python3 scripts/check_migrations.py

echo "== supabase db reset (flat migration chain) =="
supabase db reset

# Resolve connection details from the CLI status output.
STATUS_JSON="$(supabase status --output json 2>/dev/null || true)"
DB_URL="$(printf '%s' "$STATUS_JSON" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("DB_URL") or d.get("DATABASE_URL") or "")' 2>/dev/null || true)"
API_URL="$(printf '%s' "$STATUS_JSON" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("API_URL") or d.get("SUPABASE_URL") or "")' 2>/dev/null || true)"
ANON_KEY="$(printf '%s' "$STATUS_JSON" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("ANON_KEY") or "")' 2>/dev/null || true)"
SERVICE_KEY="$(printf '%s' "$STATUS_JSON" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("SERVICE_ROLE_KEY") or "")' 2>/dev/null || true)"
if [ -z "$DB_URL" ]; then
  DB_URL="$(supabase status 2>/dev/null | grep -oE 'postgresql://[^[:space:]]+' | head -1 || true)"
fi
export DATABASE_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
echo "smoke against $DATABASE_URL"

echo "== schema smoke checks =="
python3 scripts/smoke_supabase.py

if [ "$RUN_BACKEND_TESTS" = "1" ]; then
  echo "== backend tests against disposable supabase =="
  SUPABASE_URL="${API_URL:-http://127.0.0.1:54321}" \
  SUPABASE_ANON_KEY="${ANON_KEY}" \
  SUPABASE_SERVICE_KEY="${SERVICE_KEY}" \
  JWT_SECRET="disposable-ci-secret" \
  python3 -m pytest backend/tests -q
fi

echo "== disposable supabase CI passed =="
