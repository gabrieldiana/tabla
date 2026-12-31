-- Guest reviews and optional guest accounts; rollback leaves no fixtures behind.
begin;
insert into public.restaurants(id,slug,name_en,timezone) values
 ('10000000-0000-0000-0000-0000000000a1','review-test','Review Test','Asia/Yerevan'),
 ('10000000-0000-0000-0000-0000000000a2','review-test-2','Second Place','Asia/Yerevan');
update public.notification_settings set whatsapp_enabled=true,sms_enabled=true,email_enabled=true
 where restaurant_id in ('10000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-0000000000a2');
update public.automations set enabled=true, days=0 where kind='post_visit' and restaurant_id='10000000-0000-0000-0000-0000000000a1';
update public.automations set enabled=true, days=1 where kind='post_visit' and restaurant_id='10000000-0000-0000-0000-0000000000a2';
insert into public.guests(id,restaurant_id,first_name,last_name,phone_e164,language) values
 ('50000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-0000000000a1','Armen','Sargsyan','+37491555111','en'),
 ('50000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-0000000000a2','Armen','S.','+37491555111','en'),
 ('50000000-0000-0000-0000-0000000000a3','10000000-0000-0000-0000-0000000000a1','No phone','',null,'en');
insert into public.reservations(id,restaurant_id,guest_id,party_size,starts_at,ends_at,status,notify_channel) values
 ('60000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1',2,now()-interval '4 hours',now()-interval '2 hours','seated','whatsapp'),
 ('60000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-0000000000a2','50000000-0000-0000-0000-0000000000a2',4,'2026-12-20T15:00:00Z','2026-12-20T17:00:00Z','seated','sms'),
 ('60000000-0000-0000-0000-0000000000a3','10000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a3',2,now()-interval '4 hours',now()-interval '2 hours','seated','whatsapp'),
 ('60000000-0000-0000-0000-0000000000a4','10000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1',2,now()-interval '40 days',now()-interval '40 days'+interval '2 hours','seated','whatsapp');
update public.reservations set status='completed' where id in ('60000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000a2','60000000-0000-0000-0000-0000000000a3','60000000-0000-0000-0000-0000000000a4');

create temp table t_tok as
 select o.reservation_id, substring(o.body from '/r/([0-9a-f]{32})') as tok, o.send_at, o.channel, coalesce(r.left_at, r.ends_at) as ends_at
   from public.notification_outbox o join public.reservations r on r.id = o.reservation_id where o.kind = 'review';
grant select on t_tok to anon, authenticated;

do $$ begin
  -- One request per completed visit with a contact, by the booking's own channel; none without a phone.
  if (select count(*) from t_tok where reservation_id in ('60000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000a2')) <> 2 then raise exception 'review requests missing'; end if;
  if exists (select 1 from t_tok where reservation_id = '60000000-0000-0000-0000-0000000000a3') then raise exception 'request without contact'; end if;
  if (select channel from t_tok where reservation_id = '60000000-0000-0000-0000-0000000000a2') <> 'sms' then raise exception 'wrong channel'; end if;
  -- Timing follows the recorded departure (left_at), falling back to the planned end for older visits.
  -- The retention workflow requests feedback 3 hours after each visit.
  if (select send_at from t_tok where reservation_id = '60000000-0000-0000-0000-0000000000a1') <> (select ends_at + interval '3 hours' from t_tok where reservation_id = '60000000-0000-0000-0000-0000000000a1') then raise exception 'same-day timing'; end if;
  if (select send_at from t_tok where reservation_id = '60000000-0000-0000-0000-0000000000a2') <> (select ends_at + interval '3 hours' from t_tok where reservation_id = '60000000-0000-0000-0000-0000000000a2') then raise exception 'next-morning timing'; end if;
  if exists (select 1 from public.review_links where token_hash ~ '/r/' ) then raise exception 'raw token stored'; end if;
  if (select count(*) from public.review_links where token_hash in (select public._token_hash(tok) from t_tok)) <> (select count(*) from t_tok) then raise exception 'only hashes stored'; end if;
end $$;

-- Daily job no longer sends review requests (they are per visit now).
do $$ declare before int; begin
  select count(*) into before from public.notification_outbox where kind = 'review';
  perform public.queue_automation_messages(current_date);
  if (select count(*) from public.notification_outbox where kind = 'review') <> before then raise exception 'daily job queued reviews'; end if;
end $$;

