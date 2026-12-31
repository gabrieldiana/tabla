-- Own infrastructure: private event records and exact visit timestamps.
alter table public.booking_settings
 add column event_confirmation text not null default 'manual' check(event_confirmation in ('manual','auto','party_size')),
 add column event_auto_confirm_max int not null default 12 check(event_auto_confirm_max between 1 and 200),
 add column short_visits_enabled boolean not null default false,
 add column minimum_visit_minutes int not null default 60 check(minimum_visit_minutes between 15 and 480),
 add column clearing_minutes int not null default 15 check(clearing_minutes between 0 and 120);
alter table public.reservations
 add column seated_at timestamptz,
 add column left_at timestamptz,
 add column expected_end timestamptz,
 add column accepted_duration_minutes int check(accepted_duration_minutes between 15 and 480),
 add column short_visit_accepted_at timestamptz;
create table public.restaurant_events(
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 120),
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 party_size int not null check(party_size between 1 and 200),
 scope text not null check(scope in ('restaurant','tables')),
 table_ids uuid[] not null default '{}',
 status text not null default 'pending' check(status in ('pending','confirmed','declined','cancelled','completed')),
 source text not null check(source in ('online','phone','in_person')),
 contact_name text not null default '' check(length(contact_name)<=120),
 phone text not null default '' check(length(phone)<=30),
 notes text not null default '' check(length(notes)<=2000),
 token text not null unique default encode(gen_random_bytes(18),'hex'),
 created_at timestamptz not null default now()
);
create index restaurant_events_restaurant_time on public.restaurant_events(restaurant_id,starts_at,ends_at);
grant select on public.restaurant_events to authenticated;
grant all on public.restaurant_events to service_role;
revoke all on public.restaurant_events from anon;
alter table public.restaurant_events enable row level security;
create policy "events: team reads" on public.restaurant_events for select to authenticated using(public.is_member(restaurant_id));
-- Writes only through the checked functions. No direct authenticated write grant.
create function public._event_json(e public.restaurant_events) returns jsonb language sql immutable as $$
 select jsonb_build_object('id',e.id,'restaurantId',e.restaurant_id,'name',e.name,'start',e.starts_at,'end',e.ends_at,'partySize',e.party_size,'scope',e.scope,'tableIds',e.table_ids,'status',e.status,'source',e.source,'contactName',e.contact_name,'phone',e.phone,'notes',e.notes,'token',e.token,'createdAt',e.created_at)
