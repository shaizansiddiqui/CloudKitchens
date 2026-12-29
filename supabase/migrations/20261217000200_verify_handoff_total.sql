-- Strict cash integrity: a booking with an outstanding bill cannot be completed.
-- Staff record cash, UPI or online payment first, then the handoff transition.
create or replace function public.transition_booking(
  target_booking uuid, next_status public.booking_status, transition_reason text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  booking public.bookings%rowtype;
  offer public.daily_offers%rowtype;
  assigned boolean;
  administrator boolean;
  checked_at timestamptz;
  reason text := nullif(btrim(transition_reason), '');
begin
  select * into booking from public.bookings where id = target_booking;
  assigned := private.is_kitchen_staff(booking.kitchen_id);
  administrator := private.is_admin();
  if actor is null or booking.id is null
    or not (assigned or administrator or actor = booking.student_id) then
    return jsonb_build_object('error', 'Booking unavailable.');
  end if;

  select * into offer from public.daily_offers where id = booking.offer_id for update;
  checked_at := clock_timestamp();
  perform private.expire_offer_requests(offer.id, checked_at);
  select * into booking from public.bookings where id = target_booking for update;

  if next_status = 'cancelled' and (assigned or administrator or actor = booking.student_id) then
    if booking.status not in ('requested', 'confirmed', 'ready', 'preparing', 'out_for_delivery', 'arrived') then
      return jsonb_build_object('error', 'This booking is no longer eligible for cancellation. Contact the kitchen for help.');
    end if;
    if assigned or administrator then
      if reason is null then
        return jsonb_build_object('error', 'Enter a cancellation reason.');
      end if;
    elsif booking.status <> 'requested' and (
      booking.status <> 'confirmed' or checked_at >= booking.cancellation_cutoff_at
    ) then
      return jsonb_build_object('error', 'This booking is no longer eligible for online cancellation. Contact the kitchen for help.');
    end if;
    reason := coalesce(reason, 'Cancelled by the student.');
  elsif assigned and (
    (booking.status = 'requested' and next_status in ('confirmed', 'rejected'))
    or (booking.fulfillment_kind <> 'delivery' and booking.status = 'confirmed' and next_status = 'ready')
    or (booking.status = 'ready' and next_status = 'collected')
    or (booking.fulfillment_kind = 'delivery' and (booking.status, next_status) in (
      ('confirmed'::public.booking_status, 'preparing'::public.booking_status),
      ('preparing', 'out_for_delivery'), ('out_for_delivery', 'arrived'), ('arrived', 'delivered')))
  ) then
    if next_status = 'rejected' and reason is null then
      return jsonb_build_object('error', 'Enter a rejection reason.');
    end if;
    if next_status = 'collected' then
      if reason is null or lower(reason) is distinct from lower(btrim(booking.handoff_name)) then
        return jsonb_build_object('error', 'Ask for the pickup name and check it against this booking.');
      end if;
      reason := 'Pickup name verified by staff.';
    end if;
    if next_status in ('collected', 'delivered')
      and not exists (
        select from public.booking_bills bill
        where bill.booking_id = booking.id and bill.amount = booking.total_paise
          and (bill.amount = 0 or exists (
            select from public.booking_payments payment
            where payment.booking_id = bill.booking_id and not payment.duplicate
              and payment.refund_status is null and payment.amount = bill.amount
          ))
      ) then
      return jsonb_build_object('error', 'Verify the bill and full payment before completing this booking.');
    end if;
  else
    return jsonb_build_object('error', 'This status change is no longer available.');
  end if;

  if length(reason) > 500 then
    return jsonb_build_object('error', 'Use up to 500 characters for the reason.');
  end if;
  update public.bookings set status = next_status where id = target_booking;
  insert into public.booking_history (booking_id, status, actor_id, happened_at, reason)
    values (target_booking, next_status, actor, checked_at, reason);

  if next_status = 'rejected' or (next_status = 'cancelled' and (
    -- Availability switches govern new orders. They must not strand released portions.
    booking.status = 'requested' or
    (booking.status = 'confirmed' and offer.booking_cutoff_at > checked_at)
  )) then
    update public.daily_offers set servings_remaining = servings_remaining + booking.quantity where id = offer.id;
  end if;
  return jsonb_build_object('id', target_booking);
end;
$$;
