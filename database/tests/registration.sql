-- Self-registration from the business page: run on a scratch database after all migrations.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
  ('93000000-0000-0000-0000-000000000001','Owner@Reg.test','{"full_name":"Ani Owner","restaurant_name":"Արենի Հաուս","restaurant_phone":"+37491000000","restaurant_slug":"areni_haus","language":"en"}'),
  ('93000000-0000-0000-0000-000000000002','second@reg.test','{"full_name":"Second","restaurant_name":"Areni Haus","restaurant_slug":"areni_haus"}'),
  ('93000000-0000-0000-0000-000000000003','bad@reg.test','{"full_name":"Bad","restaurant_name":"x","restaurant_slug":"Bad Slug!"}');
insert into public.profiles(id) values ('93000000-0000-0000-0000-000000000001') on conflict do nothing;
set local role authenticated;
select set_config('request.jwt.claim.sub','93000000-0000-0000-0000-000000000001',true);
do $$
declare r jsonb; again jsonb; rest record;
begin
  r := public.register_restaurant();
  assert (r->>'created')::boolean, 'first call should create the restaurant';
  again := public.register_restaurant();
  assert not (again->>'created')::boolean and again->>'restaurant_id' = r->>'restaurant_id', 'second call must return the same restaurant';
  select * into rest from public.restaurants where id = (r->>'restaurant_id')::uuid;
  assert rest.slug = 'areni_haus' and rest.name_en = 'Արենի Հաուս' and rest.email = 'owner@reg.test' and rest.default_lang = 'en', 'restaurant details';
  assert (select role from public.restaurant_members where restaurant_id = rest.id and user_id = auth.uid()) = 'owner', 'owner membership';
  assert (select count(*) from public.shifts where restaurant_id = rest.id) = 1, 'one opening schedule, no lunch/dinner split';
  assert (select count(*) from public.message_templates where restaurant_id = rest.id) > 0, 'defaults seeded';
end $$;
select set_config('request.jwt.claim.sub','93000000-0000-0000-0000-000000000002',true);
do $$ declare r jsonb; begin
  r := public.register_restaurant();
  assert (select slug from public.restaurants where id = (r->>'restaurant_id')::uuid) = 'areni_haus_2', 'taken link names get a number';
end $$;
select set_config('request.jwt.claim.sub','93000000-0000-0000-0000-000000000003',true);
do $$ begin
  begin perform public.register_restaurant(); raise exception 'short name accepted'; exception when raise_exception then if sqlerrm <> 'invalid_name' then raise; end if; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.register_restaurant(); raise exception 'anon registered'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'registration checks passed';
