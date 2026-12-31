-- Seating levels and room elements.
--   Level 1 "covers": no tables at all — total seats plus how many new guests may arrive per pacing window.
--   Level 2 "tables": a plain table list (exact assignment, turn times, combinations), no drawing.
--   Level 3 "floor": the same tables on a drawn 2D map with walls, windows, bar, terrace borders…
-- Existing restaurants keep working as before (level 3).

alter table public.booking_settings
  add column seating_mode text not null default 'floor' check (seating_mode in ('covers', 'tables', 'floor')),
  add column total_seats smallint not null default 60 check (total_seats between 1 and 5000),
  add column max_new_covers smallint default 16 check (max_new_covers is null or max_new_covers > 0),
  add column pacing_minutes smallint not null default 30 check (pacing_minutes in (15, 30, 60));

create table public.floor_elements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  zone_id uuid not null references public.zones (id) on delete cascade,
  kind text not null check (kind in ('wall', 'window', 'door', 'bar', 'terrace', 'pillar', 'plant', 'stage', 'service')),
  label text not null default '' check (length(label) <= 60),
  x numeric not null default 0,
  y numeric not null default 0,
  w numeric not null check (w > 0),
  h numeric not null check (h > 0),
  rotation smallint not null default 0 check (rotation between -360 and 360)
);
create index floor_elements_zone_idx on public.floor_elements (zone_id);
create index floor_elements_restaurant_idx on public.floor_elements (restaurant_id);

alter table public.floor_elements enable row level security;
create policy "floor_elements: team reads" on public.floor_elements for select to authenticated using (public.is_member(restaurant_id));
create policy "floor_elements: managers write" on public.floor_elements for all to authenticated
  using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id));
revoke all on public.floor_elements from anon;
grant select, insert, update, delete on public.floor_elements to authenticated;

-- Cover-based check, same rules as src/lib/domain/seating.ts:
--   * the most guests seated at one moment during the visit + this party <= total seats
--   * guests arriving in the same pacing window (counted from local midnight) + this party <= max new covers
-- Locks the restaurant's settings row so two bookings racing for the last seats can't both win.
create or replace function public._covers_fit(_restaurant_id uuid, _party int, _start timestamptz, _end timestamptz,
                                              _check_pacing boolean, _exclude uuid default null)
returns boolean language plpgsql set search_path = public as $$
declare b public.booking_settings; tz text; peak int; arriving int; win_start timestamptz; local_start timestamp; m int;
begin
  select * into b from public.booking_settings where restaurant_id = _restaurant_id for update;
  select timezone into tz from public.restaurants where id = _restaurant_id;
  select coalesce(max(occ), 0) into peak from (
    select (select coalesce(sum(o.party_size), 0) from public.reservations o
             where o.restaurant_id = _restaurant_id and o.status in ('confirmed', 'seated')
               and (_exclude is null or o.id <> _exclude)
               and o.starts_at <= p.at and o.ends_at > p.at) occ
      from (select _start as at
            union
            select x.starts_at from public.reservations x
             where x.restaurant_id = _restaurant_id and x.status in ('confirmed', 'seated')
               and (_exclude is null or x.id <> _exclude)
               and x.starts_at > _start and x.starts_at < _end) p) q;
  if peak + _party > b.total_seats then return false; end if;
  if not _check_pacing or b.max_new_covers is null then return true; end if;
  local_start := _start at time zone tz;
  m := extract(hour from local_start)::int * 60 + extract(minute from local_start)::int;
  win_start := (date_trunc('day', local_start) + make_interval(mins => m - m % b.pacing_minutes)) at time zone tz;
  select coalesce(sum(x.party_size), 0) into arriving from public.reservations x
   where x.restaurant_id = _restaurant_id and x.status in ('confirmed', 'seated')
     and (_exclude is null or x.id <> _exclude)
     and x.starts_at >= win_start and x.starts_at < win_start + make_interval(mins => b.pacing_minutes);
  return arriving + _party <= b.max_new_covers;
end $$;
revoke all on function public._covers_fit(uuid, int, timestamptz, timestamptz, boolean, uuid) from public, anon, authenticated;

-- Reopening a cancelled booking must also respect the total seats. The booking functions already
-- check pacing for online creates; this trigger protects all later time/size/status changes.
create or replace function public._guard_cover_capacity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('confirmed', 'seated')
     and (select seating_mode from public.booking_settings where restaurant_id = new.restaurant_id) = 'covers'
     and not public._covers_fit(new.restaurant_id, new.party_size, new.starts_at, new.ends_at, false, new.id) then
    raise exception 'full';
  end if;
  return new;
