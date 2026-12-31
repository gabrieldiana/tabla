-- Waitlist checks: guests by phone, zone/table assignment, automatic "table ready" messages and seating.
-- Run on a scratch database after all migrations:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/tests/waitlist.sql
-- Everything runs in a transaction that is rolled back.
begin;

insert into auth.users (id, email) values ('70000000-0000-0000-0000-0000000000a1', 'host@wait.am'),
                                          ('70000000-0000-0000-0000-0000000000a2', 'owner@other.am');
insert into public.restaurants (id, slug, name_en, name_am, name_ru) values
  ('71000000-0000-0000-0000-000000000001', 'wait-house', 'Wait House', 'Սպասման տուն', 'Дом ожидания'),
  ('71000000-0000-0000-0000-000000000002', 'other-wait', 'Other', 'Այլ', 'Другое');
insert into public.restaurant_members (restaurant_id, user_id, role) values
  ('71000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a1', 'host'),
  ('71000000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-0000000000a2', 'owner');
insert into public.zones (id, restaurant_id, name_en) values
  ('72000000-0000-0000-0000-00000000000a', '71000000-0000-0000-0000-000000000001', 'Hall'),
  ('72000000-0000-0000-0000-00000000000b', '71000000-0000-0000-0000-000000000001', 'Terrace');
