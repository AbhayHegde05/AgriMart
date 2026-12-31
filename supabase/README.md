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
| [functions.sql](functions.sql) | Stock reservation, trust scores, order transitions, escrow and pooling logic. |
| [rls_policies.sql](rls_policies.sql) | Standalone row-level security policies. |
| [add_insert_policies.sql](add_insert_policies.sql) and [repair_admin_policies.sql](repair_admin_policies.sql) | Targeted policy changes for specific database states. |
| [config.toml](config.toml) and [seed.sql](seed.sql) | Empty placeholders in this checkout. |

## Before changing a database

The [August 19 initialization](migrations/20260819145000_init/up.sql) combines the standalone schema, functions and policies. It also overlaps the earlier August 10 migrations. The [auth sync migration](migrations/20260819160000_sync_auth_user/up.sql) adds a signup trigger. Later individual SQL files cover listing districts, email authentication and profile reads.

Compare the target project's applied migrations and existing objects before selecting SQL. Applying all copies in sequence can duplicate triggers or policies. Check which files the migration runner recognizes, especially nested pairs. Treat `down.sql` files as rollback material. Keep existing migration identifiers and paths stable.
