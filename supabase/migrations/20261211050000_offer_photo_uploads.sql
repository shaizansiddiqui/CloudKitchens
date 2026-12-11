insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('offer-photos', 'offer-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

create or replace function private.can_manage_offer_photo(object_name text)
returns boolean language sql stable set search_path = '' as $$
  select case when (storage.foldername(object_name))[2] = (select auth.uid())::text
    and array_length(storage.foldername(object_name), 1) = 2
    and (storage.foldername(object_name))[1] ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then private.is_admin() or private.is_kitchen_staff(((storage.foldername(object_name))[1])::uuid)
    else false
  end;
$$;
revoke all on function private.can_manage_offer_photo(text) from public, anon;
grant execute on function private.can_manage_offer_photo(text) to authenticated;

drop policy if exists offer_photos_upload on storage.objects;
create policy offer_photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'offer-photos' and private.can_manage_offer_photo(name));
drop policy if exists offer_photos_select_own on storage.objects;
create policy offer_photos_select_own on storage.objects for select to authenticated
  using (bucket_id = 'offer-photos' and private.can_manage_offer_photo(name));
drop policy if exists offer_photos_delete_own on storage.objects;
create policy offer_photos_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'offer-photos' and private.can_manage_offer_photo(name));
