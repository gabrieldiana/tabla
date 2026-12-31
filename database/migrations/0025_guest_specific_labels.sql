-- Existing labels stay restaurant-wide; personal labels have one owning guest.
alter table public.guest_tags add column guest_id uuid references public.guests(id) on delete cascade;
create index guest_tags_guest_idx on public.guest_tags(guest_id);

create or replace function public._guard_personal_label() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.guest_id is not null and not exists (
    select 1 from public.guests where id = new.guest_id and restaurant_id = new.restaurant_id
  ) then raise exception 'not_found'; end if;
  if new.guest_id is not null then
    delete from public.guest_tag_links where tag_id = new.id and guest_id <> new.guest_id;
  end if;
  return new;
end $$;
create trigger guest_tags_personal_guard before insert or update on public.guest_tags
for each row execute function public._guard_personal_label();

create or replace function public._guard_label_assignment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.guests g join public.guest_tags t on t.id = new.tag_id
    where g.id = new.guest_id and t.restaurant_id = g.restaurant_id
      and (t.guest_id is null or t.guest_id = g.id)) then raise exception 'not_found'; end if;
  return new;
end $$;
create trigger guest_tag_links_scope_guard before insert or update on public.guest_tag_links
for each row execute function public._guard_label_assignment();

create or replace function public._assign_personal_label() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.guest_id is not null then
    insert into public.guest_tag_links(guest_id, tag_id) values(new.guest_id, new.id) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger guest_tags_personal_assignment after insert or update on public.guest_tags
for each row execute function public._assign_personal_label();

-- Atomic: note, label creation/reuse and assignments succeed or fail together.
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
        and (case when personal then guest_id = _guest_id else guest_id is null end)
        and lower(regexp_replace(label_name, '\s+', ' ', 'g')) in (
          lower(regexp_replace(btrim(name_am), '\s+', ' ', 'g')),
          lower(regexp_replace(btrim(name_en), '\s+', ' ', 'g')),
          lower(regexp_replace(btrim(name_ru), '\s+', ' ', 'g'))) order by id limit 1;
      if tid is null then
        insert into public.guest_tags(restaurant_id, guest_id, name_am, name_en, name_ru, category, color)
        values(_restaurant_id, case when personal then _guest_id else null end, label_name, label_name, label_name,
          case when personal then 'preference'::public.tag_category else 'status'::public.tag_category end, 'green')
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

-- Spreadsheet labels may only reuse restaurant-wide labels.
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
     where t.restaurant_id = _restaurant_id and t.guest_id is null
       and exists (select 1 from jsonb_array_elements_text(coalesce(item -> 'tags', '[]')) n
                    where lower(n) in (lower(t.name_en), lower(t.name_am), lower(t.name_ru)))
    on conflict do nothing;
  end loop;
  insert into public.guest_imports (restaurant_id, file_name, created_count, merged_count, skipped_count, created_by)
  values (_restaurant_id, _file_name, created, merged, skipped, auth.uid()) returning * into rec;
  return rec;
end $$;