-- A guest with the link, no account.
set local role anon;
do $$ declare tok text := (select tok from t_tok where reservation_id = '60000000-0000-0000-0000-0000000000a1'); j jsonb; begin
  j := public.get_review_by_token(tok);
  if j ->> 'state' <> 'open' or j ->> 'guest_first_name' <> 'Armen' then raise exception 'token view %', j; end if;
  if public.get_review_by_token('ffffffffffffffffffffffffffffffff') is not null then raise exception 'unknown token resolved'; end if;
  begin perform public.submit_review_by_token(tok, 6); raise exception 'accepted 6 stars';
  exception when others then if sqlerrm <> 'invalid_review' then raise; end if; end;
  begin perform public.submit_review_by_token(tok, 5, 0); raise exception 'accepted 0 food';
  exception when others then if sqlerrm <> 'invalid_review' then raise; end if; end;
  perform public.submit_review_by_token(tok, 4, 5, 3, null, '  Lovely dolma  ');
  begin perform public.submit_review_by_token(tok, 1); raise exception 'second review accepted';
  exception when others then if sqlerrm <> 'review_closed' then raise; end if; end;
  j := public.get_review_by_token(tok);
  if j ->> 'state' <> 'reviewed' or (j -> 'review' ->> 'rating')::int <> 4 then raise exception 'reviewed view %', j; end if;
end $$;
-- Reviews are private to the restaurant: anon reads nothing.
do $$ begin
  if (select count(*) from public.reviews) <> 0 then raise exception 'anon can read reviews'; end if;
exception when insufficient_privilege then null; end $$;
do $$ begin
  if (select count(*) from public.guest_accounts) <> 0 then raise exception 'anon can read accounts'; end if;
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from public.review_links; raise exception 'anon can read review links';
exception when insufficient_privilege then null; end $$;
reset role;
do $$ begin
  if (select comment from public.reviews where reservation_id = '60000000-0000-0000-0000-0000000000a1') <> 'Lovely dolma' then raise exception 'comment not trimmed'; end if;
  if (select submitted_via from public.reviews where reservation_id = '60000000-0000-0000-0000-0000000000a1') <> 'link' then raise exception 'via'; end if;
end $$;

-- Old visits: link expired after 30 days.
do $$ begin
  if public.get_review_by_token((select tok from t_tok where reservation_id = '60000000-0000-0000-0000-0000000000a4')) ->> 'state' <> 'expired' then raise exception 'not expired'; end if;
end $$;

-- Optional account: verified phone only.
insert into auth.users(id, phone, phone_confirmed_at) values
 ('70000000-0000-0000-0000-0000000000a1','37491555111', now()),
 ('70000000-0000-0000-0000-0000000000a2','37491555111', null);
do $$ begin perform set_config('request.jwt.claim.sub','70000000-0000-0000-0000-0000000000a2', true); end $$;
set local role authenticated;
do $$ begin
  perform public.ensure_guest_account(); raise exception 'unverified phone got an account';
exception when others then if sqlerrm <> 'not_found' then raise; end if; end $$;
do $$ begin
  if jsonb_array_length(public.my_guest_bookings()) <> 0 then raise exception 'unverified sees bookings'; end if;
end $$;
reset role;
do $$ begin perform set_config('request.jwt.claim.sub','70000000-0000-0000-0000-0000000000a1', true); end $$;
set local role authenticated;
do $$ declare acc jsonb; b jsonb; begin
  acc := public.ensure_guest_account();
  if acc ->> 'phone_e164' <> '+37491555111' or acc ->> 'first_name' = '' then raise exception 'account %', acc; end if;
  b := public.my_guest_bookings();
  -- Both restaurants, matched by phone.
  if jsonb_array_length(b) <> 3 then raise exception 'bookings %', jsonb_array_length(b); end if;
  if exists (select 1 from jsonb_array_elements(b) e where e ->> 'id' = '60000000-0000-0000-0000-0000000000a1' and e ->> 'review_state' <> 'reviewed') then raise exception 'state'; end if;
  perform public.submit_my_review('60000000-0000-0000-0000-0000000000a2', 5, null, null, 5, null);
  begin perform public.submit_my_review('60000000-0000-0000-0000-0000000000a3', 5); raise exception 'reviewed someone else';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  update public.guest_accounts set first_name = 'Armen B.' where user_id = auth.uid();
end $$;
do $$ begin
  update public.guest_accounts set phone_e164 = '+37499000000'; raise exception 'phone changed by guest';
exception when insufficient_privilege then null; end $$;
do $$ begin
  if (select count(*) from public.reservations) <> 0 then raise exception 'guest reads reservations'; end if;
  perform public.delete_my_guest_account();
end $$;
reset role;
do $$ begin
  if exists (select 1 from auth.users where id = '70000000-0000-0000-0000-0000000000a1') then raise exception 'login not deleted'; end if;
  if (select count(*) from public.reviews where reservation_id in ('60000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000a2')) <> 2 then raise exception 'reviews lost'; end if;
  if (select submitted_via from public.reviews where reservation_id = '60000000-0000-0000-0000-0000000000a2') <> 'account' then raise exception 'account via'; end if;
  if has_function_privilege('anon','public.my_guest_bookings()','execute') or has_function_privilege('authenticated','public.queue_review_request()','execute') then raise exception 'functions exposed'; end if;
end $$;
rollback;
\echo 'guest reviews and accounts: all checks passed'
