-- Kiosk registry for the admin portal (backend/app/routers/admin.py).
-- The admin API falls back to a process-local seed store until this table
-- exists; applying this migration switches /admin/kiosks to durable
-- database rows. The service-role client used by FastAPI
-- bypasses RLS; the policies below scope direct (anon-key) access to admins.

create table if not exists public.kiosks (
    id text primary key,
    name text not null,
    district text,
    address text,
    latitude text,
    longitude text,
    operator_name text,
    operator_phone text,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.kiosks enable row level security;

drop policy if exists kiosks_admin_read on public.kiosks;
create policy kiosks_admin_read on public.kiosks
    for select
    using (
        exists (
            select 1 from public.users
            where users.id = auth.uid() and users.role = 'admin'
        )
    );

drop policy if exists kiosks_admin_write on public.kiosks;
create policy kiosks_admin_write on public.kiosks
    for all
    using (
        exists (
            select 1 from public.users
            where users.id = auth.uid() and users.role = 'admin'
        )
    )
    with check (
        exists (
            select 1 from public.users
            where users.id = auth.uid() and users.role = 'admin'
        )
    );
