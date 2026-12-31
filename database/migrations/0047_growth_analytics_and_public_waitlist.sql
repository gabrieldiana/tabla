-- Attribution is distinct from the existing online/phone/walk-in booking method.
alter table public.reservations add column entry_channel text check(entry_channel in ('instagram','google_maps','facebook','website','other','phone','walk_in'));
update public.reservations set entry_channel=case when source='online' then 'other' else source::text end;
alter table public.reservations alter column entry_channel set default 'other';
alter table public.reservations add column risk_reconfirm_requested boolean not null default false,add column high_risk_action_queued_at timestamptz;
alter table public.booking_settings add column high_risk_action text not null default 'off' check(high_risk_action in ('off','reminder','reconfirm','deposit')),
 add column guests_per_waiter int not null default 20 check(guests_per_waiter between 1 and 100);
alter table public.restaurants add column latitude numeric check(latitude between -90 and 90),add column longitude numeric check(longitude between -180 and 180);
create function public.create_public_reservation_attributed(_slug text,_party int,_starts_at timestamptz,_first_name text,_last_name text,_phone text,_email text,_channel public.notify_channel,_occasion text,_requests text,_consent boolean,_lang public.lang,_accepted_duration int default null,_short_accepted boolean default false,_entry_channel text default 'other') returns text language plpgsql security definer set search_path=public as $$
declare token text;
begin
 token:=public.create_public_reservation_safe(_slug,_party,_starts_at,_first_name,_last_name,_phone,_email,_channel,_occasion,_requests,_consent,_lang,_accepted_duration,_short_accepted);
 update public.reservations set entry_channel=case when _entry_channel in ('instagram','google_maps','facebook','website') then _entry_channel else 'other' end where manage_token=token;
 return token;
end $$;
revoke all on function public.create_public_reservation_attributed(text,int,timestamptz,text,text,text,text,public.notify_channel,text,text,boolean,public.lang,int,boolean,text) from public;
grant execute on function public.create_public_reservation_attributed(text,int,timestamptz,text,text,text,text,public.notify_channel,text,text,boolean,public.lang,int,boolean,text) to anon,authenticated;
-- Public context exposes zone names only, never private floor inventory or guest information.
alter function public.get_public_booking_context(text,date) rename to _public_booking_context_v46;
revoke all on function public._public_booking_context_v46(text,date) from public,anon,authenticated;
create function public.get_public_booking_context(_slug text,_day date) returns jsonb language sql stable security definer set search_path=public as $$
 select public._public_booking_context_v46(_slug,_day)||jsonb_build_object('zones',coalesce((select jsonb_agg(jsonb_build_object('id',z.id,'name',jsonb_build_object('am',z.name_am,'en',z.name_en,'ru',z.name_ru)) order by z.sort) from public.zones z join public.restaurants r on r.id=z.restaurant_id where r.slug=_slug and not r.suspended),'[]'::jsonb))