$$;
create function public.list_restaurant_events(_restaurant_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if not coalesce(public.is_member(_restaurant_id),false) then raise exception 'not_found';end if;
 return coalesce((select jsonb_agg(public._event_json(e) order by e.starts_at) from public.restaurant_events e where restaurant_id=_restaurant_id),'[]');
end $$;
-- This lock serializes all capacity-changing writes for a restaurant. Row exclusions remain a second guard.
create function public._event_capacity_free(_restaurant_id uuid,_start timestamptz,_end timestamptz,_tables uuid[],_exclude uuid default null) returns boolean language sql stable set search_path=public as $$
 select not exists(select 1 from public.restaurant_events e where e.restaurant_id=_restaurant_id and e.status='confirmed' and e.id is distinct from _exclude
 and tstzrange(e.starts_at,e.ends_at,'[)') && tstzrange(_start,_end,'[)') and (e.scope='restaurant' or _tables is null or e.table_ids && _tables))
$$;
create function public._table_capacity_free(_restaurant_id uuid,_table uuid,_start timestamptz,_end timestamptz,_exclude uuid default null) returns boolean language sql stable set search_path=public as $$
 select public._event_capacity_free(_restaurant_id,_start,_end,array[_table],null) and not exists(
 select 1 from public.reservations r join public.reservation_tables rt on rt.reservation_id=r.id where r.restaurant_id=_restaurant_id and rt.table_id=_table and r.id is distinct from _exclude and r.status in ('confirmed','seated')
 and tstzrange(r.starts_at,case when r.status='seated' then coalesce(r.expected_end,r.ends_at) else r.ends_at end,'[)') && tstzrange(_start,_end,'[)'))
$$;
create function public._find_capacity_tables(_restaurant_id uuid,_party int,_start timestamptz,_end timestamptz,_online_only boolean,_exclude uuid default null) returns uuid[] language plpgsql stable set search_path=public as $$
declare picked uuid[];
begin
 select array[t.id] into picked from public.dining_tables t where t.restaurant_id=_restaurant_id and t.active and (not _online_only or t.online_bookable) and _party between t.min_seats and t.max_seats and public._table_capacity_free(_restaurant_id,t.id,_start,_end,_exclude) order by t.max_seats,t.label limit 1;
 if picked is not null then return picked;end if;
 select array_agg(m.table_id order by m.table_id) into picked from public.table_combination_members m where m.combination_id=(select c.id from public.table_combinations c where c.restaurant_id=_restaurant_id and _party between c.min_seats and c.max_seats and exists(select 1 from public.table_combination_members cm where cm.combination_id=c.id)
 and not exists(select 1 from public.table_combination_members cm join public.dining_tables t on t.id=cm.table_id where cm.combination_id=c.id and (not t.active or (_online_only and not t.online_bookable) or not public._table_capacity_free(_restaurant_id,t.id,_start,_end,_exclude))) order by c.max_seats limit 1);
 return picked;
end $$;
create or replace function public._pick_tables(_restaurant_id uuid,_party int,_start timestamptz,_end timestamptz,_online_only boolean,_exclude uuid default null) returns uuid[] language plpgsql set search_path=public as $$
declare picked uuid[];
begin
 perform pg_advisory_xact_lock(hashtextextended(_restaurant_id::text,0));
 select array[t.id] into picked from public.dining_tables t where t.restaurant_id=_restaurant_id and t.active and (not _online_only or t.online_bookable) and _party between t.min_seats and t.max_seats and public._table_capacity_free(_restaurant_id,t.id,_start,_end,_exclude) order by t.max_seats,t.label limit 1;
 if picked is not null then return picked;end if;
 select array_agg(m.table_id order by m.table_id) into picked from public.table_combination_members m where m.combination_id=(select c.id from public.table_combinations c where c.restaurant_id=_restaurant_id and _party between c.min_seats and c.max_seats and exists(select 1 from public.table_combination_members cm where cm.combination_id=c.id)
 and not exists(select 1 from public.table_combination_members cm join public.dining_tables t on t.id=cm.table_id where cm.combination_id=c.id and (not t.active or (_online_only and not t.online_bookable) or not public._table_capacity_free(_restaurant_id,t.id,_start,_end,_exclude))) order by c.max_seats limit 1);
 return picked;
end $$;
create function public._save_event(_restaurant_id uuid,_input jsonb,_id uuid) returns public.restaurant_events language plpgsql set search_path=public as $$
declare e public.restaurant_events; ids uuid[]; cap int; b public.booking_settings; local_start timestamp; local_end timestamp;
begin
 perform pg_advisory_xact_lock(hashtextextended(_restaurant_id::text,0));
 if _id is not null and not exists(select 1 from public.restaurant_events where id=_id and restaurant_id=_restaurant_id) then raise exception 'not_found';end if;
 select * into b from public.booking_settings where restaurant_id=_restaurant_id;
 select coalesce(array_agg(v::uuid),'{}') into ids from jsonb_array_elements_text(coalesce(_input->'tableIds','[]')) x(v);
 e.id:=coalesce(_id,gen_random_uuid());e.restaurant_id:=_restaurant_id;e.name:=trim(_input->>'name');e.starts_at:=(_input->>'start')::timestamptz;e.ends_at:=(_input->>'end')::timestamptz;e.party_size:=(_input->>'partySize')::int;e.scope:=_input->>'scope';e.table_ids:=ids;e.status:=_input->>'status';e.source:=_input->>'source';e.contact_name:=coalesce(_input->>'contactName','');e.phone:=coalesce(_input->>'phone','');e.notes:=coalesce(_input->>'notes','');
 if e.scope='tables' and (cardinality(ids)=0 or cardinality(ids)<>(select count(distinct t) from unnest(ids)t) or exists(select 1 from unnest(ids)t where not exists(select 1 from public.dining_tables d where d.id=t and d.restaurant_id=_restaurant_id and d.active))) then raise exception 'no_table';end if;
 if e.status='confirmed' then
  if not public._event_capacity_free(_restaurant_id,e.starts_at,e.ends_at,case when e.scope='restaurant' then null else ids end,e.id) then raise exception 'conflict';end if;
  if exists(select 1 from public.reservations r where r.restaurant_id=_restaurant_id and r.status in ('confirmed','seated') and tstzrange(r.starts_at,coalesce(r.expected_end,r.ends_at),'[)') && tstzrange(e.starts_at,e.ends_at,'[)') and (e.scope='restaurant' or exists(select 1 from public.reservation_tables rt where rt.reservation_id=r.id and rt.table_id=any(ids)))) then raise exception 'conflict';end if;
  select coalesce(sum(max_seats),0) into cap from public.dining_tables where restaurant_id=_restaurant_id and active and (e.scope='restaurant' or id=any(ids));
  if b.seating_mode='covers' then cap:=b.total_seats;end if;
  if e.party_size>cap then raise exception 'too_large';end if;
  if public._closure_overlaps(_restaurant_id,e.starts_at,e.ends_at) then raise exception 'closed';end if;
  select e.starts_at at time zone timezone,e.ends_at at time zone timezone into local_start,local_end from public.restaurants where id=_restaurant_id;
  if not exists(select 1 from public.shifts where restaurant_id=_restaurant_id and extract(dow from local_start)::int=any(weekdays) and local_start::date=local_end::date and local_start::time>=start_time and local_end::time<=end_time) then raise exception 'closed';end if;
 end if;
 insert into public.restaurant_events(id,restaurant_id,name,starts_at,ends_at,party_size,scope,table_ids,status,source,contact_name,phone,notes)
 values(e.id,e.restaurant_id,e.name,e.starts_at,e.ends_at,e.party_size,e.scope,e.table_ids,e.status,e.source,e.contact_name,e.phone,e.notes)
 on conflict(id) do update set name=excluded.name,starts_at=excluded.starts_at,ends_at=excluded.ends_at,party_size=excluded.party_size,scope=excluded.scope,table_ids=excluded.table_ids,status=excluded.status,source=excluded.source,contact_name=excluded.contact_name,phone=excluded.phone,notes=excluded.notes returning * into e;
 return e;
end $$;
create function public.save_restaurant_event(_restaurant_id uuid,_input jsonb,_id uuid default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare e public.restaurant_events;
begin
 if not coalesce(public.is_member(_restaurant_id),false) then raise exception 'not_found';end if;
 e:=public._save_event(_restaurant_id,_input,_id);return public._event_json(e);
end $$;
create function public.create_public_event(_slug text,_input jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare rid uuid;b public.booking_settings;state text;p text;start timestamptz;e public.restaurant_events;
begin
 select id into rid from public.restaurants where slug=_slug and not suspended;if rid is null then raise exception 'not_found';end if;
 select * into b from public.booking_settings where restaurant_id=rid;
 p:=public._normalize_phone(_input->>'phone');if p is null then raise exception 'invalid_phone';end if;
 if length(trim(coalesce(_input->>'contactName','')))<2 then raise exception 'invalid_name';end if;
 start:=(_input->>'start')::timestamptz;
 if start<now()+make_interval(mins=>b.min_notice_minutes) then raise exception 'past';end if;
 if start>now()+make_interval(days=>b.booking_window_days) then raise exception 'closed';end if;
 state:=case when b.event_confirmation='auto' or (b.event_confirmation='party_size' and (_input->>'partySize')::int<=b.event_auto_confirm_max) then 'confirmed' else 'pending' end;
 e:=public._save_event(rid,_input||jsonb_build_object('status',state,'source','online','scope','restaurant','tableIds','[]'::jsonb,'phone',p),null);
 -- No guest list, staff notes, private IDs or token is returned to an unauthenticated caller.
 return jsonb_build_object('status',e.status);
end $$;
-- Verify every assignment, including direct/manual assignments and waitlist seating.
create function public._guard_event_assignment() returns trigger language plpgsql security definer set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text,0));
 if new.active and not public._table_capacity_free(new.restaurant_id,new.table_id,lower(new.during),upper(new.during),new.reservation_id) then raise exception 'conflict';end if;
 return new;
end $$;
create trigger reservation_tables_event_guard before insert or update on public.reservation_tables for each row execute function public._guard_event_assignment();
create function public._guard_live_capacity() returns trigger language plpgsql security definer set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text,0));
 if new.status in ('confirmed','seated') and not public._event_capacity_free(new.restaurant_id,new.starts_at,coalesce(new.expected_end,new.ends_at),case when (select seating_mode from public.booking_settings where restaurant_id=new.restaurant_id)='covers' then null else (select coalesce(array_agg(table_id),'{}') from public.reservation_tables where reservation_id=new.id) end) then raise exception 'conflict';end if;
 -- Record only times staff actually observed; never invent timestamps for back-dated rows.
 if new.status='seated' and ((tg_op='UPDATE' and old.status is distinct from 'seated') or (tg_op='INSERT' and new.starts_at>=now()-interval '1 hour')) then new.seated_at:=coalesce(new.seated_at,now());new.expected_end:=coalesce(new.expected_end,new.ends_at);end if;
 if tg_op='UPDATE' and new.status='completed' and old.status is distinct from 'completed' and (new.seated_at is not null or (old.status='seated' and new.ends_at>now())) then new.left_at:=coalesce(new.left_at,now());new.expected_end:=new.left_at;end if;
 return new;
