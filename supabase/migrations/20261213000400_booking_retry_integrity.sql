create table private.booking_request_digests (
  booking_id uuid primary key references public.bookings on delete cascade,
  digest bytea not null
);
revoke all on private.booking_request_digests from public, anon, authenticated;

create or replace function public.request_fulfilled_booking(
  target_offer uuid, retry_key uuid, pickup_name text, expected_price integer,
  expected_fee integer, expected_location text, expected_start timestamptz,
  expected_end timestamptz, expected_cutoff timestamptz, requested_quantity integer,
  selected_kind text, selected_version uuid, selected_fee integer,
  saved_address uuid, new_address text, postal_code text, selected_payment text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  student uuid := auth.uid();
  fingerprint bytea;
  offer public.daily_offers%rowtype;
  existing public.bookings%rowtype;
  settings public.marketplace_settings%rowtype;
  booking_id uuid;
  checked_at timestamptz;
  kitchen_suspended boolean;
  option record;
  address_text text;
  address_postal text;
  handoff_instructions text;
begin
  if student is null or (auth.jwt()->>'is_anonymous')::boolean is true
    or exists (select from public.marketplace_admins where user_id = student) or exists (
      select from public.kitchen_staff where user_id = student
    ) then
    return jsonb_build_object('error', 'Sign in with a student account.');
  end if;
  if retry_key is null or pickup_name is null or length(btrim(pickup_name)) not between 1 and 100 then
    return jsonb_build_object('error', 'Enter a pickup name of up to 100 characters.');
  end if;

  if requested_quantity is null or requested_quantity not between 1 and 20 then
    return jsonb_build_object('error', 'Choose between 1 and 20 servings.');
  end if;

  -- Normalize instants independently of the caller's time zone. Never persist a
  -- second copy of the delivery address, or expose the digest in public reads.
  fingerprint := sha256(convert_to(jsonb_build_array(
    student, retry_key, target_offer, requested_quantity, btrim(pickup_name),
    expected_price, expected_fee, expected_location, extract(epoch from expected_start),
    extract(epoch from expected_end), extract(epoch from expected_cutoff),
    selected_kind, selected_version, selected_fee, selected_payment,
    case when selected_kind = 'delivery' then saved_address end,
    case when selected_kind = 'delivery' and saved_address is null then btrim(new_address) end,
    case when selected_kind = 'delivery' and saved_address is null then btrim(postal_code) end
  )::text, 'UTF8'));

  perform pg_advisory_xact_lock(hashtextextended(student::text || retry_key::text, 0));
  select * into existing from public.bookings
    where student_id = student and request_key = retry_key;
  if found then
    if existing.offer_id is distinct from target_offer or existing.quantity <> requested_quantity then
      return jsonb_build_object('error', 'Open the offer again to start a new request.');
    end if;
    -- Preserve replay of pre-migration bookings, which have no stored digest.
    if exists (select from private.booking_request_digests d
      where d.booking_id = existing.id and d.digest <> fingerprint) then
      return jsonb_build_object('error', 'This request already has a booking with different details. Check My bookings.');
    end if;
    return jsonb_build_object('id', existing.id);
  end if;

  select * into offer from public.daily_offers where id = target_offer for update;
  if not found then
    return jsonb_build_object('error', 'This offer is unavailable.');
  end if;
  select * into settings from public.marketplace_settings where singleton for share;
  select suspended into kitchen_suspended from public.kitchens where id = offer.kitchen_id for share;
  checked_at := clock_timestamp();
  perform private.expire_offer_requests(offer.id, checked_at);
  select servings_remaining into offer.servings_remaining from public.daily_offers where id = target_offer;

  if settings.live_booking_enabled is not true then
    return jsonb_build_object('error', 'Booking is paused.');
  elsif offer.status <> 'published' or kitchen_suspended then
    return jsonb_build_object('error', 'This offer is unavailable.');
  elsif offer.booking_cutoff_at <= checked_at then
    return jsonb_build_object('error', 'Booking has closed.');
  elsif offer.price_paise is null then
    return jsonb_build_object('error', 'The meal price is unavailable.');
  elsif row(offer.price_paise, offer.fee_paise, offer.pickup_location,
      offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at) is distinct from
      row(expected_price, expected_fee, expected_location, expected_start, expected_end, expected_cutoff) then
    return jsonb_build_object('error', 'The price or pickup details changed. Review the current terms and confirm again.');
  elsif offer.servings_remaining < requested_quantity then
    return jsonb_build_object('error', case when offer.servings_remaining = 0 then 'Sold out.' else 'There are fewer servings available than requested.' end);
  end if;

  perform 1 from public.kitchen_fulfillment where kitchen_id = offer.kitchen_id for share;
  select * into option from private.offer_fulfillment(offer) where kind = selected_kind;
  if not found or option.version is distinct from selected_version or option.fee is distinct from selected_fee
    or option.starts_at <= checked_at then
    return jsonb_build_object('error', 'Fulfillment details changed or are unavailable. Review the current options.');
  end if;
  if selected_payment is null or selected_payment not in ('handoff','online_now','online_later','upi','cash') then
    return jsonb_build_object('error', 'Select a payment method.');
  end if;
  if option.kind = 'delivery' then
    if saved_address is not null then
      select a.details, a.postal_code into address_text, address_postal
        from public.customer_addresses a where a.id = saved_address and a.user_id = student;
    else
      address_text := btrim(new_address);
      address_postal := btrim(postal_code);
    end if;
    if not coalesce(length(address_text) between 1 and 300 and
      address_postal = any(string_to_array(option.areas, ', ')), false) then
      return jsonb_build_object('error', 'Enter a complete address in a supported delivery PIN code.');
    end if;
    address_text := address_text || ', ' || address_postal;
  elsif option.kind = 'residential' then
    select item->>'address', item->>'instructions' into address_text, handoff_instructions
      from public.kitchen_fulfillment config cross join lateral jsonb_array_elements(config.options) item
      where config.kitchen_id = offer.kitchen_id and item->>'kind' = 'residential';
  end if;

  -- Recheck after waiting for the service configuration and the daily cap lock.
  perform pg_advisory_xact_lock(192814, offer.service_date - date '2000-01-01');
  checked_at := clock_timestamp();
  if offer.booking_cutoff_at <= checked_at or option.starts_at <= checked_at then
    return jsonb_build_object('error', 'Booking has closed.');
  end if;
  update public.daily_offers set servings_remaining = servings_remaining - requested_quantity
    where id = target_offer and servings_remaining >= requested_quantity;
  if not found then return jsonb_build_object('error', 'Insufficient servings.'); end if;
  insert into public.bookings (
    offer_id, kitchen_id, student_id, request_key, requested_at, response_deadline_at,
    cancellation_cutoff_at, handoff_name, pickup_location, pickup_starts_at,
    pickup_ends_at, price_paise, fee_paise, quantity, fulfillment_kind, payment_choice
  ) values (
    offer.id, offer.kitchen_id, student, retry_key, checked_at,
    least(option.starts_at, checked_at + make_interval(mins => settings.response_minutes)),
    offer.booking_cutoff_at, btrim(pickup_name), option.label, option.starts_at,
    option.ends_at, offer.price_paise, option.fee, requested_quantity, option.kind, selected_payment
  ) returning id into booking_id;
  insert into private.booking_request_digests(booking_id, digest) values (booking_id, fingerprint);
  if address_text is not null or coalesce(handoff_instructions, option.instructions) is not null then
    insert into public.booking_handoff_details(booking_id,address,instructions)
      values (booking_id,address_text,coalesce(handoff_instructions, option.instructions));
  end if;
  insert into public.booking_history (booking_id, status, actor_id, happened_at)
    values (booking_id, 'requested', student, checked_at);
  return jsonb_build_object('id', booking_id);
end;
$$;
