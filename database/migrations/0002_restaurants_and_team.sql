-- Restaurants, staff accounts and roles.

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),
  name_am text not null default '',
  name_en text not null default '',
  name_ru text not null default '',
  description_am text not null default '',
  description_en text not null default '',
  description_ru text not null default '',
  address_am text not null default '',
  address_en text not null default '',
  address_ru text not null default '',
  phone text not null default '',
  email text not null default '',
  timezone text not null default 'Asia/Yerevan',
  default_lang public.lang not null default 'am',
  logo_url text,
  photo_urls text[] not null default '{}',
  -- optional menu files: [{ "id", "name", "url", "kind": "pdf" | "image" }]
  menu jsonb not null default '[]'::jsonb,
  suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger restaurants_touch before update on public.restaurants
  for each row execute function public.touch_updated_at();

-- One row per staff account (Supabase Auth user).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  language public.lang not null default 'am',
  created_at timestamptz not null default now()
);

-- Platform roles live in their own table (never on profiles) so users can't grant them to themselves.
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);

-- Restaurant team: owner | manager | host.
create table public.restaurant_members (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'host',
  display_name text not null default '',
  email text not null default '',
  created_at timestamptz not null default now(),
  unique (restaurant_id, user_id)
);
create index restaurant_members_user_idx on public.restaurant_members (user_id);

-- Create a profile for every new auth user.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
