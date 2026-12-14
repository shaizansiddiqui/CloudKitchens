begin;
update public.marketplace_settings set live_booking_enabled = true;
update public.daily_offers set price_paise = 8000, fee_paise = 0, capacity = 20
  where id = '00000000-0000-4000-8000-000000000401';
set local role authenticated;
do $$
declare
  offer public.daily_offers;
  key uuid := gen_random_uuid();
  result jsonb;
  booking uuid;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000101', true);
  select * into strict offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000401';
  result := public.request_booking_quantity(offer.id, key, 'Student', 8000, 0, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2);
  booking := (result->>'id')::uuid;
  assert booking is not null, result::text;
  assert public.request_booking_quantity(offer.id, key, 'Student', 8000, 0, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2) = result;
  assert public.request_booking_quantity(offer.id, key, 'Other recipient', 8000, 0, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2) ? 'error', 'Changed recipient reused a hold';
  assert public.request_fulfilled_booking(offer.id, key, 'Student', 8000, 0, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2,
    'legacy', null, 0, null, null, null, 'online_now') ? 'error', 'Changed payment reused a hold';
  assert (select amount from public.booking_bills where booking_id = booking) = 16000;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = 18;
  assert (select count(*) from public.booking_history where booking_id = booking) = 1;
  assert public.transition_booking(booking, 'cancelled') ? 'id';
  assert public.transition_booking(booking, 'cancelled') ? 'error';
  assert (select servings_remaining from public.daily_offers where id = offer.id) = 20;
  assert public.request_booking_quantity(offer.id, key, 'Student', 8000, 0, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2) = result;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = 20;
end;
$$;
rollback;
\echo Inventory retry checks passed
