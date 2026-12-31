-- tabla HQ belongs only to platform admins, never restaurant managers.
create table public.hq_platform_settings (
  id boolean primary key default true check (id), support_email text not null default '', support_phone text not null default ''
);
insert into public.hq_platform_settings(id) values(true);
create table public.hq_admin_activity (
  id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id) on delete set null,
  actor text not null, action text not null, restaurant_id uuid references public.restaurants(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.hq_pricing_plans (
  id uuid primary key, name text not null check (length(trim(name)) > 0), price_amd numeric check (price_amd >= 0),
  billing_interval text not null check (billing_interval in ('month','year')), active boolean not null default true
);
create table public.hq_subscriptions (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  plan_id uuid references public.hq_pricing_plans(id), status text not null default 'unassigned' check (status in ('unassigned','trial','active','past_due','paused'))
);
alter table public.hq_platform_settings enable row level security;
alter table public.hq_admin_activity enable row level security;
alter table public.hq_pricing_plans enable row level security;
alter table public.hq_subscriptions enable row level security;
create policy "hq settings admin reads" on public.hq_platform_settings for select to authenticated using(public.is_platform_admin());
create policy "hq activity admin reads" on public.hq_admin_activity for select to authenticated using(public.is_platform_admin());
create policy "hq plans admin reads" on public.hq_pricing_plans for select to authenticated using(public.is_platform_admin());
create policy "hq subscriptions admin reads" on public.hq_subscriptions for select to authenticated using(public.is_platform_admin());
grant select on public.hq_platform_settings, public.hq_admin_activity, public.hq_pricing_plans, public.hq_subscriptions to authenticated;

create function public._hq_check() returns void language plpgsql security definer set search_path=public as $$
begin if not public.is_platform_admin() then raise exception 'forbidden'; end if; end $$;
create function public._hq_log(_action text, _restaurant uuid default null) returns void language plpgsql security definer set search_path=public as $$
begin
  perform public._hq_check();
  insert into public.hq_admin_activity(actor_id,actor,action,restaurant_id)
  values(auth.uid(),coalesce(nullif((select full_name from public.profiles where id=auth.uid()),''),auth.uid()::text),_action,_restaurant);
end $$;
create function public._hq_restaurant_audit() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if TG_OP='UPDATE' and new.suspended is distinct from old.suspended and not public.is_platform_admin() then raise exception 'forbidden'; end if;
  if public.is_platform_admin() then
    perform public._hq_log(case when TG_OP='INSERT' then 'restaurant_created' when new.suspended is distinct from old.suspended then case when new.suspended then 'restaurant_suspended' else 'restaurant_activated' end else 'restaurant_updated' end,new.id);
  end if;
  return new;
end $$;
create trigger hq_restaurant_audit after insert or update on public.restaurants for each row execute function public._hq_restaurant_audit();

create function public.hq_restaurants() returns jsonb language plpgsql security definer set search_path=public as $$
begin perform public._hq_check(); return coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object(
  'reservations30d',(select count(*) from public.reservations b where b.restaurant_id=r.id and b.starts_at>=now()-interval '30 days' and b.starts_at<=now()),
  'guests',(select count(*) from public.guests g where g.restaurant_id=r.id),
  'tables',(select count(*) from public.dining_tables t where t.restaurant_id=r.id and t.active)) order by r.created_at desc)
  from public.restaurants r),'[]'::jsonb); end $$;
create function public.hq_users() returns jsonb language plpgsql security definer set search_path=public as $$
begin perform public._hq_check(); return coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(m.display_name,''),p.full_name),
  'email',m.email,'restaurant_id',r.id,'restaurant_name_am',r.name_am,'restaurant_name_en',r.name_en,'restaurant_name_ru',r.name_ru,'role',m.role) order by m.created_at desc)
  from public.restaurant_members m join public.restaurants r on r.id=m.restaurant_id left join public.profiles p on p.id=m.user_id),'[]'::jsonb); end $$;
