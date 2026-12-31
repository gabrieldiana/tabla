begin;
-- Synthetic fixtures only; identity stubs are rolled back, no auth accounts are created.
create or replace function public.is_member(_restaurant_id uuid) returns boolean language sql as $$select _restaurant_id='98000000-0000-0000-0000-000000000001'::uuid$$;
create or replace function public.is_manager(_restaurant_id uuid) returns boolean language sql as $$select _restaurant_id='98000000-0000-0000-0000-000000000001'::uuid$$;
insert into public.restaurants(id,slug,name_en) values('98000000-0000-0000-0000-000000000001','crm_test','CRM test'),('98000000-0000-0000-0000-000000000009','other_crm_test','Other');
insert into public.guests(id,restaurant_id,first_name,marketing_consent,email,birthday,anniversary) values
('98000000-0000-0000-0000-000000000002','98000000-0000-0000-0000-000000000001','A',true,'a@example.com',to_char(now()+interval '14 days','MM-DD'),to_char(now()+interval '14 days','MM-DD')),
('98000000-0000-0000-0000-000000000003','98000000-0000-0000-0000-000000000001','B',false,'b@example.com',to_char(now()+interval '14 days','MM-DD'),to_char(now()+interval '14 days','MM-DD'));
insert into public.reservations(id,restaurant_id,guest_id,party_size,starts_at,ends_at,status,spend_amd) values
('98000000-0000-0000-0000-000000000004','98000000-0000-0000-0000-000000000001','98000000-0000-0000-0000-000000000002',2,now()-interval '10 days',now()-interval '10 days'+interval '2 hours','completed',20000),
('98000000-0000-0000-0000-000000000005','98000000-0000-0000-0000-000000000001','98000000-0000-0000-0000-000000000002',4,now()-interval '20 days',now()-interval '20 days'+interval '2 hours','completed',40000),
('98000000-0000-0000-0000-000000000006','98000000-0000-0000-0000-000000000001','98000000-0000-0000-0000-000000000002',6,now()-interval '40 days',now()-interval '40 days'+interval '2 hours','completed',60000),
('98000000-0000-0000-0000-000000000007','98000000-0000-0000-0000-000000000001','98000000-0000-0000-0000-000000000003',2,now()-interval '1 day',now()-interval '1 day'+interval '2 hours','completed',50000);
insert into public.reviews(restaurant_id,reservation_id,guest_id,rating) values('98000000-0000-0000-0000-000000000001','98000000-0000-0000-0000-000000000004','98000000-0000-0000-0000-000000000002',3),('98000000-0000-0000-0000-000000000001','98000000-0000-0000-0000-000000000007','98000000-0000-0000-0000-000000000003',4);
insert into public.guest_tag_links(guest_id,tag_id) select '98000000-0000-0000-0000-000000000002',id from public.guest_tags where restaurant_id='98000000-0000-0000-0000-000000000001' and name_en='Allergy missed';
do $$begin
 assert (select count(*) from public.campaigns where restaurant_id='98000000-0000-0000-0000-000000000001')=5,'five starter workflows';
 assert (select count(*) from public.review_actions where restaurant_id='98000000-0000-0000-0000-000000000001')=1,'only the 3-star review creates a task';
 assert (select count(*) from public.incidents where guest_id='98000000-0000-0000-0000-000000000002')=1,'incident label creates a record';
 assert (select payload->>'severity' from public.incidents where guest_id='98000000-0000-0000-0000-000000000002')='high','allergy incident is high severity';
 assert (select average_check from public.guest_stats where guest_id='98000000-0000-0000-0000-000000000002')=40000,'average check';
 assert (select typical_party_size from public.guest_stats where guest_id='98000000-0000-0000-0000-000000000002')=4,'typical party size';
 assert public.guest_in_segment('98000000-0000-0000-0000-000000000002','loyal'),'3 visits in 60 days is regular';
 assert (select spend_top_share from public.guest_stats where guest_id='98000000-0000-0000-0000-000000000003')=0,'average-check ranking not lifetime spend';
end $$;
update public.notification_settings set email_enabled=true,sms_enabled=true,whatsapp_enabled=true where restaurant_id='98000000-0000-0000-0000-000000000001';
update public.guests set preferred_channel='email' where restaurant_id='98000000-0000-0000-0000-000000000001';
select public.queue_crm_campaigns('98000000-0000-0000-0000-000000000001');
select public.queue_crm_campaigns('98000000-0000-0000-0000-000000000001');
do $$begin
 assert (select count(*) from public.campaign_sends where restaurant_id='98000000-0000-0000-0000-000000000001')=2,'birthday and anniversary once each, consent only';
 assert (select bool_and(status='blocked') from public.campaign_sends where restaurant_id='98000000-0000-0000-0000-000000000001'),'delivery stays blocked';
 begin perform public.save_incident('98000000-0000-0000-0000-000000000009','{}');raise exception 'should deny other restaurant';exception when others then assert sqlerrm='Forbidden';end;
end $$;
-- Actual capture at cancellation, then boundary fixtures.
insert into public.reservations(id,restaurant_id,guest_id,party_size,starts_at,ends_at,status) values('98000000-0000-0000-0000-000000000008','98000000-0000-0000-0000-000000000001','98000000-0000-0000-0000-000000000002',2,now()+interval '24 hours',now()+interval '26 hours','confirmed');
update public.reservations set status='cancelled' where id='98000000-0000-0000-0000-000000000008';
do $$begin assert (select late_cancellations from public.guest_stats where guest_id='98000000-0000-0000-0000-000000000002')=1,'24 hours is late';end $$;
update public.reservations set cancelled_at=starts_at-interval '25 hours' where id='98000000-0000-0000-0000-000000000008';
do $$begin assert (select late_cancellations from public.guest_stats where guest_id='98000000-0000-0000-0000-000000000002')=0,'25 hours is not late';end $$;
select public.merge_guests('98000000-0000-0000-0000-000000000003','98000000-0000-0000-0000-000000000002');
do $$begin
 assert not exists(select 1 from public.guests where id='98000000-0000-0000-0000-000000000002'),'source removed';
 assert (select count(*) from public.reservations where guest_id='98000000-0000-0000-0000-000000000003')=5,'all visits move';
 assert (select count(*) from public.reviews where guest_id='98000000-0000-0000-0000-000000000003')=2,'reviews move';
 assert (select count(*) from public.incidents where guest_id='98000000-0000-0000-0000-000000000003')>=1,'incidents move';
 assert not (select marketing_consent from public.guests where id='98000000-0000-0000-0000-000000000003'),'consent not widened';
 assert not has_table_privilege('anon','public.incidents','select'),'anonymous cannot read incidents';
 assert not has_function_privilege('anon','public.merge_guests(uuid,uuid)','execute'),'anonymous cannot merge';
end $$;
rollback;
select 'CRM SQL checks passed';
