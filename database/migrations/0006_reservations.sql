-- Reservations. Tables are linked through reservation_tables, whose exclusion constraint makes
-- double-booking a table (including merged tables) impossible at the database level.

create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  guest_id uuid not null references public.guests (id) on delete restrict,
  party_size smallint not null check (party_size between 1 and 200),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.reservation_status not null default 'confirmed',
  source public.reservation_source not null default 'phone',
  notify_channel public.notify_channel not null default 'whatsapp',
  occasion text,
  requests text check (requests is null or length(requests) <= 2000),
  manage_token text not null unique default encode(gen_random_bytes(18), 'hex'),
  guest_confirmed boolean not null default false,
  spend_amd integer, -- filled from POS (phase 2)
  deposit_amount_amd integer,
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index reservations_day_idx on public.reservations (restaurant_id, starts_at);
create index reservations_guest_idx on public.reservations (guest_id, starts_at desc);
create trigger reservations_touch before update on public.reservations
  for each row execute function public.touch_updated_at();

create table public.reservation_tables (
  reservation_id uuid not null references public.reservations (id) on delete cascade,
  table_id uuid not null references public.dining_tables (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  during tstzrange not null,
  active boolean not null default true, -- confirmed or seated
  primary key (reservation_id, table_id),
  constraint reservation_tables_no_overlap exclude using gist (table_id with =, during with &&) where (active)
);
create index reservation_tables_table_idx on public.reservation_tables (table_id);

-- Keep the table locks in step with the reservation's time and status.
create or replace function public.sync_reservation_tables() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.reservation_tables
     set during = tstzrange(new.starts_at, new.ends_at, '[)'),
         active = new.status in ('confirmed', 'seated')
   where reservation_id = new.id;
  return new;
end $$;
create trigger reservations_sync_tables after update of starts_at, ends_at, status on public.reservations
  for each row execute function public.sync_reservation_tables();

create table public.waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null,
  phone text,
  party_size smallint not null check (party_size between 1 and 50),
  quoted_minutes smallint not null default 20,
  status public.waitlist_status not null default 'waiting',
  added_at timestamptz not null default now()
);
create index waitlist_restaurant_idx on public.waitlist_entries (restaurant_id, status);

-- Deposits / prepayments (placeholder for Idram, Telcell, card gateways).
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  reservation_id uuid not null references public.reservations (id) on delete cascade,
  provider public.payment_provider not null,
  amount_amd integer not null check (amount_amd > 0),
  status public.payment_status not null default 'pending',
  provider_ref text,
  created_at timestamptz not null default now()
);

-- POS integration (phase 2: Syrve/iiko, R-Keeper) fills spend per guest.
create table public.pos_orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  guest_id uuid references public.guests (id) on delete set null,
  reservation_id uuid references public.reservations (id) on delete set null,
  provider text not null,
  external_id text not null,
  total_amd integer not null default 0,
  items jsonb not null default '[]'::jsonb,
  closed_at timestamptz,
  unique (restaurant_id, provider, external_id)
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  reservation_id uuid not null unique references public.reservations (id) on delete cascade,
  guest_id uuid not null references public.guests (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

-- Visit history per guest (security_invoker: callers only see their own restaurant's rows).
create view public.guest_stats with (security_invoker = true) as
select g.id as guest_id,
       g.restaurant_id,
       count(*) filter (where r.status in ('completed', 'seated')) as visits,
       count(*) filter (where r.status = 'no_show') as no_shows,
       count(*) filter (where r.status = 'cancelled') as cancellations,
       count(*) filter (where r.status = 'confirmed' and r.starts_at > now()) as upcoming,
       max(r.starts_at) filter (where r.status in ('completed', 'seated') and r.starts_at <= now()) as last_visit,
       coalesce(sum(r.spend_amd) filter (where r.status in ('completed', 'seated')), 0) as total_spend_amd
  from public.guests g
  left join public.reservations r on r.guest_id = g.id
 group by g.id, g.restaurant_id;