end $$;
create trigger reservations_live_guard before insert or update on public.reservations for each row execute function public._guard_live_capacity();
create function public.extend_visit(_id uuid,_expected_end timestamptz) returns void language plpgsql security definer set search_path=public as $$
declare r public.reservations;buffer int;
begin
 select * into r from public.reservations where id=_id;
 if not found or not coalesce(public.is_member(r.restaurant_id),false) or r.status<>'seated' then raise exception 'not_found';end if;
 perform pg_advisory_xact_lock(hashtextextended(r.restaurant_id::text,0));
 select * into r from public.reservations where id=_id for update;
 if _expected_end<=now() then raise exception 'past';end if;
 select clearing_minutes into buffer from public.booking_settings where restaurant_id=r.restaurant_id;
 if exists(select 1 from public.reservation_tables rt where rt.reservation_id=_id and not public._table_capacity_free(r.restaurant_id,rt.table_id,r.starts_at,_expected_end+make_interval(mins=>buffer),_id)) then raise exception 'conflict';end if;
 if not public._event_capacity_free(r.restaurant_id,r.starts_at,_expected_end+make_interval(mins=>buffer),case when (select seating_mode from public.booking_settings where restaurant_id=r.restaurant_id)='covers' then null else (select array_agg(table_id) from public.reservation_tables where reservation_id=_id) end) then raise exception 'conflict';end if;
 if public._closure_overlaps(r.restaurant_id,r.starts_at,_expected_end) then raise exception 'closed';end if;
 update public.reservations set expected_end=_expected_end where id=_id;
