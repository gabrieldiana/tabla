-- Owner-configured structure. Existing connections remain active until explicitly disabled.
alter table public.restaurant_groups add column has_branches boolean not null default true, add column belongs_to_group boolean not null default false;
create or replace function public.get_restaurant_group(_restaurant_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare g public.restaurant_groups;begin
 if not public.is_member(_restaurant_id) then raise exception 'forbidden';end if;
 select g1.* into g from public.restaurant_groups g1 join public.restaurants r on r.group_id=g1.id where r.id=_restaurant_id;if not found then return null;end if;
 return jsonb_build_object('id',g.id,'name',g.name,'hasBranches',g.has_branches,'belongsToGroup',g.belongs_to_group,'restaurantIds',(select jsonb_agg(id order by id) from public.restaurants where group_id=g.id),'sharing',jsonb_build_object('notes',g.share_notes,'labels',g.share_labels,'incidents',g.share_incidents));
end $$;
-- Never allow an owner to attach a venue they do not own or to take over someone else's group.
create or replace function public._guard_restaurant_group() returns trigger language plpgsql security definer set search_path=public as $$begin
 if new.group_id is not distinct from old.group_id or auth.uid() is null or public.is_platform_admin() then return new;end if;
 if public.member_role(new.id) is distinct from 'owner'::public.member_role or exists(select 1 from public.restaurants r where (r.group_id=old.group_id or r.group_id=new.group_id) and public.member_role(r.id) is distinct from 'owner'::public.member_role) then raise exception 'forbidden';end if;return new;
end $$;
create function public.save_group_setup(_restaurant_id uuid,_setup jsonb) returns void language plpgsql security definer set search_path=public as $$declare selected_group uuid;ids uuid[];group_name text:=trim(coalesce(_setup->>'name',''));branches boolean:=coalesce((_setup->>'hasBranches')::boolean,false);belongs boolean:=coalesce((_setup->>'belongsToGroup')::boolean,false);begin
 if public.member_role(_restaurant_id) is distinct from 'owner'::public.member_role then raise exception 'forbidden';end if;
 select r.group_id into selected_group from public.restaurants r where r.id=_restaurant_id for update;
 if length(group_name)>120 or ((branches or belongs) and length(group_name)<1) then raise exception 'invalid_name';end if;
 select array_agg(value::uuid) into ids from jsonb_array_elements_text(coalesce(_setup->'restaurantIds','[]'));
 if ids is null or not(_restaurant_id=any(ids)) or cardinality(ids)<>(select count(distinct v) from unnest(ids) v) then raise exception 'invalid_name';end if;
 perform 1 from public.restaurant_groups where id=selected_group for update;
 perform 1 from public.restaurants where id=any(ids) or group_id=selected_group order by id for update;
 if exists(select 1 from unnest(ids) v where not exists(select 1 from public.restaurants r where r.id=v and public.member_role(r.id)='owner')) or exists(select 1 from public.restaurants r where r.group_id=selected_group and public.member_role(r.id) is distinct from 'owner'::public.member_role) then raise exception 'forbidden';end if;
 if exists(select 1 from public.restaurants r where r.id=any(ids) and r.group_id is not null and r.group_id is distinct from selected_group) then raise exception 'conflict';end if;
 if selected_group is null then
  if not branches and not belongs then return;end if;
  insert into public.restaurant_groups(name,has_branches,belongs_to_group) values(group_name,branches,belongs) returning id into selected_group;
 else
  update public.restaurant_groups set name=coalesce(nullif(group_name,''),name),has_branches=branches,belongs_to_group=belongs where id=selected_group;
 end if;
 update public.restaurants set group_id=null where group_id=selected_group and not(id=any(ids));
 update public.restaurants set group_id=selected_group where id=any(ids);
 delete from public.group_guests where group_id=selected_group;
 insert into public.group_guests(group_id,phone_e164,guest_id) select selected_group,g.phone_e164,g.id from public.guests g join public.restaurants r on r.id=g.restaurant_id where r.group_id=selected_group and g.phone_e164 is not null;
end $$;
-- Preserve the restricted projections while gating every path, not just the settings page.
alter function public.list_group_guests(uuid) rename to _group_guests_projection;
alter function public.list_group_reservations(uuid,timestamptz,timestamptz) rename to _group_reservations_projection;
revoke all on function public._group_guests_projection(uuid),public._group_reservations_projection(uuid,timestamptz,timestamptz) from public,anon,authenticated;
create function public.list_group_guests(_restaurant_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 if not public.is_member(_restaurant_id) then raise exception 'forbidden';end if;
 if not exists(select 1 from public.restaurants r join public.restaurant_groups g on g.id=r.group_id where r.id=_restaurant_id and (g.has_branches or g.belongs_to_group)) then return '[]';end if;
 return public._group_guests_projection(_restaurant_id);
end $$;
create function public.list_group_reservations(_restaurant_id uuid,_from timestamptz,_to timestamptz) returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 if not public.is_member(_restaurant_id) then raise exception 'forbidden';end if;
 if not exists(select 1 from public.restaurants r join public.restaurant_groups g on g.id=r.group_id where r.id=_restaurant_id and (g.has_branches or g.belongs_to_group)) then return '[]';end if;
 return public._group_reservations_projection(_restaurant_id,_from,_to);
end $$;
revoke all on function public.save_group_setup(uuid,jsonb),public.list_group_guests(uuid),public.list_group_reservations(uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.save_group_setup(uuid,jsonb),public.list_group_guests(uuid),public.list_group_reservations(uuid,timestamptz,timestamptz) to authenticated;
