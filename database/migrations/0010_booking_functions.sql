-- Booking writes go through these functions so every rule runs in the database:
-- table choice (single table, then a combination), turn times, opening hours, notice period,
-- and the reservation_tables exclusion constraint against double-booking.
-- Errors are raised with short codes the app translates: no_table, conflict, invalid_phone,
-- invalid_name, closed, not_found, too_large, past, forbidden.

-- ---------- internal helpers (not callable by clients) ----------

create or replace function public._turn_minutes(_restaurant_id uuid, _party int) returns int
language sql stable set search_path = public as $$
  select coalesce(
    (select minutes from public.turn_time_rules
      where restaurant_id = _restaurant_id and _party between min_party and max_party
      order by min_party limit 1),
    (select default_turn_minutes from public.booking_settings where restaurant_id = _restaurant_id),
    120)
$$;

create or replace function public._normalize_phone(_phone text) returns text
language plpgsql immutable as $$
declare p text := regexp_replace(coalesce(_phone, ''), '[^0-9+]', '', 'g');
begin
  if p = '' then return null; end if;
  if p like '00%' then p := '+' || substr(p, 3); end if;
  if p !~ '^\+' then
    if p ~ '^0[0-9]{8}$' then p := '+374' || substr(p, 2);
    elsif p ~ '^[0-9]{8}$' then p := '+374' || p;
    elsif p ~ '^374[0-9]{8}$' then p := '+' || p;
    else p := '+' || p;
    end if;
  end if;
  if p !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'invalid_phone'; end if;
  return p;
end $$;

-- Tables currently held (confirmed/seated) during a range.
create or replace function public._busy_tables(_restaurant_id uuid, _start timestamptz, _end timestamptz, _exclude uuid)
returns setof uuid language sql stable set search_path = public as $$
  select rt.table_id from public.reservation_tables rt
   where rt.restaurant_id = _restaurant_id and rt.active
     and rt.during && tstzrange(_start, _end, '[)')
     and (_exclude is null or rt.reservation_id <> _exclude)
$$;

-- Smallest single table that fits, otherwise the smallest free combination. Locks the floor
-- so two bookings racing for the last table can't both win.
create or replace function public._pick_tables(_restaurant_id uuid, _party int, _start timestamptz, _end timestamptz, _online_only boolean, _exclude uuid default null)
returns uuid[] language plpgsql set search_path = public as $$
declare picked uuid[];
begin
  perform 1 from public.dining_tables where restaurant_id = _restaurant_id for update;

  select array[t.id] into picked
    from public.dining_tables t
   where t.restaurant_id = _restaurant_id and t.active
     and (not _online_only or t.online_bookable)
     and _party between t.min_seats and t.max_seats
     and t.id not in (select public._busy_tables(_restaurant_id, _start, _end, _exclude))
   order by t.max_seats, t.label
   limit 1;
  if picked is not null then return picked; end if;

  select array_agg(m.table_id order by m.table_id) into picked
    from public.table_combination_members m
   where m.combination_id = (
     select c.id from public.table_combinations c
      where c.restaurant_id = _restaurant_id and _party between c.min_seats and c.max_seats
        and not exists (
          select 1 from public.table_combination_members cm
            join public.dining_tables t on t.id = cm.table_id
           where cm.combination_id = c.id
             and (not t.active or (_online_only and not t.online_bookable)
                  or t.id in (select public._busy_tables(_restaurant_id, _start, _end, _exclude))))
      order by c.max_seats, (select count(*) from public.table_combination_members x where x.combination_id = c.id)
      limit 1);
  return picked; -- null = nothing fits
end $$;

-- One guest, one profile: find by phone (never by name) or create.
create or replace function public._upsert_guest(_restaurant_id uuid, _phone text, _first text, _last text, _email text,
  _lang public.lang, _consent boolean, _source public.guest_source)
