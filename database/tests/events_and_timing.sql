begin;
insert into public.restaurants(id,slug,name_en)values('a1000000-0000-0000-0000-000000000001','event-test','Events');
create or replace function public.is_member(_restaurant_id uuid) returns boolean language sql stable as $$select _restaurant_id='a1000000-0000-0000-0000-000000000001'::uuid$$;
insert into public.zones(id,restaurant_id,name_en)values('a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001','Hall');
insert into public.dining_tables(id,restaurant_id,zone_id,label,min_seats,max_seats)values
('a3000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','1',1,4),
('a3000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','2',1,4);
update public.shifts set weekdays=array[0,1,2,3,4,5,6]::smallint[],start_time='00:00',end_time='23:59',last_seating='22:00',max_covers_per_slot=null where restaurant_id='a1000000-0000-0000-0000-000000000001';
update public.booking_settings set min_notice_minutes=0,default_turn_minutes=120 where restaurant_id='a1000000-0000-0000-0000-000000000001';
delete from public.turn_time_rules where restaurant_id='a1000000-0000-0000-0000-000000000001';
do $$
declare rid uuid:='a1000000-0000-0000-0000-000000000001';t1 uuid:='a3000000-0000-0000-0000-000000000001';t2 uuid:='a3000000-0000-0000-0000-000000000002';day date:=(now() at time zone 'Asia/Yerevan')::date+2;s timestamptz;input jsonb;e jsonb;pending jsonb;r public.reservations;token text;slots jsonb;planned timestamptz;
begin
 s:=(day+time '18:00') at time zone 'Asia/Yerevan';
 input:=jsonb_build_object('name','Dinner','start',s,'end',s+interval '3 hours','partySize',6,'scope','restaurant','tableIds','[]'::jsonb,'status','confirmed','source','phone','contactName','Anna','phone','091111112','notes','Private');
 pending:=public.create_public_event('event-test',input);assert pending->>'status'='pending','manual event approval';
 assert exists(select 1 from jsonb_array_elements(public.get_public_slots('event-test',day,2))where value->>'time'='18:00'),'pending does not block';
 e:=public.save_restaurant_event(rid,input);
 assert not exists(select 1 from jsonb_array_elements(public.get_public_slots('event-test',day,2))where value->>'time'='18:00'),'whole restaurant blocks';
 assert (select count(*) from public.notification_outbox where event_id=(e->>'id')::uuid)=1,'event message logged';
 begin perform public.save_restaurant_event(rid,input);raise exception 'overlap accepted';exception when others then if sqlerrm<>'conflict' then raise;end if;end;
 perform public.save_restaurant_event(rid,input||jsonb_build_object('status','cancelled'),(e->>'id')::uuid);
 -- A selected table group leaves another table free.
 e:=public.save_restaurant_event(rid,input||jsonb_build_object('partySize',4,'scope','tables','tableIds',jsonb_build_array(t1)));
 assert exists(select 1 from jsonb_array_elements(public.get_public_slots('event-test',day,2))where value->>'time'='18:00'),'group leaves other table free';
 perform public.save_restaurant_event(rid,input||jsonb_build_object('status','cancelled'),(e->>'id')::uuid);
 update public.booking_settings set event_confirmation='party_size',event_auto_confirm_max=6 where restaurant_id=rid;
 assert public.create_public_event('event-test',input||jsonb_build_object('partySize',7))->>'status'='pending','above threshold manual';
 assert public.create_public_event('event-test',input)->>'status'='confirmed','threshold inclusive';
 update public.restaurant_events set status='cancelled' where restaurant_id=rid;
 -- A one-hour safe gap before a combined booking.
 r:=public.host_create_reservation(rid,null,'','', '',null,4,s+interval '75 minutes',120,array[t1,t2],'walk_in','sms',null,null,'confirmed','en');
 assert not exists(select 1 from jsonb_array_elements(public.get_public_slots('event-test',day,2))where value->>'time'='18:00'),'short gaps disabled';
 update public.booking_settings set short_visits_enabled=true,minimum_visit_minutes=60,clearing_minutes=15 where restaurant_id=rid;
 select value into slots from jsonb_array_elements(public.get_public_slots('event-test',day,2))where value->>'time'='18:00';
 assert (slots->>'durationMinutes')::int=60 and (slots->>'short')::boolean,'one-hour visit plus clearing';
 begin perform public.create_public_reservation_safe('event-test',2,s,'Anna','','091111113',null,'sms',null,null,false,'en',60,false);raise exception 'missing acceptance allowed';exception when others then if sqlerrm<>'conflict' then raise;end if;end;
 token:=public.create_public_reservation_safe('event-test',2,s,'Anna','','091111113',null,'sms',null,null,false,'en',60,true);
 assert (select accepted_duration_minutes=60 and short_visit_accepted_at is not null from public.reservations where manage_token=token),'acceptance persisted';
 assert public.get_reservation_by_token(token)->'reservation'->>'accepted_duration_minutes'='60','guest sees agreement';
 -- Live timestamps and both departure paths preserve planned duration.
 r:=public.host_create_reservation(rid,null,'','', '',null,4,now()-interval '30 minutes',120,array[t1,t2],'walk_in','sms',null,null,'seated','en');planned:=r.ends_at;
 assert r.seated_at is not null,'actual seating captured';
 perform public.extend_visit(r.id,now()+interval '2 hours');
 assert (select expected_end=now()+interval '2 hours' and ends_at=planned from public.reservations where id=r.id),'extension keeps plan';
 perform public.set_table_status(t1,'clearing');
 select * into r from public.reservations where id=r.id;
 assert r.left_at=now() and r.ends_at=planned and r.status='completed','floor departure time';
 assert (select count(*)from public.table_live_status where table_id=any(array[t1,t2]) and status='clearing')=2,'combined tables all clearing';
 assert not has_table_privilege('anon','public.restaurant_events','select'),'private event data';
 assert not has_function_privilege('anon','public.save_restaurant_event(uuid,jsonb,uuid)','execute'),'staff writes inaccessible';
end $$;
rollback;
