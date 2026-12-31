-- Private, listing-specific buyer/farmer conversations. Apply after the profile migrations.
begin;
-- Opt in explicitly. Do not publish sign-in phone numbers.
alter table public.farmers add column marketplace_phone text
  check (marketplace_phone ~ '^[+][1-9][0-9]{7,14}$');

create table public.listing_messages (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.produce_listings(id) on delete cascade,
  buyer_id uuid not null references public.buyers(buyer_id) on delete cascade,
  farmer_id uuid not null references public.farmers(farmer_id) on delete cascade,
  sender_id uuid not null default auth.uid(),
  buyer_name text not null,
  farmer_name text not null,
  crop text not null,
  body text not null check (char_length(btrim(body)) between 1 and 1500),
  created_at timestamptz not null default now(),
  check (buyer_id <> farmer_id and sender_id in (buyer_id, farmer_id))
);
create index listing_messages_buyer on public.listing_messages (buyer_id, created_at desc);
create index listing_messages_farmer on public.listing_messages (farmer_id, created_at desc);
create index listing_messages_thread on public.listing_messages (listing_id, buyer_id, farmer_id, created_at desc);

-- Resolve identity and display names on the server, including across profile RLS.
create function public.prepare_listing_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.sender_id := auth.uid();
  select p.farmer_id, p.crop_type, f.full_name, b.full_name
    into new.farmer_id, new.crop, new.farmer_name, new.buyer_name
    from public.produce_listings p
    join public.farmers f on f.farmer_id = p.farmer_id
    join public.buyers b on b.buyer_id = new.buyer_id
    where p.id = new.listing_id;
  if new.sender_id is null or new.farmer_id is null or
     not (new.sender_id = new.buyer_id or
          (new.sender_id = new.farmer_id and exists (
            select 1 from public.listing_messages m where m.listing_id = new.listing_id
              and m.farmer_id = new.farmer_id and m.buyer_id = new.buyer_id
              and m.sender_id = new.buyer_id
          ))) then
    raise exception 'Conversation unavailable';
  end if;
  return new;
end $$;
revoke all on function public.prepare_listing_message() from public, anon, authenticated;
create trigger listing_message_identity before insert on public.listing_messages
for each row execute function public.prepare_listing_message();

alter table public.listing_messages enable row level security;
revoke all on public.listing_messages from public, anon, authenticated;
grant select, insert (listing_id, buyer_id, body) on public.listing_messages to authenticated;
create policy "Participants read their messages" on public.listing_messages
for select to authenticated using (auth.uid() in (buyer_id, farmer_id));
create policy "Participants send as themselves" on public.listing_messages
for insert to authenticated with check (auth.uid() = sender_id and auth.uid() in (buyer_id, farmer_id));

create view public.listing_inbox with (security_invoker = true) as
select distinct on (listing_id, buyer_id, farmer_id) *
from public.listing_messages
order by listing_id, buyer_id, farmer_id, created_at desc, id desc;
revoke all on public.listing_inbox from public, anon, authenticated;
grant select on public.listing_inbox to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.listing_messages;
  end if;
end $$;
commit;
