-- Run against a seeded test database. Every change is rolled back.
begin;

do $$
declare
  student constant uuid := '00000000-0000-4000-8000-000000000101';
  staff constant uuid := '00000000-0000-4000-8000-000000000103';
  offer public.daily_offers%rowtype;
  retry_key uuid := gen_random_uuid();
  booking_to_test uuid;
  result jsonb;
  original_stock integer;
begin
  select * into strict offer from public.daily_offers
    where id = '00000000-0000-4000-8000-000000000401';
  original_stock := offer.servings_remaining;
  update public.marketplace_settings set live_booking_enabled = true;

  perform set_config('request.jwt.claim.sub', student::text, true);
  set local role authenticated;
  result := public.request_booking(offer.id, retry_key, 'Synthetic student',
    offer.price_paise, offer.fee_paise, offer.pickup_location || ' (old)',
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  assert result->>'error' like 'The price or pickup details changed.%', 'A stale pickup quote must be rejected';

  result := public.request_booking(offer.id, retry_key, 'Synthetic student',
    offer.price_paise + 100, offer.fee_paise, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  assert result->>'error' like 'The price or pickup details changed.%', 'A stale price must be rejected';

  reset role;
  update public.daily_offers set booking_cutoff_at = clock_timestamp() - interval '1 second'
    where id = offer.id returning booking_cutoff_at into offer.booking_cutoff_at;
  set local role authenticated;
  result := public.request_booking(offer.id, retry_key, 'Synthetic student',
    offer.price_paise, offer.fee_paise, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  assert result = '{"error":"Booking has closed."}'::jsonb, 'An expired cutoff must block booking';

  reset role;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = original_stock;
  assert not exists (select from public.bookings where request_key = retry_key);

  update public.daily_offers set booking_cutoff_at = pickup_starts_at
    where id = offer.id returning booking_cutoff_at into offer.booking_cutoff_at;
  set local role authenticated;
  result := public.request_booking(offer.id, retry_key, 'Synthetic student',
    offer.price_paise, offer.fee_paise, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  booking_to_test := (result->>'id')::uuid;
  assert booking_to_test is not null, 'The corrected quote must allow booking';
  assert public.transition_booking(booking_to_test, 'cancelled') ? 'id', 'The owner can cancel a request';
  assert public.transition_booking(booking_to_test, 'cancelled') ? 'error', 'Cancellation cannot be repeated';

  reset role;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = original_stock;
  assert (select count(*) from public.booking_history where booking_history.booking_id = (result->>'id')::uuid
    and status = 'cancelled') = 1;

  set local role authenticated;
  result := public.request_booking(offer.id, gen_random_uuid(), 'Synthetic student',
    offer.price_paise, offer.fee_paise, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  booking_to_test := (result->>'id')::uuid;
  assert booking_to_test is not null;
  perform set_config('request.jwt.claim.sub', staff::text, true);
  assert public.transition_booking(booking_to_test, 'confirmed') ? 'id';
  perform set_config('request.jwt.claim.sub', student::text, true);
  reset role;
  update public.marketplace_settings set live_booking_enabled = false;
  set local role authenticated;
  assert public.transition_booking(booking_to_test, 'cancelled') ? 'id', 'The owner can cancel before cutoff';
  assert public.transition_booking(booking_to_test, 'cancelled') ? 'error';
  reset role;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = original_stock,
    'Pausing new bookings must not consume the cancelled serving';
  update public.marketplace_settings set live_booking_enabled = true;
  set local role authenticated;


  result := public.request_booking(offer.id, gen_random_uuid(), 'Synthetic student',
    offer.price_paise, offer.fee_paise, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  booking_to_test := (result->>'id')::uuid;
  assert booking_to_test is not null;
  perform set_config('request.jwt.claim.sub', staff::text, true);
  assert public.transition_booking(booking_to_test, 'confirmed') ? 'id';

  reset role;
  update public.bookings set cancellation_cutoff_at = clock_timestamp() - interval '1 second'
    where id = (result->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', student::text, true);
  set local role authenticated;
  assert public.transition_booking(booking_to_test, 'cancelled') ? 'error', 'The cutoff must prevent cancellation';
  perform set_config('request.jwt.claim.sub', staff::text, true);
  assert public.transition_booking(booking_to_test, 'ready') ? 'id';
  perform set_config('request.jwt.claim.sub', student::text, true);
  assert public.transition_booking(booking_to_test, 'cancelled') ? 'error', 'A student cannot cancel a ready booking';

  reset role;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = original_stock - 1;
  assert (select status from public.bookings where id = (result->>'id')::uuid) = 'ready';
end;
$$;

rollback;
select 'Booking failure checks passed' as result;
