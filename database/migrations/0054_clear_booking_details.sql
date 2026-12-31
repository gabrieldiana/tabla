-- A booking note or occasion could never be removed: null and "clear it" looked the same.
-- Now null keeps the stored value and an empty string clears it.
create or replace function public.update_reservation_details(_id uuid, _requests text, _occasion text,
  _channel public.notify_channel, _guest_confirmed boolean)
returns void language plpgsql security definer set search_path = public as $$
declare x public.reservations;
begin
  select * into x from public.reservations where id = _id;
  if not found or not public.is_member(x.restaurant_id) then raise exception 'not_found'; end if;
  update public.reservations set
    requests = case when _requests is null then requests else nullif(trim(_requests), '') end,
    occasion = case when _occasion is null then occasion else nullif(trim(_occasion), '') end,
    notify_channel = coalesce(_channel, notify_channel),
    guest_confirmed = coalesce(_guest_confirmed, guest_confirmed)
  where id = _id;
end $$;
