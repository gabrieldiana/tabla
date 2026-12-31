-- Opening shifts, closures, booking rules, turn times and notification settings.

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name_am text not null default '',
  name_en text not null default '',
  name_ru text not null default '',
  weekdays smallint[] not null default '{0,1,2,3,4,5,6}', -- 0 = Sunday
  start_time time not null,
  end_time time not null,
  last_seating time not null,
  interval_minutes smallint not null default 15 check (interval_minutes between 5 and 120),
  max_covers_per_slot integer check (max_covers_per_slot is null or max_covers_per_slot > 0),
  sort smallint not null default 0
);
create index shifts_restaurant_idx on public.shifts (restaurant_id);

create table public.special_days (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  day date not null,
  closed boolean not null default true,
  note text not null default '',
  unique (restaurant_id, day)
);

create table public.booking_settings (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  max_party_online smallint not null default 8 check (max_party_online between 1 and 100),
  booking_window_days smallint not null default 60 check (booking_window_days between 1 and 365),
  min_notice_minutes integer not null default 60 check (min_notice_minutes >= 0),
  default_turn_minutes integer not null default 120 check (default_turn_minutes between 15 and 600),
  deposit_enabled boolean not null default false,
  deposit_from_party smallint not null default 10,
  deposit_per_guest_amd integer not null default 5000,
  deposit_provider public.payment_provider not null default 'idram'
);

-- "a table for 2 is blocked for 1.5 hours; a table for 6 for 2.5 hours"
create table public.turn_time_rules (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  min_party smallint not null check (min_party >= 1),
  max_party smallint not null,
  minutes integer not null check (minutes between 15 and 600),
  check (max_party >= min_party)
);
create index turn_time_rules_restaurant_idx on public.turn_time_rules (restaurant_id);

-- Each restaurant chooses its own reminder time (Lumea used a fixed 24 h).
create table public.notification_settings (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  reminder_lead_minutes integer not null default 1440 check (reminder_lead_minutes between 15 and 10080),
  second_reminder_lead_minutes integer default 120 check (second_reminder_lead_minutes is null or second_reminder_lead_minutes between 15 and 10080),
  whatsapp_enabled boolean not null default true,
  sms_enabled boolean not null default true,
  email_enabled boolean not null default true,
  send_confirmation boolean not null default true,
  ask_to_confirm boolean not null default true
);