$$;
revoke all on function public.get_public_booking_context(text,date) from public;
grant execute on function public.get_public_booking_context(text,date) to anon,authenticated;
alter table public.waitlist_entries add column public_token_hash text unique;
create function public.join_public_waitlist(_slug text,_input jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.restaurants;normalized_phone text;party int;zone uuid;guest uuid;token text:=encode(gen_random_bytes(24),'hex');first text;channel public.notify_channel;
begin
 select * into r from public.restaurants where slug=_slug and not suspended;if not found then raise exception 'not_found';end if;
 normalized_phone:=public._normalize_phone(_input->>'phone');if normalized_phone is null then raise exception 'invalid_phone';end if;
 if length(trim(coalesce(_input->>'name','')))<2 or length(_input->>'name')>120 then raise exception 'invalid_name';end if;
 party:=(_input->>'partySize')::int;if party<1 or party>50 then raise exception 'too_large';end if;
 zone:=nullif(_input->>'zoneId','')::uuid;if zone is not null and not exists(select 1 from public.zones where id=zone and restaurant_id=r.id) then raise exception 'not_found';end if;
 channel:=case when _input->>'channel'='sms' then 'sms'::public.notify_channel else 'whatsapp'::public.notify_channel end;
 perform pg_advisory_xact_lock(hashtextextended(r.id::text||normalized_phone,0));
 if exists(select 1 from public.waitlist_entries where restaurant_id=r.id and waitlist_entries.phone=normalized_phone and status='waiting') then raise exception 'conflict';end if;
 first:=split_part(trim(_input->>'name'),' ',1);
 guest:=public._upsert_guest(r.id,normalized_phone,first,trim(substr(trim(_input->>'name'),length(first)+1)),null,r.default_lang,false,'walk_in');
 insert into public.waitlist_entries(restaurant_id,guest_id,name,phone,party_size,quoted_minutes,zone_id,auto_notify,notify_channel,public_token_hash) values(r.id,guest,trim(_input->>'name'),normalized_phone,party,20,zone,true,channel,public._token_hash(token));
 return jsonb_build_object('token',token);
end $$;
-- Status projection intentionally excludes name, phone, notes and all other guests.
create function public.get_public_waitlist_entry(_token text) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare w public.waitlist_entries;r public.restaurants;position int;estimated int;active int;turn int;
begin
 select * into w from public.waitlist_entries where public_token_hash=public._token_hash(_token);if not found then return null;end if;
 select * into r from public.restaurants where id=w.restaurant_id;
 select count(*)::int+1 into position from public.waitlist_entries q where q.restaurant_id=w.restaurant_id and q.status='waiting' and (q.added_at,q.id)<(w.added_at,w.id);
 select count(*)::int into active from public.reservations where restaurant_id=w.restaurant_id and status='seated';
 select coalesce(default_turn_minutes,90) into turn from public.booking_settings where restaurant_id=w.restaurant_id;
 select coalesce(min(greatest(0,extract(epoch from (coalesce(expected_end,ends_at)-now()))/60))::int,w.quoted_minutes) into estimated from public.reservations where restaurant_id=w.restaurant_id and status='seated';
 estimated:=estimated+((position-1)/greatest(1,active))*turn;
 if w.status<>'waiting' then position:=0;estimated:=0;elsif w.notified_at is not null then estimated:=0;end if;
 return jsonb_build_object('restaurantName',jsonb_build_object('am',r.name_am,'en',r.name_en,'ru',r.name_ru),'slug',r.slug,'entry',jsonb_build_object('partySize',w.party_size,'status',w.status,'notifiedAt',w.notified_at),'position',position,'estimatedMinutes',estimated);
end $$;
create function public.leave_public_waitlist(_token text) returns void language plpgsql security definer set search_path=public as $$
begin update public.waitlist_entries set status='left' where public_token_hash=public._token_hash(_token) and status='waiting';end $$;
revoke all on function public.join_public_waitlist(text,jsonb),public.get_public_waitlist_entry(text),public.leave_public_waitlist(text) from public;
grant execute on function public.join_public_waitlist(text,jsonb),public.get_public_waitlist_entry(text),public.leave_public_waitlist(text) to anon,authenticated;
-- Clearing is an early notice, not permission to seat at a dirty table.
create or replace function public._waitlist_on_table_free() returns trigger language plpgsql security definer set search_path=public as $$
declare t public.dining_tables;e public.waitlist_entries;
begin
 if new.status not in ('available','clearing') or (tg_op='UPDATE' and (old.status=new.status or (old.status='clearing' and new.status='available'))) then return new;end if;
 select * into t from public.dining_tables where id=new.table_id;if not found then return new;end if;
 select w.* into e from public.waitlist_entries w where w.restaurant_id=t.restaurant_id and w.status='waiting' and w.auto_notify and w.notified_at is null and w.guest_id is not null and w.phone is not null
 and (w.table_id=t.id or (w.table_id is null and w.party_size<=t.max_seats and (w.zone_id is null or w.zone_id=t.zone_id)))
 and public._table_capacity_free(t.restaurant_id,t.id,now(),now()+make_interval(mins=>public._turn_minutes(t.restaurant_id,w.party_size)),null)
 order by w.added_at,w.id limit 1 for update of w skip locked;
 if e.id is not null then perform public._send_waitlist_message(e.id);end if;return new;
end $$;
-- Deterministic history score; weather is optional and never required for a decision.
create function public._no_show_risk(_id uuid) returns int language sql stable security definer set search_path=public as $$
 select least(60,25*(select count(*)::int from public.reservations h where h.guest_id=r.guest_id and h.id<>r.id and h.starts_at<r.created_at and h.status='no_show'))
 +case when exists(select 1 from public.reservations h where h.guest_id=r.guest_id and h.id<>r.id and h.starts_at<r.created_at and h.status='cancelled' and h.cancelled_at is not null and h.starts_at-h.cancelled_at<interval '24 hours') then 15 else 0 end
 +case when r.starts_at-r.created_at>interval '14 days' then 10 else 0 end+case when r.party_size>=8 then 10 else 0 end from public.reservations r where id=_id
$$;
create function public._queue_high_risk_action(_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare r public.reservations;b public.booking_settings;ns public.notification_settings;g public.guests;message text;
begin
 select * into r from public.reservations where id=_id and status='confirmed' for update;if not found then return;end if;
 select * into b from public.booking_settings where restaurant_id=r.restaurant_id;if public._no_show_risk(r.id)<50 or b.high_risk_action in ('off','deposit') then return;end if;
 select * into g from public.guests where id=r.guest_id;select * into ns from public.notification_settings where restaurant_id=r.restaurant_id;
 if g.id is null or not(case r.notify_channel when 'sms' then ns.sms_enabled when 'whatsapp' then ns.whatsapp_enabled else ns.email_enabled end) then return;end if;
 if r.high_risk_action_queued_at is not null then return;end if;update public.reservations set high_risk_action_queued_at=now() where id=r.id;
 message:=case g.language when 'am' then 'Հիշեցում Ձեր այցի մասին։' when 'ru' then 'Напоминаем о вашем визите.' else 'A reminder about your visit.' end;
 if b.high_risk_action='reconfirm' then update public.reservations set risk_reconfirm_requested=true where id=r.id;message:=message||case g.language when 'am' then ' Խնդրում ենք վերահաստատել այցը՝ ' when 'ru' then ' Пожалуйста, подтвердите визит ещё раз: ' else ' Please reconfirm your visit: ' end;end if;
 insert into public.notification_outbox(restaurant_id,reservation_id,guest_id,channel,kind,body,status) values(r.restaurant_id,r.id,r.guest_id,r.notify_channel,'reminder',message||'/m/'||r.manage_token,'scheduled');
end $$;
create function public.request_high_risk_action(_id uuid) returns void language plpgsql security definer set search_path=public as $$begin if not exists(select 1 from public.reservations where id=_id and public.is_member(restaurant_id)) then raise exception 'not_found';end if;perform public._queue_high_risk_action(_id);end $$;
create function public._risk_after_booking() returns trigger language plpgsql security definer set search_path=public as $$begin perform public._queue_high_risk_action(new.id);return new;end $$;
create trigger risk_after_booking after insert or update of starts_at,guest_id,party_size on public.reservations for each row execute function public._risk_after_booking();
revoke all on function public._risk_after_booking() from public,anon,authenticated;
create function public.queue_lapsed_message(_restaurant_id uuid,_guest_id uuid,_body text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_member(_restaurant_id) then raise exception 'forbidden';end if;
 if length(trim(_body))<1 or length(_body)>2000 then raise exception 'invalid_name';end if;
 if not exists(select 1 from public.guests where id=_guest_id and restaurant_id=_restaurant_id and marketing_consent and phone_e164 is not null) or not exists(select 1 from public.notification_settings where restaurant_id=_restaurant_id and whatsapp_enabled) then raise exception 'forbidden';end if;
 insert into public.notification_outbox(restaurant_id,guest_id,channel,kind,body,status) values(_restaurant_id,_guest_id,'whatsapp','winback',_body,'scheduled');
end $$;
revoke all on function public._queue_high_risk_action(uuid),public._no_show_risk(uuid),public.request_high_risk_action(uuid),public.queue_lapsed_message(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.request_high_risk_action(uuid),public.queue_lapsed_message(uuid,uuid,text) to authenticated;
create or replace function public.get_reservation_by_token(_token text) returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('reservation',jsonb_build_object('id',x.id,'party_size',x.party_size,'starts_at',x.starts_at,'ends_at',x.ends_at,'accepted_duration_minutes',x.accepted_duration_minutes,'status',x.status,'guest_confirmed',x.guest_confirmed,'notify_channel',x.notify_channel,'risk_reconfirm_requested',x.risk_reconfirm_requested),
 'restaurant',jsonb_build_object('name_am',r.name_am,'name_en',r.name_en,'name_ru',r.name_ru,'address_am',r.address_am,'address_en',r.address_en,'address_ru',r.address_ru,'phone',r.phone,'slug',r.slug,'logo_url',r.logo_url),'guest_first_name',g.first_name)
 from public.reservations x join public.restaurants r on r.id=x.restaurant_id join public.guests g on g.id=x.guest_id where x.manage_token=_token and length(_token)>=20
$$;
create function public._risk_after_settings() returns trigger language plpgsql security definer set search_path=public as $$declare booking uuid;begin
 if new.high_risk_action is distinct from old.high_risk_action then for booking in select id from public.reservations where restaurant_id=new.restaurant_id and status='confirmed' and starts_at>now() loop perform public._queue_high_risk_action(booking);end loop;end if;return new;
end $$;
create trigger risk_after_settings after update of high_risk_action on public.booking_settings for each row execute function public._risk_after_settings();
revoke all on function public._risk_after_settings() from public,anon,authenticated;

create function public._booking_entry_method() returns trigger language plpgsql set search_path=public as $$begin if new.source in ('phone','walk_in') then new.entry_channel:=new.source::text;end if;return new;end $$;
create trigger booking_entry_method before insert or update of source on public.reservations for each row execute function public._booking_entry_method();
revoke all on function public._booking_entry_method() from public,anon,authenticated;
