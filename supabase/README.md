# Supabase database files

The frontend uses Supabase Auth and queries tables with the public client. FastAPI also uses a private service-role client. Both components must target the same project.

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
