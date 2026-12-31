-- Drawing units only; defaults keep every existing zone unchanged.
alter table public.zones
  add column canvas_width integer not null default 1000 check (canvas_width between 1000 and 10000),
  add column canvas_height integer not null default 620 check (canvas_height between 620 and 10000);

create or replace function public.save_floor(_restaurant_id uuid, _zones jsonb, _tables jsonb, _combinations jsonb, _elements jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager(_restaurant_id) then raise exception 'forbidden'; end if;

  insert into public.zones (id, restaurant_id, name_am, name_en, name_ru, sort, background_url, canvas_width, canvas_height)
  select (z ->> 'id')::uuid, _restaurant_id, z ->> 'name_am', z ->> 'name_en', z ->> 'name_ru', (z ->> 'sort')::smallint, z ->> 'background_url', coalesce((z ->> 'canvas_width')::integer, 1000), coalesce((z ->> 'canvas_height')::integer, 620)
    from jsonb_array_elements(_zones) z
  on conflict (id) do update set name_am = excluded.name_am, name_en = excluded.name_en, name_ru = excluded.name_ru,
                                 sort = excluded.sort, background_url = excluded.background_url, canvas_width = excluded.canvas_width, canvas_height = excluded.canvas_height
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
