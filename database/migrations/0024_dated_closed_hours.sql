-- Date exceptions supplement the single weekly opening schedule.
alter table public.special_days add column closed_periods jsonb not null default '[]'::jsonb;

create function public._valid_closed_periods(_periods jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
begin
  if jsonb_typeof(_periods) <> 'array' then return false; end if;
  return not exists (
    select 1 from jsonb_array_elements(_periods) p
    where jsonb_typeof(p) <> 'object'
       or coalesce(p->>'start', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(p->>'end', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or (p->>'start') >= (p->>'end')
  );
end $$;
alter table public.special_days add constraint special_days_valid_closed_periods check (public._valid_closed_periods(closed_periods));

create function public._closure_overlaps(_restaurant_id uuid, _starts_at timestamptz, _ends_at timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.special_days d join public.restaurants r on r.id = d.restaurant_id
    where d.restaurant_id = _restaurant_id and (
      (d.closed and (_starts_at at time zone r.timezone) < d.day + interval '1 day'
                and (_ends_at at time zone r.timezone) > d.day::timestamp)
      or (not d.closed and exists (
        select 1 from jsonb_array_elements(d.closed_periods) p
        where (_starts_at at time zone r.timezone) < d.day + (p->>'end')::time
          and (_ends_at at time zone r.timezone) > d.day + (p->>'start')::time
      ))
    )
  );
$$;
revoke all on function public._closure_overlaps(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- All creation paths (public, staff and waitlist seating) and moved bookings share this guard.
-- Adding a closure never edits or cancels existing bookings.
create function public._guard_dated_closures() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('confirmed', 'seated') and public._closure_overlaps(new.restaurant_id, new.starts_at, new.ends_at) then
    raise exception 'closed';
  end if;
  return new;
end $$;
revoke all on function public._guard_dated_closures() from public, anon, authenticated;
create trigger reservations_dated_closures before insert or update of starts_at, ends_at, restaurant_id on public.reservations
for each row execute function public._guard_dated_closures();
