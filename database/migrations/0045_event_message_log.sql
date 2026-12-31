-- Event contacts need not become CRM guests. Keep their messages private to the restaurant.
alter table public.notification_outbox alter column guest_id drop not null;
alter table public.notification_outbox add column event_id uuid references public.restaurant_events(id) on delete cascade,
 add column recipient text;
create index notification_outbox_event_idx on public.notification_outbox(event_id);
create function public._event_message_log() returns trigger language plpgsql security definer set search_path=public as $$
declare lang public.lang;status_label text;
begin
 if new.phone='' or (tg_op='UPDATE' and new.status=old.status) then return new;end if;
 select default_lang into lang from public.restaurants where id=new.restaurant_id;
 status_label:=case lang when 'am' then case new.status when 'pending' then 'Սպասում է հաստատման' when 'confirmed' then 'Հաստատված' when 'cancelled' then 'Չեղարկված' when 'completed' then 'Ավարտված' else 'Մերժված' end when 'ru' then case new.status when 'pending' then 'Ожидает подтверждения' when 'confirmed' then 'Подтверждено' when 'cancelled' then 'Отменено' when 'completed' then 'Завершено' else 'Отклонено' end else case new.status when 'pending' then 'Pending approval' when 'confirmed' then 'Confirmed' when 'cancelled' then 'Cancelled' when 'completed' then 'Completed' else 'Declined' end end;
 insert into public.notification_outbox(restaurant_id,event_id,recipient,guest_id,channel,kind,body,status) values(new.restaurant_id,new.id,new.phone,null,'sms',case when new.status='cancelled' then 'cancellation'::public.template_kind else 'confirmation'::public.template_kind end,new.name||': '||status_label,'scheduled');
 return new;
end $$;
create trigger restaurant_events_message_log after insert or update of status on public.restaurant_events for each row execute function public._event_message_log();
revoke all on function public._event_message_log() from public,anon,authenticated;
