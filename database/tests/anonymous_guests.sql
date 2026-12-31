-- Scratch database only, after all migrations. No changes are retained.
begin;
insert into public.restaurants (id, slug, name_en, name_am, name_ru) values
 ('91000000-0000-0000-0000-000000000001', 'anonymous-test', 'Anonymous', 'Անանուն', 'Аноним');
-- Mock restaurant membership inside this rolled-back scratch transaction only.
create or replace function public.is_member(_restaurant_id uuid) returns boolean
language sql stable as $$ select _restaurant_id = '91000000-0000-0000-0000-000000000001'::uuid $$;
insert into public.zones (id, restaurant_id, name_en) values
 ('92000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000001', 'Hall');
insert into public.dining_tables (id, restaurant_id, zone_id, label, min_seats, max_seats) values
 ('93000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000001', '92000000-0000-0000-0000-000000000001', '1', 1, 4);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare r public.reservations; guests_before int; p jsonb;
begin
 select count(*) into guests_before from public.guests where restaurant_id = '91000000-0000-0000-0000-000000000001';
 r := public.host_create_reservation('91000000-0000-0000-0000-000000000001', null, '', '', '', null,
   2, now() - interval '10 minutes', 90, array['93000000-0000-0000-0000-000000000001'::uuid],
   'walk_in', 'sms', null, null, 'seated', 'en');
 assert r.guest_id is null, 'anonymous walk-in keeps no guest';
 assert (select count(*) from public.guests where restaurant_id = '91000000-0000-0000-0000-000000000001') = guests_before, 'no guest profile created';
 assert not exists(select 1 from public.notification_outbox where reservation_id = r.id), 'no messages for anonymous walk-in';
 perform public.set_reservation_status(r.id, 'completed');
 assert not exists(select 1 from public.notification_outbox where reservation_id = r.id), 'no review request for anonymous walk-in';
 -- Required Phone details and rejection of manually entered Online bookings.
 begin
   perform public.host_create_reservation('91000000-0000-0000-0000-000000000001', null, '', '', '', null,
     2, now() + interval '3 hours', 90, null, 'phone', 'sms', null, null, 'confirmed', 'en');
   raise exception 'anonymous phone booking accepted';
 exception when others then if sqlerrm <> 'invalid_phone' then raise; end if; end;
 begin
   perform public.host_create_reservation('91000000-0000-0000-0000-000000000001', null, '+37491000111', '', '', null,
     2, now() + interval '3 hours', 90, null, 'phone', 'sms', null, null, 'confirmed', 'en');
   raise exception 'nameless phone booking accepted';
 exception when others then if sqlerrm <> 'invalid_name' then raise; end if; end;
 begin
   perform public.host_create_reservation('91000000-0000-0000-0000-000000000001', null, '', 'Hasmik', '', null,
     2, now() + interval '3 hours', 90, null, 'phone', 'sms', null, null, 'confirmed', 'en');
   raise exception 'phone booking without number accepted';
 exception when others then if sqlerrm <> 'invalid_phone' then raise; end if; end;
 begin
   perform public.host_create_reservation('91000000-0000-0000-0000-000000000001', null, '+37491000111', 'Hasmik', '', null,
     2, now() + interval '6 hours', 90, null, 'online', 'sms', null, null, 'confirmed', 'en');
   raise exception 'manual online booking accepted';
 exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;
 assert (select count(*) from public.guests where restaurant_id = '91000000-0000-0000-0000-000000000001') = guests_before, 'rejected bookings create no profiles';
 r := public.host_create_reservation('91000000-0000-0000-0000-000000000001', null, '+37491000111', 'Hasmik', '', null,
     2, now() + interval '9 hours', 90, null, 'phone', 'sms', null, null, 'confirmed', 'en');
 assert (select first_name = 'Hasmik' and phone_e164 = '+37491000111' from public.guests where id = r.guest_id), 'phone booking saves name and number';
 r := public.host_create_reservation('91000000-0000-0000-0000-000000000001', r.guest_id, '', '', '', null,
     2, now() + interval '12 hours', 90, null, 'phone', 'sms', null, null, 'confirmed', 'en');
 assert (select count(*) from public.guests where restaurant_id = '91000000-0000-0000-0000-000000000001') = guests_before + 1, 'existing Phone guest reused';
 -- Return to an anonymous visit for incident checks.
 select * into r from public.reservations where restaurant_id = '91000000-0000-0000-0000-000000000001' and guest_id is null order by starts_at limit 1;
 p := public.save_incident('91000000-0000-0000-0000-000000000001', jsonb_build_object('guestId', null, 'reservationId', r.id,
   'tableIds', jsonb_build_array('93000000-0000-0000-0000-000000000001'), 'tagId', null, 'type', 'Long wait',
   'description', 'Waited 40 minutes', 'severity', 'low', 'status', 'open', 'resolution', ''));
 assert (select guest_id is null from public.incidents where id = (p->>'id')::uuid), 'anonymous incident saved without guest';
 p := public.save_incident('91000000-0000-0000-0000-000000000001', jsonb_build_object('guestId', null, 'reservationId', null,
   'tableIds', '[]'::jsonb, 'tagId', null, 'type', 'In-person complaint', 'description', 'Rude remark at the bar',
   'severity', 'medium', 'status', 'open', 'resolution', ''));
 assert (select count(*) from public.incidents where restaurant_id = '91000000-0000-0000-0000-000000000001' and guest_id is null) = 2, 'incident without visit saved';
end $$;
rollback;
