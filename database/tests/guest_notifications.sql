-- Isolated custom-notification queue smoke test; rollback leaves no fixtures behind.
begin;
insert into public.restaurants(id,slug,name_en) values ('10000000-0000-0000-0000-000000000099','notification-test','Notification Test');
update public.notification_settings set whatsapp_enabled=true,sms_enabled=true,email_enabled=true where restaurant_id='10000000-0000-0000-0000-000000000099';
insert into public.guests(id,restaurant_id,first_name,phone_e164,birthday,anniversary,marketing_consent)
 values ('50000000-0000-0000-0000-000000000099','10000000-0000-0000-0000-000000000099','Armen','+37491123456','12-25','12-25',true),
 ('50000000-0000-0000-0000-000000000098','10000000-0000-0000-0000-000000000099','No consent','+37491123457','12-25','12-25',false);
insert into public.reservations(id,restaurant_id,guest_id,party_size,starts_at,ends_at,status,created_at) values
 ('60000000-0000-0000-0000-000000000099','10000000-0000-0000-0000-000000000099','50000000-0000-0000-0000-000000000099',2,'2026-12-25T14:00:00Z','2026-12-25T16:00:00Z','confirmed','2026-12-20T00:00:00Z'),
 ('60000000-0000-0000-0000-000000000098','10000000-0000-0000-0000-000000000099','50000000-0000-0000-0000-000000000099',2,'2026-12-24T14:00:00Z','2026-12-24T16:00:00Z','completed','2026-12-20T00:00:00Z');
insert into public.guest_notifications(restaurant_id,name,trigger,"offset",body_am,body_en,body_ru,require_consent) values
 ('10000000-0000-0000-0000-000000000099','Birthday','birthday',0,'Happy {name} {link}','Happy {name} {link}','Happy {name} {link}',true),
 ('10000000-0000-0000-0000-000000000099','Anniversary','anniversary',0,'Hi {name}','Hi {name}','Hi {name}',true),
 ('10000000-0000-0000-0000-000000000099','Before','before_booking',120,'See you {time}','See you {time}','See you {time}',false),
 ('10000000-0000-0000-0000-000000000099','After','after_visit',1440,'Thanks {name}','Thanks {name}','Thanks {name}',false);
do $$ declare n integer; begin
  n := public.queue_custom_guest_notifications('2026-12-25T18:00:00Z');
  -- Booking is already past at 18:00, so the before message must be skipped.
  if n <> 3 then raise exception 'expected 3 notifications, got %', n; end if;
  if public.queue_custom_guest_notifications('2026-12-25T18:01:00Z') <> 0 then raise exception 'duplicate queued'; end if;
  if exists(select 1 from public.guest_notification_sends where guest_id='50000000-0000-0000-0000-000000000098') then raise exception 'consent bypass'; end if;
end $$;
update public.guest_notifications set enabled=false where name='Birthday';
do $$ begin
  if exists(select 1 from public.notification_outbox o join public.guest_notification_sends s on s.outbox_id=o.id join public.guest_notifications n on n.id=s.notification_id where n.name='Birthday' and o.status <> 'skipped') then raise exception 'pause did not cancel'; end if;
end $$;
-- Before-booking rule is due at 12:00 UTC and booking remains in the future.
do $$ begin
  if public.queue_custom_guest_notifications('2026-12-25T12:30:00Z') <> 1 then raise exception 'before rule did not queue'; end if;
end $$;
-- A returning guest gets one message per absence after exactly 60 days.
insert into public.guests(id,restaurant_id,first_name,phone_e164,marketing_consent)
 values ('50000000-0000-0000-0000-000000000097','10000000-0000-0000-0000-000000000099','Returning','+37491123458',true);
insert into public.reservations(restaurant_id,guest_id,party_size,starts_at,ends_at,status,created_at) values
 ('10000000-0000-0000-0000-000000000099','50000000-0000-0000-0000-000000000097',2,'2026-10-25T12:00:00Z','2026-10-25T14:00:00Z','completed','2026-10-20T00:00:00Z'),
 ('10000000-0000-0000-0000-000000000099','50000000-0000-0000-0000-000000000097',2,'2026-10-26T12:00:00Z','2026-10-26T14:00:00Z','completed','2026-10-20T00:00:00Z');
insert into public.guest_notifications(restaurant_id,name,trigger,"offset",body_am,body_en,body_ru,require_consent)
 values ('10000000-0000-0000-0000-000000000099','Return','winback',60,'We miss you','We miss you','We miss you',true);
do $$ begin
  if public.queue_custom_guest_notifications('2026-12-25T18:00:00Z') <> 1 then raise exception 'return rule did not queue'; end if;
  if public.queue_custom_guest_notifications('2026-12-26T18:00:00Z') <> 0 then raise exception 'return repeated next day'; end if;
end $$;
-- Verify public/regular users cannot call the trusted queue function.
do $$ begin
  if has_function_privilege('anon','public.queue_custom_guest_notifications(timestamptz)','execute') or has_function_privilege('authenticated','public.queue_custom_guest_notifications(timestamptz)','execute') then raise exception 'queue exposed'; end if;
end $$;
rollback;
\echo 'custom guest notifications: all checks passed'
