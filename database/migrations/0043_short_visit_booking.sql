-- Public slots and final confirmation use the same eligibility predicates.
create function public.get_public_slots(_slug text,_day date,_party int) returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.restaurants;b public.booking_settings;s public.shifts;start timestamptz;finish timestamptz;normal int;duration int;buffer int;mins int;first int;last int;picked uuid[];result jsonb:='[]';eligible boolean;
begin
 select * into r from public.restaurants where slug=_slug and not suspended;if not found then return result;end if;
 select * into b from public.booking_settings where restaurant_id=r.id;
 if _party<1 or _party>b.max_party_online then return result;end if;
 normal:=public._turn_minutes(r.id,_party);buffer:=case when b.short_visits_enabled then b.clearing_minutes else 0 end;
 for s in select * from public.shifts where restaurant_id=r.id and extract(dow from _day)::int=any(weekdays) order by start_time loop
  first:=extract(hour from s.start_time)::int*60+extract(minute from s.start_time)::int;last:=extract(hour from s.last_seating)::int*60+extract(minute from s.last_seating)::int;
  for mins in select generate_series(first,last,greatest(5,s.interval_minutes)) loop
   start:=(_day::timestamp+make_interval(mins=>mins)) at time zone r.timezone;
   if start<now()+make_interval(mins=>b.min_notice_minutes) or start>now()+make_interval(days=>b.booking_window_days) then continue;end if;
   if s.max_covers_per_slot is not null and (select coalesce(sum(party_size),0) from public.reservations where restaurant_id=r.id and starts_at=start and status in ('confirmed','seated'))+_party>s.max_covers_per_slot then continue;end if;
   duration:=normal;
   loop
    finish:=start+make_interval(mins=>duration);
    eligible:=not public._closure_overlaps(r.id,start,finish) and (finish at time zone r.timezone)::date=_day and (finish at time zone r.timezone)::time<=s.end_time;
    if eligible then
     if b.seating_mode='covers' then eligible:=public._event_capacity_free(r.id,start,finish,null) and public._covers_available(r.id,_party,start-make_interval(mins=>buffer),finish+make_interval(mins=>buffer),true);
     else picked:=public._find_capacity_tables(r.id,_party,start-make_interval(mins=>buffer),finish+make_interval(mins=>buffer),true);eligible:=picked is not null;end if;
    end if;
    if eligible then result:=result||jsonb_build_array(jsonb_build_object('time',to_char(start at time zone r.timezone,'HH24:MI'),'minutes',mins,'shiftId',s.id,'durationMinutes',duration,'short',duration<normal,'departure',finish));exit;end if;
    if not b.short_visits_enabled or duration-5<b.minimum_visit_minutes then exit;end if;
    duration:=duration-5;
   end loop;
  end loop;
 end loop;
 return result;
