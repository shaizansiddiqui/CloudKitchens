begin;
update public.marketplace_settings set live_booking_enabled = true, delivery_enabled = false;
update public.marketplace_features set mode = 'preorder';
update public.daily_offers set fulfillment_kinds = array['delivery']
  where id = '00000000-0000-4000-8000-000000000401';

set local role authenticated;
do $$
declare
  offer public.daily_offers;
  result jsonb;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000101', true);
  select * into strict offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000401';
  assert public.meal_fulfillment(offer.id)->'options' = '[]'::jsonb,
    'A delivery-only offer must never fall back to legacy pickup';
  result := public.request_booking(offer.id, gen_random_uuid(), 'Synthetic student', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  assert result ? 'error', result::text;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = offer.servings_remaining;
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000103', true);
  result := public.publish_approved_meal(offer.meal_id, offer.service_date + 10,
    '{"fulfillment_kinds":["residential"]}', false);
  assert result->>'error' like '%service%', result::text;
end;
$$;
rollback;