returns uuid language plpgsql set search_path = public as $$
declare p text := public._normalize_phone(_phone); gid uuid;
begin
  if p is not null then
    select id into gid from public.guests where restaurant_id = _restaurant_id and phone_e164 = p;
    if gid is not null then
      update public.guests set
        email = coalesce(email, nullif(trim(_email), '')),
        marketing_consent = marketing_consent or coalesce(_consent, false)
       where id = gid;
      return gid;
    end if;
  end if;
  if length(trim(coalesce(_first, ''))) < 1 then raise exception 'invalid_name'; end if;
  insert into public.guests (restaurant_id, phone_e164, first_name, last_name, email, language, marketing_consent, source)
  values (_restaurant_id, p, trim(_first), trim(coalesce(_last, '')), nullif(trim(coalesce(_email, '')), ''),
          coalesce(_lang, 'am'), coalesce(_consent, false), _source)
  returning id into gid;
  return gid;
end $$;

create or replace function public._insert_reservation(_restaurant_id uuid, _guest_id uuid, _party int, _start timestamptz,
  _end timestamptz, _tables uuid[], _status public.reservation_status, _source public.reservation_source,
  _channel public.notify_channel, _occasion text, _requests text, _by uuid, _by_name text)
returns public.reservations language plpgsql set search_path = public as $$
declare r public.reservations;
begin
  insert into public.reservations (restaurant_id, guest_id, party_size, starts_at, ends_at, status, source, notify_channel,
                                   occasion, requests, created_by, created_by_name)
  values (_restaurant_id, _guest_id, _party, _start, _end, _status, _source, _channel,
          nullif(trim(coalesce(_occasion, '')), ''), nullif(trim(coalesce(_requests, '')), ''), _by, coalesce(_by_name, ''))
  returning * into r;
  begin
    insert into public.reservation_tables (reservation_id, table_id, restaurant_id, during, active)
    select r.id, t, _restaurant_id, tstzrange(_start, _end, '[)'), _status in ('confirmed', 'seated') from unnest(_tables) t;
  exception when exclusion_violation then
    raise exception 'conflict';
  end;
  update public.guests set preferred_channel = _channel where id = _guest_id;
  return r;
end $$;

revoke all on function public._turn_minutes(uuid, int) from public, anon, authenticated;
revoke all on function public._busy_tables(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public._pick_tables(uuid, int, timestamptz, timestamptz, boolean, uuid) from public, anon, authenticated;
revoke all on function public._upsert_guest(uuid, text, text, text, text, public.lang, boolean, public.guest_source) from public, anon, authenticated;
revoke all on function public._insert_reservation(uuid, uuid, int, timestamptz, timestamptz, uuid[], public.reservation_status, public.reservation_source, public.notify_channel, text, text, uuid, text) from public, anon, authenticated;

-- ---------- guest booking page (anonymous) ----------

-- What the booking page needs for one day: opening rules, bookable tables and busy times.
-- No guest names, phones or notes ever leave this function.
create or replace function public.get_public_booking_context(_slug text, _day date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r public.restaurants; day_start timestamptz;
begin
  select * into r from public.restaurants where slug = _slug and not suspended;
  if not found then return null; end if;
  day_start := (_day::timestamp) at time zone r.timezone;
  return jsonb_build_object(
    'restaurant', jsonb_build_object(
      'id', r.id, 'slug', r.slug, 'name_am', r.name_am, 'name_en', r.name_en, 'name_ru', r.name_ru,
      'description_am', r.description_am, 'description_en', r.description_en, 'description_ru', r.description_ru,
      'address_am', r.address_am, 'address_en', r.address_en, 'address_ru', r.address_ru,
      'phone', r.phone, 'email', r.email, 'timezone', r.timezone, 'default_lang', r.default_lang,
      'logo_url', r.logo_url, 'photo_urls', r.photo_urls, 'menu', r.menu),
    'shifts', coalesce((select jsonb_agg(to_jsonb(s) order by s.sort, s.start_time) from public.shifts s where s.restaurant_id = r.id), '[]'),
    'special_days', coalesce((select jsonb_agg(to_jsonb(d)) from public.special_days d where d.restaurant_id = r.id and d.day >= current_date), '[]'),
    'booking', (select to_jsonb(b) from public.booking_settings b where b.restaurant_id = r.id),
    'turn_times', coalesce((select jsonb_agg(to_jsonb(t)) from public.turn_time_rules t where t.restaurant_id = r.id), '[]'),
    'channels', (select jsonb_build_object('whatsapp', n.whatsapp_enabled, 'sms', n.sms_enabled, 'email', n.email_enabled)
                   from public.notification_settings n where n.restaurant_id = r.id),
    'tables', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'zone_id', t.zone_id, 'label', t.label,
                   'min_seats', t.min_seats, 'max_seats', t.max_seats, 'online_bookable', t.online_bookable))
                   from public.dining_tables t where t.restaurant_id = r.id and t.active), '[]'),
    'combinations', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'min_seats', c.min_seats, 'max_seats', c.max_seats,
                   'table_ids', (select jsonb_agg(m.table_id) from public.table_combination_members m where m.combination_id = c.id)))
                   from public.table_combinations c where c.restaurant_id = r.id), '[]'),
    'busy', coalesce((select jsonb_agg(jsonb_build_object('starts_at', x.starts_at, 'ends_at', x.ends_at,
                   'party_size', x.party_size, 'table_ids', x.table_ids))
                   from (select res.starts_at, res.ends_at, res.party_size, array_agg(rt.table_id) table_ids
                           from public.reservations res join public.reservation_tables rt on rt.reservation_id = res.id
                          where res.restaurant_id = r.id and rt.active
                            and rt.during && tstzrange(day_start, day_start + interval '36 hours')
                          group by res.id) x), '[]')
  );
