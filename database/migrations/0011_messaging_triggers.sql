-- Every booking path (online, phone, walk-in) schedules its messages here, so the app never has to.
-- Reminder time comes from the restaurant's notification_settings.reminder_lead_minutes.
-- Set your public site address once:  alter database postgres set app.public_url = 'https://tabla.am';

create or replace function public._render_template(_body text, _vars jsonb) returns text
language plpgsql immutable as $$
declare k text; out text := _body;
begin
  for k in select jsonb_object_keys(_vars) loop
    out := replace(out, '{' || k || '}', coalesce(_vars ->> k, ''));
  end loop;
  return out;
end $$;

create or replace function public._queue_message(_r public.reservations, _kind public.template_kind, _send_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare g public.guests; rest public.restaurants; body text; local_ts timestamp; months text[];
begin
  select * into g from public.guests where id = _r.guest_id;
  select * into rest from public.restaurants where id = _r.restaurant_id;
  if (_r.notify_channel = 'email' and g.email is null) or (_r.notify_channel <> 'email' and g.phone_e164 is null) then return; end if;
  select t.body into body from public.message_templates t
   where t.restaurant_id = _r.restaurant_id and t.kind = _kind and t.lang = g.language
     and (t.channel = _r.notify_channel or t.channel is null)
   order by t.channel nulls last limit 1;
  if body is null then return; end if;
  local_ts := _r.starts_at at time zone rest.timezone;
  months := case g.language
    when 'am' then array['հունվարի','փետրվարի','մարտի','ապրիլի','մայիսի','հունիսի','հուլիսի','օգոստոսի','սեպտեմբերի','հոկտեմբերի','նոյեմբերի','դեկտեմբերի']
    when 'ru' then array['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря']
    else array['January','February','March','April','May','June','July','August','September','October','November','December'] end;
  body := public._render_template(body, jsonb_build_object(
    'name', g.first_name,
    'restaurant', case g.language when 'am' then rest.name_am when 'ru' then rest.name_ru else rest.name_en end,
    'date', extract(day from local_ts)::int || ' ' || months[extract(month from local_ts)::int],
    'time', to_char(local_ts, 'HH24:MI'),
    'party', _r.party_size,
    'link', coalesce(nullif(current_setting('app.public_url', true), ''), 'https://tabla.am') || '/m/' || _r.manage_token));
  insert into public.notification_outbox (restaurant_id, reservation_id, guest_id, channel, kind, send_at, body)
  values (_r.restaurant_id, _r.id, _r.guest_id, _r.notify_channel, _kind, _send_at, body);
end $$;
revoke all on function public._queue_message(public.reservations, public.template_kind, timestamptz) from public, anon, authenticated;

create or replace function public._queue_reminders(_r public.reservations) returns void
language plpgsql security definer set search_path = public as $$
declare n public.notification_settings; lead int;
begin
  select * into n from public.notification_settings where restaurant_id = _r.restaurant_id;
  if n is null then return; end if;
  if (_r.notify_channel = 'whatsapp' and not n.whatsapp_enabled) or (_r.notify_channel = 'sms' and not n.sms_enabled)
     or (_r.notify_channel = 'email' and not n.email_enabled) then return; end if;
  for lead in select distinct l from unnest(array[n.reminder_lead_minutes, n.second_reminder_lead_minutes]) l where l is not null loop
    -- Booked later than the lead time? Then that reminder is skipped.
    if _r.starts_at - make_interval(mins => lead) > now() then
      perform public._queue_message(_r, 'reminder', _r.starts_at - make_interval(mins => lead));
    end if;
  end loop;
end $$;
revoke all on function public._queue_reminders(public.reservations) from public, anon, authenticated;

create or replace function public.enqueue_reservation_messages() returns trigger
language plpgsql security definer set search_path = public as $$
declare n public.notification_settings; enabled boolean;
begin
  select * into n from public.notification_settings where restaurant_id = new.restaurant_id;
  if n is null then return new; end if;
  enabled := case new.notify_channel when 'whatsapp' then n.whatsapp_enabled when 'sms' then n.sms_enabled else n.email_enabled end;

  if tg_op = 'INSERT' then
    if new.status = 'confirmed' and enabled then
      if n.send_confirmation and new.source <> 'walk_in' then perform public._queue_message(new, 'confirmation', now()); end if;
      perform public._queue_reminders(new);
    end if;
    return new;
  end if;

  -- UPDATE
  if new.status in ('cancelled', 'no_show', 'completed') and old.status <> new.status then
    update public.notification_outbox set status = 'skipped' where reservation_id = new.id and status = 'scheduled';
    if new.status = 'cancelled' and new.starts_at > now() and enabled then
      perform public._queue_message(new, 'cancellation', now());
    end if;
  elsif new.status = 'confirmed' and (new.starts_at <> old.starts_at or new.notify_channel <> old.notify_channel) then
    -- Moved to another time: reschedule reminders.
    update public.notification_outbox set status = 'skipped' where reservation_id = new.id and status = 'scheduled' and kind = 'reminder';
    if enabled then perform public._queue_reminders(new); end if;
  end if;
  return new;
end $$;

create trigger reservations_enqueue_messages after insert or update of status, starts_at, notify_channel on public.reservations
  for each row execute function public.enqueue_reservation_messages();

-- Called by the run-automations edge function once a day (service role).
-- Queues birthday greetings, "we miss you" messages and post-visit review requests.
create or replace function public.queue_automation_messages(_today date default current_date) returns integer
language plpgsql security definer set search_path = public as $$
declare a record; g record; body text; queued int := 0; oid uuid; rest public.restaurants;
begin
  for a in select au.*, r.timezone from public.automations au join public.restaurants r on r.id = au.restaurant_id
            where au.enabled and not r.suspended loop
    select * into rest from public.restaurants where id = a.restaurant_id;
    for g in
      select gu.*, s.last_visit, s.visits, s.upcoming from public.guests gu join public.guest_stats s on s.guest_id = gu.id
       where gu.restaurant_id = a.restaurant_id
         and ((a.kind = 'birthday' and gu.marketing_consent and gu.birthday = to_char(_today + a.days, 'MM-DD'))
           or (a.kind = 'winback' and gu.marketing_consent and s.visits >= 2 and s.upcoming = 0 and s.last_visit::date = _today - a.days)
           or (a.kind = 'post_visit' and exists (select 1 from public.reservations x where x.guest_id = gu.id and x.status = 'completed'
                                                 and (x.starts_at at time zone a.timezone)::date = _today - a.days)))
         and not exists (select 1 from public.automation_sends z where z.automation_id = a.id and z.guest_id = gu.id and z.sent_for = _today)
    loop
      select t.body into body from public.message_templates t
       where t.restaurant_id = a.restaurant_id and t.lang = g.language
         and t.kind = case a.kind when 'birthday' then 'birthday'::public.template_kind when 'winback' then 'winback'::public.template_kind else 'review'::public.template_kind end
       order by t.channel nulls last limit 1;
      continue when body is null or (g.preferred_channel = 'email' and g.email is null) or (g.preferred_channel <> 'email' and g.phone_e164 is null);
      body := public._render_template(body, jsonb_build_object(
        'name', g.first_name,
        'restaurant', case g.language when 'am' then rest.name_am when 'ru' then rest.name_ru else rest.name_en end,
        'link', coalesce(nullif(current_setting('app.public_url', true), ''), 'https://tabla.am') || '/book/' || rest.slug));
      insert into public.notification_outbox (restaurant_id, guest_id, channel, kind, body)
      values (a.restaurant_id, g.id, g.preferred_channel,
              case a.kind when 'birthday' then 'birthday'::public.template_kind when 'winback' then 'winback'::public.template_kind else 'review'::public.template_kind end,
              body) returning id into oid;
      insert into public.automation_sends (automation_id, guest_id, sent_for, outbox_id) values (a.id, g.id, _today, oid);
      queued := queued + 1;
    end loop;
  end loop;
  return queued;
end $$;
revoke all on function public.queue_automation_messages(date) from public, anon, authenticated;
