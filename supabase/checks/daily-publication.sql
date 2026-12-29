begin;
update public.marketplace_settings set live_booking_enabled = true, delivery_enabled = true;
update public.marketplace_features set mode = 'preorder';
set local role authenticated;
do $$
declare
  staff uuid := '00000000-0000-4000-8000-000000000103';
  meal uuid := '00000000-0000-4000-8000-000000000301';
  day date := (now() at time zone 'Asia/Kolkata')::date + 14;
  offer public.daily_offers;
  result jsonb;
begin
  perform set_config('request.jwt.claim.sub', staff::text, true);
  result := public.publish_approved_meal(meal, day, '{"capacity":20,"price_paise":8000,"fee_paise":0}', true);
  assert result ? 'id', result::text;
  assert current_setting('homefin.staff_publish', true) is distinct from '1';
  select * into strict offer from public.daily_offers where id = (result->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000101', true);
  result := public.request_booking_quantity(offer.id, gen_random_uuid(), 'Student', 8000, 0, offer.pickup_location,
    offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2);
  assert result ? 'id', result::text;
  perform set_config('request.jwt.claim.sub', staff::text, true);
  assert public.set_daily_sales(offer.id, true) ? 'id';
  assert public.publish_approved_meal(meal, day, '{"capacity":1}', true) ? 'error';
  assert public.publish_approved_meal(meal, day, '{"capacity":25,"booking_opens":"18:00","booking_cutoff":"18:00"}', true) ? 'error';
  assert (select default_capacity = 20 from public.meals where id = meal);
  assert (select sales_paused and servings_remaining = 18 from public.daily_offers where id = offer.id);
  assert public.set_daily_sales(offer.id, false) ? 'id';
  assert public.publish_approved_meal(meal, day, '{"capacity":22}', false) ? 'id';
  assert (select servings_remaining = 20 from public.daily_offers where id = offer.id);
  assert public.set_daily_sales(offer.id, true) ? 'id';
  perform public.save_fulfillment(offer.kitchen_id, '[{"kind":"counter","label":"Gate","start":"16:00","end":"17:00","fee":0}]');
  assert public.set_daily_sales(offer.id, false)->>'error' like '%service%';
  result := public.publish_approved_meals(array[meal], day);
  assert jsonb_array_length(result->'failed') = 1, result::text;
  assert (select sales_paused and servings_remaining = 20 from public.daily_offers where id = offer.id);
  perform public.save_fulfillment(offer.kitchen_id, '[
    {"kind":"delivery","label":"Home delivery","areas":"202001","start":"19:00","end":"20:00","fee":3000}
  ]');
  assert public.publish_approved_meal(meal, day + 1) ? 'error';
  assert not exists (select from public.daily_offers where meal_id = meal and service_date = day + 1);
  assert public.set_daily_sales(offer.id, false, false) ? 'error';
  assert public.set_daily_sales(offer.id, false, true) ? 'id';
  assert public.publish_approved_meal(meal, day + 1, null, false, true) ? 'id';
  assert not has_column_privilege('authenticated', 'public.daily_offers', 'sales_paused', 'UPDATE');
end;
$$;
rollback;
