begin;
insert into auth.users(id,email) values('88000000-0000-0000-0000-000000000001','owner@growth.test'),('88000000-0000-0000-0000-000000000002','host@growth.test'),('88000000-0000-0000-0000-000000000003','outside@growth.test'),('88000000-0000-0000-0000-000000000004','admin@growth.test');
insert into public.user_roles(user_id,role) values('88000000-0000-0000-0000-000000000004','platform_admin');
insert into public.restaurants(id,slug,name_en) values('88100000-0000-0000-0000-000000000001','growth-main','Growth Main'),('88100000-0000-0000-0000-000000000002','growth-north','Growth North'),('88100000-0000-0000-0000-000000000003','growth-other','Other');
insert into public.restaurant_members(restaurant_id,user_id,role) values('88100000-0000-0000-0000-000000000001','88000000-0000-0000-0000-000000000001','owner'),('88100000-0000-0000-0000-000000000001','88000000-0000-0000-0000-000000000002','host'),('88100000-0000-0000-0000-000000000003','88000000-0000-0000-0000-000000000003','owner');
insert into public.guests(id,restaurant_id,phone_e164,first_name) values('88200000-0000-0000-0000-000000000001','88100000-0000-0000-0000-000000000001','+37491123232','Same'),('88200000-0000-0000-0000-000000000002','88100000-0000-0000-0000-000000000002','+37491123232','Same'),('88200000-0000-0000-0000-000000000003','88100000-0000-0000-0000-000000000003','+37491123232','Foreign');
insert into public.guest_notes(restaurant_id,guest_id,body) values('88100000-0000-0000-0000-000000000002','88200000-0000-0000-0000-000000000002','Private branch note');
create temp table growth_tokens(key text primary key,value text);grant all on growth_tokens to anon,authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','88000000-0000-0000-0000-000000000004',true);
insert into growth_tokens values('group',public.hq_create_restaurant_group('Growth',array['88100000-0000-0000-0000-000000000001','88100000-0000-0000-0000-000000000002']::uuid[])::text);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','88000000-0000-0000-0000-000000000001',true);
do $$declare rows jsonb;begin
 assert jsonb_array_length(public.list_my_branches())=1,'only member branches may be operated';
 rows:=public.list_group_guests('88100000-0000-0000-0000-000000000001');assert jsonb_array_length(rows)=1,'one shared phone profile';assert jsonb_array_length(rows->0->'branches')=2,'two group branches, no unrelated venue';assert rows::text not like '%Private branch note%','notes hidden by default';
 perform public.save_group_sharing('88100000-0000-0000-0000-000000000001','{"notes":true,"labels":false,"incidents":false}');
 assert public.list_group_guests('88100000-0000-0000-0000-000000000001')::text like '%Private branch note%','owner enables notes';
 perform public.save_group_sharing('88100000-0000-0000-0000-000000000001','{"notes":false,"labels":false,"incidents":false}');assert public.list_group_guests('88100000-0000-0000-0000-000000000001')::text not like '%Private branch note%','switching off hides immediately';
 perform public.list_group_reservations('88100000-0000-0000-0000-000000000001',now()-interval '1 day',now()+interval '1 day');
 perform public.save_preorder_menu_item('88100000-0000-0000-0000-000000000001','{"id":"88300000-0000-0000-0000-000000000001","name":{"en":"Wine","am":"Գինի","ru":"Вино"},"priceAmd":8500,"category":"Wine","available":true}');
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','88000000-0000-0000-0000-000000000002',true);
do $$begin begin perform public.save_group_sharing('88100000-0000-0000-0000-000000000001','{"notes":true}');raise exception 'host changed sharing';exception when raise_exception then if sqlerrm<>'forbidden' then raise;end if;end;end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
insert into growth_tokens values('wait',(public.join_public_waitlist('growth-main','{"name":"Wait Guest","phone":"091987632","partySize":2,"zoneId":null,"channel":"whatsapp"}')->>'token'));
do $$declare page jsonb;begin
 page:=public.get_public_waitlist_entry((select value from growth_tokens where key='wait'));assert page->'entry'->>'status'='waiting','guest joins';assert not(page->'entry'?'phone') and not(page->'entry'?'notes'),'token status is private projection';
 begin perform public.join_public_waitlist('growth-main','{"name":"Wait Guest","phone":"091987632","partySize":2,"zoneId":null}');raise exception 'duplicate wait allowed';exception when raise_exception then if sqlerrm<>'conflict' then raise;end if;end;
 perform public.leave_public_waitlist((select value from growth_tokens where key='wait'));assert public.get_public_waitlist_entry((select value from growth_tokens where key='wait'))->'entry'->>'status'='left','guest leaves';
 assert public.get_public_waitlist_entry('wrong-token') is null,'unknown token has no data';
 begin perform public.list_group_guests('88100000-0000-0000-0000-000000000001');raise exception 'anon group access';exception when insufficient_privilege then null;end;
