-- Save weekly hours and dated closures in one transaction. A failed validation
-- must leave both schedules intact; existing reservations are never changed.
create function public.save_opening_hours(_restaurant_id uuid, _shifts jsonb default null, _special_days jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_manager(_restaurant_id), false) then raise exception 'not_found'; end if;
  perform 1 from public.restaurants where id = _restaurant_id for update;
  if not found then raise exception 'not_found'; end if;

  if _shifts is not null then
    if jsonb_typeof(_shifts) <> 'array' then raise exception 'invalid_hours'; end if;
    delete from public.shifts where restaurant_id = _restaurant_id;
    insert into public.shifts (id, restaurant_id, name_am, name_en, name_ru, weekdays,
      start_time, end_time, last_seating, interval_minutes, max_covers_per_slot, sort)
    select coalesce(x.id, gen_random_uuid()), _restaurant_id,
      coalesce(x.name_am, ''), coalesce(x.name_en, ''), coalesce(x.name_ru, ''), x.weekdays,
      x.start_time, x.end_time, x.last_seating, x.interval_minutes, x.max_covers_per_slot, coalesce(x.sort, 0)
    from jsonb_to_recordset(_shifts) as x(id uuid, name_am text, name_en text, name_ru text,
      weekdays smallint[], start_time time, end_time time, last_seating time,
      interval_minutes smallint, max_covers_per_slot integer, sort smallint);
    if exists (select 1 from public.shifts where restaurant_id = _restaurant_id
      and (start_time >= end_time or last_seating < start_time or last_seating > end_time
        or cardinality(weekdays) = 0 or not weekdays <@ array[0,1,2,3,4,5,6]::smallint[]
        or array_position(weekdays, null) is not null))
      or exists (select 1 from public.shifts s cross join lateral unnest(s.weekdays) d
        where s.restaurant_id = _restaurant_id group by d having count(*) > 1)
    then raise exception 'invalid_hours'; end if;
  end if;

  if _special_days is not null then
    if jsonb_typeof(_special_days) <> 'array' then raise exception 'invalid_hours'; end if;
    delete from public.special_days where restaurant_id = _restaurant_id;
    insert into public.special_days (restaurant_id, day, closed, note, closed_periods)
    select _restaurant_id, x.day, coalesce(x.closed, true), coalesce(x.note, ''), coalesce(x.closed_periods, '[]'::jsonb)
    from jsonb_to_recordset(_special_days) as x(day date, closed boolean, note text, closed_periods jsonb);
  end if;
end $$;
revoke all on function public.save_opening_hours(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_opening_hours(uuid, jsonb, jsonb) to authenticated;