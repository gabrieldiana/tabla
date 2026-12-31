-- Restaurants register themselves on the business page (/business).
-- The browser signs the owner up with Supabase Auth and stores the basic details in user metadata;
-- register_restaurant() then creates the restaurant and the owner membership on the first signed-in visit
-- (right away, or after the owner confirms their email). Only the signed-in user's own metadata is read.

-- New restaurants get one opening-to-closing schedule per day (no lunch/dinner split).
create or replace function public.on_restaurant_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_restaurant_defaults(new.id);
  delete from public.shifts where restaurant_id = new.id;
  insert into public.shifts (restaurant_id, name_am, name_en, name_ru, start_time, end_time, last_seating, interval_minutes, max_covers_per_slot, sort, weekdays)
  values (new.id, 'Աշխատանքային ժամեր', 'Opening hours', 'Часы работы', '12:00', '23:30', '22:00', 15, null, 0, '{0,1,2,3,4,5,6}');
  return new;
end $$;

create or replace function public.register_restaurant() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _meta jsonb;
  _email text;
  _name text;
  _owner text;
  _phone text;
  _lang text;
  _base text;
  _slug text;
  _i int := 1;
  _existing uuid;
  _rid uuid;
begin
  if _uid is null then raise exception 'not_authenticated'; end if;

  -- Idempotent: a second call returns the restaurant this owner already has.
  select restaurant_id into _existing from public.restaurant_members where user_id = _uid order by created_at limit 1;
  if _existing is not null then return jsonb_build_object('restaurant_id', _existing, 'created', false); end if;

  select raw_user_meta_data, lower(email) into _meta, _email from auth.users where id = _uid;
  _name := left(trim(coalesce(_meta ->> 'restaurant_name', '')), 80);
  _owner := left(trim(coalesce(_meta ->> 'full_name', '')), 80);
  _phone := left(trim(coalesce(_meta ->> 'restaurant_phone', '')), 32);
  _lang := coalesce(_meta ->> 'language', 'am');
  if _lang not in ('am', 'en', 'ru') then _lang := 'am'; end if;
  if length(_name) < 2 then raise exception 'invalid_name'; end if;

  _base := lower(coalesce(_meta ->> 'restaurant_slug', ''));
  if _base !~ '^[a-z0-9][a-z0-9_-]{1,48}[a-z0-9]$' then
    _base := trim(both '_' from regexp_replace(lower(_name), '[^a-z0-9]+', '_', 'g'));
    if _base !~ '^[a-z0-9][a-z0-9_-]{1,48}[a-z0-9]$' then _base := 'restaurant'; end if;
  end if;
  _slug := _base;
  while exists (select 1 from public.restaurants where slug = _slug) loop
    _i := _i + 1;
    _slug := _base || '_' || _i;
  end loop;

  insert into public.restaurants (slug, name_am, name_en, name_ru, phone, email, default_lang)
  values (_slug, _name, _name, _name, _phone, coalesce(_email, ''), _lang::public.lang)
  returning id into _rid;

  insert into public.restaurant_members (restaurant_id, user_id, role, display_name, email)
  values (_rid, _uid, 'owner', _owner, coalesce(_email, ''));

  update public.profiles set full_name = _owner, language = _lang::public.lang where id = _uid and _owner <> '';

  return jsonb_build_object('restaurant_id', _rid, 'created', true);
end $$;

revoke all on function public.register_restaurant() from public, anon;
grant execute on function public.register_restaurant() to authenticated;