end $$;
reset role;
update public.booking_settings set seating_mode='covers',total_seats=60 where restaurant_id='88100000-0000-0000-0000-000000000001';
-- Confirmed event inventory is established by the same guarded event writer.
update public.shifts set weekdays=array[0,1,2,3,4,5,6],start_time='00:00',end_time='23:59',last_seating='23:00' where restaurant_id='88100000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','88000000-0000-0000-0000-000000000001',true);
insert into growth_tokens select 'event',public.save_restaurant_event('88100000-0000-0000-0000-000000000001',jsonb_build_object('name','Jazz','start',((current_date+2)::timestamp+interval '18 hours') at time zone 'Asia/Yerevan','end',((current_date+2)::timestamp+interval '20 hours') at time zone 'Asia/Yerevan','partySize',10,'scope','restaurant','tableIds','[]'::jsonb,'status','confirmed','source','phone','contactName','Host','phone','','notes',''))->>'id';
do $$begin perform public.save_event_offer('88100000-0000-0000-0000-000000000001',jsonb_build_object('id','88400000-0000-0000-0000-000000000001','eventId',(select value from growth_tokens where key='event'),'name','{"en":"Stage seats","am":"Բեմի մոտ","ru":"У сцены"}'::jsonb,'kind','ticket','priceAmd',15000,'capacity',4,'published',true));end $$;
insert into growth_tokens select 'payment',public.create_payment_request('88100000-0000-0000-0000-000000000001',jsonb_build_object('eventId',(select value from growth_tokens where key='event'),'amountAmd',5000,'provider','idram','guestCount',10,'perGuest',false,'refundDeadline',now()+interval '1 day'))->>'token';
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$declare payment jsonb;begin
 assert jsonb_array_length(public.get_public_event_offers('growth-main'))=1,'published offer visible';
 perform public.reserve_public_event_offer('growth-main','88400000-0000-0000-0000-000000000001',4,'Ticket Guest','091111234');
 assert public.get_public_event_offers('growth-main')->0->>'sold'='4','capacity reserved';
 begin perform public.reserve_public_event_offer('growth-main','88400000-0000-0000-0000-000000000001',1,'Another Guest','091111235');raise exception 'oversold';exception when raise_exception then if sqlerrm<>'full' then raise;end if;end;
 payment:=public.get_public_payment_request((select value from growth_tokens where key='payment'));assert payment->'request'->>'status'='pending','no fabricated payment';assert not(payment->'request'?'restaurantId'),'public payment omits private links';
 perform public.save_public_preorder((select value from growth_tokens where key='payment'),'[{"menuItemId":"88300000-0000-0000-0000-000000000001","quantity":2}]');
 assert public.get_public_payment_request((select value from growth_tokens where key='payment'))->'request'->'preorder'->0->>'priceAmd'='8500','server menu price saved';
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','88000000-0000-0000-0000-000000000003',true);
do $$begin
 begin perform public.list_group_guests('88100000-0000-0000-0000-000000000001');raise exception 'foreign group access';exception when raise_exception then if sqlerrm<>'forbidden' then raise;end if;end;
 assert (select count(*) from public.payment_requests where restaurant_id='88100000-0000-0000-0000-000000000001')=0,'foreign payments hidden by RLS';
end $$;
reset role;
-- A paid deposit cancelled before its deadline becomes refund_due, never silently refunded.
update public.payment_requests set status='paid' where token=(select value from growth_tokens where key='payment');
update public.restaurant_events set status='cancelled' where id=(select value::uuid from growth_tokens where key='event');
do $$begin assert (select status from public.payment_requests where token=(select value from growth_tokens where key='payment'))='refund_due','eligible cancellation marks refund due';end $$;
-- High-risk handling is automatic and deduplicated, without cancelling the booking.
update public.booking_settings set high_risk_action='off' where restaurant_id='88100000-0000-0000-0000-000000000001';
insert into public.reservations(id,restaurant_id,guest_id,party_size,starts_at,ends_at,status,source,notify_channel,created_at) values
 ('88500000-0000-0000-0000-000000000001','88100000-0000-0000-0000-000000000001','88200000-0000-0000-0000-000000000001',2,now()-interval '30 days',now()-interval '30 days'+interval '1 hour','no_show','phone','sms',now()-interval '31 days'),
 ('88500000-0000-0000-0000-000000000002','88100000-0000-0000-0000-000000000001','88200000-0000-0000-0000-000000000001',2,now()-interval '20 days',now()-interval '20 days'+interval '1 hour','no_show','phone','sms',now()-interval '21 days');
update public.booking_settings set high_risk_action='reconfirm' where restaurant_id='88100000-0000-0000-0000-000000000001';
insert into public.reservations(id,restaurant_id,guest_id,party_size,starts_at,ends_at,status,source,notify_channel) values('88500000-0000-0000-0000-000000000003','88100000-0000-0000-0000-000000000001','88200000-0000-0000-0000-000000000001',2,now()+interval '3 days',now()+interval '3 days 1 hour','confirmed','phone','sms');
do $$begin assert (select risk_reconfirm_requested from public.reservations where id='88500000-0000-0000-0000-000000000003'),'high risk requests reconfirmation';assert (select status from public.reservations where id='88500000-0000-0000-0000-000000000003')='confirmed','booking stays confirmed';perform public._queue_high_risk_action('88500000-0000-0000-0000-000000000003');assert (select count(*) from public.notification_outbox where reservation_id='88500000-0000-0000-0000-000000000003' and kind='reminder' and body like '%վերահաստատել%')=1,'risk reminder not duplicated';end $$;
rollback;
select 'growth management checks passed';
