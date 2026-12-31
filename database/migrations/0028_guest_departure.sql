-- Left is a completed visit, not a new booking status. Keep guest history while
-- atomically releasing the table assignments and live floor state.
create or replace function public.set_reservation_status(_id uuid, _status public.reservation_status)
returns public.reservations language plpgsql security definer set search_path = public as $$
declare x public.reservations;
begin
  select * into x from public.reservations where id = _id for update;
  if not found or not public.is_member(x.restaurant_id) then raise exception 'not_found'; end if;
  if x.status = _status then return x; end if;
  update public.reservations set status = _status,
         ends_at = case when _status = 'completed' and ends_at > now() and starts_at < now() then now() else ends_at end
   where id = _id returning * into x;
  -- sync_reservation_tables makes completed assignments inactive before the
  -- table-ready trigger runs. All tables of a merged booking are released.
  insert into public.table_live_status (table_id, restaurant_id, status, since)
  select rt.table_id, x.restaurant_id,
         case _status when 'seated' then 'seated'::public.table_status else 'available'::public.table_status end,
         now()
    from public.reservation_tables rt where rt.reservation_id = _id
  on conflict (table_id) do update set status = excluded.status, since = now();
  return x;
end $$;
revoke all on function public.set_reservation_status(uuid, public.reservation_status) from public, anon;
grant execute on function public.set_reservation_status(uuid, public.reservation_status) to authenticated;