end $$;
create function public.create_public_reservation_safe(_slug text,_party int,_starts_at timestamptz,_first_name text,_last_name text,_phone text,_email text,_channel public.notify_channel,_occasion text,_requests text,_consent boolean,_lang public.lang,_accepted_duration int default null,_short_accepted boolean default false) returns text language plpgsql security definer set search_path=public as $$
declare r public.restaurants;b public.booking_settings;n public.notification_settings;local_day date;slot jsonb;duration int;tables uuid[];gid uuid;x public.reservations;p text;buffer int;
begin
 select * into r from public.restaurants where slug=_slug and not suspended;if not found then raise exception 'not_found';end if;
 perform pg_advisory_xact_lock(hashtextextended(r.id::text,0));
 select * into b from public.booking_settings where restaurant_id=r.id;
 select * into n from public.notification_settings where restaurant_id=r.id;
 p:=public._normalize_phone(_phone);if p is null then raise exception 'invalid_phone';end if;
 if length(trim(coalesce(_first_name,'')))<2 or length(_first_name)>80 then raise exception 'invalid_name';end if;
 if (_channel='whatsapp' and not n.whatsapp_enabled) or (_channel='sms' and (not n.sms_enabled or p not like '+374%')) or (_channel='email' and (not n.email_enabled or _email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or _email is null)) then raise exception 'invalid_phone';end if;
 if _starts_at<now()+make_interval(mins=>b.min_notice_minutes) then raise exception 'past';end if;
 if _starts_at>now()+make_interval(days=>b.booking_window_days) then raise exception 'closed';end if;
 local_day:=(_starts_at at time zone r.timezone)::date;
 select value into slot from jsonb_array_elements(public.get_public_slots(_slug,local_day,_party)) where ((_starts_at at time zone r.timezone)::time)=((value->>'time')::time);
 if slot is null then raise exception '%',case when b.seating_mode='covers' then 'full' else 'no_table' end;end if;
 duration:=(slot->>'durationMinutes')::int;
 if (slot->>'short')::boolean and (not coalesce(_short_accepted,false) or _accepted_duration is distinct from duration) then raise exception 'conflict';end if;
 if _accepted_duration is not null and _accepted_duration<>duration then raise exception 'conflict';end if;
 buffer:=case when b.short_visits_enabled then b.clearing_minutes else 0 end;
 if b.seating_mode='covers' then tables:='{}';else tables:=public._pick_tables(r.id,_party,_starts_at-make_interval(mins=>buffer),_starts_at+make_interval(mins=>duration+buffer),true);if tables is null then raise exception 'no_table';end if;end if;
 gid:=public._upsert_guest(r.id,p,_first_name,_last_name,_email,_lang,_consent,'online');
 x:=public._insert_reservation(r.id,gid,_party,_starts_at,_starts_at+make_interval(mins=>duration),tables,'confirmed','online',_channel,_occasion,_requests,null,'guest');
 if (slot->>'short')::boolean then update public.reservations set accepted_duration_minutes=duration,short_visit_accepted_at=now() where id=x.id;end if;
 return x.manage_token;
end $$;
-- Keep the existing API, but disallow short bookings without the new acceptance arguments.
create or replace function public.create_public_reservation(_slug text,_party int,_starts_at timestamptz,_first_name text,_last_name text,_phone text,_email text,_channel public.notify_channel,_occasion text,_requests text,_consent boolean,_lang public.lang) returns text language sql security definer set search_path=public as $$
 select public.create_public_reservation_safe(_slug,_party,_starts_at,_first_name,_last_name,_phone,_email,_channel,_occasion,_requests,_consent,_lang,null,false)
$$;
create or replace function public.get_reservation_by_token(_token text) returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('reservation',jsonb_build_object('id',x.id,'party_size',x.party_size,'starts_at',x.starts_at,'ends_at',x.ends_at,'accepted_duration_minutes',x.accepted_duration_minutes,'status',x.status,'guest_confirmed',x.guest_confirmed,'notify_channel',x.notify_channel),
 'restaurant',jsonb_build_object('name_am',r.name_am,'name_en',r.name_en,'name_ru',r.name_ru,'address_am',r.address_am,'address_en',r.address_en,'address_ru',r.address_ru,'phone',r.phone,'slug',r.slug,'logo_url',r.logo_url),'guest_first_name',g.first_name)
 from public.reservations x join public.restaurants r on r.id=x.restaurant_id join public.guests g on g.id=x.guest_id where x.manage_token=_token and length(_token)>=20
$$;
revoke all on function public.get_public_slots(text,date,int),public.create_public_reservation_safe(text,int,timestamptz,text,text,text,text,public.notify_channel,text,text,boolean,public.lang,int,boolean) from public;
grant execute on function public.get_public_slots(text,date,int),public.create_public_reservation_safe(text,int,timestamptz,text,text,text,text,public.notify_channel,text,text,boolean,public.lang,int,boolean) to anon,authenticated;