end $$;

create or replace function public.create_public_reservation(
  _slug text, _party int, _starts_at timestamptz, _first_name text, _last_name text, _phone text,
  _email text, _channel public.notify_channel, _occasion text, _requests text, _consent boolean, _lang public.lang)
returns text language plpgsql security definer set search_path = public as $$
declare
  r public.restaurants; b public.booking_settings; n public.notification_settings;
  local_ts timestamp; mins int; ok_slot boolean; turn int; tables uuid[]; gid uuid; res public.reservations;
  p text := public._normalize_phone(_phone);
begin
  select * into r from public.restaurants where slug = _slug and not suspended;
  if not found then raise exception 'not_found'; end if;
  select * into b from public.booking_settings where restaurant_id = r.id;
  select * into n from public.notification_settings where restaurant_id = r.id;
  if p is null then raise exception 'invalid_phone'; end if;
  if length(trim(coalesce(_first_name, ''))) < 2 or length(_first_name) > 80 then raise exception 'invalid_name'; end if;
  if _party < 1 or _party > b.max_party_online then raise exception 'too_large'; end if;
  if _starts_at < now() + make_interval(mins => b.min_notice_minutes) then raise exception 'past'; end if;
  if _starts_at > now() + make_interval(days => b.booking_window_days) then raise exception 'closed'; end if;
  if (_channel = 'whatsapp' and not n.whatsapp_enabled) or (_channel = 'sms' and (not n.sms_enabled or p not like '+374%'))
     or (_channel = 'email' and (not n.email_enabled or nullif(trim(coalesce(_email, '')), '') is null)) then
    raise exception 'invalid_channel';
  end if;

  local_ts := _starts_at at time zone r.timezone;
  if exists (select 1 from public.special_days where restaurant_id = r.id and day = local_ts::date and closed) then
    raise exception 'closed';
  end if;
  mins := extract(hour from local_ts)::int * 60 + extract(minute from local_ts)::int;
  select exists (
    select 1 from public.shifts s
     where s.restaurant_id = r.id and extract(dow from local_ts)::int = any (s.weekdays)
       and mins between (extract(hour from s.start_time) * 60 + extract(minute from s.start_time))::int
                    and (extract(hour from s.last_seating) * 60 + extract(minute from s.last_seating))::int
       and (mins - (extract(hour from s.start_time) * 60 + extract(minute from s.start_time))::int) % s.interval_minutes = 0
       and (s.max_covers_per_slot is null or s.max_covers_per_slot >= _party + coalesce((
             select sum(x.party_size) from public.reservations x
              where x.restaurant_id = r.id and x.starts_at = _starts_at and x.status in ('confirmed', 'seated')), 0))
  ) into ok_slot;
  if not ok_slot then raise exception 'closed'; end if;

  turn := public._turn_minutes(r.id, _party);
  tables := public._pick_tables(r.id, _party, _starts_at, _starts_at + make_interval(mins => turn), true);
  if tables is null then raise exception 'no_table'; end if;
  gid := public._upsert_guest(r.id, p, _first_name, _last_name, _email, _lang, _consent, 'online');
  res := public._insert_reservation(r.id, gid, _party, _starts_at, _starts_at + make_interval(mins => turn), tables,
                                    'confirmed', 'online', _channel, _occasion, _requests, null, 'guest');
  return res.manage_token;
