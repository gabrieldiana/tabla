-- tabla — restaurant booking system + guest CRM
-- Run these migrations in order on your own Supabase project (see README "Connect your own backend").

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

create type public.app_role as enum ('platform_admin');
create type public.member_role as enum ('owner', 'manager', 'host');
create type public.lang as enum ('am', 'en', 'ru');
create type public.notify_channel as enum ('whatsapp', 'sms', 'email');
create type public.reservation_status as enum ('confirmed', 'seated', 'completed', 'cancelled', 'no_show');
create type public.reservation_source as enum ('online', 'phone', 'walk_in');
create type public.table_shape as enum ('round2', 'square4', 'round6', 'long8', 'booth', 'hightop', 'lounge');
create type public.table_status as enum ('available', 'seated', 'mains', 'bill', 'clearing');
create type public.guest_source as enum ('online', 'phone', 'walk_in', 'import');
create type public.tag_category as enum ('status', 'dietary', 'preference', 'occasion');
create type public.tag_color as enum ('green', 'amber', 'red', 'blue', 'neutral');
create type public.template_kind as enum ('confirmation', 'reminder', 'cancellation', 'review', 'birthday', 'winback');
create type public.outbox_status as enum ('scheduled', 'sent', 'delivered', 'failed', 'skipped');
create type public.automation_kind as enum ('birthday', 'winback', 'post_visit');
create type public.upload_kind as enum ('logo', 'photo', 'menu', 'floor_plan', 'guest_import');
create type public.waitlist_status as enum ('waiting', 'seated', 'left');
create type public.payment_provider as enum ('idram', 'telcell', 'card');
create type public.payment_status as enum ('pending', 'paid', 'refunded', 'failed');

-- updated_at helper
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
