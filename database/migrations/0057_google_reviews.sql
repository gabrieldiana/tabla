-- Reviews from the restaurant's Google Business Profile, kept separate from private guest reviews.
-- The team can only read them; rows are written by a server-side sync once Google access is approved.
create table public.google_reviews (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  external_id text not null,
  author_name text not null,
  rating int not null check (rating between 1 and 5),
  comment text,
  language text not null default 'en' check (language in ('am', 'en', 'ru')),
  reply text,
  created_at timestamptz not null,
  unique (restaurant_id, external_id)
);
grant select on public.google_reviews to authenticated;
grant all on public.google_reviews to service_role;
revoke all on public.google_reviews from anon;
alter table public.google_reviews enable row level security;
create policy "google reviews team reads" on public.google_reviews for select to authenticated using (public.is_member(restaurant_id));
create index google_reviews_rest_idx on public.google_reviews (restaurant_id, created_at desc);

-- Guests rating from their account also get the public review links.
create or replace function public.my_guest_bookings() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(b order by b ->> 'starts_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', r.id, 'starts_at', r.starts_at, 'ends_at', r.ends_at, 'party_size', r.party_size, 'status', r.status,
      'guest_confirmed', r.guest_confirmed,
      'restaurant', jsonb_build_object('name_am', rest.name_am, 'name_en', rest.name_en, 'name_ru', rest.name_ru,
                                       'address_am', rest.address_am, 'address_en', rest.address_en, 'address_ru', rest.address_ru,
                                       'slug', rest.slug, 'phone', rest.phone, 'logo_url', rest.logo_url,
                                       'public_review_links', rest.public_review_links),
      'manage_token', case when r.status = 'confirmed' and r.starts_at > now() then r.manage_token end,
      'review', public._review_json(r.id),
      'review_state', public._review_state(r)) as b
      from public.guests g
      join public.reservations r on r.guest_id = g.id
      join public.restaurants rest on rest.id = r.restaurant_id
     where g.phone_e164 = public._my_verified_phone()
       and exists (select 1 from public.guest_accounts a where a.user_id = auth.uid())
     order by r.starts_at desc
     limit 300
  ) x
$$;
revoke all on function public.my_guest_bookings() from public, anon;
grant execute on function public.my_guest_bookings() to authenticated;
