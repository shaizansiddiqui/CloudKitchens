begin;
update public.marketplace_settings set live_booking_enabled = true;
update public.daily_offers set fulfillment_kinds = array['delivery']
  where id = '00000000-0000-4000-8000-000000000401';

do $$
declare
  offer public.daily_offers;
  result jsonb;
begin
  select * into strict offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000401';
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000101', true);
  set local role authenticated;
  result := public.request_booking_quantity(offer.id, gen_random_uuid(), 'Student', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2);
  assert result ? 'error', 'Restricted service silently became legacy pickup';
  assert public.meal_fulfillment(offer.id)->'options' = '[]'::jsonb;
  assert (select servings_remaining from public.daily_offers where id = offer.id) = offer.servings_remaining;
  reset role;
  update public.daily_offers set fulfillment_kinds = null where id = offer.id;
  assert public.meal_fulfillment(offer.id)#>>'{options,0,kind}' = 'legacy';
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000103', true);
  perform public.save_fulfillment(offer.kitchen_id, '[
    {"kind":"residential","label":"Gate","address":"Synthetic pickup point","publish":true,"start":"19:00","end":"20:00","fee":0}
  ]');
  assert public.meal_fulfillment(offer.id)::text like '%Synthetic pickup point%';
  assert public.set_daily_sales(offer.id, true) ? 'id';
  set local role anon;
  assert public.meal_fulfillment(offer.id) is null, 'Paused offer still exposes pickup details';
  reset role;
  assert public.set_daily_sales(offer.id, false) ? 'id';
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000105', true);
  update public.meals set approval_status = 'suspended' where id = offer.meal_id;
  set local role anon;
  assert public.meal_fulfillment(offer.id) is null, 'Suspended meal still exposes pickup details';
end;
$$;
rollback;
