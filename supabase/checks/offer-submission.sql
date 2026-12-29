-- Disposable local Supabase only. Exercise the editor's draft and direct insert paths.
begin;
insert into auth.users(id) values
  ('22222222-2222-4222-8222-000000000001'),
  ('22222222-2222-4222-8222-000000000002'),
  ('22222222-2222-4222-8222-000000000003');
insert into public.marketplace_admins(user_id) values ('22222222-2222-4222-8222-000000000002');
insert into public.kitchens(id, name, locality) values ('22222222-2222-4222-8222-000000000004', 'Local kitchen', 'Dodhpur');
insert into public.kitchen_staff(kitchen_id, user_id)
  values ('22222222-2222-4222-8222-000000000004', '22222222-2222-4222-8222-000000000001');
insert into public.kitchens(id, name, locality) values ('22222222-2222-4222-8222-000000000005', 'Other kitchen', 'Dodhpur');
insert into public.kitchen_staff(kitchen_id, user_id)
  values ('22222222-2222-4222-8222-000000000005', '22222222-2222-4222-8222-000000000003');
set local role authenticated;
do $$
declare
  staff uuid := '22222222-2222-4222-8222-000000000001';
  admin_id uuid := '22222222-2222-4222-8222-000000000002';
  outsider uuid := '22222222-2222-4222-8222-000000000003';
  kitchen uuid := '22222222-2222-4222-8222-000000000004';
  meal uuid;
  draft_id uuid;
  direct_id uuid;
  day_ist date := (now() at time zone 'Asia/Kolkata')::date + 1;
  opens timestamptz := (day_ist + time '18:00') at time zone 'Asia/Kolkata';
begin
  perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  perform set_config('request.jwt.claim.sub', staff::text, true);
  insert into public.meals(kitchen_id, name, contents, portion)
    values (kitchen, 'Dinner', 'Dal and rice', 'One box') returning id into meal;
  insert into public.daily_offers(kitchen_id, meal_id, service_date, pickup_starts_at, pickup_ends_at,
    booking_cutoff_at, pickup_location, capacity, servings_remaining, status)
    values (kitchen, meal, day_ist, opens, opens + interval '1 hour', opens, 'Gate', 10, 10, 'draft')
    returning id into draft_id;
  update public.daily_offers set status = 'draft', price_paise = 8000 where id = draft_id;
  assert found;
  perform set_config('request.jwt.claim.sub', outsider::text, true);
  update public.daily_offers set status = 'pending' where id = draft_id;
  assert not found;
  perform set_config('request.jwt.claim.sub', staff::text, true);
  update public.daily_offers set capacity = 20, status = 'pending' where id = draft_id and status = 'draft';
  assert found;
  assert exists (select from public.daily_offers where id = draft_id and price_paise = 8000
    and servings_remaining = 20 and status = 'pending');
  update public.daily_offers set status = 'pending' where id = draft_id and status = 'draft';
  assert not found;
  insert into public.daily_offers(kitchen_id, meal_id, service_date, pickup_starts_at, pickup_ends_at,
    booking_cutoff_at, pickup_location, capacity, servings_remaining, status, price_paise)
    values (kitchen, meal, day_ist + 1, opens + interval '1 day', opens + interval '25 hours', opens + interval '1 day', 'Gate', 20, 20, 'pending', 8000)
    returning id into direct_id;
  begin
    update public.daily_offers set status = 'published' where id = draft_id;
    raise exception 'Staff published a pending offer';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', outsider::text, true);
  assert not exists (select from public.daily_offers where id in (draft_id, direct_id));
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  assert public.review_offer_publication(draft_id, false, true) ? 'error', 'Master approval is required';
  perform public.review_master_meal(meal, 'approve');
  update public.daily_offers set status = 'published', photo_url = 'https://example.invalid/dinner.jpg' where id = draft_id;
  assert found;
  perform set_config('request.jwt.claim.sub', staff::text, true);
  begin
    update public.daily_offers set status = 'hidden' where id = draft_id;
    raise exception 'Staff hid a published offer';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', outsider::text, true);
  assert exists (select from public.daily_offers where id = draft_id and status = 'published');
end;
$$;
rollback;
\echo Offer submission passed
