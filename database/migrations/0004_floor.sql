-- Floor plan: zones, tables (min/max seats, position), combinable tables and live status.

create table public.zones (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name_am text not null default '',
  name_en text not null default '',
  name_ru text not null default '',
  sort smallint not null default 0,
  background_url text -- uploaded photo / drawing of the room
);
create index zones_restaurant_idx on public.zones (restaurant_id);

create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  zone_id uuid not null references public.zones (id) on delete cascade,
  label text not null,
  shape public.table_shape not null default 'square4',
  min_seats smallint not null default 1 check (min_seats >= 1),
  max_seats smallint not null check (max_seats >= 1),
  x numeric not null default 0,
  y numeric not null default 0,
  w numeric not null default 110,
  h numeric not null default 110,
  rotation smallint not null default 0,
  attributes text[] not null default '{}', -- window, booth, high_top, wheelchair, quiet, view
  online_bookable boolean not null default true,
  active boolean not null default true,
  check (max_seats >= min_seats),
  unique (restaurant_id, label)
);
create index dining_tables_zone_idx on public.dining_tables (zone_id);

-- "Table 5 (4 seats) + Table 6 (4 seats) can merge into an 8-top."
create table public.table_combinations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null default '',
  min_seats smallint not null check (min_seats >= 1),
  max_seats smallint not null,
  check (max_seats >= min_seats)
);
create table public.table_combination_members (
  combination_id uuid not null references public.table_combinations (id) on delete cascade,
  table_id uuid not null references public.dining_tables (id) on delete cascade,
  primary key (combination_id, table_id)
);

-- Current status a host set by tapping the table.
create table public.table_live_status (
  table_id uuid primary key references public.dining_tables (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  status public.table_status not null default 'available',
  since timestamptz not null default now()
);

create table public.table_status_events (
  id bigint generated always as identity primary key,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id uuid not null references public.dining_tables (id) on delete cascade,
  status public.table_status not null,
  reservation_id uuid,
  changed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index table_status_events_idx on public.table_status_events (restaurant_id, created_at desc);