end $$;

-- Manage link (/m/<token>) from the confirmation and reminder messages.
create or replace function public.get_reservation_by_token(_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'reservation', jsonb_build_object('id', x.id, 'party_size', x.party_size, 'starts_at', x.starts_at, 'status', x.status,
                                      'guest_confirmed', x.guest_confirmed, 'notify_channel', x.notify_channel),
    'restaurant', jsonb_build_object('name_am', r.name_am, 'name_en', r.name_en, 'name_ru', r.name_ru,
                                     'address_am', r.address_am, 'address_en', r.address_en, 'address_ru', r.address_ru,
                                     'phone', r.phone, 'slug', r.slug, 'logo_url', r.logo_url),
    'guest_first_name', g.first_name)
  from public.reservations x
  join public.restaurants r on r.id = x.restaurant_id
  join public.guests g on g.id = x.guest_id
  where x.manage_token = _token and length(_token) >= 20
$$;

create or replace function public.respond_by_token(_token text, _action text) returns void
language plpgsql security definer set search_path = public as $$
declare x public.reservations;
begin
  select * into x from public.reservations where manage_token = _token and length(_token) >= 20 for update;
  if not found or x.status <> 'confirmed' or x.starts_at < now() then raise exception 'not_found'; end if;
  if _action = 'confirm' then
    update public.reservations set guest_confirmed = true where id = x.id;
  elsif _action = 'cancel' then
    update public.reservations set status = 'cancelled' where id = x.id;
  else
    raise exception 'invalid_action';
  end if;
  update public.notification_outbox set reply = case when _action = 'confirm' then 'confirmed' else 'cancelled' end
   where id = (select id from public.notification_outbox where reservation_id = x.id and kind = 'reminder' and status <> 'scheduled'
               order by send_at desc limit 1);
end $$;

grant execute on function public.get_public_booking_context(text, date) to anon, authenticated;
grant execute on function public.create_public_reservation(text, int, timestamptz, text, text, text, text, public.notify_channel, text, text, boolean, public.lang) to anon, authenticated;
grant execute on function public.get_reservation_by_token(text) to anon, authenticated;
grant execute on function public.respond_by_token(text, text) to anon, authenticated;

-- ---------- restaurant team ----------

create or replace function public._actor_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(full_name, ''), 'team') from public.profiles where id = auth.uid()
$$;

-- Phone calls and walk-ins. _guest_id picks an existing guest; otherwise found/created by phone.
create or replace function public.host_create_reservation(
  _restaurant_id uuid, _guest_id uuid, _phone text, _first_name text, _last_name text, _email text,
  _party int, _starts_at timestamptz, _duration int, _table_ids uuid[], _source public.reservation_source,
  _channel public.notify_channel, _occasion text, _requests text, _status public.reservation_status default 'confirmed',
  _lang public.lang default 'am')
returns public.reservations language plpgsql security definer set search_path = public as $$
declare turn int; tables uuid[] := _table_ids; gid uuid := _guest_id; res public.reservations;
begin
  if not public.is_member(_restaurant_id) then raise exception 'forbidden'; end if;
  if _status not in ('confirmed', 'seated') then raise exception 'invalid_status'; end if;
  turn := coalesce(_duration, public._turn_minutes(_restaurant_id, _party));
  if tables is null or cardinality(tables) = 0 then
    tables := public._pick_tables(_restaurant_id, _party, _starts_at, _starts_at + make_interval(mins => turn), false);
    if tables is null then raise exception 'no_table'; end if;
  elsif exists (select 1 from unnest(tables) t where t not in (select id from public.dining_tables where restaurant_id = _restaurant_id)) then
    raise exception 'not_found';
  end if;
  if gid is not null and not exists (select 1 from public.guests where id = gid and restaurant_id = _restaurant_id) then
    raise exception 'not_found';
  end if;
  if gid is null then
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

