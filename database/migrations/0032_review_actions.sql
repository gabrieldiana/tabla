alter table public.booking_settings add column review_alerts jsonb not null default '{"threshold":3,"roles":["owner","manager","host"],"email":false,"whatsapp":false}';
alter table public.booking_settings add constraint review_alerts_valid check(jsonb_typeof(review_alerts->'roles')='array' and (review_alerts->>'threshold')::int between 1 and 5 and review_alerts->'roles' <@ '["owner","manager","host"]'::jsonb);
create table public.review_actions(id uuid primary key default gen_random_uuid(),restaurant_id uuid not null references public.restaurants(id) on delete cascade,review_id uuid not null unique references public.reviews(id) on delete cascade,guest_id uuid not null references public.guests(id) on delete cascade,payload jsonb not null,created_at timestamptz not null default now());
grant select on public.review_actions to authenticated;
grant all on public.review_actions to service_role;
revoke all on public.review_actions from anon;
alter table public.review_actions enable row level security;
create policy "review actions team reads" on public.review_actions for select to authenticated using(public.is_member(restaurant_id));
create index review_actions_rest_idx on public.review_actions(restaurant_id,created_at desc);
create index review_actions_guest_idx on public.review_actions(guest_id);
create table public.staff_alert_outbox(id uuid primary key default gen_random_uuid(),restaurant_id uuid not null references public.restaurants(id) on delete cascade,review_id uuid not null references public.reviews(id) on delete cascade,user_id uuid not null,channel text not null check(channel in ('email','whatsapp')),destination text not null,payload jsonb not null,status text not null default 'blocked' check(status in('blocked','scheduled','sent','failed')),created_at timestamptz not null default now(),unique(review_id,user_id,channel));
grant select on public.staff_alert_outbox to authenticated;
grant all on public.staff_alert_outbox to service_role;
revoke all on public.staff_alert_outbox from anon;
alter table public.staff_alert_outbox enable row level security;
create policy "staff alerts managers read" on public.staff_alert_outbox for select to authenticated using(public.is_manager(restaurant_id));
create index staff_alerts_rest_idx on public.staff_alert_outbox(restaurant_id,created_at);
create index staff_alerts_review_idx on public.staff_alert_outbox(review_id);
create index staff_alerts_user_idx on public.staff_alert_outbox(user_id);

create or replace function public.low_review_alert() returns trigger
language plpgsql security definer set search_path=public as $$
declare settings jsonb; i uuid:=gen_random_uuid();
begin
 select review_alerts into settings from public.booking_settings where restaurant_id=new.restaurant_id;
 if new.rating>coalesce((settings->>'threshold')::int,3) then return new; end if;
 insert into public.review_actions(id,restaurant_id,review_id,guest_id,payload,created_at) values(i,new.restaurant_id,new.id,new.guest_id,jsonb_build_object('id',i,'restaurantId',new.restaurant_id,'reviewId',new.id,'guestId',new.guest_id,'status','todo','note','','handledBy','','read',false,'createdAt',new.created_at),new.created_at) on conflict(review_id) do nothing;
 -- No delivery here: workers must explicitly unblock after provider configuration.
 insert into public.staff_alert_outbox(restaurant_id,review_id,user_id,channel,destination,payload)
 select new.restaurant_id,new.id,m.user_id,x.channel,case x.channel when 'email' then m.email else p.phone end,jsonb_build_object('reviewId',new.id,'rating',new.rating,'action','/reviews?tab=actions')
 from public.restaurant_members m left join public.profiles p on p.id=m.user_id cross join (values('email'),('whatsapp')) x(channel)
 where m.restaurant_id=new.restaurant_id and settings->'roles' ? m.role::text and coalesce((settings->>x.channel)::boolean,false) and coalesce(case x.channel when 'email' then m.email else p.phone end,'')<>'' on conflict do nothing;
 return new;
end $$;
revoke all on function public.low_review_alert() from public,anon,authenticated;
create trigger review_recovery_action after insert on public.reviews for each row execute function public.low_review_alert();
-- Existing low reviews become actionable too, without sending historical notifications.
insert into public.review_actions(restaurant_id,review_id,guest_id,payload,created_at)
select r.restaurant_id,r.id,r.guest_id,jsonb_build_object('reviewId',r.id,'guestId',r.guest_id,'status','todo','note','','handledBy','','read',false,'createdAt',r.created_at),r.created_at from public.reviews r join public.booking_settings bs on bs.restaurant_id=r.restaurant_id where r.rating<=(bs.review_alerts->>'threshold')::int on conflict do nothing;
create or replace function public.update_review_action(_id uuid,_patch jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.review_actions; author text;
begin
 select * into a from public.review_actions where id=_id for update;
 if a.id is null or not public.is_member(a.restaurant_id) then raise exception 'Forbidden'; end if;
 if coalesce(_patch->>'status','') not in('todo','contacted','resolved') or coalesce(length(_patch->>'note'),0)>4000 or jsonb_typeof(_patch->'read')<>'boolean' then raise exception 'invalid_name'; end if;
 select display_name into author from public.restaurant_members where user_id=auth.uid() and restaurant_id=a.restaurant_id;
 a.payload:=a.payload||jsonb_build_object('status',_patch->>'status','note',coalesce(_patch->>'note',''),'read',_patch->'read','handledBy',coalesce(author,'Staff'));
 update public.review_actions set payload=a.payload where id=_id; return a.payload;
end $$;
revoke all on function public.update_review_action(uuid,jsonb) from public,anon;
grant execute on function public.update_review_action(uuid,jsonb) to authenticated;
