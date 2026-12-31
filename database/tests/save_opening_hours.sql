-- Scratch database only: all fixtures and permission mocks roll back.
begin;
insert into public.restaurants (id, slug, name_en) values
('95000000-0000-0000-0000-000000000001', 'save-hours-test', 'Hours test'),
('95000000-0000-0000-0000-000000000002', 'save-hours-other', 'Other restaurant');
create or replace function public.is_manager(_restaurant_id uuid) returns boolean
language sql stable as $$ select _restaurant_id = '95000000-0000-0000-0000-000000000001'::uuid $$;
do $$
declare rid uuid := '95000000-0000-0000-0000-000000000001'; original_other jsonb;
begin
  select jsonb_agg(to_jsonb(s)) into original_other from public.shifts s where restaurant_id = '95000000-0000-0000-0000-000000000002';
  perform public.save_opening_hours(rid,
    '[{"weekdays":[1,2,3,4,5],"start_time":"10:00","end_time":"21:00","last_seating":"20:00","interval_minutes":15}]',
    '[{"day":"2030-01-01","closed":false,"closed_periods":[{"start":"16:00","end":"18:00"}]}]');
  assert exists(select 1 from public.shifts where restaurant_id = rid and start_time = '10:00' and weekdays = '{1,2,3,4,5}'), 'new weekly hours stored';
  assert exists(select 1 from public.special_days where restaurant_id = rid and not closed and day = '2030-01-01'), 'closures stored together';
  begin
    perform public.save_opening_hours(rid,
      '[{"weekdays":[1],"start_time":"11:00","end_time":"21:00","last_seating":"20:00","interval_minutes":15}]',
      '[{"day":"2030-01-01","closed":false,"closed_periods":[{"start":"18:00","end":"16:00"}]}]');
    raise exception 'expected invalid closure failure';
  exception when check_violation then null; end;
  assert exists(select 1 from public.shifts where restaurant_id = rid and start_time = '10:00'), 'failure preserves previous hours';
  assert exists(select 1 from public.special_days where restaurant_id = rid and closed_periods->0->>'start' = '16:00'), 'failure preserves previous closures';
  begin
    perform public.save_opening_hours('95000000-0000-0000-0000-000000000002', '[]', '[]');
    raise exception 'expected denied write';
  exception when raise_exception then
    if sqlerrm <> 'not_found' then raise; end if;
  end;
  assert (select jsonb_agg(to_jsonb(s)) from public.shifts s where restaurant_id = '95000000-0000-0000-0000-000000000002') = original_other, 'other restaurant unchanged';
  perform public.save_opening_hours(rid, '[]', '[]');
  assert not exists(select 1 from public.shifts where restaurant_id = rid), 'all days may be closed';
  assert not exists(select 1 from public.special_days where restaurant_id = rid), 'dated closures may be removed';
  assert not has_function_privilege('anon', 'public.save_opening_hours(uuid,jsonb,jsonb)', 'execute'), 'anonymous writes denied';
end $$;
rollback;