-- Restaurant-owned automatic guest label preference. Existing manager-write policies apply.
alter table public.booking_settings
  add column automatic_guest_labels boolean not null default true;
