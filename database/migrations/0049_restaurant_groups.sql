create table public.restaurant_groups(id uuid primary key default gen_random_uuid(),name text not null check(length(name) between 1 and 120),share_notes boolean not null default false,share_labels boolean not null default false,share_incidents boolean not null default false);
alter table public.restaurants add column group_id uuid references public.restaurant_groups on delete set null;
create index restaurants_group_idx on public.restaurants(group_id);
create table public.group_guests(group_id uuid not null references public.restaurant_groups on delete cascade,phone_e164 text not null,guest_id uuid not null references public.guests on delete cascade,primary key(group_id,guest_id));
create index group_guests_phone_idx on public.group_guests(group_id,phone_e164);
alter table public.restaurant_groups enable row level security;alter table public.group_guests enable row level security;
-- There are deliberately no direct group-guest policies: reads use the controlled projection below.
create policy "platform group reads" on public.restaurant_groups for select to authenticated using(public.is_platform_admin());
grant select on public.restaurant_groups to authenticated;grant all on public.restaurant_groups,public.group_guests to service_role;
-- Group membership cannot be changed through restaurant-owner profile updates.
create function public._guard_restaurant_group() returns trigger language plpgsql security definer set search_path=public as $$begin if new.group_id is distinct from old.group_id and auth.uid() is not null and not public.is_platform_admin() then raise exception 'forbidden';end if;return new;end $$;
create trigger restaurant_group_guard before update of group_id on public.restaurants for each row execute function public._guard_restaurant_group();
create function public._sync_group_guest() returns trigger language plpgsql security definer set search_path=public as $$begin
 delete from public.group_guests where guest_id=new.id;
 insert into public.group_guests(group_id,phone_e164,guest_id) select r.group_id,new.phone_e164,new.id from public.restaurants r where r.id=new.restaurant_id and r.group_id is not null and new.phone_e164 is not null;
 return new;
end $$;
create trigger group_guest_sync after insert or update of phone_e164,restaurant_id on public.guests for each row execute function public._sync_group_guest();
create function public.list_my_branches() returns jsonb language sql stable security definer set search_path=public as $$select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',jsonb_build_object('am',r.name_am,'en',r.name_en,'ru',r.name_ru),'role',m.role,'groupId',r.group_id) order by r.created_at),'[]') from public.restaurants r join public.restaurant_members m on m.restaurant_id=r.id and m.user_id=auth.uid()$$;
create function public.get_restaurant_group(_restaurant_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare g public.restaurant_groups;begin
 if not public.is_member(_restaurant_id) then raise exception 'forbidden';end if;select g1.* into g from public.restaurant_groups g1 join public.restaurants r on r.group_id=g1.id where r.id=_restaurant_id;if not found then return null;end if;
 return jsonb_build_object('id',g.id,'name',g.name,'sharing',jsonb_build_object('notes',g.share_notes,'labels',g.share_labels,'incidents',g.share_incidents));
end $$;
create function public.save_group_sharing(_restaurant_id uuid,_sharing jsonb) returns void language plpgsql security definer set search_path=public as $$begin
 if public.member_role(_restaurant_id) is distinct from 'owner'::public.member_role and not public.is_platform_admin() then raise exception 'forbidden';end if;
 update public.restaurant_groups set share_notes=coalesce((_sharing->>'notes')::boolean,false),share_labels=coalesce((_sharing->>'labels')::boolean,false),share_incidents=coalesce((_sharing->>'incidents')::boolean,false) where id=(select group_id from public.restaurants where id=_restaurant_id);if not found then raise exception 'not_found';end if;
end $$;
create function public.list_group_guests(_restaurant_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare policy public.restaurant_groups;begin
 if not public.is_member(_restaurant_id) then raise exception 'forbidden';end if;select g.* into policy from public.restaurant_groups g join public.restaurants r on r.group_id=g.id where r.id=_restaurant_id;if not found then return '[]';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('phone',phones.phone_e164,'name',(select trim(first_name||' '||last_name) from public.guests where phone_e164=phones.phone_e164 and restaurant_id in(select id from public.restaurants where group_id=policy.id) order by created_at limit 1),'branches',coalesce((select jsonb_agg(jsonb_build_object('restaurantId',r.id,'name',jsonb_build_object('am',r.name_am,'en',r.name_en,'ru',r.name_ru),'visits',(select count(*) from public.reservations v where v.guest_id=g.id and v.status='completed'),'lastVisit',(select max(starts_at) from public.reservations v where v.guest_id=g.id and v.status='completed'),'vip',policy.share_labels and exists(select 1 from public.guest_tag_links l join public.guest_tags t on t.id=l.tag_id where l.guest_id=g.id and lower(t.name_en)='vip'),'notes',case when policy.share_notes then coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'guestId',n.guest_id,'body',n.body,'pinned',n.pinned,'author',n.author_name,'createdAt',n.created_at)) from public.guest_notes n where n.guest_id=g.id),'[]') else '[]'::jsonb end,'labels',case when policy.share_labels then coalesce((select jsonb_agg(coalesce(nullif(t.name_en,''),t.name_am)) from public.guest_tag_links l join public.guest_tags t on t.id=l.tag_id where l.guest_id=g.id),'[]') else '[]'::jsonb end,'incidents',case when policy.share_incidents then coalesce((select jsonb_agg(i.payload->>'description') from public.incidents i where i.guest_id=g.id),'[]') else '[]'::jsonb end)) from public.guests g join public.restaurants r on r.id=g.restaurant_id where r.group_id=policy.id and g.phone_e164=phones.phone_e164),'[]'))) from(select distinct phone_e164 from public.guests where phone_e164 is not null and restaurant_id in(select id from public.restaurants where group_id=policy.id))phones),'[]');
