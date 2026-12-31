-- File storage. Paths always start with the restaurant id: <restaurant_id>/<kind>/<file>.
--   restaurant-media (public): logo, photos, optional menu, floor plan images — shown on the booking page.
--   guest-imports (private): uploaded guest spreadsheets, managers only.
-- On your own Supabase project you may also create the buckets in the dashboard instead.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('restaurant-media', 'restaurant-media', true, 10485760,
   array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'application/pdf']),
  ('guest-imports', 'guest-imports', false, 5242880,
   array['text/csv', 'text/plain', 'application/vnd.ms-excel',
         'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

create or replace function public.storage_restaurant_id(_name text) returns uuid
language plpgsql immutable as $$
begin
  return (split_part(_name, '/', 1))::uuid;
exception when others then
  return null;
end $$;

create policy "media: team uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'restaurant-media' and public.is_member(public.storage_restaurant_id(name)));
create policy "media: team updates" on storage.objects for update to authenticated
  using (bucket_id = 'restaurant-media' and public.is_member(public.storage_restaurant_id(name)));
create policy "media: managers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'restaurant-media' and public.is_manager(public.storage_restaurant_id(name)));

create policy "imports: managers read" on storage.objects for select to authenticated
  using (bucket_id = 'guest-imports' and public.is_manager(public.storage_restaurant_id(name)));
create policy "imports: managers upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'guest-imports' and public.is_manager(public.storage_restaurant_id(name)));
create policy "imports: managers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'guest-imports' and public.is_manager(public.storage_restaurant_id(name)));
