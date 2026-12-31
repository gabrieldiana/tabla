alter table public.restaurants add column public_review_links jsonb not null default '{"google":"","tripadvisor":""}';
alter table public.restaurants add constraint public_review_links_safe check(coalesce(public_review_links->>'google','')~'^(https://[^[:space:]]+)?$' and coalesce(public_review_links->>'tripadvisor','')~'^(https://[^[:space:]]+)?$');
create or replace function public.merge_guests(_target uuid,_source uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare t public.guests; s public.guests; labels uuid[];
begin
 if _target=_source then raise exception 'conflict'; end if;
 -- Stable lock order prevents opposite merges from deadlocking.
 perform 1 from public.guests where id in(_target,_source) order by id for update;
 select * into t from public.guests where id=_target;select * into s from public.guests where id=_source;
 if t.id is null or s.id is null or t.restaurant_id<>s.restaurant_id or not public.is_manager(t.restaurant_id) then raise exception 'Forbidden'; end if;
 update public.guests set marketing_consent=t.marketing_consent and s.marketing_consent where id=_target;
 update public.incidents a set payload=a.payload||jsonb_build_object('status','resolved','resolution','Consolidated during profile merge','resolvedAt',now()) where a.guest_id=_source and a.payload->>'status'='open' and exists(select 1 from public.incidents b where b.guest_id=_target and b.tag_id=a.tag_id and b.payload->>'status'='open');
 update public.reservations set guest_id=_target where guest_id=_source and restaurant_id=t.restaurant_id;
 update public.guest_notes set guest_id=_target where guest_id=_source and restaurant_id=t.restaurant_id;
 update public.reviews set guest_id=_target where guest_id=_source and restaurant_id=t.restaurant_id;
 update public.incidents set guest_id=_target,payload=payload||jsonb_build_object('guestId',_target) where guest_id=_source and restaurant_id=t.restaurant_id;
 select array_agg(tag_id) into labels from public.guest_tag_links where guest_id=_source;
 update public.guest_tags set guest_id=_target where guest_id=_source and restaurant_id=t.restaurant_id;
 insert into public.guest_tag_links(guest_id,tag_id) select _target,unnest(labels) on conflict do nothing;
 update public.review_actions set guest_id=_target,payload=payload||jsonb_build_object('guestId',_target) where guest_id=_source and restaurant_id=t.restaurant_id;
 update public.notification_outbox set guest_id=_target where guest_id=_source and restaurant_id=t.restaurant_id;
 update public.waitlist_entries set guest_id=_target where guest_id=_source and restaurant_id=t.restaurant_id;
 update public.pos_orders set guest_id=_target where guest_id=_source and restaurant_id=t.restaurant_id;
 delete from public.automation_sends a using public.automation_sends b where a.guest_id=_source and b.guest_id=_target and a.automation_id=b.automation_id and a.sent_for=b.sent_for;
 update public.automation_sends set guest_id=_target where guest_id=_source;
 delete from public.campaign_sends a using public.campaign_sends b where a.guest_id=_source and b.guest_id=_target and a.campaign_id=b.campaign_id and a.event_key=b.event_key;
 update public.campaign_sends set guest_id=_target where guest_id=_source and restaurant_id=t.restaurant_id;
 delete from public.guests where id=_source;
 return jsonb_build_object('targetId',_target);
end $$;
revoke all on function public.merge_guests(uuid,uuid) from public,anon;
grant execute on function public.merge_guests(uuid,uuid) to authenticated;

create or replace function public.get_review_by_token(_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'restaurant', jsonb_build_object('name_am', rest.name_am, 'name_en', rest.name_en, 'name_ru', rest.name_ru,
                                     'slug', rest.slug, 'logo_url', rest.logo_url, 'phone', rest.phone, 'public_review_links', rest.public_review_links),
    'starts_at', r.starts_at, 'party_size', r.party_size, 'guest_first_name', g.first_name,
    'state', case public._review_state(r) when 'none' then 'expired' else public._review_state(r) end,
    'review', public._review_json(r.id))
    from public.review_links l
    join public.reservations r on r.id = l.reservation_id
    join public.restaurants rest on rest.id = r.restaurant_id
    join public.guests g on g.id = r.guest_id
   where _token ~ '^[0-9a-f]{32}$' and l.token_hash = public._token_hash(_token) and not rest.suspended
$$;
revoke all on function public.get_review_by_token(text) from public;
grant execute on function public.get_review_by_token(text) to anon, authenticated;