create function public.hq_activity() returns jsonb language plpgsql security definer set search_path=public as $$
begin perform public._hq_check(); return coalesce((select jsonb_agg(to_jsonb(a)) from (select * from public.hq_admin_activity order by created_at desc limit 200) a),'[]'::jsonb); end $$;
create function public.hq_get_settings() returns jsonb language plpgsql security definer set search_path=public as $$
begin perform public._hq_check(); return (select to_jsonb(s) from public.hq_platform_settings s where id); end $$;
create function public.hq_save_settings(_email text,_phone text) returns void language plpgsql security definer set search_path=public as $$
begin perform public._hq_check(); update public.hq_platform_settings set support_email=_email,support_phone=_phone where id; perform public._hq_log('settings_updated'); end $$;
create function public.hq_update_restaurant(_id uuid,_name jsonb,_slug text,_email text,_phone text) returns void language plpgsql security definer set search_path=public as $$
begin perform public._hq_check();
  if coalesce(trim(_name->>'am'),'')='' and coalesce(trim(_name->>'en'),'')='' and coalesce(trim(_name->>'ru'),'')='' then raise exception 'invalid_name'; end if;
  update public.restaurants set name_am=_name->>'am',name_en=_name->>'en',name_ru=_name->>'ru',slug=_slug,email=_email,phone=_phone where id=_id;
  if not found then raise exception 'not_found'; end if;
end $$;
create function public.hq_set_suspended(_id uuid,_suspended boolean) returns void language plpgsql security definer set search_path=public as $$
begin perform public._hq_check(); update public.restaurants set suspended=_suspended where id=_id; if not found then raise exception 'not_found'; end if; end $$;
create function public.hq_billing() returns jsonb language plpgsql security definer set search_path=public as $$
begin perform public._hq_check(); return jsonb_build_object(
 'plans',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'priceAmd',price_amd,'interval',billing_interval,'active',active) order by name) from public.hq_pricing_plans),'[]'::jsonb),
 'subscriptions',coalesce((select jsonb_agg(jsonb_build_object('restaurantId',restaurant_id,'planId',plan_id,'status',status)) from public.hq_subscriptions),'[]'::jsonb)); end $$;
create function public.hq_save_plan(_plan jsonb) returns void language plpgsql security definer set search_path=public as $$
begin perform public._hq_check(); insert into public.hq_pricing_plans(id,name,price_amd,billing_interval,active)
 values((_plan->>'id')::uuid,_plan->>'name',(_plan->>'priceAmd')::numeric,_plan->>'interval',(_plan->>'active')::boolean)
 on conflict(id) do update set name=excluded.name,price_amd=excluded.price_amd,billing_interval=excluded.billing_interval,active=excluded.active;
 perform public._hq_log('plan_saved'); end $$;
create function public.hq_save_subscription(_subscription jsonb) returns void language plpgsql security definer set search_path=public as $$
begin perform public._hq_check(); insert into public.hq_subscriptions(restaurant_id,plan_id,status)
 values((_subscription->>'restaurantId')::uuid,(_subscription->>'planId')::uuid,_subscription->>'status')
 on conflict(restaurant_id) do update set plan_id=excluded.plan_id,status=excluded.status;
 perform public._hq_log('subscription_updated',(_subscription->>'restaurantId')::uuid); end $$;
-- Private helpers and all HQ calls refuse anonymous execution; each public call also checks its signed-in caller.
revoke all on function public._hq_check(),public._hq_log(text,uuid),public._hq_restaurant_audit() from public,anon,authenticated;
revoke all on function public.hq_restaurants(),public.hq_users(),public.hq_activity(),public.hq_get_settings(),public.hq_save_settings(text,text),public.hq_update_restaurant(uuid,jsonb,text,text,text),public.hq_set_suspended(uuid,boolean),public.hq_billing(),public.hq_save_plan(jsonb),public.hq_save_subscription(jsonb) from public,anon;
grant execute on function public.hq_restaurants(),public.hq_users(),public.hq_activity(),public.hq_get_settings(),public.hq_save_settings(text,text),public.hq_update_restaurant(uuid,jsonb,text,text,text),public.hq_set_suspended(uuid,boolean),public.hq_billing(),public.hq_save_plan(jsonb),public.hq_save_subscription(jsonb) to authenticated;
