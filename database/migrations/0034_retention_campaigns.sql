create table public.campaigns(id uuid primary key default gen_random_uuid(),restaurant_id uuid not null references public.restaurants(id) on delete cascade,payload jsonb not null,created_at timestamptz not null default now());
grant select on public.campaigns to authenticated;
grant all on public.campaigns to service_role;
revoke all on public.campaigns from anon;
alter table public.campaigns enable row level security;
create policy "campaigns managers read" on public.campaigns for select to authenticated using(public.is_manager(restaurant_id));
create index campaigns_rest_idx on public.campaigns(restaurant_id);
create table public.campaign_sends(id uuid primary key default gen_random_uuid(),restaurant_id uuid not null references public.restaurants(id) on delete cascade,campaign_id uuid not null references public.campaigns(id) on delete cascade,guest_id uuid not null references public.guests(id) on delete cascade,event_key text not null,channel public.notify_channel not null,body text not null,send_at timestamptz not null,status text not null default 'blocked' check(status in('blocked','scheduled','sent','failed','skipped')),unique(campaign_id,guest_id,event_key));
grant select on public.campaign_sends to authenticated;
grant all on public.campaign_sends to service_role;
revoke all on public.campaign_sends from anon;
alter table public.campaign_sends enable row level security;
create policy "campaign sends managers read" on public.campaign_sends for select to authenticated using(public.is_manager(restaurant_id));
create index campaign_sends_rest_idx on public.campaign_sends(restaurant_id,send_at);
create index campaign_sends_campaign_idx on public.campaign_sends(campaign_id);
create index campaign_sends_guest_idx on public.campaign_sends(guest_id);

