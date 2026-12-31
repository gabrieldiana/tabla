-- Scratch database only, after all migrations. No changes are retained.
begin;
insert into public.restaurants (id, slug, name_en, name_am, name_ru) values
 ('81000000-0000-0000-0000-000000000001', 'reassignment-test', 'Departure', 'Այց', 'Визит');
-- Mock restaurant membership inside this rolled-back scratch transaction only.
-- Real application calls retain the existing signed-in membership guard.
create or replace function public.is_member(_restaurant_id uuid) returns boolean
language sql stable as $$ select _restaurant_id = '81000000-0000-0000-0000-000000000001'::uuid $$;
insert into public.zones (id, restaurant_id, name_en) values
 ('82000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', 'Hall');
insert into public.dining_tables (id, restaurant_id, zone_id, label, min_seats, max_seats) values
 ('83000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', '1', 1, 4),
 ('83000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', '2', 1, 2);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare r public.reservations; blocker public.reservations;
begin
 r := public.host_create_reservation('81000000-0000-0000-0000-000000000001', null, '091111112', 'Departing', 'Guest', null,
   4, now() - interval '30 minutes', 120,
   array['83000000-0000-0000-0000-000000000001'::uuid, '83000000-0000-0000-0000-000000000002'::uuid],
   'walk_in', 'sms', null, null, 'seated', 'en');
 r := public.move_reservation(r.id, null, null, array['83000000-0000-0000-0000-000000000002'::uuid]);
 assert r.status = 'seated', 'manual move preserves seated status';
 assert (select count(*) from public.reservation_tables where reservation_id = r.id) = 1, 'assignment replaced and smaller capacity allowed';
 assert (select status = 'available' from public.table_live_status where table_id = '83000000-0000-0000-0000-000000000001'), 'old table released';
 assert (select status = 'seated' from public.table_live_status where table_id = '83000000-0000-0000-0000-000000000002'), 'target table remains seated';
 r := public.move_reservation(r.id, null, null, array['83000000-0000-0000-0000-000000000001'::uuid]);
 assert (select status = 'seated' from public.table_live_status where table_id = '83000000-0000-0000-0000-000000000001'), 'new target becomes seated';
 blocker := public.host_create_reservation('81000000-0000-0000-0000-000000000001', null, '091111113', 'Other', 'Guest', null,
   2, r.starts_at, 120, array['83000000-0000-0000-0000-000000000002'::uuid], 'phone', 'sms', null, null, 'confirmed', 'en');
 begin
   perform public.move_reservation(r.id, null, null, array['83000000-0000-0000-0000-000000000002'::uuid]);
   raise exception 'overlap must be rejected';
 exception when others then
   if sqlerrm <> 'conflict' then raise; end if;
 end;
 assert (select table_id = '83000000-0000-0000-0000-000000000001' from public.reservation_tables where reservation_id = r.id), 'failed reassignment retains old table';
 begin
   perform public.move_reservation(r.id, null, null, array['83000000-0000-0000-0000-000000000099'::uuid]);
   raise exception 'missing table must be rejected';
 exception when others then
   if sqlerrm <> 'not_found' then raise; end if;
 end;
end $$;
rollback;
