-- Manual assignment accepts any capacity; keep membership and overlap enforcement.
create or replace function public.move_reservation(_id uuid, _starts_at timestamptz, _duration int, _table_ids uuid[], _party int default null)
returns public.reservations language plpgsql security definer set search_path = public as $$
declare x public.reservations; len interval; tables uuid[]; old_tables uuid[];
begin
  select * into x from public.reservations where id = _id for update;
  if not found or not public.is_member(x.restaurant_id) then raise exception 'not_found'; end if;
  select array_agg(table_id) into old_tables from public.reservation_tables where reservation_id = _id;
  if _table_ids is not null then
    if cardinality(_table_ids) = 0 or cardinality(_table_ids) <> (select count(distinct t) from unnest(_table_ids) t)
       or exists (select 1 from unnest(_table_ids) t where not exists (
         select 1 from public.dining_tables d where d.id = t and d.restaurant_id = x.restaurant_id and d.active
       )) then raise exception 'not_found'; end if;
    -- Lock in a stable order; exclusion constraints still protect the final write.
    perform 1 from public.dining_tables where id = any(_table_ids) order by id for update;
  end if;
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
  if _table_ids is not null and x.status = 'seated' then
    insert into public.table_live_status (table_id, restaurant_id, status, since)
    select t, x.restaurant_id, 'seated'::public.table_status, now()
      from unnest(tables) t where not (t = any(coalesce(old_tables, '{}'::uuid[])))
    on conflict (table_id) do update set status = excluded.status, since = now();
    insert into public.table_live_status (table_id, restaurant_id, status, since)
    select t, x.restaurant_id, 'available'::public.table_status, now()
      from unnest(old_tables) t where not (t = any(tables))
    on conflict (table_id) do update set status = excluded.status, since = now();
  end if;
  return x;
end $$;

revoke all on function public.move_reservation(uuid, timestamptz, int, uuid[], int) from public, anon;
grant execute on function public.move_reservation(uuid, timestamptz, int, uuid[], int) to authenticated;
