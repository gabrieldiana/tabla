begin;
insert into public.restaurants(id,slug,name_en) values('97000000-0000-0000-0000-000000000001','auto_label_test','Auto label test');
insert into public.booking_settings(restaurant_id) values('97000000-0000-0000-0000-000000000001') on conflict do nothing;
insert into public.guests(id,restaurant_id,first_name) values
('97000000-0000-0000-0000-000000000002','97000000-0000-0000-0000-000000000001','Loyal'),
('97000000-0000-0000-0000-000000000003','97000000-0000-0000-0000-000000000001','Once'),
('97000000-0000-0000-0000-000000000004','97000000-0000-0000-0000-000000000001','New');
-- Loyal: 5 visits (4 in the last 180 days), two of them with 8+ guests, plus 3 cancellations.
insert into public.reservations(restaurant_id,guest_id,party_size,starts_at,ends_at,status,spend_amd)
select '97000000-0000-0000-0000-000000000001','97000000-0000-0000-0000-000000000002', p, now() - make_interval(days => d), now() - make_interval(days => d) + interval '2 hours', s::public.reservation_status, 50000
  from (values (10,8,'completed'),(40,9,'completed'),(90,2,'completed'),(150,2,'completed'),(250,2,'completed'),
               (20,2,'cancelled'),(30,2,'cancelled'),(60,2,'cancelled')) as v(d,p,s);
insert into public.reservations(restaurant_id,guest_id,party_size,starts_at,ends_at,status,spend_amd) values
('97000000-0000-0000-0000-000000000001','97000000-0000-0000-0000-000000000003',10,now() - interval '5 days',now() - interval '5 days' + interval '2 hours','completed',10000);
do $$ begin
  assert (select loyal_visits from public.guest_stats where guest_id='97000000-0000-0000-0000-000000000002' )=2, 'recommended 60-day window counts 2 of 5 visits';
  assert (select large_group_visits from public.guest_stats where guest_id='97000000-0000-0000-0000-000000000002')=2, 'two large-group visits';
  assert (select cancellations from public.guest_stats where guest_id='97000000-0000-0000-0000-000000000002')=3, 'cancellations counted';
  assert (select spend_top_share from public.guest_stats where guest_id='97000000-0000-0000-0000-000000000002')=0, 'highest spender has share 0';
  assert (select spend_top_share from public.guest_stats where guest_id='97000000-0000-0000-0000-000000000003')=0.5, 'second of two spenders';
  assert (select spend_top_share from public.guest_stats where guest_id='97000000-0000-0000-0000-000000000004') is null, 'no spend, no rank';
end $$;
update public.booking_settings set auto_label_rules='{"loyal":{"withinDays":60},"largeGroups":{"minParty":10}}' where restaurant_id='97000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select loyal_visits from public.guest_stats where guest_id='97000000-0000-0000-0000-000000000002')=2, 'custom loyal window';
  assert (select large_group_visits from public.guest_stats where guest_id='97000000-0000-0000-0000-000000000003')=1, 'custom group size';
  assert (select large_group_visits from public.guest_stats where guest_id='97000000-0000-0000-0000-000000000002')=0, 'below custom group size';
  begin
    update public.booking_settings set auto_label_rules='{"frequentCanceller":{"minTimes":1}}' where restaurant_id='97000000-0000-0000-0000-000000000001';
    raise exception 'expected check violation';
  exception when check_violation then null; end;
  begin
    update public.booking_settings set auto_label_rules='{"loyal":{"withinDays":"soon"}}' where restaurant_id='97000000-0000-0000-0000-000000000001';
    raise exception 'expected check violation';
  exception when check_violation then null; end;
  begin
    update public.booking_settings set auto_label_rules='{"lapsed":{"enabled":"yes"}}' where restaurant_id='97000000-0000-0000-0000-000000000001';
    raise exception 'expected check violation';
  exception when check_violation then null; end;
end $$;
rollback;
select 'automatic guest label checks passed';
