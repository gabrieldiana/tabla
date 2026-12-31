-- Scratch database only, after all migrations. No changes are retained.
begin;
insert into public.restaurants (id, slug, name_en, name_am, name_ru) values
 ('81000000-0000-0000-0000-000000000001', 'departure-test', 'Departure', 'Այց', 'Визит');
-- Mock restaurant membership inside this rolled-back scratch transaction only.
-- Real application calls retain the existing signed-in membership guard.
create or replace function public.is_member(_restaurant_id uuid) returns boolean
language sql stable as $$ select _restaurant_id = '81000000-0000-0000-0000-000000000001'::uuid $$;
insert into public.zones (id, restaurant_id, name_en) values
 ('82000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', 'Hall');
insert into public.dining_tables (id, restaurant_id, zone_id, label, min_seats, max_seats) values
 ('83000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', '1', 1, 4),
 ('83000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', '2', 1, 4);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare r public.reservations;
begin
 r := public.host_create_reservation('81000000-0000-0000-0000-000000000001', null, '091111112', 'Departing', 'Guest', null,
   4, now() - interval '30 minutes', 120,
   array['83000000-0000-0000-0000-000000000001'::uuid, '83000000-0000-0000-0000-000000000002'::uuid],
   'walk_in', 'sms', null, null, 'seated', 'en');
 r := public.set_reservation_status(r.id, 'completed');
 assert r.status = 'completed' and r.left_at = now() and r.ends_at = now() + interval '90 minutes', 'departure records actual time separately and preserves planned end';
 assert (select count(*) from public.reservation_tables where reservation_id = r.id and not active) = 2, 'both assigned tables stop blocking capacity';
 assert (select count(*) from public.table_live_status where restaurant_id = r.restaurant_id and status = 'available') = 2, 'both live table rows available';
end $$;
rollback;
