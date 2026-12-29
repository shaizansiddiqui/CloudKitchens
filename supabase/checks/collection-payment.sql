begin;

update public.marketplace_settings
  set live_booking_enabled = true, cash_collection_enabled = true;

do $$
declare
  student uuid := '00000000-0000-4000-8000-000000000101';
  staff uuid := '00000000-0000-4000-8000-000000000103';
  offer public.daily_offers;
  booking uuid;
  bill_amount bigint;
  result jsonb;
begin
  select * into strict offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000401';

  perform set_config('request.jwt.claim.sub', student::text, true);
  set local role authenticated;
  result := public.request_booking(offer.id, gen_random_uuid(), 'Student', offer.price_paise,
    offer.fee_paise, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at);
  assert result ? 'id', result::text;
  booking := (result->>'id')::uuid;
  select amount into bill_amount from public.booking_bills where booking_id = booking;
  assert bill_amount > 0, 'The fixture bill must be payable';

  perform set_config('request.jwt.claim.sub', staff::text, true);
  assert public.transition_booking(booking, 'confirmed') ? 'id';
  assert public.transition_booking(booking, 'ready') ? 'id';
  assert public.transition_booking(booking, 'collected', 'Student') ? 'error',
    'An unpaid pickup cannot be completed';
  assert (select status from public.bookings where id = booking) = 'ready',
    'A blocked completion must not change the status';
  assert not exists (select from public.booking_history where booking_id = booking and status = 'collected');

  assert public.record_booking_cash(booking, bill_amount) ? 'ok';
  -- Simulate payment reconciliation errors on the disposable fixture.
  reset role;
  update public.booking_payments set amount = bill_amount - 1 where booking_id = booking;
  set local role authenticated;
  assert public.transition_booking(booking, 'collected', 'Student') ? 'error', 'A short payment cannot close the bill';
  reset role;
  update public.booking_payments set amount = bill_amount, refund_status = 'processed' where booking_id = booking;
  set local role authenticated;
  assert public.transition_booking(booking, 'collected', 'Student') ? 'error', 'A refunded payment cannot close the bill';
  reset role;
  update public.booking_payments set refund_status = null where booking_id = booking;
  update public.booking_bills set amount = 0 where booking_id = booking;
  set local role authenticated;
  assert public.transition_booking(booking, 'collected', 'Student') ? 'error', 'Bill must match the booking total';
  reset role;
  update public.booking_bills set amount = bill_amount where booking_id = booking;
  set local role authenticated;
  assert public.transition_booking(booking, 'collected') ? 'error';
  assert public.transition_booking(booking, 'collected', 'Different recipient') ? 'error';
  assert public.transition_booking(booking, 'collected', ' student ') ? 'id', 'Payment unlocks pickup completion';
  assert (select status from public.bookings where id = booking) = 'collected';
  assert (select count(*) from public.booking_history where booking_id = booking and status = 'collected'
    and actor_id = staff and reason = 'Pickup name verified by staff.') = 1;
end;
$$;

rollback;
select 'Payment-before-completion checks passed' as result;
