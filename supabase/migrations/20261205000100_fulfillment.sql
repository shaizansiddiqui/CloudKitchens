create function private.valid_fulfillment(options jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(options) <> 'array' then false else
    jsonb_array_length(options) between 1 and 3
    and (select count(distinct item->>'kind') from jsonb_array_elements(options) item) = jsonb_array_length(options)
    and not exists (
      select from jsonb_array_elements(options) item where not coalesce(
        item->>'kind' in ('counter', 'residential', 'delivery')
        and length(btrim(item->>'label')) between 1 and 150
        and coalesce(length(item->>'instructions'), 0) <= 500
        and (item->>'fee') ~ '^[0-9]{1,7}$'
        and (item->>'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and (item->>'end') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and item->>'start' < item->>'end'
        and (item->>'kind' <> 'residential' or length(btrim(item->>'address')) between 1 and 300)
        and (item->>'kind' <> 'delivery' or (item->>'areas') ~ '^[1-9][0-9]{5}(, [1-9][0-9]{5})*$'
          and length(item->>'areas') <= 320), false)
    ) end;
$$;
grant execute on function private.valid_fulfillment(jsonb) to authenticated;

alter table public.partner_applications add column fulfillment jsonb check (fulfillment is null or private.valid_fulfillment(fulfillment));
grant insert (fulfillment) on public.partner_applications to authenticated;
create table public.kitchen_fulfillment (
  kitchen_id uuid primary key references public.kitchens on delete cascade,
  options jsonb not null check (private.valid_fulfillment(options)),
  version uuid not null default gen_random_uuid()
);
alter table public.kitchen_fulfillment enable row level security;
revoke all on public.kitchen_fulfillment from public, anon, authenticated;
grant select on public.kitchen_fulfillment to authenticated;
create policy fulfillment_read on public.kitchen_fulfillment for select to authenticated
  using (private.is_admin() or private.is_kitchen_staff(kitchen_id));
create function public.save_fulfillment(target_kitchen uuid, options jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_kitchen_staff(target_kitchen) then
    raise insufficient_privilege;
  end if;
  insert into public.kitchen_fulfillment as config (kitchen_id, options)
    values (target_kitchen, options)
    on conflict (kitchen_id) do update set options = excluded.options, version = gen_random_uuid();
end;
$$;
revoke all on function public.save_fulfillment(uuid,jsonb) from public, anon;
grant execute on function public.save_fulfillment(uuid,jsonb) to authenticated;

create function private.apply_partner_fulfillment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and old.status = 'pending' and new.fulfillment is not null then
    insert into public.kitchen_fulfillment(kitchen_id, options) values (new.kitchen_id, new.fulfillment);
  end if;
  return new;
end;
$$;
create trigger apply_partner_fulfillment after update of status on public.partner_applications
for each row execute function private.apply_partner_fulfillment();

alter table public.daily_offers add column fulfillment_kinds text[]
  check (fulfillment_kinds <@ array['counter','residential','delivery']::text[] and cardinality(fulfillment_kinds) > 0);
grant insert (fulfillment_kinds), update (fulfillment_kinds) on public.daily_offers to authenticated;
alter table public.customer_addresses add column postal_code text check (postal_code ~ '^[1-9][0-9]{5}$');

-- Delivery requires both an admin database opt-in and a Worker opt-in.
alter table public.marketplace_settings add column delivery_enabled boolean not null default false;

create function private.offer_fulfillment(offer public.daily_offers)
returns table (kind text, label text, fee integer, starts_at timestamptz, ends_at timestamptz,
  instructions text, areas text, address text, version uuid)
language sql stable set search_path = '' as $$
  select item->>'kind', item->>'label', (item->>'fee')::integer,
    (offer.service_date + (item->>'start')::time) at time zone 'Asia/Kolkata',
    (offer.service_date + (item->>'end')::time) at time zone 'Asia/Kolkata',
    case when item->>'kind' = 'residential' and item->>'publish' is distinct from 'true'
      then null else item->>'instructions' end,
    item->>'areas',
    case when item->>'kind' = 'residential' and item->>'publish' = 'true' then item->>'address' end,
    config.version
  from public.kitchen_fulfillment config cross join lateral jsonb_array_elements(config.options) item
  where config.kitchen_id = offer.kitchen_id
    and (offer.fulfillment_kinds is null or item->>'kind' = any(offer.fulfillment_kinds))
    and (item->>'kind' <> 'delivery' or exists (
      select from public.marketplace_settings where singleton and delivery_enabled))
    and (offer.service_date + (item->>'start')::time) at time zone 'Asia/Kolkata' >= offer.booking_cutoff_at
  union all
  select 'legacy', offer.pickup_location, offer.fee_paise, offer.pickup_starts_at, offer.pickup_ends_at,
    null, null, null, null
  where not exists (select from public.kitchen_fulfillment where kitchen_id = offer.kitchen_id);
$$;

create function public.meal_fulfillment(target_offer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'configured', exists (select from public.kitchen_fulfillment where kitchen_id = offer.kitchen_id),
    'options', coalesce((select jsonb_agg(to_jsonb(option) order by option.kind)
      from private.offer_fulfillment(offer) option where option.ends_at > now()), '[]'::jsonb))
  from public.daily_offers offer join public.kitchens kitchen on kitchen.id = offer.kitchen_id
  where offer.id = target_offer and offer.status = 'published' and not kitchen.suspended
    and offer.pickup_ends_at > now();
$$;
revoke all on function public.meal_fulfillment(uuid) from public;
grant execute on function public.meal_fulfillment(uuid) to anon, authenticated;

alter table public.bookings
  add column fulfillment_kind text not null default 'legacy' check (fulfillment_kind in ('legacy','counter','residential','delivery')),
  add column payment_choice text not null default 'handoff' check (payment_choice in ('handoff','online_now','online_later','upi','cash'));
alter table public.bookings alter column total_paise set expression as
  (price_paise::bigint * quantity + fee_paise::bigint * case when fulfillment_kind = 'legacy' then quantity else 1 end);

create table public.booking_handoff_details (
  booking_id uuid primary key references public.bookings on delete cascade,
  address text,
  instructions text
);
alter table public.booking_handoff_details enable row level security;
revoke all on public.booking_handoff_details from public, anon, authenticated;
grant select on public.booking_handoff_details to authenticated;
create policy handoff_details_read on public.booking_handoff_details for select to authenticated using (exists (
  select from public.bookings booking where booking.id = booking_id
    and (private.is_admin() or private.is_kitchen_staff(booking.kitchen_id)
      or (booking.student_id = (select auth.uid()) and (booking.fulfillment_kind <> 'residential'
        or booking.status in ('confirmed','ready','collected'))))
));

create function public.request_fulfilled_booking(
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

  perform pg_advisory_xact_lock(hashtextextended(student::text || retry_key::text, 0));
  select * into existing from public.bookings
    where student_id = student and request_key = retry_key;
  if found then
    if existing.offer_id is distinct from target_offer or existing.quantity <> requested_quantity then
      return jsonb_build_object('error', 'Open the offer again to start a new request.');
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

  update public.daily_offers set servings_remaining = servings_remaining - requested_quantity where id = target_offer;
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
  if address_text is not null or coalesce(handoff_instructions, option.instructions) is not null then
    insert into public.booking_handoff_details(booking_id,address,instructions)
      values (booking_id,address_text,coalesce(handoff_instructions, option.instructions));
  end if;
  insert into public.booking_history (booking_id, status, actor_id, happened_at)
    values (booking_id, 'requested', student, checked_at);
  return jsonb_build_object('id', booking_id);
end;
$$;

revoke all on function public.request_fulfilled_booking(uuid,uuid,text,integer,integer,text,timestamptz,timestamptz,timestamptz,integer,text,uuid,integer,uuid,text,text,text) from public, anon;
grant execute on function public.request_fulfilled_booking(uuid,uuid,text,integer,integer,text,timestamptz,timestamptz,timestamptz,integer,text,uuid,integer,uuid,text,text,text) to authenticated;
create or replace function public.request_booking_quantity(
  target_offer uuid, retry_key uuid, pickup_name text, expected_price integer,
  expected_fee integer, expected_location text, expected_start timestamptz,
  expected_end timestamptz, expected_cutoff timestamptz, requested_quantity integer
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  return public.request_fulfilled_booking(target_offer, retry_key, pickup_name, expected_price,
    expected_fee, expected_location, expected_start, expected_end, expected_cutoff, requested_quantity,
    'legacy', null, expected_fee, null, null, null, 'handoff');
end;
$$;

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
    booking.status = 'requested' or (
      booking.status = 'confirmed' and offer.status = 'published'
      and offer.booking_cutoff_at > checked_at and offer.price_paise is not null
      and exists (select from public.kitchens where id = offer.kitchen_id and not suspended)
      and exists (select from public.marketplace_settings where singleton and live_booking_enabled)
    )
  )) then
    update public.daily_offers set servings_remaining = servings_remaining + booking.quantity where id = offer.id;
  end if;
  return jsonb_build_object('id', target_booking);
end;
$$;

-- Serialize reservations for a pickup day, including bookings across different offers.
create or replace function private.enforce_pilot_configuration()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  pilot public.pilot_configuration%rowtype;
  pickup_day date := (new.pickup_starts_at at time zone 'Asia/Kolkata')::date;
  day_start timestamptz := pickup_day::timestamp at time zone 'Asia/Kolkata';
  next_day_start timestamptz := (pickup_day + 1)::timestamp at time zone 'Asia/Kolkata';
  checked_at timestamptz;
  student_orders bigint;
  student_servings bigint;
begin
  select * into strict pilot from public.pilot_configuration where singleton for share;
  if pilot.enabled and (
    not (new.offer_id = any(pilot.offer_ids))
    or (new.pickup_starts_at at time zone 'Asia/Kolkata')::time <> pilot.pickup_starts
    or (new.pickup_ends_at at time zone 'Asia/Kolkata')::time <> pilot.pickup_ends
  ) then
    raise exception 'This offer is outside the current pilot.' using errcode = 'CK001';
  end if;

  perform pg_advisory_xact_lock(192814, pickup_day - date '2000-01-01');
  checked_at := clock_timestamp();

  select count(*), coalesce(sum(quantity), 0)
    into student_orders, student_servings
    from public.bookings
    where student_id = new.student_id
      and pickup_starts_at >= day_start and pickup_starts_at < next_day_start
      and (status in ('confirmed', 'ready', 'collected', 'preparing', 'out_for_delivery', 'arrived', 'delivered')
        or (status = 'requested' and response_deadline_at > checked_at));

  if student_orders >= 3 or student_servings + new.quantity > 20 then
    raise exception 'Daily student order limit reached.' using errcode = 'CK004';
  end if;

  if pilot.enabled and (
    select count(*) from public.bookings
    where pickup_starts_at >= day_start and pickup_starts_at < next_day_start
      and (status in ('confirmed', 'ready', 'collected', 'preparing', 'out_for_delivery', 'arrived', 'delivered')
        or (status = 'requested' and response_deadline_at > checked_at))
  ) >= pilot.daily_order_limit then
    raise exception 'The pickup day has reached its pilot order limit.' using errcode = 'CK002';
  end if;
  return new;
end;
$$;