-- Drag-and-drop on the timeline: new time and/or tables, same length unless _duration is given.
create or replace function public.move_reservation(_id uuid, _starts_at timestamptz, _duration int, _table_ids uuid[], _party int default null)
returns public.reservations language plpgsql security definer set search_path = public as $$
declare x public.reservations; len interval; tables uuid[];
begin
  select * into x from public.reservations where id = _id for update;
  if not found or not public.is_member(x.restaurant_id) then raise exception 'not_found'; end if;
  len := coalesce(make_interval(mins => _duration), x.ends_at - x.starts_at);
  tables := coalesce(_table_ids, (select array_agg(table_id) from public.reservation_tables where reservation_id = _id));
  delete from public.reservation_tables where reservation_id = _id;
  update public.reservations
     set starts_at = coalesce(_starts_at, x.starts_at), ends_at = coalesce(_starts_at, x.starts_at) + len,
         party_size = coalesce(_party, x.party_size)
   where id = _id returning * into x;
  begin
    insert into public.reservation_tables (reservation_id, table_id, restaurant_id, during, active)
    select x.id, t, x.restaurant_id, tstzrange(x.starts_at, x.ends_at, '[)'), x.status in ('confirmed', 'seated') from unnest(tables) t;
  exception when exclusion_violation then
    raise exception 'conflict';
  end;
  return x;
end $$;

create or replace function public.set_reservation_status(_id uuid, _status public.reservation_status)
returns public.reservations language plpgsql security definer set search_path = public as $$
declare x public.reservations;
begin
  select * into x from public.reservations where id = _id for update;
  if not found or not public.is_member(x.restaurant_id) then raise exception 'not_found'; end if;
  update public.reservations set status = _status,
         ends_at = case when _status = 'completed' and ends_at > now() and starts_at < now() then now() else ends_at end
   where id = _id returning * into x;
  insert into public.table_live_status (table_id, restaurant_id, status, since)
  select rt.table_id, x.restaurant_id,
         case _status when 'seated' then 'seated'::public.table_status when 'completed' then 'clearing'::public.table_status else 'available'::public.table_status end,
         now()
    from public.reservation_tables rt where rt.reservation_id = _id
  on conflict (table_id) do update set status = excluded.status, since = now();
  return x;
end $$;

-- Tapping a table on the floor view. Clearing/available completes the party sitting there.
create or replace function public.set_table_status(_table_id uuid, _status public.table_status) returns void
language plpgsql security definer set search_path = public as $$
declare t public.dining_tables; seated_id uuid;
begin
  select * into t from public.dining_tables where id = _table_id;
  if not found or not public.is_member(t.restaurant_id) then raise exception 'not_found'; end if;
  select r.id into seated_id from public.reservations r join public.reservation_tables rt on rt.reservation_id = r.id
   where rt.table_id = _table_id and r.status = 'seated' limit 1;
  if _status in ('clearing', 'available') and seated_id is not null then
    update public.reservations set status = 'completed', ends_at = greatest(starts_at + interval '1 minute', now()) where id = seated_id;
  elsif _status in ('seated', 'mains', 'bill') and seated_id is null then
    update public.reservations set status = 'seated'
     where id = (select r.id from public.reservations r join public.reservation_tables rt on rt.reservation_id = r.id
                  where rt.table_id = _table_id and r.status = 'confirmed' and abs(extract(epoch from r.starts_at - now())) < 45 * 60
                  order by r.starts_at limit 1);
  end if;
  insert into public.table_live_status (table_id, restaurant_id, status, since)
  values (_table_id, t.restaurant_id, _status, now())
  on conflict (table_id) do update set status = excluded.status, since = now();
  insert into public.table_status_events (restaurant_id, table_id, status, reservation_id, changed_by)
  values (t.restaurant_id, _table_id, _status, seated_id, auth.uid());
end $$;

-- Search by name and/or phone (every word must match; digits match the phone).
create or replace function public.search_guests(_restaurant_id uuid, _q text, _limit int default 20)
returns setof public.guests language plpgsql stable security definer set search_path = public as $$
declare words text[] := regexp_split_to_array(lower(trim(coalesce(_q, ''))), '\s+');
begin
  if not public.is_member(_restaurant_id) then raise exception 'forbidden'; end if;
  return query
  select g.* from public.guests g
   where g.restaurant_id = _restaurant_id
     and (select bool_and(
            case when regexp_replace(u.word, '[^0-9]', '', 'g') <> '' and u.word ~ '^[0-9+()\- ]+$'
                 then regexp_replace(coalesce(g.phone_e164, ''), '[^0-9]', '', 'g') like '%' || ltrim(regexp_replace(u.word, '[^0-9]', '', 'g'), '0') || '%'
                 else lower(g.first_name || ' ' || g.last_name || ' ' || coalesce(g.email, '')) like '%' || u.word || '%' end)
          from unnest(words) as u(word) where u.word <> '') is not false
   order by g.updated_at desc
   limit _limit;
