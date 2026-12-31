-- Scratch database only: everything rolls back.
begin;
insert into public.restaurants (id, slug, name_en) values
('96000000-0000-0000-0000-000000000001', 'team-test', 'Team test'),
('96000000-0000-0000-0000-000000000002', 'team-other', 'Other restaurant');
insert into auth.users (id, email) values
('96000000-0000-0000-0000-0000000000aa', 'owner@team.test'),
('96000000-0000-0000-0000-0000000000bb', 'outsider@team.test');
insert into public.restaurant_members (restaurant_id, user_id, role, display_name, email) values
('96000000-0000-0000-0000-000000000001', '96000000-0000-0000-0000-0000000000aa', 'owner', 'Owner', 'owner@team.test');
create temporary table ids (manager uuid) on commit drop;
grant all on ids to authenticated;
select set_config('request.jwt.claims', '{"sub":"96000000-0000-0000-0000-0000000000aa","role":"authenticated"}', true);
set local role authenticated;
do $$
declare rid uuid := '96000000-0000-0000-0000-000000000001'; manager uuid;
begin
  manager := public.add_team_member(rid, 'Manager', ' Manager@Team.test ', 'temporary-1', 'manager');
  insert into ids values (manager);
  assert exists(select 1 from public.restaurant_members where user_id = manager and role = 'manager' and email = 'manager@team.test'), 'member stored';
  begin perform public.add_team_member(rid, 'X', 'outsider@team.test', 'temporary-1', 'host'); raise exception 'expected denial';
  exception when raise_exception then if sqlerrm <> 'email_taken' then raise; end if; end;
  begin perform public.add_team_member(rid, 'X', 'second@team.test', 'temporary-1', 'owner'); raise exception 'expected denial';
  exception when raise_exception then if sqlerrm <> 'forbidden' then raise; end if; end;
  begin perform public.add_team_member('96000000-0000-0000-0000-000000000002', 'X', 'third@team.test', 'temporary-1', 'host'); raise exception 'expected denial';
  exception when raise_exception then if sqlerrm <> 'forbidden' then raise; end if; end;
  delete from public.restaurant_members where user_id = manager;
  assert public.add_team_member(rid, 'Manager again', 'manager@team.test', 'temporary-2', 'manager') = manager, 'removed member can be re-added';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', (select manager from ids), 'role', 'authenticated')::text, true);
do $$
declare rid uuid := '96000000-0000-0000-0000-000000000001'; changed int;
begin
  update public.restaurant_members set role = 'host' where restaurant_id = rid and role = 'owner';
  get diagnostics changed = row_count;
  assert changed = 0, 'manager cannot demote the owner';
  delete from public.restaurant_members where restaurant_id = rid and role = 'owner';
  get diagnostics changed = row_count;
  assert changed = 0, 'manager cannot remove the owner';
end $$;
reset role;
do $$ begin
  assert (select encrypted_password = extensions.crypt('temporary-2', encrypted_password) from auth.users where email = 'manager@team.test'), 'password stored hashed';
  assert not has_function_privilege('anon', 'public.add_team_member(uuid,text,text,text,public.member_role,public.lang)', 'execute'), 'anonymous denied';
end $$;
rollback;
