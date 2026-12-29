begin;

update public.marketplace_settings set live_booking_enabled = true, cash_collection_enabled = true;
update public.daily_offers set capacity = 1
where id = '00000000-0000-4000-8000-000000000401';

do $$
declare
  student_a uuid := '00000000-0000-4000-8000-000000000101';
  student_b uuid := '00000000-0000-4000-8000-000000000102';
  staff_a uuid := '00000000-0000-4000-8000-000000000103';
  staff_b uuid := '00000000-0000-4000-8000-000000000104';
  offer public.daily_offers%rowtype;
  first_key uuid := gen_random_uuid();
  second_key uuid := gen_random_uuid();
  first_booking uuid;
  second_booking uuid;
  final_booking uuid;
  result jsonb;
begin
  select * into strict offer from public.daily_offers
    where id = '00000000-0000-4000-8000-000000000401';
  perform set_config('request.jwt.claim.sub', student_a::text, true);
  set local role authenticated;

  result := public.request_booking(offer.id, first_key, 'Student A', offer.price_paise + 1,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  assert result ? 'error', 'A changed quote must be rejected';
  result := public.request_booking(offer.id, first_key, 'Student A', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  first_booking := (result->>'id')::uuid;
  assert first_booking is not null, 'The first student must receive the last serving';
  assert public.request_booking(offer.id, first_key, 'Student A', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at)
    = result, 'A retry must return the original booking even when sold out';

  perform set_config('request.jwt.claim.sub', student_b::text, true);
  assert public.request_booking(offer.id, second_key, 'Student B', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at)
    = '{"error":"Sold out."}'::jsonb, 'A second student cannot take the held serving';
  assert public.transition_booking(first_booking, 'cancelled') ? 'error', 'A student cannot cancel another booking';

  perform set_config('request.jwt.claim.sub', staff_b::text, true);
  assert public.transition_booking(first_booking, 'confirmed') ? 'error', 'An unassigned kitchen cannot confirm';
  perform set_config('request.jwt.claim.sub', staff_a::text, true);
  assert public.transition_booking(first_booking, 'rejected') ? 'error', 'Rejection requires a reason';
  assert public.transition_booking(first_booking, 'rejected', 'Unavailable') ? 'id', 'Staff can reject a request';
  assert public.transition_booking(first_booking, 'rejected', 'Unavailable') ? 'error', 'Rejection cannot release twice';

  perform set_config('request.jwt.claim.sub', student_b::text, true);
  result := public.request_booking(offer.id, second_key, 'Student B', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  second_booking := (result->>'id')::uuid;
  assert second_booking is not null, 'Rejection must release the last serving';

  reset role;
  update public.bookings set requested_at = clock_timestamp() - interval '2 minutes',
    response_deadline_at = clock_timestamp() - interval '1 minute' where id = second_booking;
  perform private.expire_booking_requests();
  perform private.expire_booking_requests();
  assert (select status from public.bookings where id = second_booking) = 'expired', 'Overdue requests must expire';
  assert (select count(*) from public.booking_history where booking_id = second_booking and status = 'expired') = 1,
    'Expiry must be recorded once';
  assert (select servings_remaining from public.daily_offers where id = offer.id) = 1,
    'Expiry must release the last serving exactly once';

  perform set_config('request.jwt.claim.sub', student_a::text, true);
  set local role authenticated;
  result := public.request_booking(offer.id, gen_random_uuid(), 'Student A', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  final_booking := (result->>'id')::uuid;
  assert final_booking is not null, 'The released serving can be reserved';

  reset role;
  update public.daily_offers set pickup_location = 'Changed pickup location', price_paise = price_paise + 100
    where id = offer.id;
  perform set_config('request.jwt.claim.sub', staff_a::text, true);
  set local role authenticated;
  assert public.transition_booking(final_booking, 'confirmed') ? 'id', 'Assigned staff can confirm';
  assert public.transition_booking(final_booking, 'ready') ? 'id', 'Assigned staff can mark ready';
  assert public.transition_booking(final_booking, 'collected', 'Student A') ? 'error', 'An unpaid pickup cannot be completed';
  assert public.record_booking_cash(final_booking,
    (select amount from public.booking_bills where booking_id = final_booking)) ? 'ok', 'Staff can record cash';
  assert public.transition_booking(final_booking, 'collected', 'Student A') ? 'id', 'Assigned staff can record collection';
  reset role;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = 0,
    'Fulfilment must use the original hold';
  assert (select price_paise = offer.price_paise and pickup_location = offer.pickup_location
    from public.bookings where id = final_booking), 'Offer edits must preserve the agreed terms';
  assert (select count(*) from public.booking_history where booking_id = final_booking) = 4,
    'Each successful transition must add history';
end;
$$;

rollback;
select 'Booking workflow checks passed' as result;
