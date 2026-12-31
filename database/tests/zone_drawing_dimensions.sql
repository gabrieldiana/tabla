-- Run on a scratch database after all migrations; leaves no fixture data.
begin;
insert into public.restaurants(id, slug) values ('98000000-0000-0000-0000-000000000001', 'room-size-check');
insert into public.zones(id, restaurant_id) values ('98000000-0000-0000-0000-000000000002', '98000000-0000-0000-0000-000000000001');
do $$ begin
  assert (select canvas_width = 1000 and canvas_height = 620 from public.zones where id = '98000000-0000-0000-0000-000000000002'), 'legacy dimensions preserved';
  update public.zones set canvas_width = 3000, canvas_height = 2000 where id = '98000000-0000-0000-0000-000000000002';
  assert (select canvas_width = 3000 and canvas_height = 2000 from public.zones where id = '98000000-0000-0000-0000-000000000002'), 'large dimensions persisted';
  begin
    update public.zones set canvas_width = 999 where id = '98000000-0000-0000-0000-000000000002';
    raise exception 'small width accepted';
  exception when check_violation then null; end;
  begin
    update public.zones set canvas_height = 10001 where id = '98000000-0000-0000-0000-000000000002';
    raise exception 'oversized height accepted';
  exception when check_violation then null; end;
end $$;
rollback;