end $$;
create function public.list_group_reservations(_restaurant_id uuid,_from timestamptz,_to timestamptz) returns jsonb language plpgsql stable security definer set search_path=public as $$declare selected_group uuid;begin
 if not public.is_member(_restaurant_id) then raise exception 'forbidden';end if;select r.group_id into selected_group from public.restaurants r where r.id=_restaurant_id;
 if selected_group is null then return '[]';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'restaurant_id',v.restaurant_id,'guest_id',v.guest_id,'party_size',v.party_size,'starts_at',v.starts_at,'ends_at',v.ends_at,'status',v.status,'source',v.source,'entry_channel',v.entry_channel,'notify_channel',v.notify_channel,'spend_amd',v.spend_amd,'created_at',v.created_at,'seated_at',v.seated_at,'left_at',v.left_at)) from public.reservations v join public.restaurants r on r.id=v.restaurant_id where r.group_id=selected_group and v.starts_at>=_from and v.starts_at<_to),'[]');
end $$;
create function public.hq_create_restaurant_group(_name text,_restaurant_ids uuid[]) returns uuid language plpgsql security definer set search_path=public as $$declare created_group uuid;begin
 if not public.is_platform_admin() then raise exception 'forbidden';end if;if cardinality(_restaurant_ids)<2 or length(trim(_name))<1 then raise exception 'invalid_name';end if;
 if exists(select 1 from unnest(_restaurant_ids) id where not exists(select 1 from public.restaurants r where r.id=id and r.group_id is null)) then raise exception 'conflict';end if;
 insert into public.restaurant_groups(name) values(trim(_name)) returning id into created_group;
 update public.restaurants set group_id=created_group where id=any(_restaurant_ids);
 insert into public.group_guests(group_id,phone_e164,guest_id) select created_group,g.phone_e164,g.id from public.guests g where g.restaurant_id=any(_restaurant_ids) and g.phone_e164 is not null;
 return created_group;
end $$;
revoke all on function public._sync_group_guest(),public._guard_restaurant_group(),public.list_my_branches(),public.get_restaurant_group(uuid),public.save_group_sharing(uuid,jsonb),public.list_group_guests(uuid),public.list_group_reservations(uuid,timestamptz,timestamptz),public.hq_create_restaurant_group(text,uuid[]) from public,anon,authenticated;
grant execute on function public.list_my_branches(),public.get_restaurant_group(uuid),public.save_group_sharing(uuid,jsonb),public.list_group_guests(uuid),public.list_group_reservations(uuid,timestamptz,timestamptz),public.hq_create_restaurant_group(text,uuid[]) to authenticated;