end $$;
revoke all on function public._guard_cover_capacity() from public, anon, authenticated;
create trigger reservations_cover_capacity before insert or update of starts_at, ends_at, party_size, status on public.reservations
  for each row execute function public._guard_cover_capacity();


-- Booking page context: busy times now include bookings without tables (cover-based seating);
-- 'booking' carries the seating level, total seats and pacing. Still no guest names, phones or notes.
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
                   from (select res.starts_at, res.ends_at, res.party_size,
                                coalesce(array_agg(rt.table_id) filter (where rt.table_id is not null), '{}') table_ids
                           from public.reservations res
                           left join public.reservation_tables rt on rt.reservation_id = res.id and rt.active
                          where res.restaurant_id = r.id and res.status in ('confirmed', 'seated')
                            and tstzrange(res.starts_at, res.ends_at, '[)') && tstzrange(day_start, day_start + interval '36 hours')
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
  if b.seating_mode = 'covers' then
    if not public._covers_fit(r.id, _party, _starts_at, _starts_at + make_interval(mins => turn), true) then raise exception 'full'; end if;
    tables := '{}';
  else
    tables := public._pick_tables(r.id, _party, _starts_at, _starts_at + make_interval(mins => turn), true);
    if tables is null then raise exception 'no_table'; end if;
  end if;
  gid := public._upsert_guest(r.id, p, _first_name, _last_name, _email, _lang, _consent, 'online');
  res := public._insert_reservation(r.id, gid, _party, _starts_at, _starts_at + make_interval(mins => turn), tables,
                                    'confirmed', 'online', _channel, _occasion, _requests, null, 'guest');
  return res.manage_token;
end $$;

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

create or replace function public.move_reservation(_id uuid, _starts_at timestamptz, _duration int, _table_ids uuid[], _party int default null)
returns public.reservations language plpgsql security definer set search_path = public as $$
declare x public.reservations; len interval; tables uuid[];
begin
  select * into x from public.reservations where id = _id for update;
  if not found or not public.is_member(x.restaurant_id) then raise exception 'not_found'; end if;
  len := coalesce(make_interval(mins => _duration), x.ends_at - x.starts_at);
  tables := coalesce(_table_ids, (select array_agg(table_id) from public.reservation_tables where reservation_id = _id));
  if (select seating_mode from public.booking_settings where restaurant_id = x.restaurant_id) = 'covers'
     and x.status in ('confirmed', 'seated')
     and not public._covers_fit(x.restaurant_id, coalesce(_party, x.party_size), coalesce(_starts_at, x.starts_at),
                                coalesce(_starts_at, x.starts_at) + len, false, _id) then
    raise exception 'full';
  end if;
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

drop function if exists public.save_floor(uuid, jsonb, jsonb, jsonb);
create or replace function public.save_floor(_restaurant_id uuid, _zones jsonb, _tables jsonb, _combinations jsonb, _elements jsonb) returns void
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

  -- Room elements (walls, windows, bar…) are drawing only, so they are simply replaced.
  delete from public.floor_elements where restaurant_id = _restaurant_id;
  insert into public.floor_elements (id, restaurant_id, zone_id, kind, label, x, y, w, h, rotation)
  select (e ->> 'id')::uuid, _restaurant_id, (e ->> 'zone_id')::uuid, e ->> 'kind', coalesce(e ->> 'label', ''),
         (e ->> 'x')::numeric, (e ->> 'y')::numeric, (e ->> 'w')::numeric, (e ->> 'h')::numeric, coalesce((e ->> 'rotation')::smallint, 0)
    from jsonb_array_elements(coalesce(_elements, '[]'::jsonb)) e
   where exists (select 1 from public.zones z where z.id = (e ->> 'zone_id')::uuid and z.restaurant_id = _restaurant_id);

  delete from public.table_combinations where restaurant_id = _restaurant_id;
  insert into public.table_combinations (id, restaurant_id, name, min_seats, max_seats)
  select (c ->> 'id')::uuid, _restaurant_id, c ->> 'name', (c ->> 'min_seats')::smallint, (c ->> 'max_seats')::smallint
    from jsonb_array_elements(_combinations) c;
  insert into public.table_combination_members (combination_id, table_id)
  select (c ->> 'id')::uuid, tid::uuid from jsonb_array_elements(_combinations) c, jsonb_array_elements_text(c -> 'table_ids') tid;
end $$;
grant execute on function public.save_floor(uuid, jsonb, jsonb, jsonb, jsonb) to authenticated;
revoke execute on function public.save_floor(uuid, jsonb, jsonb, jsonb, jsonb) from anon, public;
