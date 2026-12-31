-- Labels typed in guest notes as :label: are custom labels; Settings labels stay generic.
-- label_key groups the same wording across guests so analytics can count, e.g., how many guests ask for oat milk.
alter table public.guest_tags add column custom_label boolean not null default false;
alter table public.guest_tags add column label_key text generated always as (
  lower(regexp_replace(btrim(coalesce(nullif(btrim(name_en), ''), nullif(btrim(name_am), ''), name_ru, '')), '\s+', ' ', 'g'))
) stored;
create index guest_tags_label_key_idx on public.guest_tags(restaurant_id, label_key);

-- Existing guest-specific labels came from notes or a per-guest preference; treat them as custom.
update public.guest_tags set custom_label = true where guest_id is not null;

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

-- One row per label wording: custom (from notes) or generic (Settings), with how many guests carry it.
-- security_invoker: callers only see their own restaurant's labels through the existing policies.
create view public.guest_label_usage with (security_invoker = true) as
select t.restaurant_id,
       t.label_key,
       min(coalesce(nullif(btrim(t.name_en), ''), nullif(btrim(t.name_am), ''), t.name_ru)) as label_name,
       t.custom_label,
       bool_or(t.guest_id is null) as restaurant_wide,
       count(distinct t.id) as label_count,
       count(distinct l.guest_id) as guest_count
  from public.guest_tags t
  left join public.guest_tag_links l on l.tag_id = t.id
 group by t.restaurant_id, t.label_key, t.custom_label;
grant select on public.guest_label_usage to authenticated;
