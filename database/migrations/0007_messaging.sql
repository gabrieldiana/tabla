-- Confirmations and reminders by WhatsApp, SMS or email. Guests don't book through these channels;
-- they get messages and can reply Confirm / Cancel.

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  kind public.template_kind not null,
  channel public.notify_channel, -- null = every channel
  lang public.lang not null,
  -- placeholders: {name} {restaurant} {date} {time} {party} {link}
  body text not null check (length(body) between 1 and 1000)
);
-- one template per kind × language × channel (null channel counts as one value; Postgres 15+)
create unique index message_templates_unique on public.message_templates
  (restaurant_id, kind, lang, channel) nulls not distinct;

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  reservation_id uuid references public.reservations (id) on delete cascade,
  guest_id uuid not null references public.guests (id) on delete cascade,
  channel public.notify_channel not null,
  kind public.template_kind not null,
  send_at timestamptz not null default now(),
  status public.outbox_status not null default 'scheduled',
  body text not null,
  attempts smallint not null default 0,
  provider_message_id text,
  error text,
  reply text check (reply is null or reply in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now()
);
create index outbox_due_idx on public.notification_outbox (send_at) where status = 'scheduled';
create index outbox_restaurant_idx on public.notification_outbox (restaurant_id, send_at desc);
create index outbox_provider_idx on public.notification_outbox (provider_message_id);

-- Incoming replies from WhatsApp / SMS (button payloads or "1"/"2", "YES"/"NO", "ԱՅՈ"/"ДА"...).
create table public.message_replies (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants (id) on delete cascade,
  outbox_id uuid references public.notification_outbox (id) on delete set null,
  reservation_id uuid references public.reservations (id) on delete set null,
  channel public.notify_channel not null,
  from_address text not null,
  body text not null default '',
  action text check (action is null or action in ('confirmed', 'cancelled')),
  received_at timestamptz not null default now()
);

create table public.automations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  kind public.automation_kind not null,
  enabled boolean not null default false,
  days smallint not null default 14 check (days between 0 and 365),
  unique (restaurant_id, kind)
);

create table public.automation_sends (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.automations (id) on delete cascade,
  guest_id uuid not null references public.guests (id) on delete cascade,
  sent_for date not null,
  outbox_id uuid references public.notification_outbox (id) on delete set null,
  unique (automation_id, guest_id, sent_for)
);