create or replace function public.save_campaign(_restaurant_id uuid,_payload jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare i uuid:=coalesce(nullif(_payload->>'id','')::uuid,gen_random_uuid()); kind text:=_payload->>'kind'; days int:=(_payload->>'offset')::int; p jsonb;
begin
 if not public.is_manager(_restaurant_id) then raise exception 'Forbidden'; end if;
 if coalesce(length(trim(_payload->>'name')),0) not between 1 and 80 or kind not in('thankyou','birthday','anniversary','winback60','winback90','event') or days not between 0 and 365 or coalesce(_payload->>'channel','') not in('preferred','whatsapp','sms','email') or coalesce(_payload->>'sendTime','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or jsonb_typeof(_payload->'enabled')<>'boolean' then raise exception 'invalid_name'; end if;
 if kind in('birthday','anniversary') and days not between 7 and 14 or kind='winback60' and days<>60 or kind='winback90' and days<>90 then raise exception 'invalid_name'; end if;
 if kind='event' and (coalesce(_payload->>'eventDate','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(_payload->>'sendDate','') !~ '^\d{4}-\d{2}-\d{2}$' or (_payload->>'sendDate')::date > (_payload->>'eventDate')::date) then raise exception 'invalid_name'; end if;
 if not exists(select 1 from jsonb_each_text(_payload->'body') where length(trim(value)) between 1 and 2000) or exists(select 1 from jsonb_each_text(_payload->'body') where length(value)>2000) then raise exception 'invalid_name'; end if;
 if exists(select 1 from jsonb_array_elements_text(_payload->'tagIds') x where not exists(select 1 from public.guest_tags t where t.id::text=x and t.restaurant_id=_restaurant_id and t.category not in('incident','dietary'))) then raise exception 'not_found'; end if;
 if exists(select 1 from public.campaigns where id=i and restaurant_id<>_restaurant_id) then raise exception 'Forbidden'; end if;
 p:=_payload||jsonb_build_object('id',i,'restaurantId',_restaurant_id);
 insert into public.campaigns(id,restaurant_id,payload) values(i,_restaurant_id,p) on conflict(id) do update set payload=p;
 return p;
end $$;
revoke all on function public.save_campaign(uuid,jsonb) from public,anon;
grant execute on function public.save_campaign(uuid,jsonb) to authenticated;

-- SQL predicate used by the own-infrastructure queue. No browser-driven delivery.
create or replace function public.guest_in_segment(_guest uuid,_segment text,_now timestamptz default now()) returns boolean
language sql stable security invoker set search_path=public as $$
 select case when bs.automatic_guest_labels=false then _segment='all' else case _segment
 when 'all' then true when 'new' then s.visits=0
 when 'loyal' then s.loyal_visits>=coalesce((bs.auto_label_rules#>>'{loyal,minVisits}')::int,3) and not(s.visits>=coalesce((bs.auto_label_rules#>>'{lapsed,minVisits}')::int,3) and s.upcoming=0 and s.last_visit<=_now-make_interval(days=>coalesce((bs.auto_label_rules#>>'{lapsed,afterDays}')::int,90)))
 when 'at_risk' then coalesce((bs.auto_label_rules#>>'{atRisk,enabled}')::boolean,true) and s.visits>=coalesce((bs.auto_label_rules#>>'{atRisk,minVisits}')::int,3) and s.upcoming=0 and s.last_visit<=_now-make_interval(days=>coalesce((bs.auto_label_rules#>>'{atRisk,afterDays}')::int,60)) and s.last_visit>_now-make_interval(days=>coalesce((bs.auto_label_rules#>>'{lapsed,afterDays}')::int,90))
 when 'lapsed' then coalesce((bs.auto_label_rules#>>'{lapsed,enabled}')::boolean,true) and s.visits>=coalesce((bs.auto_label_rules#>>'{lapsed,minVisits}')::int,3) and s.upcoming=0 and s.last_visit<=_now-make_interval(days=>coalesce((bs.auto_label_rules#>>'{lapsed,afterDays}')::int,90))
 when 'top_spender' then coalesce((bs.auto_label_rules#>>'{topSpender,enabled}')::boolean,true) and s.visits>=coalesce((bs.auto_label_rules#>>'{topSpender,minVisits}')::int,3) and s.spend_top_share<coalesce((bs.auto_label_rules#>>'{topSpender,topPercent}')::int,10)/100.0
 when 'frequent_no_show' then coalesce((bs.auto_label_rules#>>'{frequentNoShow,enabled}')::boolean,true) and s.no_shows>=coalesce((bs.auto_label_rules#>>'{frequentNoShow,minTimes}')::int,2) and s.no_shows/greatest(1,s.visits+s.cancellations+s.no_shows)::numeric>=0.3
 when 'frequent_canceller' then coalesce((bs.auto_label_rules#>>'{frequentCanceller,enabled}')::boolean,true) and s.late_cancellations>=coalesce((bs.auto_label_rules#>>'{frequentCanceller,minTimes}')::int,2) and s.late_cancellations/greatest(1,s.visits+s.cancellations+s.no_shows)::numeric>=0.3
 when 'large_groups' then coalesce((bs.auto_label_rules#>>'{largeGroups,enabled}')::boolean,true) and s.large_group_visits>=coalesce((bs.auto_label_rules#>>'{largeGroups,minTimes}')::int,2)
 else false end end and coalesce((bs.auto_label_rules #>> array[case _segment when 'new' then 'newGuest' when 'loyal' then 'loyal' when 'at_risk' then 'atRisk' when 'lapsed' then 'lapsed' when 'top_spender' then 'topSpender' when 'frequent_no_show' then 'frequentNoShow' when 'frequent_canceller' then 'frequentCanceller' when 'large_groups' then 'largeGroups' else 'all' end,'enabled'])::boolean,true) from public.guest_stats s join public.booking_settings bs on bs.restaurant_id=s.restaurant_id where s.guest_id=_guest
$$;
revoke all on function public.guest_in_segment(uuid,text,timestamptz) from public,anon;
grant execute on function public.guest_in_segment(uuid,text,timestamptz) to authenticated,service_role;

create or replace function public.queue_crm_campaigns(_restaurant_id uuid,_now timestamptz default now()) returns integer
language plpgsql security definer set search_path=public as $$
declare c public.campaigns; rest public.restaurants; g record; kind text; off int; today date; event text; ch public.notify_channel; body text; queued int:=0; count_new int;
begin
 if auth.role()<>'service_role' and not public.is_manager(_restaurant_id) then raise exception 'Forbidden'; end if;
 select * into rest from public.restaurants where id=_restaurant_id;
 today:=(_now at time zone rest.timezone)::date;
 for c in select * from public.campaigns where restaurant_id=_restaurant_id and (payload->>'enabled')::boolean loop
  kind:=c.payload->>'kind'; off:=(c.payload->>'offset')::int;
  if kind='thankyou' then continue; end if; -- visit-completion trigger below handles it once.
  for g in select x.*,s.visits,s.upcoming,s.last_visit from public.guests x join public.guest_stats s on s.guest_id=x.id where x.restaurant_id=_restaurant_id and x.marketing_consent loop
   if kind in('birthday','anniversary') and (case kind when 'birthday' then g.birthday else g.anniversary end) is distinct from to_char(today+off,'MM-DD') then continue; end if;
   if kind in('winback60','winback90') and (g.visits<3 or g.upcoming>0 or g.last_visit is null or (g.last_visit at time zone rest.timezone)::date+off<>today) then continue; end if;
   if kind='event' then
    if (c.payload->>'sendDate')::date<>today then continue; end if;
    if jsonb_array_length(c.payload->'tagIds')>0 and not exists(select 1 from public.guest_tag_links l where l.guest_id=g.id and c.payload->'tagIds' ? l.tag_id::text) then continue; end if;
    if jsonb_array_length(c.payload->'segments')>0 and not exists(select 1 from jsonb_array_elements_text(c.payload->'segments') seg where public.guest_in_segment(g.id,seg,_now)) then continue; end if;
   end if;
   ch:=case when c.payload->>'channel'='preferred' then g.preferred_channel else (c.payload->>'channel')::public.notify_channel end;
   if (ch='email' and coalesce(g.email,'')='') or (ch<>'email' and coalesce(g.phone_e164,'')='') or not exists(select 1 from public.notification_settings n where n.restaurant_id=_restaurant_id and case ch when 'email' then n.email_enabled when 'sms' then n.sms_enabled else n.whatsapp_enabled end) then continue; end if;
   event:=case when kind in('winback60','winback90') then g.last_visit::text else today::text end;
   body:=coalesce(c.payload#>>array['body',g.language::text],c.payload#>>'{body,en}');
   body:=replace(replace(replace(replace(body,'{name}',g.first_name),'{restaurant}',case g.language when 'am' then rest.name_am when 'ru' then rest.name_ru else rest.name_en end),'{perk}',coalesce(c.payload#>>array['perk',g.language::text],'')),'{link}','/b/'||rest.slug);
   insert into public.campaign_sends(restaurant_id,campaign_id,guest_id,event_key,channel,body,send_at) values(_restaurant_id,c.id,g.id,event,ch,body,(today+(c.payload->>'sendTime')::time) at time zone rest.timezone) on conflict do nothing;
   get diagnostics count_new=row_count;queued:=queued+count_new;
  end loop;
 end loop;return queued;
end $$;
revoke all on function public.queue_crm_campaigns(uuid,timestamptz) from public,anon;
grant execute on function public.queue_crm_campaigns(uuid,timestamptz) to authenticated,service_role;
-- This queues BLOCKED records only. No scheduler or provider access is enabled here.

create or replace function public.seed_retention_campaigns(_restaurant_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare k text; i uuid; p jsonb;
begin
 foreach k in array array['thankyou','birthday','anniversary','winback60','winback90'] loop
 i:=gen_random_uuid();
 p:=jsonb_build_object('id',i,'restaurantId',_restaurant_id,'name',k,'kind',k,'enabled',true,'offset',case k when 'thankyou' then 3 when 'winback60' then 60 when 'winback90' then 90 else 14 end,'channel','preferred','body',jsonb_build_object('en','Hello {name}, thank you for choosing {restaurant}. {perk} {link}','am','Բարև, {name}։ Շնորհակալություն {restaurant} ընտրելու համար։ {perk} {link}','ru','Здравствуйте, {name}! Спасибо, что выбрали {restaurant}. {perk} {link}'),'perk',jsonb_build_object('en','','am','','ru',''),'tagIds','[]'::jsonb,'segments','[]'::jsonb,'eventDate','','sendDate','','sendTime','10:00');
 if not exists(select 1 from public.campaigns where restaurant_id=_restaurant_id and payload->>'kind'=k) then insert into public.campaigns(id,restaurant_id,payload) values(i,_restaurant_id,p); end if;
 end loop;
end $$;
revoke all on function public.seed_retention_campaigns(uuid) from public,anon,authenticated;
select public.seed_retention_campaigns(id) from public.restaurants;
create or replace function public.restaurant_crm_defaults() returns trigger language plpgsql security definer set search_path=public as $$ begin
 perform public.seed_retention_campaigns(new.id);
 insert into public.guest_tags(restaurant_id,name_en,name_am,name_ru,category,color) values
 (new.id,'Bad food','Սննդի վատ որակ','Плохая еда','incident','red'),(new.id,'Allergy missed','Ալերգիան հաշվի չի առնվել','Аллергия не учтена','incident','red'),(new.id,'In-person complaint','Տեղում բողոք','Жалоба на месте','incident','red'),(new.id,'Long wait','Երկար սպասում','Долгое ожидание','incident','red');
 return new;end $$;
revoke all on function public.restaurant_crm_defaults() from public,anon,authenticated;
create trigger restaurant_crm_defaults after insert on public.restaurants for each row execute function public.restaurant_crm_defaults();
-- Replace the existing visit-review trigger, so it does not queue a second review.
create or replace function public.queue_review_request() returns trigger
language plpgsql security definer set search_path=public as $$
declare c public.campaigns;g public.guests;rest public.restaurants;tok text;body text;due timestamptz;
begin
 if new.status<>'completed' or old.status='completed' then return new; end if;
 select * into c from public.campaigns where restaurant_id=new.restaurant_id and payload->>'kind'='thankyou' order by created_at limit 1;
 if c.id is null or not (c.payload->>'enabled')::boolean then return new; end if;
 select * into g from public.guests where id=new.guest_id;select * into rest from public.restaurants where id=new.restaurant_id;
 if exists(select 1 from public.review_links where reservation_id=new.id) or exists(select 1 from public.reviews where reservation_id=new.id) then return new; end if;
 if (new.notify_channel='email' and coalesce(g.email,'')='') or (new.notify_channel<>'email' and coalesce(g.phone_e164,'')='') or not exists(select 1 from public.notification_settings n where n.restaurant_id=new.restaurant_id and case new.notify_channel when 'email' then n.email_enabled when 'sms' then n.sms_enabled else n.whatsapp_enabled end) then return new; end if;
 tok:=replace(gen_random_uuid()::text,'-','');
 insert into public.review_links(token_hash,reservation_id,restaurant_id) values(public._token_hash(tok),new.id,new.restaurant_id);
 body:=coalesce(c.payload#>>array['body',g.language::text],c.payload#>>'{body,en}');
 body:=replace(replace(replace(replace(body,'{name}',g.first_name),'{restaurant}',case g.language when 'am' then rest.name_am when 'ru' then rest.name_ru else rest.name_en end),'{perk}',coalesce(c.payload#>>array['perk',g.language::text],'')),'{link}','/r/'||tok);
 due:=new.ends_at+make_interval(hours=>(c.payload->>'offset')::int);
 insert into public.notification_outbox(restaurant_id,reservation_id,guest_id,channel,kind,send_at,body) values(new.restaurant_id,new.id,new.guest_id,new.notify_channel,'review',due,body);
 return new;
end $$;

create or replace function public.queue_crm_batch(_offset integer default 0,_limit integer default 10) returns integer
language plpgsql security definer set search_path=public as $$ declare r record; total int:=0;begin
 if auth.role()<>'service_role' then raise exception 'Forbidden'; end if;
 for r in select id from public.restaurants where not suspended order by id offset greatest(0,_offset) limit least(10,greatest(1,_limit)) loop total:=total+public.queue_crm_campaigns(r.id);end loop;
 return total;end $$;
revoke all on function public.queue_crm_batch(integer,integer) from public,anon,authenticated;
grant execute on function public.queue_crm_batch(integer,integer) to service_role;

-- Suggested reusable labels: do not rename or remove the restaurant's existing labels.
insert into public.guest_tags(restaurant_id,name_en,name_am,name_ru,category,color)
select r.id,x.en,x.am,x.ru,x.category::public.tag_category,x.color::public.tag_color from public.restaurants r cross join (values
 ('Nut allergy','Ալերգիա ընկույզից','Аллергия на орехи','dietary','red'),('Vegan','Վեգան','Веган','dietary','red'),('Gluten-free','Առանց սնձանի','Без глютена','dietary','red'),
 ('Prefers terrace','Նախընտրում է տեռասը','Предпочитает террасу','preference','neutral'),('Window table','Պատուհանի մոտ սեղան','Стол у окна','preference','neutral'),('Loves dry Areni wine','Սիրում է չոր Արենի գինի','Любит сухое вино Арени','preference','blue'),
 ('VIP','VIP','VIP','status','blue'),('Influencer','Ինֆլյուենսեր','Инфлюенсер','status','blue')) x(en,am,ru,category,color)
where not exists(select 1 from public.guest_tags t where t.restaurant_id=r.id and t.name_en=x.en);
