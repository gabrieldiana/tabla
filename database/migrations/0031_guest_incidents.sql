-- Private service-recovery records. Payload uses the app's camelCase DTO; relational
-- guest/visit keys are also stored and verified by the only write RPCs.
create table public.incidents (
 id uuid primary key default gen_random_uuid(), restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 guest_id uuid not null references public.guests(id) on delete cascade,
 reservation_id uuid references public.reservations(id) on delete set null,
 tag_id uuid references public.guest_tags(id) on delete set null,
 payload jsonb not null, created_at timestamptz not null default now()
);
grant select on public.incidents to authenticated;
grant all on public.incidents to service_role;
revoke all on public.incidents from anon;
alter table public.incidents enable row level security;
create policy "incidents team reads" on public.incidents for select to authenticated using(public.is_member(restaurant_id));
create index incidents_restaurant_idx on public.incidents(restaurant_id,created_at desc);
create index incidents_guest_idx on public.incidents(guest_id);
create index incidents_reservation_idx on public.incidents(reservation_id);
create index incidents_tag_idx on public.incidents(tag_id);
create unique index incidents_label_open on public.incidents(guest_id,tag_id) where tag_id is not null and payload->>'status'='open';

create or replace function public.save_incident(_restaurant_id uuid,_payload jsonb,_id uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare g uuid:=(_payload->>'guestId')::uuid; r uuid:=nullif(_payload->>'reservationId','')::uuid; t uuid:=nullif(_payload->>'tagId','')::uuid;
 i uuid:=coalesce(_id,gen_random_uuid()); p jsonb; old public.incidents; author text;
begin
 if not public.is_member(_restaurant_id) then raise exception 'Forbidden'; end if;
 if not exists(select 1 from public.guests where id=g and restaurant_id=_restaurant_id) then raise exception 'not_found'; end if;
 if r is not null and not exists(select 1 from public.reservations where id=r and guest_id=g and restaurant_id=_restaurant_id) then raise exception 'not_found'; end if;
 if t is not null and not exists(select 1 from public.guest_tags where id=t and restaurant_id=_restaurant_id and category='incident' and (guest_id is null or guest_id=g)) then raise exception 'not_found'; end if;
 if jsonb_typeof(_payload->'tableIds')<>'array' or exists(select 1 from jsonb_array_elements_text(_payload->'tableIds') x where not exists(select 1 from public.dining_tables d where d.id::text=x and d.restaurant_id=_restaurant_id)) then raise exception 'not_found'; end if;
 if coalesce(length(trim(_payload->>'type')),0) not between 1 and 80 or coalesce(length(trim(_payload->>'description')),0) not between 1 and 4000 or coalesce(length(_payload->>'resolution'),0)>4000 or coalesce(_payload->>'severity','') not in ('low','medium','high') or coalesce(_payload->>'status','') not in ('open','resolved') then raise exception 'invalid_name'; end if;
 if _id is not null then select * into old from public.incidents where id=_id and restaurant_id=_restaurant_id for update; if old.id is null then raise exception 'not_found'; end if; end if;
 select coalesce(nullif(display_name,''),'Staff') into author from public.restaurant_members where user_id=auth.uid() and restaurant_id=_restaurant_id;
 p:=_payload||jsonb_build_object('id',i,'restaurantId',_restaurant_id,'author',coalesce(author,'Staff'),'createdAt',coalesce(old.created_at,now()),'resolvedAt',case when _payload->>'status'='resolved' then now() end);
 insert into public.incidents(id,restaurant_id,guest_id,reservation_id,tag_id,payload) values(i,_restaurant_id,g,r,t,p) on conflict(id) do update set guest_id=g,reservation_id=r,tag_id=t,payload=p;
 return p;
end $$;
revoke all on function public.save_incident(uuid,jsonb,uuid) from public,anon;
grant execute on function public.save_incident(uuid,jsonb,uuid) to authenticated;

create or replace function public.resolve_incident(_id uuid,_resolution text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare i public.incidents;
begin
 select * into i from public.incidents where id=_id for update;
 if i.id is null or not public.is_member(i.restaurant_id) then raise exception 'Forbidden'; end if;
 if length(trim(_resolution)) not between 1 and 4000 then raise exception 'invalid_name'; end if;
 return public.save_incident(i.restaurant_id,i.payload||jsonb_build_object('status','resolved','resolution',trim(_resolution)),_id);
end $$;
revoke all on function public.resolve_incident(uuid,text) from public,anon;
grant execute on function public.resolve_incident(uuid,text) to authenticated;

create or replace function public.log_incident_label() returns trigger
language plpgsql security definer set search_path=public as $$
declare g public.guests; t public.guest_tags; r public.reservations; tables jsonb; i uuid:=gen_random_uuid(); author text;
begin
 select * into t from public.guest_tags where id=new.tag_id;
 if t.category<>'incident' then return new; end if;
 select * into g from public.guests where id=new.guest_id;
 if t.restaurant_id<>g.restaurant_id or (t.guest_id is not null and t.guest_id<>g.id) then raise exception 'Forbidden'; end if;
 select * into r from public.reservations where guest_id=g.id and restaurant_id=g.restaurant_id and status in ('seated','completed') order by starts_at desc limit 1;
 select coalesce(jsonb_agg(table_id),'[]') into tables from public.reservation_tables where reservation_id=r.id;
 select display_name into author from public.restaurant_members where user_id=auth.uid() and restaurant_id=g.restaurant_id;
 insert into public.incidents(id,restaurant_id,guest_id,reservation_id,tag_id,payload) values(i,g.restaurant_id,g.id,r.id,t.id,jsonb_build_object('id',i,'restaurantId',g.restaurant_id,'guestId',g.id,'reservationId',r.id,'tableIds',tables,'tagId',t.id,'type',coalesce(nullif(t.name_en,''),t.name_am),'description',coalesce(nullif(t.name_en,''),t.name_am),'severity',case when t.name_en='Allergy missed' then 'high' else 'medium' end,'status','open','resolution','','author',coalesce(author,'Staff'),'createdAt',now(),'resolvedAt',null)) on conflict do nothing;
 return new;
end $$;
revoke all on function public.log_incident_label() from public,anon,authenticated;
create trigger incident_from_guest_label after insert on public.guest_tag_links for each row execute function public.log_incident_label();

insert into public.guest_tags(restaurant_id,name_en,name_am,name_ru,category,color)
select r.id,x.en,x.am,x.ru,'incident','red' from public.restaurants r cross join (values
 ('Bad food','Սննդի վատ որակ','Плохая еда'),('Allergy missed','Ալերգիան հաշվի չի առնվել','Аллергия не учтена'),('In-person complaint','Տեղում բողոք','Жалоба на месте'),('Long wait','Երկար սպասում','Долгое ожидание')) x(en,am,ru)
where not exists(select 1 from public.guest_tags t where t.restaurant_id=r.id and t.name_en=x.en);

create or replace function public.save_guest_note_labels(_restaurant_id uuid, _guest_id uuid, _body text, _labels jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare item jsonb; label_name text; personal boolean; tid uuid;
begin
  if auth.uid() is null or not public.is_member(_restaurant_id) then raise exception 'forbidden'; end if;
  if length(btrim(_body)) not between 1 and 4000 or _body is null
    or jsonb_typeof(_labels) is distinct from 'array' then raise exception 'invalid_name'; end if;
  if jsonb_array_length(_labels) > 30 then raise exception 'invalid_name'; end if;
  perform pg_advisory_xact_lock(hashtextextended(_restaurant_id::text, 25));
  perform 1 from public.guests where id = _guest_id and restaurant_id = _restaurant_id for update;
  if not found then raise exception 'not_found'; end if;
  for item in select value from jsonb_array_elements(_labels) loop
    label_name := btrim(item->>'name');
    if label_name is null or length(label_name) not between 1 and 60
      or (item->>'scope') is null or (item->>'scope') not in ('guest','restaurant') then raise exception 'invalid_name'; end if;
    personal := item->>'scope' = 'guest';
    tid := null;
    if item->>'tagId' is not null then
      select id into tid from public.guest_tags where id = (item->>'tagId')::uuid
        and restaurant_id = _restaurant_id and (guest_id is null or guest_id = _guest_id);
      if tid is null then raise exception 'not_found'; end if;
    else
      select id into tid from public.guest_tags where restaurant_id = _restaurant_id
        and (category='incident' and (guest_id is null or guest_id=_guest_id) or (case when personal then guest_id = _guest_id else guest_id is null end))
        and lower(regexp_replace(label_name, '\s+', ' ', 'g')) in (
          lower(regexp_replace(btrim(name_am), '\s+', ' ', 'g')),
          lower(regexp_replace(btrim(name_en), '\s+', ' ', 'g')),
          lower(regexp_replace(btrim(name_ru), '\s+', ' ', 'g'))) order by id limit 1;
      if tid is null then
        insert into public.guest_tags(restaurant_id, guest_id, name_am, name_en, name_ru, category, color, custom_label)
        values(_restaurant_id, case when personal then _guest_id else null end, label_name, label_name, label_name,
          case when personal then 'preference'::public.tag_category else 'status'::public.tag_category end, 'green', true)
        returning id into tid;
      end if;
    end if;
    insert into public.guest_tag_links(guest_id, tag_id) values(_guest_id, tid) on conflict do nothing;
  end loop;
  insert into public.guest_notes(restaurant_id, guest_id, body, author_id, author_name)
  values(_restaurant_id, _guest_id, _body, auth.uid(), coalesce(auth.jwt()->>'email', ''));
end $$;
revoke all on function public.save_guest_note_labels(uuid,uuid,text,jsonb) from public, anon;
grant execute on function public.save_guest_note_labels(uuid,uuid,text,jsonb) to authenticated;

