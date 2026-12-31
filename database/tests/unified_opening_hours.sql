-- Run on a scratch database after all migrations. Exercises migration of old split hours.
begin;
insert into public.restaurants (id, slug, name_en)
values ('94000000-0000-0000-0000-000000000001', 'unified_hours_test', 'Hours test');
delete from public.shifts where restaurant_id = '94000000-0000-0000-0000-000000000001';
insert into public.shifts (restaurant_id, name_en, weekdays, start_time, end_time, last_seating, interval_minutes, max_covers_per_slot, sort) values
('94000000-0000-0000-0000-000000000001', 'Lunch', '{1}', '12:00', '16:00', '14:30', 15, null, 0),
('94000000-0000-0000-0000-000000000001', 'Dinner', '{1}', '18:00', '23:30', '22:00', 15, 24, 1),
('94000000-0000-0000-0000-000000000001', 'Custom hours', '{2}', '15:00', '21:00', '20:00', 30, 10, 2);
\ir ../migrations/0021_unified_opening_hours.sql

do $$ begin
  assert (select count(*) from public.shifts where restaurant_id = '94000000-0000-0000-0000-000000000001') = 2, 'one schedule for each open weekday';
  assert exists (select 1 from public.shifts where restaurant_id = '94000000-0000-0000-0000-000000000001' and weekdays = '{1}' and name_en = 'Opening hours' and start_time = '12:00' and end_time = '23:30' and last_seating = '22:00' and max_covers_per_slot is null), 'continuous hours preserve bounds and unrestricted pacing';
  assert exists (select 1 from public.shifts where restaurant_id = '94000000-0000-0000-0000-000000000001' and weekdays = '{2}' and start_time = '15:00' and end_time = '21:00' and last_seating = '20:00' and interval_minutes = 30 and max_covers_per_slot = 10), 'weekday-specific hours unchanged';
  assert not exists (select 1 from public.shifts where restaurant_id = '94000000-0000-0000-0000-000000000001' and 0 = any(weekdays)), 'closed days remain closed';
end $$;
rollback;
select 'unified opening hours checks passed';
