-- Guest reviews after a visit (private to the restaurant) and optional guest accounts.
-- Review requests go out by the channel the booking used; the link authorises only that visit's review.
-- Guest accounts use Supabase phone sign-in (Authentication → Providers → Phone + an SMS provider;
-- Twilio can also deliver the code by WhatsApp). Accounts are never needed to book or review.

-- ---------- reviews ----------
alter table public.reviews
  add column food_rating smallint check (food_rating between 1 and 5),
  add column service_rating smallint check (service_rating between 1 and 5),
  add column ambience_rating smallint check (ambience_rating between 1 and 5),
  add column language public.lang not null default 'am',
  add column submitted_via text not null default 'link' check (submitted_via in ('link', 'account')),
  add constraint reviews_comment_length check (comment is null or length(comment) <= 1000);
create index reviews_restaurant_idx on public.reviews (restaurant_id, created_at desc);
create index reviews_guest_idx on public.reviews (guest_id);

-- Only a hash of the link token is stored; the raw token lives only in the sent message.
create table public.review_links (
  token_hash text primary key,
  reservation_id uuid not null unique references public.reservations (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.review_links enable row level security;
revoke all on public.review_links from anon, authenticated;

create or replace function public._token_hash(_token text) returns text
language sql immutable as $$ select encode(sha256(convert_to(_token, 'UTF8')), 'hex') $$;

-- 'open' for 30 days after a completed visit, once.
create or replace function public._review_state(_r public.reservations, _now timestamptz default now()) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.reviews v where v.reservation_id = _r.id) then 'reviewed'
    when _r.status <> 'completed' then 'none'
    when _now < _r.ends_at then 'not_yet'
    when _now > _r.ends_at + interval '30 days' then 'expired'
    else 'open' end
$$;
revoke all on function public._review_state(public.reservations, timestamptz) from public, anon, authenticated;

create or replace function public._review_json(_reservation_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('rating', v.rating, 'food_rating', v.food_rating, 'service_rating', v.service_rating,
                            'ambience_rating', v.ambience_rating, 'comment', v.comment)
    from public.reviews v where v.reservation_id = _reservation_id
$$;
revoke all on function public._review_json(uuid) from public, anon, authenticated;

create or replace function public._insert_review(_r public.reservations, _rating integer, _food integer, _service integer,
  _ambience integer, _comment text, _via text) returns void
language plpgsql security definer set search_path = public as $$
declare locked public.reservations; inserted int;
begin
  if _rating is null or _rating not between 1 and 5
     or (_food is not null and _food not between 1 and 5)
     or (_service is not null and _service not between 1 and 5)
     or (_ambience is not null and _ambience not between 1 and 5)
     or length(coalesce(_comment, '')) > 1000 then
    raise exception 'invalid_review';
  end if;
  select * into locked from public.reservations where id = _r.id for update;
  if public._review_state(locked) <> 'open' then raise exception 'review_closed'; end if;
  insert into public.reviews (restaurant_id, reservation_id, guest_id, rating, food_rating, service_rating, ambience_rating, comment, language, submitted_via)
  select locked.restaurant_id, locked.id, locked.guest_id, _rating, _food, _service, _ambience, nullif(trim(_comment), ''), g.language, _via
    from public.guests g where g.id = locked.guest_id
  on conflict (reservation_id) do nothing;
  get diagnostics inserted = row_count;
  if inserted = 0 then raise exception 'review_closed'; end if;
  -- Reviewed from the account before the request went out: no need to ask.
  update public.notification_outbox set status = 'skipped'
   where reservation_id = locked.id and kind = 'review' and status = 'scheduled';
end $$;
revoke all on function public._insert_review(public.reservations, integer, integer, integer, integer, text, text) from public, anon, authenticated;

-- After a visit is completed: one review request, by the booking's channel, timed by the
-- restaurant's "Review after the visit" automation (0 days = 2 hours after; N days = 10:00 restaurant time).
create or replace function public.queue_review_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare a public.automations; n public.notification_settings; g public.guests; rest public.restaurants;
        enabled boolean; tok text; body text; send_at timestamptz;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    select * into a from public.automations where restaurant_id = new.restaurant_id and kind = 'post_visit';
    if a.id is null or not a.enabled then return new; end if;
    select * into n from public.notification_settings where restaurant_id = new.restaurant_id;
    enabled := case new.notify_channel when 'whatsapp' then n.whatsapp_enabled when 'sms' then n.sms_enabled else n.email_enabled end;
    if not coalesce(enabled, false) then return new; end if;
    select * into g from public.guests where id = new.guest_id;
    if (new.notify_channel = 'email' and g.email is null) or (new.notify_channel <> 'email' and g.phone_e164 is null) then return new; end if;
    if exists (select 1 from public.review_links where reservation_id = new.id)
       or exists (select 1 from public.reviews where reservation_id = new.id) then return new; end if;
    select * into rest from public.restaurants where id = new.restaurant_id;
    select t.body into body from public.message_templates t
     where t.restaurant_id = new.restaurant_id and t.kind = 'review' and t.lang = g.language
       and (t.channel = new.notify_channel or t.channel is null)
     order by t.channel nulls last limit 1;
    if body is null then return new; end if;
    tok := replace(gen_random_uuid()::text, '-', '');
    insert into public.review_links (token_hash, reservation_id, restaurant_id) values (public._token_hash(tok), new.id, new.restaurant_id);
    send_at := case when a.days = 0 then new.ends_at + interval '2 hours'
                    else (((new.ends_at at time zone rest.timezone)::date + a.days) + time '10:00') at time zone rest.timezone end;
    body := public._render_template(body, jsonb_build_object(
      'name', g.first_name,
      'restaurant', case g.language when 'am' then rest.name_am when 'ru' then rest.name_ru else rest.name_en end,
      'party', new.party_size, 'date', '', 'time', '',
      'link', coalesce(nullif(current_setting('app.public_url', true), ''), 'https://tabla.am') || '/r/' || tok));
    insert into public.notification_outbox (restaurant_id, reservation_id, guest_id, channel, kind, send_at, body)
    values (new.restaurant_id, new.id, new.guest_id, new.notify_channel, 'review', send_at, body);
  elsif old.status = 'completed' and new.status <> 'completed' then
    update public.notification_outbox set status = 'skipped' where reservation_id = new.id and kind = 'review' and status = 'scheduled';
    delete from public.review_links where reservation_id = new.id and not exists (select 1 from public.reviews v where v.reservation_id = new.id);
  end if;
  return new;
end $$;
revoke all on function public.queue_review_request() from public, anon, authenticated;
-- Runs after reservations_enqueue_messages (alphabetical), which skips leftover reminders first.
create trigger reservations_review_request after update of status on public.reservations
  for each row execute function public.queue_review_request();

-- Review requests are now per visit (above); the daily job keeps birthday and we-miss-you messages.
create or replace function public.queue_automation_messages(_today date default current_date) returns integer
language plpgsql security definer set search_path = public as $$
declare a record; g record; body text; queued int := 0; oid uuid; rest public.restaurants;
begin
  for a in select au.*, r.timezone from public.automations au join public.restaurants r on r.id = au.restaurant_id
            where au.enabled and not r.suspended and au.kind in ('birthday', 'winback') loop
    select * into rest from public.restaurants where id = a.restaurant_id;
    for g in
      select gu.*, s.last_visit, s.visits, s.upcoming from public.guests gu join public.guest_stats s on s.guest_id = gu.id
       where gu.restaurant_id = a.restaurant_id
         and ((a.kind = 'birthday' and gu.marketing_consent and gu.birthday = to_char(_today + a.days, 'MM-DD'))
           or (a.kind = 'winback' and gu.marketing_consent and s.visits >= 2 and s.upcoming = 0 and s.last_visit::date = _today - a.days))
         and not exists (select 1 from public.automation_sends z where z.automation_id = a.id and z.guest_id = gu.id and z.sent_for = _today)
    loop
      select t.body into body from public.message_templates t
       where t.restaurant_id = a.restaurant_id and t.lang = g.language
         and t.kind = case a.kind when 'birthday' then 'birthday'::public.template_kind else 'winback'::public.template_kind end
       order by t.channel nulls last limit 1;
      continue when body is null or (g.preferred_channel = 'email' and g.email is null) or (g.preferred_channel <> 'email' and g.phone_e164 is null);
      body := public._render_template(body, jsonb_build_object(
        'name', g.first_name,
        'restaurant', case g.language when 'am' then rest.name_am when 'ru' then rest.name_ru else rest.name_en end,
        'link', coalesce(nullif(current_setting('app.public_url', true), ''), 'https://tabla.am') || '/b/' || rest.slug));
      insert into public.notification_outbox (restaurant_id, guest_id, channel, kind, body)
      values (a.restaurant_id, g.id, g.preferred_channel,
              case a.kind when 'birthday' then 'birthday'::public.template_kind else 'winback'::public.template_kind end, body)
      returning id into oid;
      insert into public.automation_sends (automation_id, guest_id, sent_for, outbox_id) values (a.id, g.id, _today, oid);
      queued := queued + 1;
    end loop;
  end loop;
  return queued;
end $$;
revoke all on function public.queue_automation_messages(date) from public, anon, authenticated;

-- Guest side, from the link in the message. No account, no access to anything else.
create or replace function public.get_review_by_token(_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'restaurant', jsonb_build_object('name_am', rest.name_am, 'name_en', rest.name_en, 'name_ru', rest.name_ru,
                                     'slug', rest.slug, 'logo_url', rest.logo_url, 'phone', rest.phone),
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

create or replace function public.submit_review_by_token(_token text, _rating integer, _food integer default null,
  _service integer default null, _ambience integer default null, _comment text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.reservations;
begin
  select x.* into r from public.review_links l join public.reservations x on x.id = l.reservation_id
   where _token ~ '^[0-9a-f]{32}$' and l.token_hash = public._token_hash(_token);
  if r.id is null then raise exception 'not_found'; end if;
  perform public._insert_review(r, _rating, _food, _service, _ambience, _comment, 'link');
end $$;
revoke all on function public.submit_review_by_token(text, integer, integer, integer, integer, text) from public;
grant execute on function public.submit_review_by_token(text, integer, integer, integer, integer, text) to anon, authenticated;

-- ---------- optional guest accounts ----------
create table public.guest_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone_e164 text not null unique check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  first_name text not null default '' check (length(first_name) <= 80),
  last_name text not null default '' check (length(last_name) <= 80),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  language public.lang not null default 'am',
  created_at timestamptz not null default now()
);
alter table public.guest_accounts enable row level security;
create policy "guest accounts: self reads" on public.guest_accounts for select to authenticated using (user_id = auth.uid());
create policy "guest accounts: self updates" on public.guest_accounts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- The phone number comes only from the verified sign-in, never from the guest.
revoke all on public.guest_accounts from anon, authenticated;
grant select on public.guest_accounts to authenticated;
grant update (first_name, last_name, email, language) on public.guest_accounts to authenticated;

-- The signed-in user's phone, only once Supabase has verified it with a code.
create or replace function public._my_verified_phone() returns text
language sql stable security definer set search_path = public, auth as $$
  select '+' || ltrim(u.phone, '+') from auth.users u
   where u.id = auth.uid() and coalesce(u.phone, '') <> '' and u.phone_confirmed_at is not null
$$;
revoke all on function public._my_verified_phone() from public, anon, authenticated;

create or replace function public.ensure_guest_account() returns jsonb
language plpgsql security definer set search_path = public as $$
declare _phone text := public._my_verified_phone(); acc public.guest_accounts; known public.guests;
begin
  if _phone is null then raise exception 'not_found'; end if;
  select * into acc from public.guest_accounts where user_id = auth.uid();
  if acc.user_id is not null then
    if acc.phone_e164 <> _phone then
      delete from public.guest_accounts where phone_e164 = _phone and user_id <> auth.uid();
      update public.guest_accounts set phone_e164 = _phone where user_id = auth.uid() returning * into acc;
    end if;
    return to_jsonb(acc);
  end if;
  delete from public.guest_accounts where phone_e164 = _phone;
  -- Start from the name restaurants already know for this number.
  select * into known from public.guests where phone_e164 = _phone order by created_at desc limit 1;
  insert into public.guest_accounts (user_id, phone_e164, first_name, last_name, email, language)
  values (auth.uid(), _phone, coalesce(known.first_name, ''), coalesce(known.last_name, ''), known.email, coalesce(known.language, 'am'))
  returning * into acc;
  return to_jsonb(acc);
end $$;
revoke all on function public.ensure_guest_account() from public, anon;
grant execute on function public.ensure_guest_account() to authenticated;

-- The guest's own bookings at any tabla restaurant, matched by the verified phone.
-- Returns no restaurant-private data (no notes, tags or other guests).
create or replace function public.my_guest_bookings() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(b order by b ->> 'starts_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', r.id, 'starts_at', r.starts_at, 'ends_at', r.ends_at, 'party_size', r.party_size, 'status', r.status,
      'guest_confirmed', r.guest_confirmed,
      'restaurant', jsonb_build_object('name_am', rest.name_am, 'name_en', rest.name_en, 'name_ru', rest.name_ru,
                                       'address_am', rest.address_am, 'address_en', rest.address_en, 'address_ru', rest.address_ru,
                                       'slug', rest.slug, 'phone', rest.phone, 'logo_url', rest.logo_url),
      'manage_token', case when r.status = 'confirmed' and r.starts_at > now() then r.manage_token end,
      'review', public._review_json(r.id),
      'review_state', public._review_state(r)) as b
      from public.guests g
      join public.reservations r on r.guest_id = g.id
      join public.restaurants rest on rest.id = r.restaurant_id
     where g.phone_e164 = public._my_verified_phone()
       and exists (select 1 from public.guest_accounts a where a.user_id = auth.uid())
     order by r.starts_at desc
     limit 300
  ) x
$$;
revoke all on function public.my_guest_bookings() from public, anon;
grant execute on function public.my_guest_bookings() to authenticated;

create or replace function public.submit_my_review(_reservation_id uuid, _rating integer, _food integer default null,
  _service integer default null, _ambience integer default null, _comment text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.reservations;
begin
  select x.* into r from public.reservations x join public.guests g on g.id = x.guest_id
   where x.id = _reservation_id and g.phone_e164 = public._my_verified_phone()
     and exists (select 1 from public.guest_accounts a where a.user_id = auth.uid());
  if r.id is null then raise exception 'not_found'; end if;
  perform public._insert_review(r, _rating, _food, _service, _ambience, _comment, 'account');
end $$;
revoke all on function public.submit_my_review(uuid, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.submit_my_review(uuid, integer, integer, integer, integer, text) to authenticated;

-- Removes the guest's login. Restaurants keep their own guest records and reviews.
-- A login that is also restaurant staff keeps working for the portal; only the guest account goes.
create or replace function public.delete_my_guest_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not exists (select 1 from public.guest_accounts where user_id = auth.uid()) then raise exception 'not_found'; end if;
  if exists (select 1 from public.restaurant_members where user_id = auth.uid())
     or exists (select 1 from public.user_roles where user_id = auth.uid()) then
    delete from public.guest_accounts where user_id = auth.uid();
  else
    delete from auth.users where id = auth.uid();
  end if;
end $$;
revoke all on function public.delete_my_guest_account() from public, anon;
grant execute on function public.delete_my_guest_account() to authenticated;
