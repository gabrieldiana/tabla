-- Uploaded files (logo, photos, optional menu, floor plan images, guest spreadsheets) and an audit trail.

create table public.media_uploads (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  kind public.upload_kind not null,
  storage_path text not null,
  file_name text not null default '',
  mime_type text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index media_uploads_restaurant_idx on public.media_uploads (restaurant_id, kind);

create table public.guest_imports (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  file_name text not null,
  created_count integer not null default 0,
  merged_count integer not null default 0,
  skipped_count integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.activity_log (
  id bigint generated always as identity primary key,
  restaurant_id uuid references public.restaurants (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  actor_name text not null default '',
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_log_restaurant_idx on public.activity_log (restaurant_id, created_at desc);
