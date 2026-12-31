begin;
insert into public.restaurants(id,slug,name_en) values('97000000-0000-0000-0000-000000000001','custom_label_test','Custom label test');
insert into public.guests(id,restaurant_id,first_name) values
('97000000-0000-0000-0000-000000000002','97000000-0000-0000-0000-000000000001','A'),
('97000000-0000-0000-0000-000000000003','97000000-0000-0000-0000-000000000001','B');
-- Test-only identity stub, rolled back at the end; no auth account rows are changed.
create or replace function public.is_member(_restaurant_id uuid) returns boolean language sql as $$ select true $$;
select set_config('request.jwt.claim.sub','97000000-0000-0000-0000-000000000004',true);
alter table public.guest_notes drop constraint guest_notes_author_id_fkey;
insert into public.guest_tags(restaurant_id,name_en,name_am,name_ru,category,color) values('97000000-0000-0000-0000-000000000001','VIP','VIP','VIP','status','green');
select public.save_guest_note_labels('97000000-0000-0000-0000-000000000001','97000000-0000-0000-0000-000000000002','Asked for :Oat milk:','[{"name":"Oat milk","scope":"guest"}]');
select public.save_guest_note_labels('97000000-0000-0000-0000-000000000001','97000000-0000-0000-0000-000000000003','Also :oat  MILK:','[{"name":"oat  MILK","scope":"guest"}]');
do $$ begin
  assert (select bool_and(custom_label) from public.guest_tags where restaurant_id='97000000-0000-0000-0000-000000000001' and label_key='oat milk'), 'note labels are custom';
  assert not (select custom_label from public.guest_tags where restaurant_id='97000000-0000-0000-0000-000000000001' and label_key='vip'), 'Settings labels are generic';
  assert (select guest_count from public.guest_label_usage where restaurant_id='97000000-0000-0000-0000-000000000001' and label_key='oat milk') = 2, 'same wording counted across guests';
  assert (select label_count from public.guest_label_usage where restaurant_id='97000000-0000-0000-0000-000000000001' and label_key='oat milk') = 2, 'one personal label per guest';
  assert (select restaurant_wide from public.guest_label_usage where restaurant_id='97000000-0000-0000-0000-000000000001' and label_key='vip'), 'generic label is restaurant-wide';
end $$;
select set_config('request.jwt.claim.sub','',true);
rollback;
select 'custom note label checks passed';
