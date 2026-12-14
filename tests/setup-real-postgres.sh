#!/usr/bin/env bash
# Prepares a REAL Postgres database that mimics Supabase's role setup, for running the test-suite
# against the production driver (postgres.js) instead of the embedded PGlite.
#   ADMIN_URL=postgres://postgres@localhost:5433/postgres bash tests/setup-real-postgres.sh
# then: TEST_DATABASE_URL=postgres://app:app@localhost:5433/leadrescue_test npm test
set -euo pipefail
ADMIN_URL=${ADMIN_URL:-postgres://postgres@localhost:5433/postgres}
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
drop database if exists leadrescue_test;
do $$ begin if not exists (select 1 from pg_roles where rolname='app') then
  -- like Supabase's "postgres" role: not a superuser, but bypasses RLS and can switch to "authenticated"
  create role app login password 'app' bypassrls createrole; end if; end $$;
create database leadrescue_test owner app;
SQL
DB_URL="${ADMIN_URL%/*}/leadrescue_test"
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f src/lib/db/local-auth-stub.sql
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -c "grant authenticated, anon, service_role to app; grant usage, create on schema auth to app; grant all on all tables in schema auth to app; grant create on schema public to app;"
APP_URL="postgres://app:app@${ADMIN_URL#*@}"; APP_URL="${APP_URL%/*}/leadrescue_test"
for f in supabase/migrations/*.sql; do psql "$APP_URL" -v ON_ERROR_STOP=1 -q -f "$f"; done
echo "ready: TEST_DATABASE_URL=$APP_URL"
