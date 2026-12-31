begin;
insert into public.restaurants(id,slug,name_en) values('96000000-0000-0000-0000-000000000001','label_scope_test','Label test');
insert into public.guests(id,restaurant_id,first_name) values
('96000000-0000-0000-0000-000000000002','96000000-0000-0000-0000-000000000001','A'),
('96000000-0000-0000-0000-000000000003','96000000-0000-0000-0000-000000000001','B');
-- Test-only identity stub, rolled back at the end; no auth account rows are changed.
create or replace function public.is_member(_restaurant_id uuid) returns boolean language sql as $$ select true $$;
select set_config('request.jwt.claim.sub','96000000-0000-0000-0000-000000000004',true);
alter table public.guest_notes drop constraint guest_notes_author_id_fkey;
select public.save_guest_note_labels('96000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000002','Likes :oat milk:','[{"name":"oat milk","scope":"guest"}]');
select public.save_guest_note_labels('96000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000002','Again','[{"name":"OAT MILK","scope":"guest"}]');
select public.save_guest_note_labels('96000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000003','VIP','[{"name":"VIP","scope":"restaurant"}]');
do $$ declare tid uuid; begin
  assert (select count(*) from public.guest_tags where guest_id='96000000-0000-0000-0000-000000000002')=1, 'personal label reused';
  select id into tid from public.guest_tags where guest_id='96000000-0000-0000-0000-000000000002';
  assert exists(select 1 from public.guest_tag_links where tag_id=tid and guest_id='96000000-0000-0000-0000-000000000002'), 'assigned to owner';
  begin
    insert into public.guest_tag_links values('96000000-0000-0000-0000-000000000003',tid);
    raise exception 'expected not_found';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  begin
    perform public.save_guest_note_labels('96000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000003','Should roll back',jsonb_build_array(jsonb_build_object('name','new label','scope','guest'),jsonb_build_object('name','oat milk','scope','guest','tagId',tid)));
    raise exception 'expected not_found';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  assert not exists(select 1 from public.guest_tags where name_en='new label'), 'failed save rolls back label creation';
  assert not exists(select 1 from public.guest_notes where body='Should roll back'), 'failed save rolls back note';
  assert exists(select 1 from public.guest_tags where name_en='VIP' and guest_id is null), 'restaurant-wide label';
  assert not has_function_privilege('anon','public.save_guest_note_labels(uuid,uuid,text,jsonb)','execute'), 'no anonymous access';
end $$;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  begin
    perform public.save_guest_note_labels('96000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000002','Guest attempt','[]');
    raise exception 'expected forbidden';
  exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;
end $$;
rollback;
select 'guest-specific label checks passed';