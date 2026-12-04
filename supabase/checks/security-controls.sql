begin;

-- Run against a disposable database with the local seed.
do $$
declare
  student uuid := '00000000-0000-4000-8000-000000000101';
  administrator uuid := '00000000-0000-4000-8000-000000000105';
  staff uuid := '00000000-0000-4000-8000-000000000103';
  first_offer public.daily_offers%rowtype;
  second_offer public.daily_offers%rowtype;
  request_id uuid;
  result jsonb;
begin
  update public.marketplace_settings set live_booking_enabled = true;
  update public.marketplace_features set mode = 'preorder';
  update public.daily_offers
  set service_date = (now() at time zone 'Asia/Kolkata')::date + 7,
      pickup_starts_at = (((now() at time zone 'Asia/Kolkata')::date + 7) + time '18:00') at time zone 'Asia/Kolkata',
      pickup_ends_at = (((now() at time zone 'Asia/Kolkata')::date + 7) + time '19:00') at time zone 'Asia/Kolkata',
      booking_cutoff_at = (((now() at time zone 'Asia/Kolkata')::date + 7) + time '17:00') at time zone 'Asia/Kolkata',
      capacity = greatest(capacity, 24)
  where id in ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000402');

  select * into strict first_offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000401';
  select * into strict second_offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000402';
  update public.daily_offers set servings_remaining = 24 where id in (first_offer.id, second_offer.id);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', administrator, 'aal', 'aal1')::text, true);
  set local role authenticated;
  perform public.configure_pilot(true, 1, array[first_offer.id, second_offer.id]);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', student, 'aal', 'aal1')::text, true);
  result := public.request_booking_quantity(first_offer.id, gen_random_uuid(), 'Security check',
    first_offer.price_paise, first_offer.fee_paise, first_offer.pickup_location, first_offer.pickup_starts_at,
    first_offer.pickup_ends_at, first_offer.booking_cutoff_at, 20);
  assert result ? 'id', 'First reservation must succeed';
  request_id := (result->>'id')::uuid;

  begin
    perform public.request_booking_quantity(second_offer.id, gen_random_uuid(), 'Security check',
      second_offer.price_paise, second_offer.fee_paise, second_offer.pickup_location, second_offer.pickup_starts_at,
      second_offer.pickup_ends_at, second_offer.booking_cutoff_at, 1);
    raise exception 'The servings cap must apply across offers';
  exception when sqlstate 'CK004' then null;
  end;

  assert public.transition_booking(request_id, 'cancelled') ? 'id';
  result := public.request_booking_quantity(second_offer.id, gen_random_uuid(), 'Security check',
    second_offer.price_paise, second_offer.fee_paise, second_offer.pickup_location, second_offer.pickup_starts_at,
    second_offer.pickup_ends_at, second_offer.booking_cutoff_at, 1);
  assert result ? 'id', 'Cancelling must release both the per-account and pilot capacity';

  reset role;
  update private.security_settings set require_privileged_mfa = true;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', administrator, 'aal', 'aal1')::text, true);
  set local role authenticated;
  assert not private.is_admin(), 'Admin requires AAL2';
  assert exists (select from public.marketplace_admins where user_id = administrator), 'Own membership remains discoverable';

  perform set_config('request.jwt.claims', jsonb_build_object('sub', administrator, 'aal', 'aal2')::text, true);
  assert private.is_admin(), 'Admin with verified MFA retains administrative access';

  perform set_config('request.jwt.claims', jsonb_build_object('sub', staff, 'aal', 'aal1')::text, true);
  assert not private.is_kitchen_staff(first_offer.kitchen_id), 'Kitchen staff require AAL2';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', staff, 'aal', 'aal2')::text, true);
  assert private.is_kitchen_staff(first_offer.kitchen_id), 'Assigned staff with MFA retain their access';
  reset role;
end;
$$;

rollback;
select 'Security control checks passed' as result;
