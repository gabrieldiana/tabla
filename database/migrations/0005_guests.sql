-- Guest CRM. One guest, one profile per restaurant, keyed by phone number (no registration).
-- Restaurants never see each other's guests.

create table public.guests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  -- E.164; null only for walk-ins who gave no number
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  first_name text not null default '',
  last_name text not null default '',
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  language public.lang not null default 'am',
  birthday text check (birthday is null or birthday ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'), -- MM-DD
  anniversary text check (anniversary is null or anniversary ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  marketing_consent boolean not null default false,
  preferred_channel public.notify_channel not null default 'whatsapp',
  source public.guest_source not null default 'phone',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index guests_phone_unique on public.guests (restaurant_id, phone_e164) where phone_e164 is not null;
create index guests_name_idx on public.guests (restaurant_id, lower(first_name), lower(last_name));
create trigger guests_touch before update on public.guests
  for each row execute function public.touch_updated_at();

create table public.guest_tags (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name_am text not null default '',
  name_en text not null default '',
  name_ru text not null default '',
  category public.tag_category not null default 'status',
  color public.tag_color not null default 'neutral'
);
create index guest_tags_restaurant_idx on public.guest_tags (restaurant_id);

create table public.guest_tag_links (
  guest_id uuid not null references public.guests (id) on delete cascade,
  tag_id uuid not null references public.guest_tags (id) on delete cascade,
  primary key (guest_id, tag_id)
);

create table public.guest_notes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  guest_id uuid not null references public.guests (id) on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  pinned boolean not null default false,
  author_id uuid references auth.users (id) on delete set null,
  author_name text not null default '',
  created_at timestamptz not null default now()
);
create index guest_notes_guest_idx on public.guest_notes (guest_id);