end $$;
create function public._finish_visit(_id uuid,_state public.table_status) returns public.reservations language plpgsql set search_path=public as $$
declare r public.reservations;
begin
 update public.reservations set status='completed' where id=_id returning * into r;
 insert into public.table_live_status(table_id,restaurant_id,status,since) select table_id,r.restaurant_id,_state,now() from public.reservation_tables where reservation_id=_id
 on conflict(table_id) do update set status=excluded.status,since=excluded.since;
 return r;
end $$;
create or replace function public.set_reservation_status(_id uuid,_status public.reservation_status) returns public.reservations language plpgsql security definer set search_path=public as $$
declare r public.reservations;
begin
 select * into r from public.reservations where id=_id for update;
 if not found or not coalesce(public.is_member(r.restaurant_id),false) then raise exception 'not_found';end if;
 if r.status=_status then return r;end if;
 if _status='completed' then return public._finish_visit(_id,'available');end if;
 update public.reservations set status=_status where id=_id returning * into r;
 insert into public.table_live_status(table_id,restaurant_id,status,since) select table_id,r.restaurant_id,case when _status='seated' then 'seated'::public.table_status else 'available'::public.table_status end,now() from public.reservation_tables where reservation_id=_id on conflict(table_id) do update set status=excluded.status,since=excluded.since;
 return r;
end $$;
create or replace function public.set_table_status(_table_id uuid,_status public.table_status) returns void language plpgsql security definer set search_path=public as $$
declare t public.dining_tables;r public.reservations;
begin
 select * into t from public.dining_tables where id=_table_id;
 if not found or not coalesce(public.is_member(t.restaurant_id),false) then raise exception 'not_found';end if;
 select x.* into r from public.reservations x join public.reservation_tables rt on rt.reservation_id=x.id where rt.table_id=_table_id and x.status='seated' limit 1 for update of x;
 if r.id is not null and _status in ('clearing','available') then perform public._finish_visit(r.id,_status);return;end if;
 if r.id is null and _status in ('seated','mains','bill') then
  select x.* into r from public.reservations x join public.reservation_tables rt on rt.reservation_id=x.id where rt.table_id=_table_id and x.status='confirmed' and abs(extract(epoch from x.starts_at-now()))<45*60 order by x.starts_at limit 1;
  if r.id is not null then perform public.set_reservation_status(r.id,'seated');end if;
 end if;
 insert into public.table_live_status(table_id,restaurant_id,status,since) values(_table_id,t.restaurant_id,_status,now()) on conflict(table_id) do update set status=excluded.status,since=excluded.since;
end $$;
revoke all on function public._event_json(public.restaurant_events), public._save_event(uuid,jsonb,uuid),public._event_capacity_free(uuid,timestamptz,timestamptz,uuid[],uuid),public._table_capacity_free(uuid,uuid,timestamptz,timestamptz,uuid),public._guard_event_assignment(),public._guard_live_capacity(),public._finish_visit(uuid,public.table_status) from public,anon,authenticated;
revoke all on function public.list_restaurant_events(uuid),public.save_restaurant_event(uuid,jsonb,uuid),public.extend_visit(uuid,timestamptz) from public,anon;
grant execute on function public.list_restaurant_events(uuid),public.save_restaurant_event(uuid,jsonb,uuid),public.extend_visit(uuid,timestamptz) to authenticated;
revoke all on function public.create_public_event(text,jsonb) from public;
grant execute on function public.create_public_event(text,jsonb) to anon,authenticated;
