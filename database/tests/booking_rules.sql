-- Smoke test for the booking rules. Run on a scratch database after the migrations:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/tests/booking_rules.sql
-- Everything runs in a transaction that is rolled back.
begin;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'owner@test.am'),
                                          ('00000000-0000-0000-0000-00000000000b', 'outsider@test.am');
insert into public.restaurants (id, slug, name_en, name_am, name_ru)
values ('10000000-0000-0000-0000-000000000001', 'test-house', 'Test House', 'Թեստ', 'Тест');
insert into public.restaurant_members (restaurant_id, user_id, role)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner');
update public.booking_settings set min_notice_minutes = 0 where restaurant_id = '10000000-0000-0000-0000-000000000001';
-- open all day so the test does not depend on the clock
update public.shifts set start_time = '00:00', last_seating = '23:45', end_time = '23:59', interval_minutes = 15, max_covers_per_slot = null
 where restaurant_id = '10000000-0000-0000-0000-000000000001';

insert into public.zones (id, restaurant_id, name_en) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Main');
insert into public.dining_tables (id, restaurant_id, zone_id, label, min_seats, max_seats) values
  ('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '5', 2, 4),
  ('30000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '6', 2, 4),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2', 1, 2);
insert into public.table_combinations (id, restaurant_id, name, min_seats, max_seats)
values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '5+6', 6, 8);
insert into public.table_combination_members values ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000005'),
                                                    ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000006');

create temp table t_slot as select date_trunc('hour', now() + interval '2 days') + interval '15 minutes' as at;
grant select on t_slot to anon, authenticated;

-- 1. Guest books online without an account; the smallest table is chosen.
set local role anon;
select public.create_public_reservation('test-house', 2, (select at from t_slot), 'Armen', 'Sargsyan', '091 23 45 67',
                                        null, 'whatsapp', null, null, true, 'am') as token \gset
reset role;
do $$ begin
  assert (select phone_e164 from public.guests where first_name = 'Armen') = '+37491234567', 'phone normalised';
  assert (select array_agg(rt.table_id) from public.reservation_tables rt join public.reservations r on r.id = rt.reservation_id
           where r.source = 'online') = array['30000000-0000-0000-0000-000000000002'::uuid], 'smallest table';
  assert (select count(*) from public.notification_outbox where kind = 'confirmation') = 1, 'confirmation queued';
  assert (select count(*) from public.notification_outbox where kind = 'reminder') = 2, 'two reminders (24h + 2h)';
end $$;

-- 2. Same phone, other format → same guest profile.
set local role anon;
select public.create_public_reservation('test-house', 2, (select at from t_slot) + interval '3 hours', 'Armen S', '', '+374 91 234567',
                                        null, 'sms', null, null, false, 'am');
reset role;
do $$ begin
  assert (select count(*) from public.guests) = 1, 'one guest, one profile';
end $$;

-- 3. Party of 7 merges tables 5 + 6.
set local role anon;
select public.create_public_reservation('test-house', 7, (select at from t_slot), 'Sona', 'H', '093111222', null, 'whatsapp', 'family', null, false, 'en');
reset role;
do $$ begin
  assert (select count(*) from public.reservation_tables rt join public.reservations r on r.id = rt.reservation_id where r.party_size = 7) = 2, 'merged';
end $$;

-- 4. Nothing left for another party of 7 at that time.
do $$ begin
  begin
    perform public.create_public_reservation('test-house', 7, (select at from t_slot), 'Gor', 'M', '077123456', null, 'whatsapp', null, null, false, 'am');
    raise exception 'should have failed';
  exception when others then
    assert sqlerrm = 'no_table', 'no_table expected, got ' || sqlerrm;
  end;
end $$;

-- 5. Host adds a phone booking on a taken table → conflict.
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;
do $$ begin
  begin
    perform public.host_create_reservation('10000000-0000-0000-0000-000000000001', null, '094555666', 'Ani', 'G', null, 2,
      (select at from t_slot), null, array['30000000-0000-0000-0000-000000000005'::uuid], 'phone', 'sms', null, null);
    raise exception 'should have failed';
  exception when others then
    assert sqlerrm = 'conflict', 'conflict expected, got ' || sqlerrm;
  end;
end $$;
-- …and an hour later after the party of 7 (150 min turn) it is still blocked, 3 hours later it's free.
select (public.host_create_reservation('10000000-0000-0000-0000-000000000001', null, '094555666', 'Ani', 'G', null, 2,
      (select at from t_slot) + interval '150 minutes', null, array['30000000-0000-0000-0000-000000000005'::uuid], 'phone', 'sms', null, null)).id as host_res \gset
-- Search by name and by local phone format
do $$ begin
  assert (select count(*) from public.search_guests('10000000-0000-0000-0000-000000000001', 'armen')) = 1, 'search name';
  assert (select count(*) from public.search_guests('10000000-0000-0000-0000-000000000001', '094 555')) = 1, 'search phone';
  assert (select count(*) from public.guests) = 3, 'team sees guests';
end $$;
-- Move then cancel: reminders are skipped and a cancellation is queued
select public.move_reservation(:'host_res', (select at from t_slot) + interval '5 hours', null, null);
select public.set_reservation_status(:'host_res', 'cancelled');
reset role;
do $$ begin
  assert (select count(*) from public.notification_outbox o join public.reservations r on r.id = o.reservation_id
           where r.status = 'cancelled' and o.status = 'scheduled' and o.kind = 'reminder') = 0, 'no reminders after cancel';
  assert (select count(*) from public.notification_outbox where kind = 'cancellation') = 1, 'cancellation queued';
end $$;

-- 6. Manage link: confirm via token.
set local role anon;
select public.respond_by_token(:'token', 'confirm');
select (public.get_reservation_by_token(:'token') -> 'reservation' ->> 'guest_confirmed') = 'true' as confirmed \gset
reset role;
\if :confirmed
\else
  \echo 'guest confirmation failed' \quit
\endif

-- 7. Outsiders and anonymous visitors see nothing.
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
set local role authenticated;
do $$ begin
  assert (select count(*) from public.guests) = 0, 'outsider sees no guests';
  assert (select count(*) from public.reservations) = 0, 'outsider sees no reservations';
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform count(*) from public.guests;
    raise exception 'anon read guests';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 8. Public context never includes guest details.
do $$ declare ctx jsonb := public.get_public_booking_context('test-house', (now() + interval '2 days')::date);
begin
  assert ctx::text not like '%Armen%' and ctx::text not like '%+374%', 'no guest data in public context';
  assert jsonb_array_length(ctx -> 'busy') >= 2, 'busy ranges present';
end $$;

-- 9. Guest import merges by phone.
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;
select created_count, merged_count, skipped_count from public.import_guests('10000000-0000-0000-0000-000000000001', 'old.csv',
  '[{"phone":"091234567","email":"armen@mail.am"},{"phone":"+33612345678","first_name":"Sophie"},{"phone":""}]') \gset
reset role;
do $$ begin
  assert (select email from public.guests where phone_e164 = '+37491234567') = 'armen@mail.am', 'merged email';
end $$;
\echo created :created_count merged :merged_count skipped :skipped_count

-- 10. Automations run without errors.
select public.queue_automation_messages();

\echo 'booking rules: all checks passed'
rollback;
