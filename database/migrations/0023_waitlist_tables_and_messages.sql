-- Waitlist: guests saved by phone number, a preferred zone or assigned table, and an optional
-- WhatsApp / SMS "table ready" message — sent by the host, or automatically when a fitting table frees up.

alter table public.waitlist_entries
  add column guest_id uuid references public.guests (id) on delete set null,
  add column zone_id uuid references public.zones (id) on delete set null,
  add column table_id uuid references public.dining_tables (id) on delete set null,
  add column notes text check (notes is null or length(notes) <= 500),
  add column auto_notify boolean not null default false,
  add column notify_channel public.notify_channel not null default 'whatsapp' check (notify_channel in ('whatsapp', 'sms')),
  add column notified_at timestamptz,
  add column reservation_id uuid references public.reservations (id) on delete set null;
create index waitlist_waiting_idx on public.waitlist_entries (restaurant_id, added_at) where status = 'waiting';

-- Default "table ready" text for restaurants created before this migration.
insert into public.message_templates (restaurant_id, kind, lang, body)
select r.id, 'waitlist_ready', v.lang::public.lang, v.body
  from public.restaurants r
 cross join (values
   ('en', 'Hi {name}! Your table for {party} at {restaurant} is ready. Please come to the host stand within 10 minutes.'),
   ('am', 'Բարև, {name}։ Ձեր սեղանը {party} հոգու համար {restaurant}-ում պատրաստ է։ Խնդրում ենք մոտենալ ընդունարան 10 րոպեի ընթացքում։'),
   ('ru', 'Здравствуйте, {name}! Ваш стол на {party} в {restaurant} готов. Пожалуйста, подойдите к хостес в течение 10 минут.')
 ) as v(lang, body)
on conflict do nothing;

-- New restaurants get the same text.
create or replace function public._seed_waitlist_template() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.message_templates (restaurant_id, kind, lang, body)
  select new.id, 'waitlist_ready', v.lang::public.lang, v.body from (values
    ('en', 'Hi {name}! Your table for {party} at {restaurant} is ready. Please come to the host stand within 10 minutes.'),
    ('am', 'Բարև, {name}։ Ձեր սեղանը {party} հոգու համար {restaurant}-ում պատրաստ է։ Խնդրում ենք մոտենալ ընդունարան 10 րոպեի ընթացքում։'),
    ('ru', 'Здравствуйте, {name}! Ваш стол на {party} в {restaurant} готов. Пожалуйста, подойдите к хостес в течение 10 минут.')
  ) as v(lang, body)
  on conflict do nothing;
  return new;
end $$;
create trigger restaurants_seed_waitlist_template after insert on public.restaurants
  for each row execute function public._seed_waitlist_template();