insert into public.dining_tables (id, restaurant_id, zone_id, label, min_seats, max_seats) values
  ('73000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-00000000000a', 'H2', 1, 2),
  ('73000000-0000-0000-0000-000000000004', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-00000000000a', 'H4', 2, 4),
  ('73000000-0000-0000-0000-000000000006', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-00000000000b', 'T6', 2, 6);
update public.booking_settings set default_turn_minutes = 90 where restaurant_id = '71000000-0000-0000-0000-000000000001';
delete from public.turn_time_rules where restaurant_id = '71000000-0000-0000-0000-000000000001';

do $$ begin
  assert (select count(*) from public.message_templates where restaurant_id = '71000000-0000-0000-0000-000000000001' and kind = 'waitlist_ready') = 3,
    'new restaurants get the table-ready text in three languages';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-0000000000a1', true);
do $$
declare a public.waitlist_entries; b public.waitlist_entries; c public.waitlist_entries; d public.waitlist_entries;
begin
  -- A message needs a phone number.
  begin
    perform public.add_waitlist_entry('71000000-0000-0000-0000-000000000001', null, 'No Phone', null, 2, 20, null, null, null, true, 'whatsapp');
    raise exception 'auto message without phone accepted';
  exception when raise_exception then if sqlerrm <> 'phone_required' then raise; end if; end;
  -- Unknown zone is refused.
  begin
    perform public.add_waitlist_entry('71000000-0000-0000-0000-000000000001', null, 'Zone X', '091 55 55 55', 2, 20,
                                      '72000000-0000-0000-0000-0000000000ff', null, null, false, 'whatsapp');
    raise exception 'foreign zone accepted';
  exception when raise_exception then if sqlerrm <> 'not_found' then raise; end if; end;

  a := public.add_waitlist_entry('71000000-0000-0000-0000-000000000001', null, 'Ani Petrosyan', '091 11 11 11', 2, 15, null, null, null, true, 'whatsapp');
  b := public.add_waitlist_entry('71000000-0000-0000-0000-000000000001', null, 'Boris Ivanov', '+37491222222', 4, 30, null, null, 'High chair', true, 'sms');
  c := public.add_waitlist_entry('71000000-0000-0000-0000-000000000001', null, 'Ani P.', '+374 91 111111', 2, 15,
                                 '72000000-0000-0000-0000-00000000000b', null, null, true, 'whatsapp');
  d := public.add_waitlist_entry('71000000-0000-0000-0000-000000000001', null, 'Walk Up', null, 3, 10, null, null, null, false, 'whatsapp');
  assert a.guest_id is not null and a.phone = '+37491111111', 'guest saved by phone';
  assert c.guest_id = a.guest_id, 'same phone = same guest profile';
  assert d.guest_id is null, 'no phone, no profile';
  assert (select first_name || ' ' || last_name from public.guests where id = b.guest_id) = 'Boris Ivanov', 'name split for the profile';
end $$;
reset role;
-- Make the waiting order explicit (all rows share one transaction time).
update public.waitlist_entries set added_at = now() - make_interval(mins => case name when 'Ani Petrosyan' then 30 when 'Boris Ivanov' then 20 when 'Ani P.' then 10 else 5 end)
 where restaurant_id = '71000000-0000-0000-0000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-0000000000a1', true);
-- A booking needs T6 in 30 minutes: freeing it must not message anyone.
select public.host_create_reservation('71000000-0000-0000-0000-000000000001', null, '091 99 99 99', 'Booked', 'Guest', null, 2,
  now() + interval '30 minutes', null, array['73000000-0000-0000-0000-000000000006']::uuid[], 'phone', 'whatsapp', null, null, 'confirmed', 'en') is not null as booked \gset
select public.set_table_status('73000000-0000-0000-0000-000000000006', 'clearing');
select public.set_table_status('73000000-0000-0000-0000-000000000006', 'available');
reset role;
do $$ begin
  assert (select count(*) from public.notification_outbox where kind = 'waitlist_ready') = 0, 'table needed soon: nobody messaged';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-0000000000a1', true);
-- H4 frees up: the longest-waiting fitting guest (Ani, party of 2, any zone) is told.
select public.set_table_status('73000000-0000-0000-0000-000000000004', 'clearing');
reset role;
do $$ begin assert (select count(*) from public.notification_outbox where kind='waitlist_ready')=1, 'Clearing sends an early message';end $$;
set local role authenticated;
select public.set_table_status('73000000-0000-0000-0000-000000000004', 'available');
-- Same status again does not message the next guest.
select public.set_table_status('73000000-0000-0000-0000-000000000004', 'available');
reset role;
do $$ begin
  assert (select count(*) from public.notification_outbox where kind = 'waitlist_ready') = 1, 'exactly one message';
  assert (select notified_at is not null from public.waitlist_entries where name = 'Ani Petrosyan'), 'Ani marked as told';
  assert (select channel from public.notification_outbox where kind = 'waitlist_ready') = 'whatsapp', 'channel kept';
  assert (select body from public.notification_outbox where kind = 'waitlist_ready') like 'Բարև, Ani։%պատրաստ%', 'Armenian text with the name';
  assert (select reservation_id is null from public.notification_outbox where kind = 'waitlist_ready'), 'not tied to a booking';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-0000000000a1', true);
-- H2 frees up: Boris (4) does not fit, Ani P. wants the terrace, Walk Up has no message — nobody.
select public.set_table_status('73000000-0000-0000-0000-000000000002', 'clearing');
select public.set_table_status('73000000-0000-0000-0000-000000000002', 'available');
reset role;
do $$ begin
  assert (select count(*) from public.notification_outbox where kind = 'waitlist_ready') = 1, 'size and zone respected';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-0000000000a1', true);
do $$
declare b uuid := (select id from public.waitlist_entries where name = 'Boris Ivanov'); rid uuid;
begin
  -- Assign Boris to H4, send the message by hand, then seat him there.
  perform public.update_waitlist_entry(b, (select guest_id from public.waitlist_entries where id = b), 'Boris Ivanov', '+37491222222', 4, 30,
                                       '72000000-0000-0000-0000-00000000000a', '73000000-0000-0000-0000-000000000004', 'High chair', true, 'sms');
  perform public.notify_waitlist_entry(b);
  rid := public.seat_waitlist_entry(b, array['73000000-0000-0000-0000-000000000004']::uuid[]);
  assert (select status from public.reservations where id = rid) = 'seated', 'seated now';
  assert (select source from public.reservations where id = rid) = 'walk_in', 'counts as a walk-in';
  assert (select array_agg(table_id) from public.reservation_tables where reservation_id = rid) = array['73000000-0000-0000-0000-000000000004']::uuid[], 'at the chosen table';
  assert (select requests from public.reservations where id = rid) = 'High chair', 'note travels with the booking';
  assert (select status from public.waitlist_entries where id = b) = 'seated', 'left the waitlist';
  assert (select status from public.table_live_status where table_id = '73000000-0000-0000-0000-000000000004') = 'seated', 'table shows seated';
  begin
    perform public.seat_waitlist_entry(b, null);
    raise exception 'seated twice';
  exception when raise_exception then if sqlerrm <> 'not_found' then raise; end if; end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.notification_outbox where kind = 'waitlist_ready' and channel = 'sms') = 1, 'manual message by SMS';
end $$;

-- Another restaurant's team cannot see, message or seat these guests.
create temp table t_walk_up as select id from public.waitlist_entries where name = 'Walk Up';
grant select on t_walk_up to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-0000000000a2', true);
do $$
declare w uuid := (select id from t_walk_up);
begin
  assert (select count(*) from public.waitlist_entries where restaurant_id = '71000000-0000-0000-0000-000000000001') = 0, 'other team sees nothing';
  begin perform public.notify_waitlist_entry(w); raise exception 'foreign notify'; exception when raise_exception then if sqlerrm <> 'not_found' then raise; end if; end;
  begin perform public.seat_waitlist_entry(w, null); raise exception 'foreign seat'; exception when raise_exception then if sqlerrm <> 'not_found' then raise; end if; end;
  begin
    perform public.add_waitlist_entry('71000000-0000-0000-0000-000000000001', null, 'Spy', '091 00 00 00', 2, 10, null, null, null, false, 'sms');
    raise exception 'foreign add';
  exception when raise_exception then if sqlerrm <> 'forbidden' then raise; end if; end;
end $$;
reset role;

rollback;
select 'waitlist checks passed';
