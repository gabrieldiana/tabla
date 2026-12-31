-- New restaurants start with one opening schedule, turn times, notification settings,
-- message templates in three languages and the three automations (switched on).

create or replace function public.seed_restaurant_defaults(_restaurant_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.booking_settings (restaurant_id) values (_restaurant_id) on conflict do nothing;
  insert into public.notification_settings (restaurant_id) values (_restaurant_id) on conflict do nothing;

  if not exists (select 1 from public.shifts where restaurant_id = _restaurant_id) then
    insert into public.shifts (restaurant_id, name_am, name_en, name_ru, start_time, end_time, last_seating, interval_minutes, max_covers_per_slot, sort)
    values (_restaurant_id, 'Աշխատանքային ժամեր', 'Opening hours', 'Часы работы', '12:00', '23:30', '22:00', 15, null, 0);
  end if;

  if not exists (select 1 from public.turn_time_rules where restaurant_id = _restaurant_id) then
    insert into public.turn_time_rules (restaurant_id, min_party, max_party, minutes)
    values (_restaurant_id, 1, 2, 90), (_restaurant_id, 3, 4, 120), (_restaurant_id, 5, 8, 150), (_restaurant_id, 9, 30, 180);
  end if;

  insert into public.message_templates (restaurant_id, kind, lang, body)
  select _restaurant_id, v.kind::public.template_kind, v.lang::public.lang, v.body
    from (values
    ('confirmation', 'en', 'Hi {name}! Your table at {restaurant} is booked for {date} at {time}, {party} guests. Manage your booking: {link}'),
    ('confirmation', 'am', 'Բարև, {name}։ Ձեր սեղանը {restaurant}-ում ամրագրված է {date}, ժամը {time}, {party} հյուր։ Կառավարել ամրագրումը՝ {link}'),
    ('confirmation', 'ru', 'Здравствуйте, {name}! Ваш стол в {restaurant} забронирован на {date} в {time}, гостей: {party}. Управление бронью: {link}'),
    ('reminder', 'en', 'Reminder: {restaurant} is expecting you {date} at {time} ({party} guests). Tap to confirm or cancel: {link}'),
    ('reminder', 'am', 'Հիշեցում․ {restaurant}-ը սպասում է Ձեզ {date}, ժամը {time} ({party} հյուր)։ Հաստատել կամ չեղարկել՝ {link}'),
    ('reminder', 'ru', 'Напоминание: {restaurant} ждёт вас {date} в {time} (гостей: {party}). Подтвердить или отменить: {link}'),
    ('cancellation', 'en', 'Your booking at {restaurant} on {date} at {time} has been cancelled. We hope to see you another time!'),
    ('cancellation', 'am', 'Ձեր ամրագրումը {restaurant}-ում {date}, ժամը {time}, չեղարկված է։ Սպասում ենք Ձեզ այլ անգամ։'),
    ('cancellation', 'ru', 'Ваша бронь в {restaurant} на {date} в {time} отменена. Будем рады видеть вас в другой раз!'),
    ('review', 'en', 'Thank you for dining with us, {name}! How was your evening at {restaurant}? {link}'),
    ('review', 'am', 'Շնորհակալություն այցի համար, {name}։ Ինչպե՞ս անցավ Ձեր երեկոն {restaurant}-ում։ {link}'),
    ('review', 'ru', 'Спасибо, что были у нас, {name}! Как прошёл ваш вечер в {restaurant}? {link}'),
    ('birthday', 'en', 'Happy upcoming birthday, {name}! Celebrate at {restaurant} and enjoy a complimentary dessert on us. Book: {link}'),
    ('birthday', 'am', 'Շնորհավորում ենք մոտալուտ ծննդյան օրվա առթիվ, {name}։ Նշեք այն {restaurant}-ում, իսկ աղանդերը մեզանից է։ Ամրագրել՝ {link}'),
    ('birthday', 'ru', 'С наступающим днём рождения, {name}! Отпразднуйте в {restaurant} — десерт за наш счёт. Забронировать: {link}'),
    ('winback', 'en', 'We miss you, {name}! Come back to {restaurant} this month — the first glass of wine is on us. Book: {link}'),
    ('winback', 'am', 'Կարոտել ենք Ձեզ, {name}։ Այցելեք {restaurant} այս ամիս՝ առաջին բաժակ գինին մեզանից է։ Ամրագրել՝ {link}'),
    ('winback', 'ru', 'Мы скучаем, {name}! Приходите в {restaurant} в этом месяце — первый бокал вина за наш счёт. Забронировать: {link}')
    ) as v(kind, lang, body)
  on conflict do nothing;

  insert into public.automations (restaurant_id, kind, enabled, days)
  values (_restaurant_id, 'birthday', true, 14), (_restaurant_id, 'winback', true, 60), (_restaurant_id, 'post_visit', true, 1)
  on conflict (restaurant_id, kind) do nothing;
end $$;
revoke all on function public.seed_restaurant_defaults(uuid) from public, anon, authenticated;


-- Consolidate existing hours per weekday. Preserve closed days, outer bounds,
-- last seating and pacing; reservations have no foreign key to these windows.
do $$
begin
create temporary table tabla_daily_hours on commit drop as
select restaurant_id, weekday::smallint as weekday,
  min(start_time) as start_time, max(end_time) as end_time,
  max(last_seating) as last_seating,
  (array_agg(interval_minutes order by sort, id))[1] as interval_minutes,
  case when bool_or(max_covers_per_slot is null) then null else max(max_covers_per_slot) end as max_covers_per_slot
from public.shifts cross join lateral unnest(weekdays) as weekday
group by restaurant_id, weekday;

delete from public.shifts;
insert into public.shifts (restaurant_id, name_am, name_en, name_ru, weekdays,
  start_time, end_time, last_seating, interval_minutes, max_covers_per_slot, sort)
select restaurant_id, 'Աշխատանքային ժամեր', 'Opening hours', 'Часы работы', array[weekday],
  start_time, end_time, last_seating, interval_minutes, max_covers_per_slot, weekday
from tabla_daily_hours;

end $$;
