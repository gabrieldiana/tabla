-- WhatsApp delivery of booking confirmations, changes, cancellations and reminders.
-- The "whatsapp" edge function sends them with Meta-approved templates (WHATSAPP_TEMPLATES.md).
-- Nothing is sent until delivery is switched on:
--   update public.whatsapp_delivery set enabled_from = now();
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ---------- "booking changed" text ----------
create or replace function public._seed_change_template(_restaurant_id uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.message_templates (restaurant_id, kind, lang, body) values
    (_restaurant_id, 'change', 'en', 'Your booking at {restaurant} has changed: {date} at {time}, {party} guests. Manage your booking: {link}'),
    (_restaurant_id, 'change', 'am', 'Ձեր ամրագրումը {restaurant}-ում փոփոխվել է՝ {date}, ժամը {time}, {party} հյուր։ Կառավարել ամրագրումը՝ {link}'),
    (_restaurant_id, 'change', 'ru', 'Ваша бронь в {restaurant} изменена: {date} в {time}, гостей: {party}. Управление бронью: {link}')
  on conflict do nothing;
$$;
revoke all on function public._seed_change_template(uuid) from public, anon, authenticated;
select public._seed_change_template(id) from public.restaurants;

create or replace function public.restaurant_change_template() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._seed_change_template(new.id);
  return new;
end $$;
revoke all on function public.restaurant_change_template() from public, anon, authenticated;
create trigger restaurant_change_template after insert on public.restaurants
  for each row execute function public.restaurant_change_template();

-- ---------- queue a message when time or party size changes ----------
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
  elsif new.status = 'confirmed' and (new.starts_at <> old.starts_at or new.party_size <> old.party_size or new.notify_channel <> old.notify_channel) then
    update public.notification_outbox set status = 'skipped' where reservation_id = new.id and status = 'scheduled' and kind in ('reminder', 'change');
    if enabled then
      if (new.starts_at <> old.starts_at or new.party_size <> old.party_size) and new.starts_at > now() and new.source <> 'walk_in' then
        perform public._queue_message(new, 'change', now());
      end if;
      perform public._queue_reminders(new);
    end if;
  end if;
  return new;
end $$;

drop trigger if exists reservations_enqueue_messages on public.reservations;
create trigger reservations_enqueue_messages after insert or update of status, starts_at, party_size, notify_channel on public.reservations
  for each row when (new.guest_id is not null) execute function public.enqueue_reservation_messages();

-- A new reminder time also applies to bookings that are already made.
create or replace function public.requeue_reminders_on_settings() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.reservations;
begin
  if (new.reminder_lead_minutes, new.second_reminder_lead_minutes) is not distinct from (old.reminder_lead_minutes, old.second_reminder_lead_minutes) then
    return new;
  end if;
  update public.notification_outbox o set status = 'skipped'
   where o.restaurant_id = new.restaurant_id and o.kind = 'reminder' and o.status = 'scheduled' and o.reservation_id is not null
     and not exists (select 1 from public.guest_notification_sends s where s.outbox_id = o.id);
  for r in select * from public.reservations
            where restaurant_id = new.restaurant_id and status = 'confirmed' and starts_at > now() and guest_id is not null loop
    perform public._queue_reminders(r);
  end loop;
  return new;
end $$;
revoke all on function public.requeue_reminders_on_settings() from public, anon, authenticated;
create trigger notification_settings_requeue_reminders after update on public.notification_settings
  for each row execute function public.requeue_reminders_on_settings();

-- ---------- delivery ----------
create table public.whatsapp_delivery (
  id boolean primary key default true check (id),
  enabled_from timestamptz -- only messages queued after this are sent; null = off
);
insert into public.whatsapp_delivery default values;
alter table public.whatsapp_delivery enable row level security;
revoke all on public.whatsapp_delivery from anon, authenticated;

alter table public.notification_outbox add column locked_at timestamptz, add column lock_token uuid;

create or replace function public.claim_whatsapp_message() returns jsonb
language plpgsql security definer set search_path = public as $$
declare _from timestamptz; o public.notification_outbox; r public.reservations; g public.guests; rest public.restaurants;
begin
  select enabled_from into _from from public.whatsapp_delivery;
  if _from is null then return null; end if;
  -- Too late to be useful: never send it.
  update public.notification_outbox set status = 'skipped', error = 'expired'
   where status = 'scheduled' and channel = 'whatsapp' and created_at >= _from and send_at < now() - interval '6 hours'
     and kind in ('confirmation', 'change', 'cancellation', 'reminder') and reservation_id is not null and event_id is null;

  select x.* into o from public.notification_outbox x
    join public.reservations res on res.id = x.reservation_id
    join public.restaurants re on re.id = x.restaurant_id
    join public.notification_settings n on n.restaurant_id = x.restaurant_id
   where x.status = 'scheduled' and x.channel = 'whatsapp' and x.created_at >= _from and x.send_at <= now()
     and x.kind in ('confirmation', 'change', 'cancellation', 'reminder') and x.event_id is null and x.attempts < 5
     and (x.locked_at is null or x.locked_at < now() - interval '5 minutes')
     and n.whatsapp_enabled and not re.suspended
     and res.starts_at > now()
     and res.status = case when x.kind = 'cancellation' then 'cancelled'::public.reservation_status else 'confirmed'::public.reservation_status end
     -- The restaurant's own custom notifications have their own wording, so no template fits them.
     and not exists (select 1 from public.guest_notification_sends s where s.outbox_id = x.id)
   order by x.send_at limit 1
   for update of x skip locked;
  if o.id is null then return null; end if;

  select * into r from public.reservations where id = o.reservation_id;
  select * into g from public.guests where id = o.guest_id;
  select * into rest from public.restaurants where id = o.restaurant_id;
  update public.notification_outbox set locked_at = now(), lock_token = gen_random_uuid(), attempts = attempts + 1
   where id = o.id returning * into o;
  return jsonb_build_object('id', o.id, 'token', o.lock_token, 'kind', o.kind, 'phone', g.phone_e164, 'language', g.language,
    'restaurant', case when g.language = 'ru' then rest.name_ru else rest.name_en end,
    'startsAt', r.starts_at, 'timezone', rest.timezone, 'partySize', r.party_size, 'manageToken', r.manage_token);
end $$;
revoke all on function public.claim_whatsapp_message() from public, anon, authenticated;
grant execute on function public.claim_whatsapp_message() to service_role;

create or replace function public.finish_whatsapp_message(_id uuid, _token uuid, _result text, _provider_id text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.notification_outbox set
    status = case _result when 'sent' then 'sent'::public.outbox_status
                          when 'retry' then case when attempts >= 5 then 'failed'::public.outbox_status else status end
                          else 'failed'::public.outbox_status end,
    provider_message_id = coalesce(_provider_id, provider_message_id),
    error = case when _result = 'sent' then null else 'whatsapp_' || _result end,
    -- A retry waits until the lock expires (5 minutes).
    lock_token = null
  where id = _id and lock_token = _token and status = 'scheduled';
end $$;
revoke all on function public.finish_whatsapp_message(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.finish_whatsapp_message(uuid, uuid, text, text) to service_role;

-- ---------- minute job ----------
-- A random key only the database knows lets the job call the function; nothing to copy by hand.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'tabla_whatsapp_worker_key')
 where not exists (select 1 from vault.secrets where name = 'tabla_whatsapp_worker_key');

create or replace function public.verify_whatsapp_worker_key(_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'tabla_whatsapp_worker_key' and decrypted_secret = _key)
$$;
revoke all on function public.verify_whatsapp_worker_key(text) from public, anon, authenticated;
grant execute on function public.verify_whatsapp_worker_key(text) to service_role;

select cron.schedule('tabla-whatsapp-worker', '* * * * *', $job$
  select net.http_post(
    url := 'https://lzcokwkxlyeopvnpyapz.supabase.co/functions/v1/whatsapp',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-whatsapp-worker-key',
      (select decrypted_secret from vault.decrypted_secrets where name = 'tabla_whatsapp_worker_key')),
    body := '{}'::jsonb)
  from public.whatsapp_delivery where enabled_from is not null;
$job$);
