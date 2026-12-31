-- Review eligibility follows actual departure, falling back for older visits.
create or replace function public._review_state(_r public.reservations, _now timestamptz default now()) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.reviews v where v.reservation_id = _r.id) then 'reviewed'
    when _r.status <> 'completed' then 'none'
    when _now < coalesce(_r.left_at,_r.ends_at) then 'not_yet'
    when _now > coalesce(_r.left_at,_r.ends_at) + interval '30 days' then 'expired'
    else 'open' end
$$;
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
 due:=coalesce(new.left_at,new.ends_at)+make_interval(hours=>(c.payload->>'offset')::int);
 insert into public.notification_outbox(restaurant_id,reservation_id,guest_id,channel,kind,send_at,body) values(new.restaurant_id,new.id,new.guest_id,new.notify_channel,'review',due,body);
 return new;
end $$;
