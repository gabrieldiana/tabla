-- Who can see what. Every restaurant-scoped table is limited to that restaurant's team (RLS);
-- the platform admin (you) sees everything. Guests never get direct table access: the public
-- booking page only uses the security-definer functions in 0010.

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'platform_admin')
$$;

create or replace function public.member_role(_restaurant_id uuid) returns public.member_role
language sql stable security definer set search_path = public as $$
  select role from public.restaurant_members where restaurant_id = _restaurant_id and user_id = auth.uid()
$$;

create or replace function public.is_member(_restaurant_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or public.member_role(_restaurant_id) is not null
$$;

create or replace function public.is_manager(_restaurant_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or public.member_role(_restaurant_id) in ('owner', 'manager')
$$;

-- Anonymous visitors get nothing from tables directly.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- Enable RLS everywhere.
do $$
declare t text;
begin
  foreach t in array array[
    'restaurants','profiles','user_roles','restaurant_members','shifts','special_days','booking_settings',
    'turn_time_rules','notification_settings','zones','dining_tables','table_combinations',
    'table_combination_members','table_live_status','table_status_events','guests','guest_tags',
    'guest_tag_links','guest_notes','reservations','reservation_tables','waitlist_entries','payments',
    'pos_orders','reviews','message_templates','notification_outbox','message_replies','automations',
    'automation_sends','media_uploads','guest_imports','activity_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Team can read; managers (owner/manager) change configuration.
do $$
declare t text;
begin
  foreach t in array array[
    'shifts','special_days','booking_settings','turn_time_rules','notification_settings','zones',
    'dining_tables','table_combinations','message_templates','automations','guest_tags'
  ] loop
    execute format('create policy "%1$s: team reads" on public.%1$I for select to authenticated using (public.is_member(restaurant_id))', t);
    execute format('create policy "%1$s: managers write" on public.%1$I for all to authenticated using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id))', t);
  end loop;
end $$;

-- Everyone on the team (hosts included) works with guests, notes, the waitlist and live floor.
do $$
declare t text;
begin
  foreach t in array array['guests','guest_notes','waitlist_entries','table_live_status','table_status_events'] loop
    execute format('create policy "%1$s: team reads" on public.%1$I for select to authenticated using (public.is_member(restaurant_id))', t);
    execute format('create policy "%1$s: team writes" on public.%1$I for all to authenticated using (public.is_member(restaurant_id)) with check (public.is_member(restaurant_id))', t);
  end loop;
end $$;

-- Read-only for the team; written by booking functions, triggers or edge functions (service role).
do $$
declare t text;
begin
  foreach t in array array['reservations','reservation_tables','notification_outbox','message_replies','payments','pos_orders','reviews','guest_imports'] loop
    execute format('create policy "%1$s: team reads" on public.%1$I for select to authenticated using (public.is_member(restaurant_id))', t);
  end loop;
end $$;

create policy "media: team reads" on public.media_uploads for select to authenticated using (public.is_member(restaurant_id));
create policy "media: team uploads" on public.media_uploads for insert to authenticated with check (public.is_member(restaurant_id));
create policy "media: managers delete" on public.media_uploads for delete to authenticated using (public.is_manager(restaurant_id));

create policy "activity: managers read" on public.activity_log for select to authenticated using (public.is_manager(restaurant_id));

create policy "restaurants: team reads" on public.restaurants for select to authenticated using (public.is_member(id));
create policy "restaurants: managers update" on public.restaurants for update to authenticated using (public.is_manager(id)) with check (public.is_manager(id));
create policy "restaurants: platform creates" on public.restaurants for insert to authenticated with check (public.is_platform_admin());
create policy "restaurants: platform deletes" on public.restaurants for delete to authenticated using (public.is_platform_admin());

create policy "members: team reads" on public.restaurant_members for select to authenticated using (public.is_member(restaurant_id));
-- Only an owner (or the platform) can hand out the owner role.
create policy "members: managers manage" on public.restaurant_members for all to authenticated
  using (public.is_manager(restaurant_id))
  with check (public.is_manager(restaurant_id) and (role <> 'owner' or public.member_role(restaurant_id) = 'owner' or public.is_platform_admin()));

create policy "profiles: self and teammates read" on public.profiles for select to authenticated using (
  id = auth.uid() or public.is_platform_admin() or exists (
    select 1 from public.restaurant_members a join public.restaurant_members b on a.restaurant_id = b.restaurant_id
     where a.user_id = auth.uid() and b.user_id = profiles.id));
create policy "profiles: self updates" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "user_roles: self reads" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.is_platform_admin());

create policy "combination members: team reads" on public.table_combination_members for select to authenticated using (
  exists (select 1 from public.table_combinations c where c.id = combination_id and public.is_member(c.restaurant_id)));
create policy "combination members: managers write" on public.table_combination_members for all to authenticated
  using (exists (select 1 from public.table_combinations c where c.id = combination_id and public.is_manager(c.restaurant_id)))
  with check (exists (select 1 from public.table_combinations c where c.id = combination_id and public.is_manager(c.restaurant_id)));

create policy "tag links: team reads" on public.guest_tag_links for select to authenticated using (
  exists (select 1 from public.guests g where g.id = guest_id and public.is_member(g.restaurant_id)));
create policy "tag links: team writes" on public.guest_tag_links for all to authenticated
  using (exists (select 1 from public.guests g where g.id = guest_id and public.is_member(g.restaurant_id)))
  with check (exists (select 1 from public.guests g join public.guest_tags t on t.id = tag_id
                       where g.id = guest_id and t.restaurant_id = g.restaurant_id and public.is_member(g.restaurant_id)));

create policy "automation sends: team reads" on public.automation_sends for select to authenticated using (
  exists (select 1 from public.automations a where a.id = automation_id and public.is_member(a.restaurant_id)));

grant select on public.guest_stats to authenticated;
