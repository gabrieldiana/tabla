-- Owners and managers add team members with a temporary password, and only owners can touch owner rows.

drop policy if exists "members: managers manage" on public.restaurant_members;
create policy "members: managers manage" on public.restaurant_members for all to authenticated
  using (public.is_manager(restaurant_id) and (role <> 'owner' or public.member_role(restaurant_id) = 'owner' or public.is_platform_admin()))
  with check (public.is_manager(restaurant_id) and (role <> 'owner' or public.member_role(restaurant_id) = 'owner' or public.is_platform_admin()));

create or replace function public.add_team_member(
  _restaurant_id uuid, _name text, _email text, _password text, _role public.member_role, _lang public.lang default 'am')
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  mail text := lower(btrim(coalesce(_email, '')));
  person text := btrim(coalesce(_name, ''));
  uid uuid;
  team_of text;
begin
  if not coalesce(public.is_manager(_restaurant_id), false) or _role not in ('manager', 'host') then raise exception 'forbidden'; end if;
  if person = '' or mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(coalesce(_password, '')) < 8 then raise exception 'invalid_name'; end if;

  select u.id, u.raw_app_meta_data ->> 'team_of' into uid, team_of from auth.users u where lower(u.email) = mail;
  if uid is not null then
    -- Only an account this restaurant created, and since removed, can be added again. Never take over anyone else's login.
    if team_of is distinct from _restaurant_id::text
       or exists (select 1 from public.restaurant_members m where m.user_id = uid)
       or exists (select 1 from public.user_roles r where r.user_id = uid) then
      raise exception 'email_taken';
    end if;
    update auth.users set encrypted_password = crypt(_password, gen_salt('bf')), updated_at = now() where id = uid;
    update public.profiles p set full_name = person, language = _lang where p.id = uid;
  else
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail, crypt(_password, gen_salt('bf')), now(),
            jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'team_of', _restaurant_id),
            jsonb_build_object('full_name', person, 'language', _lang), now(), now(), '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true), 'email', now(), now(), now());
  end if;

  insert into public.restaurant_members (restaurant_id, user_id, role, display_name, email)
  values (_restaurant_id, uid, _role, person, mail);
  return uid;
end $$;
revoke execute on function public.add_team_member(uuid, text, text, text, public.member_role, public.lang) from anon, public;
grant execute on function public.add_team_member(uuid, text, text, text, public.member_role, public.lang) to authenticated;
