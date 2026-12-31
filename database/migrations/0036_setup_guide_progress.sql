-- Setup guide progress for each team member of each restaurant (welcome / open / done
-- and the steps they ticked). The preview keeps it in the browser; with your own
-- Supabase it can be saved here so it follows the owner to another device.
alter table public.restaurant_members
  add column if not exists setup_guide jsonb not null default '{"status":"done","checked":[]}';

alter table public.restaurant_members drop constraint if exists restaurant_members_setup_guide_valid;
alter table public.restaurant_members add constraint restaurant_members_setup_guide_valid check (
  jsonb_typeof(setup_guide) = 'object'
  and coalesce(setup_guide->>'status', '') in ('welcome', 'open', 'done')
  and jsonb_typeof(coalesce(setup_guide->'checked', '[]'::jsonb)) = 'array'
  and jsonb_array_length(coalesce(setup_guide->'checked', '[]'::jsonb)) <= 5
);

-- Each person saves only their own progress; it never changes restaurant data.
create or replace function public.save_setup_guide(_restaurant_id uuid, _state jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare step text;
begin
  if auth.uid() is null then raise exception 'Forbidden'; end if;
  for step in select jsonb_array_elements_text(coalesce(_state->'checked', '[]'::jsonb)) loop
    if step not in ('details', 'hours', 'tables', 'booking', 'link') then raise exception 'invalid_step'; end if;
  end loop;
  update public.restaurant_members
     set setup_guide = jsonb_build_object('status', _state->>'status', 'checked', coalesce(_state->'checked', '[]'::jsonb))
   where restaurant_id = _restaurant_id and user_id = auth.uid();
  if not found then raise exception 'Forbidden'; end if;
end $$;
revoke all on function public.save_setup_guide(uuid, jsonb) from public, anon;
grant execute on function public.save_setup_guide(uuid, jsonb) to authenticated;

-- New owners from register_restaurant() start with the welcome step.
create or replace function public.start_owner_setup_guide() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'owner' then new.setup_guide := '{"status":"welcome","checked":[]}'; end if;
  return new;
end $$;
revoke all on function public.start_owner_setup_guide() from public, anon, authenticated;
drop trigger if exists start_owner_setup_guide on public.restaurant_members;
create trigger start_owner_setup_guide before insert on public.restaurant_members
  for each row execute function public.start_owner_setup_guide();
