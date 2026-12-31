-- Short /b/<slug> links support social-media-friendly names such as areni_house.
-- The existing unique constraint continues to prevent duplicate restaurant links.
alter table public.restaurants drop constraint restaurants_slug_check;
alter table public.restaurants add constraint restaurants_slug_check
  check (slug ~ '^[a-z0-9][a-z0-9_-]{1,58}[a-z0-9]$');