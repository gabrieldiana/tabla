-- Checks for seating levels (cover-based seating) and room elements. Run on a scratch database after the migrations:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/tests/seating_levels.sql
-- Everything runs in a transaction that is rolled back.
begin;

insert into auth.users (id, email) values ('80000000-0000-0000-0000-0000000000a1', 'owner@covers.am'),
                                          ('80000000-0000-0000-0000-0000000000a2', 'owner@other.am');
insert into public.restaurants (id, slug, name_en, name_am, name_ru) values
  ('81000000-0000-0000-0000-000000000001', 'covers-cafe', 'Covers Cafe', 'Կաֆե', 'Кафе'),
  ('81000000-0000-0000-0000-000000000002', 'other-place', 'Other', 'Այլ', 'Другое');
insert into public.restaurant_members (restaurant_id, user_id, role) values
  ('81000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-0000000000a1', 'owner'),
  ('81000000-0000-0000-0000-000000000002', '80000000-0000-0000-0000-0000000000a2', 'owner');

-- Existing and new restaurants start on the full floor map.
do $$ begin
  assert (select seating_mode from public.booking_settings where restaurant_id = '81000000-0000-0000-0000-000000000001') = 'floor', 'default level is floor map';
end $$;

-- Level 1: 6 seats in total, at most 4 new guests per 30 minutes, every visit 2 hours. No tables at all.
update public.booking_settings set min_notice_minutes = 0, default_turn_minutes = 120, seating_mode = 'covers',
       total_seats = 6, max_new_covers = 4, pacing_minutes = 30
 where restaurant_id = '81000000-0000-0000-0000-000000000001';
delete from public.turn_time_rules where restaurant_id = '81000000-0000-0000-0000-000000000001';
update public.shifts set start_time = '00:00', last_seating = '23:45', end_time = '23:59', interval_minutes = 15, max_covers_per_slot = null
 where restaurant_id = '81000000-0000-0000-0000-000000000001';

create temp table t_slot as select date_trunc('hour', now() + interval '2 days') as at;
grant select on t_slot to anon, authenticated;

set local role anon;
-- 1. Three guests book online; no table is needed.
select public.create_public_reservation('covers-cafe', 3, (select at from t_slot), 'Ani', 'Petrosyan', '091 11 11 11',
                                        null, 'whatsapp', null, null, false, 'am') is not null as booked \gset
reset role;
do $$ begin
  assert (select count(*) from public.reservations where restaurant_id = '81000000-0000-0000-0000-000000000001') = 1, 'booked without tables';
  assert (select count(*) from public.reservation_tables rt join public.reservations r on r.id = rt.reservation_id
           where r.restaurant_id = '81000000-0000-0000-0000-000000000001') = 0, 'no table rows';
end $$;

-- 2. Two more guests 15 minutes later: same pacing window, 3 + 2 > 4 → refused with "full".
set local role anon;
do $$ begin
  perform public.create_public_reservation('covers-cafe', 2, (select at from t_slot) + interval '15 minutes', 'Gor', 'Hakobyan',
                                           '091 22 22 22', null, 'whatsapp', null, null, false, 'am');
  raise exception 'pacing limit not applied';
exception when raise_exception then
  if sqlerrm <> 'full' then raise; end if;
end $$;

-- 3. Thirty minutes later is a new pacing window and 3 + 2 seats fit into 6.
select public.create_public_reservation('covers-cafe', 2, (select at from t_slot) + interval '30 minutes', 'Gor', 'Hakobyan',
                                        '091 22 22 22', null, 'whatsapp', null, null, false, 'am') is not null as booked2 \gset

-- 4. One hour later both parties are still seated: 3 + 2 + 2 > 6 seats → "full".
do $$ begin
  perform public.create_public_reservation('covers-cafe', 2, (select at from t_slot) + interval '60 minutes', 'Mane', 'Sargsyan',
                                           '091 33 33 33', null, 'whatsapp', null, null, false, 'am');
  raise exception 'total seats not applied';
exception when raise_exception then
  if sqlerrm <> 'full' then raise; end if;
end $$;

-- 5. The booking page sees bookings without tables as busy (party sizes only, no names).
do $$
declare ctx jsonb := public.get_public_booking_context('covers-cafe', ((select at from t_slot) at time zone 'Asia/Yerevan')::date);
begin
  assert jsonb_array_length(ctx -> 'busy') = 2, 'busy covers bookings';
  assert ctx -> 'booking' ->> 'seating_mode' = 'covers', 'seating level on booking page';
  assert (ctx -> 'busy' -> 0) ? 'party_size' and not ((ctx -> 'busy' -> 0) ? 'first_name'), 'no guest details';