end $$;

-- Spreadsheet import: rows are matched by phone; existing guests only get missing fields filled.
-- _rows: [{ "phone", "first_name", "last_name", "email", "birthday" (MM-DD), "notes", "tags": [names] }]
create or replace function public.import_guests(_restaurant_id uuid, _file_name text, _rows jsonb)
returns public.guest_imports language plpgsql security definer set search_path = public as $$
declare item jsonb; p text; gid uuid; created int := 0; merged int := 0; skipped int := 0; rec public.guest_imports;
begin
  if not public.is_manager(_restaurant_id) then raise exception 'forbidden'; end if;
  for item in select * from jsonb_array_elements(_rows) loop
    begin
      p := public._normalize_phone(item ->> 'phone');
    exception when others then p := null;
    end;
    if p is null then skipped := skipped + 1; continue; end if;
    select id into gid from public.guests where restaurant_id = _restaurant_id and phone_e164 = p;
    if gid is null then
      insert into public.guests (restaurant_id, phone_e164, first_name, last_name, email, birthday, source)
      values (_restaurant_id, p, coalesce(item ->> 'first_name', ''), coalesce(item ->> 'last_name', ''),
              nullif(item ->> 'email', ''), nullif(item ->> 'birthday', ''), 'import')
      returning id into gid;
      created := created + 1;
    else
      update public.guests set email = coalesce(email, nullif(item ->> 'email', '')),
                               birthday = coalesce(birthday, nullif(item ->> 'birthday', '')),
                               last_name = case when last_name = '' then coalesce(item ->> 'last_name', '') else last_name end
       where id = gid;
      merged := merged + 1;
    end if;
    if nullif(item ->> 'notes', '') is not null then
      insert into public.guest_notes (restaurant_id, guest_id, body, author_name) values (_restaurant_id, gid, item ->> 'notes', _file_name);
    end if;
    insert into public.guest_tag_links (guest_id, tag_id)
    select gid, t.id from public.guest_tags t
     where t.restaurant_id = _restaurant_id
       and exists (select 1 from jsonb_array_elements_text(coalesce(item -> 'tags', '[]')) n
                    where lower(n) in (lower(t.name_en), lower(t.name_am), lower(t.name_ru)))
    on conflict do nothing;
  end loop;
  insert into public.guest_imports (restaurant_id, file_name, created_count, merged_count, skipped_count, created_by)
  values (_restaurant_id, _file_name, created, merged, skipped, auth.uid()) returning * into rec;
  return rec;
end $$;

