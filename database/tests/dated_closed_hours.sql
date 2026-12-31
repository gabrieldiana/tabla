begin;
insert into public.restaurants (id, slug, name_en, timezone)
values ('95000000-0000-0000-0000-000000000001', 'dated_closures_test', 'Closure test', 'Asia/Yerevan');
insert into public.guests (id, restaurant_id, first_name)
values ('95000000-0000-0000-0000-000000000002', '95000000-0000-0000-0000-000000000001', 'Test');
insert into public.reservations (restaurant_id, guest_id, party_size, starts_at, ends_at)
values ('95000000-0000-0000-0000-000000000001', '95000000-0000-0000-0000-000000000002', 2, '2030-01-01 16:00+04', '2030-01-01 17:00+04');
insert into public.special_days (restaurant_id, day, closed, closed_periods) values
('95000000-0000-0000-0000-000000000001', '2030-01-01', false, '[{"start":"16:00","end":"18:00"},{"start":"20:00","end":"21:00"}]'),
('95000000-0000-0000-0000-000000000001', '2030-01-02', true, '[]');
do $$ declare rid uuid := '95000000-0000-0000-0000-000000000001'; begin
  assert public._closure_overlaps(rid, '2030-01-01 15:30+04', '2030-01-01 16:30+04'), 'visits cannot overlap closed hours';
  assert not public._closure_overlaps(rid, '2030-01-01 14:00+04', '2030-01-01 16:00+04'), 'visit may finish when closure starts';
  assert not public._closure_overlaps(rid, '2030-01-01 18:00+04', '2030-01-01 20:00+04'), 'reopening is bookable';
  assert public._closure_overlaps(rid, '2030-01-01 20:30+04', '2030-01-01 21:30+04'), 'multiple closed periods work';
  assert public._closure_overlaps(rid, '2030-01-02 12:00+04', '2030-01-02 13:00+04'), 'all-day closure blocks visits';
  assert not public._closure_overlaps(rid, '2030-01-03 12:00+04', '2030-01-03 13:00+04'), 'other dates remain open';
  assert (select count(*) from public.reservations where restaurant_id = rid) = 1, 'existing booking is preserved';
  assert not public._valid_closed_periods('[{"start":"18:00","end":"16:00"}]'), 'reversed hours rejected';
  begin
    insert into public.reservations (restaurant_id, guest_id, party_size, starts_at, ends_at)
    values (rid, '95000000-0000-0000-0000-000000000002', 2, '2030-01-01 15:30+04', '2030-01-01 16:30+04');
    raise exception 'expected closed';
  exception when others then if sqlerrm <> 'closed' then raise; end if; end;
end $$;
rollback;
select 'dated closure checks passed';
