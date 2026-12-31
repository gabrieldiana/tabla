-- A restaurant created from scratch starts empty, with only its starting setup.
-- Run on a scratch database after all migrations.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
  ('94000000-0000-0000-0000-000000000001','new@scratch.test','{"full_name":"Nare Owner","restaurant_name":"Lavash Corner","restaurant_phone":"+37491000001","restaurant_slug":"lavash_corner","language":"am"}'),
  ('94000000-0000-0000-0000-000000000002','other@scratch.test','{}');
insert into public.profiles(id) values ('94000000-0000-0000-0000-000000000001') on conflict do nothing;
create temporary table scratch_result(restaurant_id uuid) on commit drop;
grant all on scratch_result to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','94000000-0000-0000-0000-000000000001',true);
do $$ declare r jsonb; begin
  r := public.register_restaurant();
  insert into scratch_result values ((r->>'restaurant_id')::uuid);
  assert (select setup_guide->>'status' from public.restaurant_members where user_id = auth.uid()) = 'welcome', 'new owner starts the setup guide';
  perform public.save_setup_guide((r->>'restaurant_id')::uuid, '{"status":"open","checked":["details","hours"]}');
  assert (select setup_guide from public.restaurant_members where user_id = auth.uid()) = '{"status":"open","checked":["details","hours"]}'::jsonb, 'progress saved';
  begin perform public.save_setup_guide((r->>'restaurant_id')::uuid, '{"status":"open","checked":["oops"]}'); raise exception 'bad step accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_step' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','94000000-0000-0000-0000-000000000002',true);
do $$ begin
  begin perform public.save_setup_guide((select restaurant_id from scratch_result), '{"status":"done","checked":[]}'); raise exception 'non-member saved progress';
  exception when raise_exception then if sqlerrm <> 'Forbidden' then raise; end if; end;
end $$;
reset role;
do $$ declare rest_id uuid := (select restaurant_id from scratch_result); begin
  -- Empty: none of the demo restaurant's guests, bookings, floor or reviews.
  assert (select count(*) from public.guests where restaurant_id = rest_id) = 0, 'no guests';
  assert (select count(*) from public.reservations where restaurant_id = rest_id) = 0, 'no bookings';
  assert (select count(*) from public.dining_tables where restaurant_id = rest_id) = 0, 'no tables';
  assert (select count(*) from public.reviews where restaurant_id = rest_id) = 0, 'no reviews';
  assert (select count(*) from public.waitlist_entries where restaurant_id = rest_id) = 0, 'no waitlist';
  assert (select count(*) from public.guest_tags where restaurant_id = rest_id and category <> 'incident') = 0, 'no sample guest labels';
  -- Starting setup: settings, one schedule, messages, retention workflows, incident labels.
  assert (select count(*) from public.booking_settings where restaurant_id = rest_id) = 1, 'booking settings';
  assert (select count(*) from public.notification_settings where restaurant_id = rest_id) = 1, 'notification settings';
  assert (select count(*) from public.shifts where restaurant_id = rest_id) = 1, 'one opening schedule';
  assert (select count(*) from public.message_templates where restaurant_id = rest_id) > 0, 'message templates';
  assert (select count(*) from public.campaigns where restaurant_id = rest_id) = 5, 'five retention workflows';
  assert (select count(*) from public.guest_tags where restaurant_id = rest_id and category = 'incident') = 4, 'four incident labels';
end $$;
rollback;
select 'new restaurant from scratch checks passed';
