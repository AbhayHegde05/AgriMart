-- Price alerts for the buyer/farmer price-intelligence feature
-- (backend/app/routers/market.py: POST/GET/DELETE /market/price-alerts,
-- POST /market/price-alerts/check). Until applied, the router falls back
-- to a process-local store and reports source="memory".

create table if not exists public.price_alerts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    crop_type text not null,
    district text,
    target_price numeric not null check (target_price > 0),
    is_active boolean not null default true,
    triggered_at timestamptz,
    created_at timestamptz not null default now()
);

alter table public.price_alerts enable row level security;

drop policy if exists price_alerts_own_all on public.price_alerts;
create policy price_alerts_own_all on public.price_alerts
    for all
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists price_alerts_admin_read on public.price_alerts;
create policy price_alerts_admin_read on public.price_alerts
    for select
    using (
        exists (
            select 1 from public.users
            where users.id = auth.uid() and users.role = 'admin'
        )
    );

create index if not exists idx_price_alerts_user_active
    on public.price_alerts (user_id, is_active);