-- Floor plan editor saves the whole layout at once.
-- _zones/_tables/_combinations are arrays of rows (ids generated by the app as UUIDs).
create or replace function public.save_floor(_restaurant_id uuid, _zones jsonb, _tables jsonb, _combinations jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager(_restaurant_id) then raise exception 'forbidden'; end if;

  insert into public.zones (id, restaurant_id, name_am, name_en, name_ru, sort, background_url)
  select (z ->> 'id')::uuid, _restaurant_id, z ->> 'name_am', z ->> 'name_en', z ->> 'name_ru', (z ->> 'sort')::smallint, z ->> 'background_url'
    from jsonb_array_elements(_zones) z
  on conflict (id) do update set name_am = excluded.name_am, name_en = excluded.name_en, name_ru = excluded.name_ru,
                                 sort = excluded.sort, background_url = excluded.background_url
  where zones.restaurant_id = _restaurant_id;

  -- Tables that disappeared become inactive (history keeps working).
  update public.dining_tables set active = false
   where restaurant_id = _restaurant_id and id not in (select (t ->> 'id')::uuid from jsonb_array_elements(_tables) t);

  insert into public.dining_tables (id, restaurant_id, zone_id, label, shape, min_seats, max_seats, x, y, w, h, rotation, attributes, online_bookable, active)
  select (t ->> 'id')::uuid, _restaurant_id, (t ->> 'zone_id')::uuid, t ->> 'label', (t ->> 'shape')::public.table_shape,
         (t ->> 'min_seats')::smallint, (t ->> 'max_seats')::smallint, (t ->> 'x')::numeric, (t ->> 'y')::numeric,
         (t ->> 'w')::numeric, (t ->> 'h')::numeric, coalesce((t ->> 'rotation')::smallint, 0),
         coalesce((select array_agg(a) from jsonb_array_elements_text(t -> 'attributes') a), '{}'),
         coalesce((t ->> 'online_bookable')::boolean, true), true
    from jsonb_array_elements(_tables) t
  on conflict (id) do update set zone_id = excluded.zone_id, label = excluded.label, shape = excluded.shape,
         min_seats = excluded.min_seats, max_seats = excluded.max_seats, x = excluded.x, y = excluded.y, w = excluded.w,
         h = excluded.h, rotation = excluded.rotation, attributes = excluded.attributes,
         online_bookable = excluded.online_bookable, active = true
  where dining_tables.restaurant_id = _restaurant_id;

  delete from public.zones where restaurant_id = _restaurant_id
     and id not in (select (z ->> 'id')::uuid from jsonb_array_elements(_zones) z)
     and not exists (select 1 from public.dining_tables t where t.zone_id = zones.id and t.active);

  delete from public.table_combinations where restaurant_id = _restaurant_id;
  insert into public.table_combinations (id, restaurant_id, name, min_seats, max_seats)
  select (c ->> 'id')::uuid, _restaurant_id, c ->> 'name', (c ->> 'min_seats')::smallint, (c ->> 'max_seats')::smallint
    from jsonb_array_elements(_combinations) c;
  insert into public.table_combination_members (combination_id, table_id)
  select (c ->> 'id')::uuid, tid::uuid from jsonb_array_elements(_combinations) c, jsonb_array_elements_text(c -> 'table_ids') tid;
end $$;

grant execute on function public.host_create_reservation(uuid, uuid, text, text, text, text, int, timestamptz, int, uuid[], public.reservation_source, public.notify_channel, text, text, public.reservation_status, public.lang) to authenticated;
grant execute on function public.move_reservation(uuid, timestamptz, int, uuid[], int) to authenticated;
grant execute on function public.set_reservation_status(uuid, public.reservation_status) to authenticated;
grant execute on function public.set_table_status(uuid, public.table_status) to authenticated;
grant execute on function public.search_guests(uuid, text, int) to authenticated;
grant execute on function public.import_guests(uuid, text, jsonb) to authenticated;
grant execute on function public.save_floor(uuid, jsonb, jsonb, jsonb) to authenticated;
revoke execute on function public.host_create_reservation(uuid, uuid, text, text, text, text, int, timestamptz, int, uuid[], public.reservation_source, public.notify_channel, text, text, public.reservation_status, public.lang) from anon, public;
revoke execute on function public.move_reservation(uuid, timestamptz, int, uuid[], int) from anon, public;
revoke execute on function public.set_reservation_status(uuid, public.reservation_status) from anon, public;
revoke execute on function public.set_table_status(uuid, public.table_status) from anon, public;
revoke execute on function public.search_guests(uuid, text, int) from anon, public;
revoke execute on function public.import_guests(uuid, text, jsonb) from anon, public;
revoke execute on function public.save_floor(uuid, jsonb, jsonb, jsonb) from anon, public;

-- Notes, occasion, channel and "guest confirmed by phone" from the reservation drawer.
create or replace function public.update_reservation_details(_id uuid, _requests text, _occasion text,
  _channel public.notify_channel, _guest_confirmed boolean)
returns void language plpgsql security definer set search_path = public as $$
declare x public.reservations;
begin
  select * into x from public.reservations where id = _id;
  if not found or not public.is_member(x.restaurant_id) then raise exception 'not_found'; end if;
  update public.reservations set
    requests = coalesce(_requests, requests),
    occasion = coalesce(_occasion, occasion),
    notify_channel = coalesce(_channel, notify_channel),
    guest_confirmed = coalesce(_guest_confirmed, guest_confirmed)
  where id = _id;
end $$;
grant execute on function public.update_reservation_details(uuid, text, text, public.notify_channel, boolean) to authenticated;
revoke execute on function public.update_reservation_details(uuid, text, text, public.notify_channel, boolean) from anon, public;
