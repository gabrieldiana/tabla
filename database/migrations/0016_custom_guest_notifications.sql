-- Custom restaurant-owned guest notifications. No provider calls or scheduler are enabled here.
create table public.guest_notifications (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  trigger text not null check (trigger in ('before_booking','after_visit','birthday','anniversary','winback')),
  "offset" integer not null check ("offset" between 0 and 525600),
  send_time time not null default '10:00',
  channel text not null default 'preferred' check (channel in ('preferred','whatsapp','sms','email')),
  body_am text not null check (length(trim(body_am)) between 1 and 1000),
  body_en text not null check (length(trim(body_en)) between 1 and 1000),
  body_ru text not null check (length(trim(body_ru)) between 1 and 1000),
  enabled boolean not null default true,
  require_consent boolean not null default false,
  created_at timestamptz not null default now(),
  check (trigger in ('before_booking','after_visit') or "offset" <= 365),
  check (trigger in ('before_booking','after_visit') or require_consent)
);
create index guest_notifications_restaurant_idx on public.guest_notifications(restaurant_id);
alter table public.guest_notifications enable row level security;
create policy "guest notifications: team reads" on public.guest_notifications for select to authenticated using (public.is_member(restaurant_id));
create policy "guest notifications: managers write" on public.guest_notifications for all to authenticated using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id));

create table public.guest_notification_sends (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.guest_notifications(id) on delete cascade,
  guest_id uuid not null references public.guests(id) on delete cascade,
  event_key text not null,
  outbox_id uuid references public.notification_outbox(id) on delete set null,
  unique(notification_id, guest_id, event_key)
);
alter table public.guest_notification_sends enable row level security;
create policy "custom notification sends: team reads" on public.guest_notification_sends for select to authenticated using (
  exists (select 1 from public.guest_notifications n where n.id = notification_id and public.is_member(n.restaurant_id))
);

-- Called only by your trusted worker after export. Queues due messages from the current
-- restaurant-local day, once per booking/occasion/absence. It does not deliver them.
create function public.queue_custom_guest_notifications(_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare a record; c record; local_day date; due timestamptz; event text; ch public.notify_channel;
  body text; oid uuid; log_id uuid; queued integer := 0; kind public.template_kind;
begin
  for a in select n.*, r.timezone, r.slug, r.name_am as restaurant_am, r.name_en as restaurant_en, r.name_ru as restaurant_ru,
       ns.whatsapp_enabled, ns.sms_enabled, ns.email_enabled
    from public.guest_notifications n join public.restaurants r on r.id = n.restaurant_id
    join public.notification_settings ns on ns.restaurant_id = n.restaurant_id
    where n.enabled and not r.suspended for update of n skip locked
  loop
    local_day := (_now at time zone a.timezone)::date;
    for c in
      select g.*, s.last_visit, s.visits, s.upcoming, b.id as booking_id, b.starts_at, b.party_size, b.manage_token, b.due_at
      from public.guests g join public.guest_stats s on s.guest_id = g.id
      left join lateral (
        select r.id, r.starts_at, r.party_size, r.manage_token,
          case when a.trigger = 'before_booking' then r.starts_at - make_interval(mins => a."offset")
               else r.ends_at + make_interval(mins => a."offset") end as due_at
        from public.reservations r where r.restaurant_id = a.restaurant_id and r.guest_id = g.id
          and ((a.trigger = 'before_booking' and r.status = 'confirmed' and r.starts_at > _now)
            or (a.trigger = 'after_visit' and r.status = 'completed'))
          and r.created_at <= case when a.trigger = 'before_booking' then r.starts_at - make_interval(mins => a."offset") else r.ends_at + make_interval(mins => a."offset") end
      ) b on true
      where g.restaurant_id = a.restaurant_id and (not a.require_consent or g.marketing_consent)
        and ((a.trigger in ('before_booking','after_visit') and b.id is not null and (b.due_at at time zone a.timezone)::date = local_day)
          or (a.trigger = 'birthday' and g.marketing_consent and g.birthday = to_char(local_day + a."offset", 'MM-DD'))
          or (a.trigger = 'anniversary' and g.marketing_consent and g.anniversary = to_char(local_day + a."offset", 'MM-DD'))
          or (a.trigger = 'winback' and g.marketing_consent and s.visits >= 2 and s.upcoming = 0 and (s.last_visit at time zone a.timezone)::date = local_day - a."offset"))
    loop
      ch := case when a.channel = 'preferred' then c.preferred_channel else a.channel::public.notify_channel end;
      continue when (ch = 'email' and (not a.email_enabled or c.email is null or trim(c.email) = ''))
        or (ch = 'whatsapp' and (not a.whatsapp_enabled or c.phone_e164 is null))
        or (ch = 'sms' and (not a.sms_enabled or c.phone_e164 is null));
      due := coalesce(c.due_at, (local_day + a.send_time) at time zone a.timezone);
      continue when due > _now;
      event := case when c.booking_id is not null then c.booking_id::text
        when a.trigger = 'winback' then c.last_visit::text else (local_day + a."offset")::text end;
      insert into public.guest_notification_sends(notification_id, guest_id, event_key)
        values (a.id, c.id, event) on conflict do nothing returning id into log_id;
      continue when log_id is null;
      body := case c.language when 'am' then a.body_am when 'ru' then a.body_ru else a.body_en end;
      body := public._render_template(body, jsonb_build_object(
        'name', c.first_name,
        'restaurant', case c.language when 'am' then a.restaurant_am when 'ru' then a.restaurant_ru else a.restaurant_en end,
        'date', coalesce(to_char(c.starts_at at time zone a.timezone, 'YYYY-MM-DD'), ''),
        'time', coalesce(to_char(c.starts_at at time zone a.timezone, 'HH24:MI'), ''),
        'party', coalesce(c.party_size::text, ''),
        'link', coalesce(nullif(current_setting('app.public_url', true), ''), 'https://tabla.am') ||
          case when c.booking_id is not null then '/m/' || c.manage_token else '/b/' || a.slug end));
      kind := case a.trigger when 'before_booking' then 'reminder'::public.template_kind when 'birthday' then 'birthday'::public.template_kind
        when 'winback' then 'winback'::public.template_kind else 'review'::public.template_kind end;
      insert into public.notification_outbox(restaurant_id, reservation_id, guest_id, channel, kind, send_at, body)
        values (a.restaurant_id, c.booking_id, c.id, ch, kind, due, body) returning id into oid;
      update public.guest_notification_sends set outbox_id = oid where id = log_id;
      queued := queued + 1;
    end loop;
  end loop;
  return queued;
end $$;
revoke all on function public.queue_custom_guest_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.queue_custom_guest_notifications(timestamptz) to service_role;

-- Changes and pauses cancel unsent messages; already delivered messages remain history.
create function public.cancel_custom_notification_messages() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.notification_outbox set status = 'skipped' where status = 'scheduled' and id in (
    select outbox_id from public.guest_notification_sends where notification_id = old.id
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger guest_notifications_cancel_pending before update or delete on public.guest_notifications
  for each row execute function public.cancel_custom_notification_messages();
