begin;

update public.marketplace_settings set live_booking_enabled = true;
update public.daily_offers set capacity = 3 where id = '00000000-0000-4000-8000-000000000401';

do $$
declare
  student_a uuid := '00000000-0000-4000-8000-000000000101';
  student_b uuid := '00000000-0000-4000-8000-000000000102';
  admin uuid := '00000000-0000-4000-8000-000000000105';
  application uuid;
  key uuid := gen_random_uuid();
  booking uuid;
  result jsonb;
  offer public.daily_offers%rowtype;
begin
  select * into strict offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000401';
  perform set_config('request.jwt.claim.sub', student_a::text, true);
  set local role authenticated;

  insert into public.customer_profiles (display_name) values ('Sample Student A');
  insert into public.customer_addresses (accommodation, label, details) values ('hostel', 'Sample', 'Gate pickup');
  insert into public.favourites (offer_id) values (offer.id);
  insert into public.partner_applications (kitchen_name, locality) values ('Sample applicant', 'Dodhpur');
  select id into strict application from public.partner_applications;
  begin
    perform public.review_partner_application(application, true);
    raise exception 'A student must not approve a kitchen';
  exception when insufficient_privilege then null;
  end;

  result := public.request_booking_quantity(offer.id, key, 'Student A', offer.price_paise, offer.fee_paise,
    offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2);
  booking := (result->>'id')::uuid;
  assert booking is not null, 'Two servings should be reserved';
  assert (select quantity = 2 and total_paise = offer.total_paise * 2 from public.bookings where id = booking);
  assert public.request_booking_quantity(offer.id, key, 'Student A', offer.price_paise, offer.fee_paise,
    offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2) = result;
  assert public.request_booking_quantity(offer.id, key, 'Student A', offer.price_paise, offer.fee_paise,
    offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 1) ? 'error';

  perform set_config('request.jwt.claim.sub', student_b::text, true);
  assert not exists (select from public.customer_profiles);
  assert not exists (select from public.customer_addresses);
  assert not exists (select from public.favourites);
  assert not exists (select from public.partner_applications);
  assert public.request_booking_quantity(offer.id, gen_random_uuid(), 'Student B', offer.price_paise, offer.fee_paise,
    offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2) ? 'error';
  update public.marketplace_features set mode = 'directory';
  assert (select mode from public.marketplace_features) = 'preorder';
  reset role;

  update public.bookings set requested_at = clock_timestamp() - interval '2 min',
    response_deadline_at = clock_timestamp() - interval '1 min' where id = booking;
  perform private.expire_booking_requests();
  perform private.expire_booking_requests();
  assert (select servings_remaining from public.daily_offers where id = offer.id) = 3;
  assert (select count(*) from public.booking_history where booking_id = booking and status = 'expired') = 1;

  perform set_config('request.jwt.claim.sub', admin::text, true);
  set local role authenticated;
  update public.marketplace_features set mode = 'directory';
  assert exists (select from public.marketplace_audit where action = 'marketplace_features_updated');
  reset role;

  perform set_config('request.jwt.claim.sub', student_a::text, true);
  set local role authenticated;
  begin
    perform public.request_booking_quantity(offer.id, gen_random_uuid(), 'Student A', offer.price_paise, offer.fee_paise,
      offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2);
    raise exception 'Directory mode must block new preorders';
  exception when check_violation then null;
  end;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = 3;
  reset role;

  perform set_config('request.jwt.claim.sub', admin::text, true);
  set local role authenticated;
  perform public.review_partner_application(application, true);
  assert (select status from public.partner_applications where id = application) = 'approved';
  assert exists (select from public.marketplace_audit where resource_id = application and action = 'partner_approved');
  reset role;

  perform set_config('request.jwt.claim.sub', student_a::text, true);
  set local role authenticated;
  assert exists (select from public.kitchen_staff where user_id = student_a);
  reset role;
end;
$$;

rollback;
select 'Marketplace expansion checks passed' as result;