end $$;
reset role;

-- 6. Hosts may go past pacing but never past the total seats.
do $$ begin perform set_config('request.jwt.claim.sub','80000000-0000-0000-0000-0000000000a1', true); end $$;
set local role authenticated;
select (public.host_create_reservation('81000000-0000-0000-0000-000000000001', null, '091 44 44 44', 'Vardan', '', null,
        1, (select at from t_slot) + interval '15 minutes', null, null, 'phone', 'sms', null, null)).id is not null as host1 \gset
do $$ begin
  perform public.host_create_reservation('81000000-0000-0000-0000-000000000001', null, '091 55 55 55', 'Lusine', '', null,
          1, (select at from t_slot) + interval '15 minutes', null, null, 'phone', 'sms', null, null);
  raise exception 'host went past total seats';
exception when raise_exception then
  if sqlerrm <> 'full' then raise; end if;
end $$;

-- 6b. Reopening a cancelled visit cannot exceed the total seats.
reset role;
insert into public.guests (id, restaurant_id, phone_e164, first_name) values
  ('84000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', '+37491777777', 'Cancelled');
insert into public.reservations (id, restaurant_id, guest_id, party_size, starts_at, ends_at, status, source, notify_channel)
values ('85000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001',
        '84000000-0000-0000-0000-000000000001', 2, (select at from t_slot), (select at from t_slot) + interval '2 hours', 'cancelled', 'phone', 'sms');
do $$ begin
  update public.reservations set status = 'confirmed' where id = '85000000-0000-0000-0000-000000000001';
  raise exception 'cancelled visit reopened past capacity';
exception when raise_exception then
  if sqlerrm <> 'full' then raise; end if;
end $$;

-- 7. Room elements are saved with the floor; elements pointing at another restaurant's zone are ignored.
reset role;
insert into public.zones (id, restaurant_id, name_en) values ('82000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000002', 'Theirs');
do $$ begin perform set_config('request.jwt.claim.sub','80000000-0000-0000-0000-0000000000a1', true); end $$;
set local role authenticated;
select public.save_floor('81000000-0000-0000-0000-000000000001',
  '[{"id":"82000000-0000-0000-0000-000000000001","name_am":"Սրահ","name_en":"Hall","name_ru":"Зал","sort":0,"background_url":null}]',
  '[]', '[]',
  '[{"id":"83000000-0000-0000-0000-000000000001","zone_id":"82000000-0000-0000-0000-000000000001","kind":"bar","label":"Bar","x":10,"y":20,"w":300,"h":60,"rotation":0},
    {"id":"83000000-0000-0000-0000-000000000002","zone_id":"82000000-0000-0000-0000-000000000002","kind":"wall","label":"","x":0,"y":0,"w":100,"h":10,"rotation":0}]');
do $$ begin
  assert (select count(*) from public.floor_elements) = 1, 'own element saved, foreign zone ignored';
  assert (select kind from public.floor_elements) = 'bar', 'kind kept';
end $$;
reset role;

-- 8. Other teams and anonymous visitors cannot read the room elements.
do $$ begin perform set_config('request.jwt.claim.sub','80000000-0000-0000-0000-0000000000a2', true); end $$;
set local role authenticated;
do $$ begin assert (select count(*) from public.floor_elements) = 0, 'other team sees nothing'; end $$;
reset role;
set local role anon;
do $$ begin
  if (select count(*) from public.floor_elements) <> 0 then raise exception 'anon can read elements'; end if;
exception when insufficient_privilege then null; end $$;
reset role;

-- 9. Switching back to tables: bookings get a table again (and fail when none exists).
update public.booking_settings set seating_mode = 'tables' where restaurant_id = '81000000-0000-0000-0000-000000000001';
set local role anon;
do $$ begin
  perform public.create_public_reservation('covers-cafe', 2, (select at from t_slot) + interval '5 hours', 'Armen', '',
                                           '091 66 66 66', null, 'whatsapp', null, null, false, 'am');
  raise exception 'booked without any table';
exception when raise_exception then
  if sqlerrm <> 'no_table' then raise; end if;
end $$;
reset role;

select 'seating levels: all checks passed' as result;
rollback;