-- Checks shared by add and update. Returns the guest profile (by phone number) or null.
create or replace function public._waitlist_guest(_restaurant_id uuid, _guest_id uuid, _name text, _phone text, _party int,
  _zone_id uuid, _table_id uuid, _auto_notify boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare p text := public._normalize_phone(_phone); first_name text; last_name text;
begin
  if not public.is_member(_restaurant_id) then raise exception 'forbidden'; end if;
  if length(trim(coalesce(_name, ''))) < 1 then raise exception 'invalid_name'; end if;
  if _party is null or _party < 1 or _party > 50 then raise exception 'too_large'; end if;
  if nullif(trim(coalesce(_phone, '')), '') is not null and p is null then raise exception 'invalid_phone'; end if;
  if coalesce(_auto_notify, false) and p is null and _guest_id is null then raise exception 'phone_required'; end if;
  if _zone_id is not null and not exists (select 1 from public.zones where id = _zone_id and restaurant_id = _restaurant_id) then raise exception 'not_found'; end if;
  if _table_id is not null and not exists (select 1 from public.dining_tables where id = _table_id and restaurant_id = _restaurant_id) then raise exception 'not_found'; end if;
  if _guest_id is not null then
    if not exists (select 1 from public.guests where id = _guest_id and restaurant_id = _restaurant_id) then raise exception 'not_found'; end if;
    return _guest_id;
  end if;
  if p is null then return null; end if;
  first_name := split_part(trim(_name), ' ', 1);
  last_name := trim(substr(trim(_name), length(first_name) + 1));
  return public._upsert_guest(_restaurant_id, p, first_name, last_name, null, null, false, 'walk_in');
end $$;
revoke all on function public._waitlist_guest(uuid, uuid, text, text, int, uuid, uuid, boolean) from public, anon, authenticated;

create or replace function public.add_waitlist_entry(_restaurant_id uuid, _guest_id uuid, _name text, _phone text, _party int,
  _quoted int, _zone_id uuid, _table_id uuid, _notes text, _auto_notify boolean, _channel public.notify_channel)
returns public.waitlist_entries language plpgsql security definer set search_path = public as $$
declare gid uuid; e public.waitlist_entries;
begin
  gid := public._waitlist_guest(_restaurant_id, _guest_id, _name, _phone, _party, _zone_id, _table_id, _auto_notify);
  insert into public.waitlist_entries (restaurant_id, guest_id, name, phone, party_size, quoted_minutes, zone_id, table_id,
                                       notes, auto_notify, notify_channel)
  values (_restaurant_id, gid, trim(_name), coalesce((select phone_e164 from public.guests where id = gid), public._normalize_phone(_phone)),
          _party, greatest(coalesce(_quoted, 20), 0), _zone_id, _table_id, nullif(trim(coalesce(_notes, '')), ''),
          coalesce(_auto_notify, false), coalesce(_channel, 'whatsapp'))
  returning * into e;
  return e;
end $$;

create or replace function public.update_waitlist_entry(_id uuid, _guest_id uuid, _name text, _phone text, _party int,
  _quoted int, _zone_id uuid, _table_id uuid, _notes text, _auto_notify boolean, _channel public.notify_channel)
returns void language plpgsql security definer set search_path = public as $$
declare e public.waitlist_entries; gid uuid;
begin
  select * into e from public.waitlist_entries where id = _id and status = 'waiting' for update;
  if not found or not public.is_member(e.restaurant_id) then raise exception 'not_found'; end if;
  gid := public._waitlist_guest(e.restaurant_id, _guest_id, _name, _phone, _party, _zone_id, _table_id, _auto_notify);
  update public.waitlist_entries set
    guest_id = gid, name = trim(_name),
    phone = coalesce((select phone_e164 from public.guests where id = gid), public._normalize_phone(_phone)),
    party_size = _party, quoted_minutes = greatest(coalesce(_quoted, 20), 0), zone_id = _zone_id, table_id = _table_id,
    notes = nullif(trim(coalesce(_notes, '')), ''), auto_notify = coalesce(_auto_notify, false), notify_channel = coalesce(_channel, 'whatsapp')
  where id = _id;
end $$;

-- Queues the "table ready" message; the messaging worker delivers it like any other outbox row.
create or replace function public._send_waitlist_message(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e public.waitlist_entries; g public.guests; rest public.restaurants; body text;
begin
  select * into e from public.waitlist_entries where id = _id;
  select * into g from public.guests where id = e.guest_id;
  if g.id is null or g.phone_e164 is null then raise exception 'phone_required'; end if;
  select * into rest from public.restaurants where id = e.restaurant_id;
  select t.body into body from public.message_templates t
   where t.restaurant_id = e.restaurant_id and t.kind = 'waitlist_ready' and t.lang in (g.language, 'en')
     and (t.channel = e.notify_channel or t.channel is null)
   order by (t.lang = g.language) desc, t.channel nulls last limit 1;
  body := public._render_template(coalesce(body, 'Hi {name}! Your table at {restaurant} is ready.'), jsonb_build_object(
    'name', g.first_name,
    'restaurant', case g.language when 'am' then rest.name_am when 'ru' then rest.name_ru else rest.name_en end,
    'party', e.party_size,
    'time', to_char(now() at time zone rest.timezone, 'HH24:MI'),
    'link', ''));
  insert into public.notification_outbox (restaurant_id, reservation_id, guest_id, channel, kind, send_at, body)
  values (e.restaurant_id, null, g.id, e.notify_channel, 'waitlist_ready', now(), body);
  update public.waitlist_entries set notified_at = now() where id = _id;
end $$;
revoke all on function public._send_waitlist_message(uuid) from public, anon, authenticated;

create or replace function public.notify_waitlist_entry(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e public.waitlist_entries;
begin
  select * into e from public.waitlist_entries where id = _id and status = 'waiting' for update;
  if not found or not public.is_member(e.restaurant_id) then raise exception 'not_found'; end if;
  perform public._send_waitlist_message(_id);
end $$;

-- Seats the waiting guest now as a walk-in; empty tables = pick automatically. Returns the reservation id.
create or replace function public.seat_waitlist_entry(_id uuid, _table_ids uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare e public.waitlist_entries; res public.reservations; first_name text; last_name text;
begin
  select * into e from public.waitlist_entries where id = _id and status = 'waiting' for update;
  if not found or not public.is_member(e.restaurant_id) then raise exception 'not_found'; end if;
  first_name := split_part(e.name, ' ', 1);
  last_name := trim(substr(e.name, length(first_name) + 1));
  res := public.host_create_reservation(e.restaurant_id, e.guest_id, e.phone, first_name, last_name, null, e.party_size, now(),
                                        null, _table_ids, 'walk_in', e.notify_channel, null, e.notes, 'seated',
                                        coalesce((select language from public.guests where id = e.guest_id), 'am'));
  update public.waitlist_entries set status = 'seated', reservation_id = res.id, guest_id = res.guest_id where id = _id;
  return res.id;
end $$;

-- A table became available: message the longest-waiting guest who fits it and asked to be told,
-- unless a booking needs the table within that party's turn time.
create or replace function public._waitlist_on_table_free() returns trigger
language plpgsql security definer set search_path = public as $$
declare t public.dining_tables; e public.waitlist_entries;
begin
  if new.status <> 'available' or (tg_op = 'UPDATE' and old.status = 'available') then return new; end if;
  select * into t from public.dining_tables where id = new.table_id;
  if not found then return new; end if;
  select w.* into e from public.waitlist_entries w
   where w.restaurant_id = t.restaurant_id and w.status = 'waiting' and w.auto_notify and w.notified_at is null
     and w.guest_id is not null and w.phone is not null
     and (w.table_id = t.id or (w.table_id is null and w.party_size <= t.max_seats and (w.zone_id is null or w.zone_id = t.zone_id)))
     and not exists (
       select 1 from public.reservation_tables rt join public.reservations r on r.id = rt.reservation_id
        where rt.table_id = t.id and rt.active and r.status in ('confirmed', 'seated')
          and r.ends_at > now() and r.starts_at < now() + make_interval(mins => public._turn_minutes(t.restaurant_id, w.party_size)))
   order by w.added_at
   limit 1
   for update of w skip locked;
  if e.id is not null then perform public._send_waitlist_message(e.id); end if;
  return new;
end $$;
create trigger table_live_status_waitlist after insert or update of status on public.table_live_status
  for each row execute function public._waitlist_on_table_free();

grant execute on function public.add_waitlist_entry(uuid, uuid, text, text, int, int, uuid, uuid, text, boolean, public.notify_channel) to authenticated;
grant execute on function public.update_waitlist_entry(uuid, uuid, text, text, int, int, uuid, uuid, text, boolean, public.notify_channel) to authenticated;
grant execute on function public.notify_waitlist_entry(uuid) to authenticated;
grant execute on function public.seat_waitlist_entry(uuid, uuid[]) to authenticated;
revoke execute on function public.add_waitlist_entry(uuid, uuid, text, text, int, int, uuid, uuid, text, boolean, public.notify_channel) from public, anon;
revoke execute on function public.update_waitlist_entry(uuid, uuid, text, text, int, int, uuid, uuid, text, boolean, public.notify_channel) from public, anon;
revoke execute on function public.notify_waitlist_entry(uuid) from public, anon;
revoke execute on function public.seat_waitlist_entry(uuid, uuid[]) from public, anon;
