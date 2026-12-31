begin;
insert into auth.users(id,email) values('90000000-0000-0000-0000-000000000001','owner@hq.test'),('90000000-0000-0000-0000-000000000002','admin@hq.test');
insert into public.restaurants(id,slug,name_en) values('91000000-0000-0000-0000-000000000001','hq-test','HQ Test');
insert into public.restaurant_members(restaurant_id,user_id,role) values('91000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001','owner');
insert into public.user_roles(user_id,role) values('90000000-0000-0000-0000-000000000002','platform_admin');
set local role authenticated;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',true);
do $$ begin
  begin perform public.hq_restaurants(); raise exception 'owner got HQ'; exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
  begin perform public.hq_users(); raise exception 'owner got HQ users'; exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
  begin perform public.hq_save_settings('bad','bad'); raise exception 'owner changed settings'; exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
  begin perform public.hq_set_suspended('91000000-0000-0000-0000-000000000001',true); raise exception 'owner used HQ suspension'; exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
  begin update public.restaurants set suspended=true where id='91000000-0000-0000-0000-000000000001'; raise exception 'owner bypassed suspension'; exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
  assert (select count(*) from public.hq_platform_settings)=0,'owner can read HQ settings';
end $$;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000002',true);
select public.hq_save_settings('support@hq.test','');
select public.hq_update_restaurant('91000000-0000-0000-0000-000000000001','{"am":"Custom","en":"Custom","ru":"Custom"}','hq_custom','hello@hq.test','');
select public.hq_set_suspended('91000000-0000-0000-0000-000000000001',true);
select public.hq_save_plan('{"id":"92000000-0000-0000-0000-000000000001","name":"Custom plan","priceAmd":null,"interval":"month","active":true}');
select public.hq_save_subscription('{"restaurantId":"91000000-0000-0000-0000-000000000001","planId":"92000000-0000-0000-0000-000000000001","status":"trial"}');
do $$ begin
  assert public.hq_get_settings()->>'support_email'='support@hq.test','settings missing';
  assert jsonb_array_length(public.hq_restaurants())>=1,'restaurant list missing';
  assert jsonb_array_length(public.hq_billing()->'plans')=1,'plan missing';
  assert jsonb_array_length(public.hq_activity())>=5,'audit entries missing';
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.hq_restaurants(); raise exception 'anon got HQ'; exception when insufficient_privilege then null; end;
  begin perform public.hq_get_settings(); raise exception 'anon got settings'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
