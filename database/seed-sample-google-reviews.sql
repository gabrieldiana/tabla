-- Example Google reviews for the Areni House demo only (external_id 'sample-…' shows a "Sample data"
-- banner). Delete them with: delete from public.google_reviews where external_id like 'sample-%';
with s(i, author_name, rating, language, comment, reply) as (values
  (0, 'Anna K.', 5, 'en', 'Amazing khorovats and a beautiful terrace. Staff were very attentive.', 'Thank you, Anna! See you again.'),
  (1, 'Марина С.', 5, 'ru', 'Очень вкусная долма и тёплый приём. Обязательно вернёмся.', 'Спасибо, Марина! Ждём вас снова.'),
  (2, 'Արամ Հ.', 5, 'am', 'Հիանալի խոհանոց և հաճելի մթնոլորտ։', null),
  (3, 'David M.', 4, 'en', 'Great food, but the service was slow on Saturday night.', null),
  (4, 'Ирина П.', 3, 'ru', 'Еда хорошая, но было шумно и стол пришлось ждать.', null),
  (5, 'Lilit G.', 5, 'en', null, null),
  (6, 'Tom W.', 2, 'en', 'We booked a table and still waited 30 minutes.', null),
  (7, 'Սոնա Մ.', 4, 'am', 'Համեղ ուտելիք, լավ գինի, մի փոքր աղմկոտ էր։', null),
  (8, 'Gayane A.', 5, 'en', 'Lovely wine list and the dolma was perfect.', 'Thank you, Gayane!'),
  (9, 'Дмитрий В.', 4, 'ru', 'Отличный хоровац, вино на высоте.', null),
  (10, 'Karen B.', 5, 'en', 'Perfect place for a family dinner. Kids loved the terrace.', null)
)
insert into public.google_reviews (restaurant_id, external_id, author_name, rating, comment, language, reply, created_at)
select r.id, 'sample-' || n, s.author_name, s.rating, s.comment, s.language, s.reply, now() - ((n * 3.3 + 1) * interval '1 day')
  from public.restaurants r
  cross join generate_series(0, 27) n
  join s on s.i = (n * 5) % 11
 where r.slug = 'areni-house'
on conflict (restaurant_id, external_id) do nothing;

update public.restaurants
   set public_review_links = public_review_links || '{"google":"https://www.google.com/maps/search/?api=1&query=Areni+House+Yerevan"}'::jsonb
 where slug = 'areni-house' and coalesce(public_review_links->>'google', '') = '';

select (select count(*) from public.google_reviews) as google_reviews,
       (select round(avg(rating), 2) from public.google_reviews) as avg,
       (select public_review_links from public.restaurants where slug = 'areni-house') as links;
