-- Anonymous guests: walk-ins who give no name or phone, and incidents for guests with no profile.
-- Such bookings and incidents keep a null guest_id; no guest profile, contact details or messages are created.

alter table public.reservations alter column guest_id drop not null;
alter table public.incidents alter column guest_id drop not null;

-- Booking messages and review requests only go to guests with a profile.
drop trigger if exists reservations_enqueue_messages on public.reservations;
create trigger reservations_enqueue_messages after insert or update of status, starts_at, notify_channel on public.reservations
  for each row when (new.guest_id is not null) execute function public.enqueue_reservation_messages();
drop trigger if exists reservations_review_request on public.reservations;
create trigger reservations_review_request after update of status on public.reservations
  for each row when (new.guest_id is not null) execute function public.queue_review_request();

create or replace function public.host_create_reservation(
  _restaurant_id uuid, _guest_id uuid, _phone text, _first_name text, _last_name text, _email text,
  _party int, _starts_at timestamptz, _duration int, _table_ids uuid[], _source public.reservation_source,
  _channel public.notify_channel, _occasion text, _requests text, _status public.reservation_status default 'confirmed',
  _lang public.lang default 'am')
returns public.reservations language plpgsql security definer set search_path = public as $$
declare turn int; tables uuid[] := _table_ids; gid uuid := _guest_id; res public.reservations; is_anonymous boolean := false;
begin
  if not public.is_member(_restaurant_id) then raise exception 'forbidden'; end if;
  if _status not in ('confirmed', 'seated') then raise exception 'invalid_status'; end if;
  turn := coalesce(_duration, public._turn_minutes(_restaurant_id, _party));
  if (select seating_mode from public.booking_settings where restaurant_id = _restaurant_id) = 'covers' then
    -- Cover-based seating: hosts may go past the pacing limit, never past the total seats.
    if not public._covers_fit(_restaurant_id, _party, _starts_at, _starts_at + make_interval(mins => turn), false) then raise exception 'full'; end if;
    tables := '{}';
  elsif tables is null or cardinality(tables) = 0 then
    tables := public._pick_tables(_restaurant_id, _party, _starts_at, _starts_at + make_interval(mins => turn), false);
    if tables is null then raise exception 'no_table'; end if;
  elsif exists (select 1 from unnest(tables) t where t not in (select id from public.dining_tables where restaurant_id = _restaurant_id)) then
    raise exception 'not_found';
  end if;
  if gid is not null and not exists (select 1 from public.guests where id = gid and restaurant_id = _restaurant_id) then
    raise exception 'not_found';
  end if;
  -- Anonymous walk-in: no guest id, name or phone. Nothing is stored about them and no messages are queued.
  if gid is null and _source = 'walk_in' and btrim(coalesce(_phone, '')) = '' and btrim(coalesce(_first_name, '')) = ''
     and btrim(coalesce(_last_name, '')) = '' and btrim(coalesce(_email, '')) = '' then
    is_anonymous := true;
  end if;
  if gid is null and not is_anonymous then
    gid := public._upsert_guest(_restaurant_id, _phone, _first_name, _last_name, _email, _lang, false,
                                case _source when 'walk_in' then 'walk_in'::public.guest_source else 'phone'::public.guest_source end);
  end if;
  res := public._insert_reservation(_restaurant_id, gid, _party, _starts_at, _starts_at + make_interval(mins => turn), tables,
                                    _status, _source, _channel, _occasion, _requests, auth.uid(), public._actor_name());
  if _status = 'seated' then
    insert into public.table_live_status (table_id, restaurant_id, status, since)
    select t, _restaurant_id, 'seated', now() from unnest(tables) t
    on conflict (table_id) do update set status = 'seated', since = now();
  end if;
  return res;
end $$;

create or replace function public.save_incident(_restaurant_id uuid,_payload jsonb,_id uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare g uuid:=nullif(_payload->>'guestId','')::uuid; r uuid:=nullif(_payload->>'reservationId','')::uuid; t uuid:=nullif(_payload->>'tagId','')::uuid;
 i uuid:=coalesce(_id,gen_random_uuid()); p jsonb; old public.incidents; author text;
begin
 if not public.is_member(_restaurant_id) then raise exception 'Forbidden'; end if;
 -- A null guest is an anonymous guest (for example a walk-in who gave no details).
 if g is not null and not exists(select 1 from public.guests where id=g and restaurant_id=_restaurant_id) then raise exception 'not_found'; end if;
 if r is not null and not exists(select 1 from public.reservations where id=r and guest_id is not distinct from g and restaurant_id=_restaurant_id) then raise exception 'not_found'; end if;
 if t is not null and not exists(select 1 from public.guest_tags where id=t and restaurant_id=_restaurant_id and category='incident' and (guest_id is null or guest_id=g)) then raise exception 'not_found'; end if;
 if jsonb_typeof(_payload->'tableIds')<>'array' or exists(select 1 from jsonb_array_elements_text(_payload->'tableIds') x(v) where not exists(select 1 from public.dining_tables d where d.id::text=x.v and d.restaurant_id=_restaurant_id)) then raise exception 'not_found'; end if;
 if coalesce(length(trim(_payload->>'type')),0) not between 1 and 80 or coalesce(length(trim(_payload->>'description')),0) not between 1 and 4000 or coalesce(length(_payload->>'resolution'),0)>4000 or coalesce(_payload->>'severity','') not in ('low','medium','high') or coalesce(_payload->>'status','') not in ('open','resolved') then raise exception 'invalid_name'; end if;
 if _id is not null then select * into old from public.incidents where id=_id and restaurant_id=_restaurant_id for update; if old.id is null then raise exception 'not_found'; end if; end if;
 select coalesce(nullif(display_name,''),'Staff') into author from public.restaurant_members where user_id=auth.uid() and restaurant_id=_restaurant_id;
 p:=_payload||jsonb_build_object('id',i,'restaurantId',_restaurant_id,'author',coalesce(author,'Staff'),'createdAt',coalesce(old.created_at,now()),'resolvedAt',case when _payload->>'status'='resolved' then now() end);
 insert into public.incidents(id,restaurant_id,guest_id,reservation_id,tag_id,payload) values(i,_restaurant_id,g,r,t,p) on conflict(id) do update set guest_id=g,reservation_id=r,tag_id=t,payload=p;
 return p;
end $$;
revoke all on function public.save_incident(uuid,jsonb,uuid) from public,anon;
grant execute on function public.save_incident(uuid,jsonb,uuid) to authenticated;
