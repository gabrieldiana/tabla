-- Explicit Data API privileges: RLS remains the authorization boundary.
grant select on public.restaurants,public.restaurant_members,public.profiles,public.user_roles,
 public.reservations,public.reservation_tables,public.notification_outbox,public.message_replies,
 public.payments,public.pos_orders,public.reviews,public.guest_imports,public.activity_log to authenticated;
grant update on public.restaurants,public.profiles to authenticated;
grant select,insert,update,delete on public.guests,public.guest_notes,public.guest_tag_links,public.waitlist_entries,public.table_live_status,public.table_status_events,
 public.zones,public.dining_tables,public.table_combinations,public.table_combination_members,public.booking_settings,public.turn_time_rules,public.shifts,public.special_days,public.notification_settings,public.message_templates,public.guest_tags,public.automations to authenticated;
grant all on all tables in schema public to service_role;
create or replace function public._busy_tables(_restaurant_id uuid,_start timestamptz,_end timestamptz,_exclude uuid) returns setof uuid language sql stable set search_path=public as $$
 select t.id from public.dining_tables t where t.restaurant_id=_restaurant_id and not public._table_capacity_free(_restaurant_id,t.id,_start,_end,_exclude)
$$;
create function public._covers_available(_restaurant_id uuid,_party int,_start timestamptz,_end timestamptz,_check_pacing boolean,_exclude uuid default null) returns boolean language plpgsql stable set search_path=public as $$
declare b public.booking_settings;tz text;peak int;arriving int;win_start timestamptz;local_start timestamp;m int;
begin
 select * into b from public.booking_settings where restaurant_id=_restaurant_id ;
 if not public._event_capacity_free(_restaurant_id,_start,_end,null) then return false;end if;
 select timezone into tz from public.restaurants where id=_restaurant_id;
 select coalesce(max(occ),0) into peak from (select(select coalesce(sum(o.party_size),0) from public.reservations o where o.restaurant_id=_restaurant_id and o.status in ('confirmed','seated') and o.id is distinct from _exclude and o.starts_at<=p.at and (case when o.status='seated' then coalesce(o.expected_end,o.ends_at) else o.ends_at end)>p.at)occ
 from(select _start as at union select x.starts_at from public.reservations x where x.restaurant_id=_restaurant_id and x.status in ('confirmed','seated') and x.id is distinct from _exclude and x.starts_at>_start and x.starts_at<_end)p)q;
 if peak+_party>b.total_seats then return false;end if;
 if not _check_pacing or b.max_new_covers is null then return true;end if;
 local_start:=_start at time zone tz;m:=extract(hour from local_start)::int*60+extract(minute from local_start)::int;
 win_start:=(date_trunc('day',local_start)+make_interval(mins=>m-m%b.pacing_minutes))at time zone tz;
 select coalesce(sum(party_size),0) into arriving from public.reservations where restaurant_id=_restaurant_id and status in ('confirmed','seated') and id is distinct from _exclude and starts_at>=win_start and starts_at<win_start+make_interval(mins=>b.pacing_minutes);
 return arriving+_party<=b.max_new_covers;
end $$;
create or replace function public._covers_fit(_restaurant_id uuid,_party int,_start timestamptz,_end timestamptz,_check_pacing boolean,_exclude uuid default null) returns boolean language plpgsql set search_path=public as $$
declare b public.booking_settings;tz text;peak int;arriving int;win_start timestamptz;local_start timestamp;m int;
begin
 select * into b from public.booking_settings where restaurant_id=_restaurant_id for update;
 if not public._event_capacity_free(_restaurant_id,_start,_end,null) then return false;end if;
 select timezone into tz from public.restaurants where id=_restaurant_id;
 select coalesce(max(occ),0) into peak from (select(select coalesce(sum(o.party_size),0) from public.reservations o where o.restaurant_id=_restaurant_id and o.status in ('confirmed','seated') and o.id is distinct from _exclude and o.starts_at<=p.at and (case when o.status='seated' then coalesce(o.expected_end,o.ends_at) else o.ends_at end)>p.at)occ
 from(select _start as at union select x.starts_at from public.reservations x where x.restaurant_id=_restaurant_id and x.status in ('confirmed','seated') and x.id is distinct from _exclude and x.starts_at>_start and x.starts_at<_end)p)q;
 if peak+_party>b.total_seats then return false;end if;
 if not _check_pacing or b.max_new_covers is null then return true;end if;
 local_start:=_start at time zone tz;m:=extract(hour from local_start)::int*60+extract(minute from local_start)::int;
 win_start:=(date_trunc('day',local_start)+make_interval(mins=>m-m%b.pacing_minutes))at time zone tz;
 select coalesce(sum(party_size),0) into arriving from public.reservations where restaurant_id=_restaurant_id and status in ('confirmed','seated') and id is distinct from _exclude and starts_at>=win_start and starts_at<win_start+make_interval(mins=>b.pacing_minutes);
 return arriving+_party<=b.max_new_covers;
end $$;
create or replace function public._guard_cover_capacity() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.status in ('confirmed','seated') and (select seating_mode from public.booking_settings where restaurant_id=new.restaurant_id)='covers' and not public._covers_fit(new.restaurant_id,new.party_size,new.starts_at,case when new.status='seated' then coalesce(new.expected_end,new.ends_at) else new.ends_at end,false,new.id) then raise exception 'full';end if;return new;
end $$;
drop trigger reservations_cover_capacity on public.reservations;
create trigger reservations_cover_capacity before insert or update of starts_at,ends_at,expected_end,party_size,status on public.reservations for each row execute function public._guard_cover_capacity();
-- Waitlist notices must not fire into an event block or an extended visit. Otherwise unchanged from 0023.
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
     and public._table_capacity_free(t.restaurant_id, t.id, now(), now() + make_interval(mins => public._turn_minutes(t.restaurant_id, w.party_size)), null)
   order by w.added_at
   limit 1
   for update of w skip locked;
  if e.id is not null then perform public._send_waitlist_message(e.id); end if;
  return new;
end $$;

revoke all on function public._covers_available(uuid,int,timestamptz,timestamptz,boolean,uuid),public._find_capacity_tables(uuid,int,timestamptz,timestamptz,boolean,uuid) from public,anon,authenticated;
