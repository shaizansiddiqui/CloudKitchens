begin;

update public.marketplace_settings
  set live_booking_enabled = true, delivery_enabled = true, cash_collection_enabled = true;
update public.marketplace_features set mode = 'preorder';
update public.daily_offers set price_paise = 10000
  where id = '00000000-0000-4000-8000-000000000401';

do $$
declare
  student uuid := '00000000-0000-4000-8000-000000000101';
  staff uuid := '00000000-0000-4000-8000-000000000103';
  other_staff uuid := '00000000-0000-4000-8000-000000000104';
  offer public.daily_offers;
  version uuid;
  counter_booking uuid;
  residential_booking uuid;
  delivery_booking uuid;
  retry_key uuid := gen_random_uuid();
  attempt uuid;
  result jsonb;
begin
  select * into strict offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000401';

  perform set_config('request.jwt.claim.sub', student::text, true);
  set local role authenticated;
  result := public.request_booking_quantity(offer.id, gen_random_uuid(), 'Student', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2);
  assert result ? 'id', result::text;
  assert (select total_paise from public.bookings where id = (result->>'id')::uuid) = 21000,
    'Legacy fees still apply per serving';
  assert public.transition_booking((result->>'id')::uuid, 'cancelled') ? 'id';

  perform set_config('request.jwt.claim.sub', staff::text, true);
  perform public.save_fulfillment(offer.kitchen_id, '[
    {"kind":"counter","label":"Canteen counter","start":"19:00","end":"20:00","fee":0},
    {"kind":"residential","label":"Dodhpur","address":"Private synthetic address","start":"19:00","end":"20:00","fee":500},
    {"kind":"delivery","label":"Home delivery","areas":"202001","start":"19:00","end":"20:00","fee":3000}
  ]'::jsonb);
  select config.version into version from public.kitchen_fulfillment config where kitchen_id = offer.kitchen_id;
  perform set_config('request.jwt.claim.sub', student::text, true);
  assert public.meal_fulfillment(offer.id)::text not like '%Private synthetic address%', 'Browse protects the exact address';

  result := public.request_fulfilled_booking(offer.id, retry_key, 'Student', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2,
    'delivery', version, 3000, null, 'Synthetic hostel', '202002', 'online_later');
  assert result ? 'error' and result->>'error' like '%PIN code%', result::text;
  result := public.request_fulfilled_booking(offer.id, retry_key, 'Student', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2,
    'delivery', version, 3000, null, 'Synthetic hostel', '202001', 'online_later');
  assert result ? 'id', result::text;
  delivery_booking := (result->>'id')::uuid;
  assert public.request_fulfilled_booking(offer.id, retry_key, 'Student', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 2,
    'delivery', version, 3000, null, 'Synthetic hostel', '202001', 'online_later') = result;
  assert (select amount from public.booking_bills where booking_id = delivery_booking) = 23000, 'Delivery is charged once';

  result := public.request_fulfilled_booking(offer.id, gen_random_uuid(), 'Student', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 1,
    'counter', version, 0, null, null, null, 'cash');
  assert result ? 'id', result::text;
  counter_booking := (result->>'id')::uuid;
  assert (select amount from public.booking_bills where booking_id = counter_booking) = 10000;
  result := public.request_fulfilled_booking(offer.id, gen_random_uuid(), 'Student', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 1,
    'residential', version, 500, null, null, null, 'upi');
  assert result ? 'id', result::text;
  residential_booking := (result->>'id')::uuid;
  assert not exists (select from public.booking_handoff_details where booking_id = residential_booking);

  perform set_config('request.jwt.claim.sub', other_staff::text, true);
  assert not exists (select from public.booking_bills where booking_id = delivery_booking);
  assert not exists (select from public.booking_handoff_details where booking_id = delivery_booking);
  assert public.transition_booking(delivery_booking, 'confirmed') ? 'error';
  assert public.record_booking_cash(counter_booking, 10000) ? 'error';

  perform set_config('request.jwt.claim.sub', staff::text, true);
  assert public.transition_booking(counter_booking, 'confirmed') ? 'id';
  assert public.transition_booking(counter_booking, 'ready') ? 'id';
  assert public.record_booking_cash(counter_booking, 10000) ? 'ok';
  assert public.record_booking_cash(counter_booking, 10000) ? 'error';
  assert public.transition_booking(counter_booking, 'collected', 'Student') ? 'id';
  assert public.transition_booking(residential_booking, 'confirmed') ? 'id';

  perform set_config('request.jwt.claim.sub', student::text, true);
  assert (select address from public.booking_handoff_details where booking_id = residential_booking) = 'Private synthetic address';
  perform set_config('request.jwt.claim.sub', staff::text, true);
  assert public.transition_booking(residential_booking, 'ready') ? 'id';
  assert public.transition_booking(delivery_booking, 'confirmed') ? 'id';
  assert public.transition_booking(delivery_booking, 'ready') ? 'error';
  assert public.transition_booking(delivery_booking, 'preparing') ? 'id';
  assert public.transition_booking(delivery_booking, 'out_for_delivery') ? 'id';
  assert public.transition_booking(delivery_booking, 'arrived') ? 'id';
  assert public.transition_booking(delivery_booking, 'delivered') ? 'error', 'An unpaid delivery cannot be completed';

  reset role;
  result := public.begin_booking_payment(residential_booking, 'test_qr');
  assert result ? 'id', result::text;
  attempt := (result->>'id')::uuid;
  update public.payment_attempts set state = 'open', provider_id = 'test_expired', expires_at = now() - interval '1 second'
    where id = attempt;
  set local role authenticated;
  assert public.record_booking_cash(residential_booking, 10500) ? 'error', 'Cash blocks on unresolved digital payment';
  reset role;
  begin
    perform public.settle_test_qr(residential_booking);
    raise exception 'An expired test QR accepted payment' using errcode = 'XX000';
  exception when raise_exception then
    null;
  end;
  perform public.close_test_qr(attempt);
  result := public.begin_booking_payment(residential_booking, 'test_qr');
  assert result ? 'id';
  update public.payment_attempts set state = 'open', provider_id = 'test_active' where id = (result->>'id')::uuid;
  perform public.settle_test_qr(residential_booking);

  result := public.begin_booking_payment(delivery_booking, 'online');
  assert result ? 'id', 'Online payment remains available at delivery';
  attempt := (result->>'id')::uuid;
  update public.payment_attempts set state = 'open', provider_id = 'order_delivery' where id = attempt;
  assert public.begin_booking_payment(delivery_booking, 'online')->>'id' = attempt::text;
  begin
    perform public.settle_booking_payment('wrong', 'payment.captured', 'order_delivery', 'pay_wrong', 100, 'INR');
    raise exception 'Incorrect amount settled' using errcode = 'XX000';
  exception when raise_exception then
    null;
  end;
  perform public.settle_booking_payment('captured', 'payment.captured', 'order_delivery', 'pay_delivery', 23000, 'INR');
  perform public.settle_booking_payment('captured', 'payment.captured', 'order_delivery', 'pay_delivery', 23000, 'INR');
  perform public.settle_booking_payment('also_captured', 'payment.captured', 'order_delivery', 'pay_delivery', 23000, 'INR');
  perform public.settle_booking_payment('duplicate', 'payment.captured', 'order_delivery', 'pay_duplicate', 23000, 'INR');
  assert (select count(*) from public.booking_payments where booking_id = delivery_booking) = 2;
  assert (select duplicate and refund_status = 'pending' from public.booking_payments where reference = 'pay_duplicate');
  perform public.apply_booking_refund('refund-failed', 'refund.failed', 'pay_duplicate', 'rfnd_duplicate', 23000, 'failed');
  assert (select refund_status from public.booking_payments where reference = 'pay_duplicate') = 'failed';
  perform public.apply_booking_refund('refund-processed', 'refund.processed', 'pay_duplicate', 'rfnd_duplicate', 23000, 'processed');
  perform public.apply_booking_refund('refund-pending', 'refund.created', 'pay_duplicate', 'rfnd_duplicate', 23000, 'pending');
  assert (select refund_status from public.booking_payments where reference = 'pay_duplicate') = 'processed';

  perform set_config('request.jwt.claim.sub', staff::text, true);
  set local role authenticated;
  assert public.transition_booking(delivery_booking, 'delivered') ? 'id', 'Payment unlocks delivery completion';
  reset role;

  set local role authenticated;
  assert public.transition_booking(residential_booking, 'cancelled', 'Test cancellation') ? 'id';
  reset role;
  assert (select refund_status from public.booking_payments where booking_id = residential_booking) = 'pending';

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000102', true);
  set local role authenticated;
  result := public.request_fulfilled_booking(offer.id, gen_random_uuid(), 'Student B', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at, 1,
    'counter', version, 0, null, null, null, 'online_now');
  assert result ? 'id', result::text;
  counter_booking := (result->>'id')::uuid;
  reset role;
  result := public.begin_booking_payment(counter_booking, 'online');
  update public.payment_attempts set state = 'open', provider_id = 'order_prepay' where id = (result->>'id')::uuid;
  perform public.settle_booking_payment('prepay', 'payment.captured', 'order_prepay', 'pay_prepay', 10000, 'INR');
  assert (select status from public.bookings where id = counter_booking) = 'requested';
  assert (select refund_status from public.booking_payments where reference = 'pay_prepay') is null;
  perform set_config('request.jwt.claim.sub', staff::text, true);
  set local role authenticated;
  assert public.transition_booking(counter_booking, 'rejected', 'Test rejection') ? 'id';
  reset role;
  assert (select refund_status from public.booking_payments where reference = 'pay_prepay') = 'pending';
  perform public.settle_booking_payment('late_capture', 'payment.captured', 'order_prepay', 'pay_late', 10000, 'INR');
  assert (select refund_status from public.booking_payments where reference = 'pay_late') = 'pending';
end;
$$;

rollback;
select 'Fulfillment and payment checks passed' as result;
