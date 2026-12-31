-- Staff can create Phone or Walk-in bookings only. Public Online bookings keep their required guest details.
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
  if _source is null or _source not in ('phone', 'walk_in') then raise exception 'forbidden'; end if;
  if gid is not null and not exists (select 1 from public.guests where id = gid and restaurant_id = _restaurant_id) then
    raise exception 'not_found';
  end if;
  if _source = 'phone' then
    if gid is not null then
      if not exists (select 1 from public.guests where id = gid and public._normalize_phone(phone_e164) is not null) then raise exception 'invalid_phone'; end if;
      if not exists (select 1 from public.guests where id = gid and btrim(first_name) <> '') then raise exception 'invalid_name'; end if;
    else
      if public._normalize_phone(_phone) is null then raise exception 'invalid_phone'; end if;
      if btrim(coalesce(_first_name, '')) = '' then raise exception 'invalid_name'; end if;
    end if;
  end if;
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
  -- Only walk-ins allow empty details, without creating a profile.
  if gid is null and btrim(coalesce(_phone, '')) = '' and btrim(coalesce(_first_name, '')) = ''
     and btrim(coalesce(_last_name, '')) = '' and btrim(coalesce(_email, '')) = '' then
    is_anonymous := true;
  end if;
  if gid is null and not is_anonymous then
    if btrim(coalesce(_first_name, '')) <> '' then
      gid := public._upsert_guest(_restaurant_id, _phone, _first_name, _last_name, _email, _lang, false,
                                  case _source when 'walk_in' then 'walk_in'::public.guest_source else 'phone'::public.guest_source end);
    else
      -- Partial details: use only the information supplied, never invent a name.
      if public._normalize_phone(_phone) is not null then
        select id into gid from public.guests where restaurant_id = _restaurant_id and phone_e164 = public._normalize_phone(_phone);
      end if;
      if gid is null then
        insert into public.guests(restaurant_id, phone_e164, first_name, last_name, email, language, marketing_consent, source)
        values (_restaurant_id, public._normalize_phone(_phone), '', btrim(coalesce(_last_name, '')),
                nullif(btrim(coalesce(_email, '')), ''), coalesce(_lang, 'am'), false,
                case _source when 'walk_in' then 'walk_in'::public.guest_source else 'phone'::public.guest_source end)
        returning id into gid;
      else
        update public.guests set email = coalesce(email, nullif(btrim(coalesce(_email, '')), '')) where id = gid;
      end if;
    end if;
  end if;
  -- A matching existing profile must also contain the mandatory Phone details.
  if _source = 'phone' then
    if gid is null or not exists (select 1 from public.guests where id = gid and public._normalize_phone(phone_e164) is not null) then raise exception 'invalid_phone'; end if;
    if not exists (select 1 from public.guests where id = gid and btrim(first_name) <> '') then raise exception 'invalid_name'; end if;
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

revoke all on function public.host_create_reservation(uuid,uuid,text,text,text,text,int,timestamptz,int,uuid[],public.reservation_source,public.notify_channel,text,text,public.reservation_status,public.lang) from public, anon;
grant execute on function public.host_create_reservation(uuid,uuid,text,text,text,text,int,timestamptz,int,uuid[],public.reservation_source,public.notify_channel,text,text,public.reservation_status,public.lang) to authenticated;
