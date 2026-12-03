alter table public.marketplace_settings
  add column response_minutes integer not null default 30 check (response_minutes > 0);
grant update (response_minutes) on public.marketplace_settings to authenticated;

alter table public.bookings add column request_key uuid;
create unique index bookings_request_key_idx on public.bookings (student_id, request_key);
create index bookings_expiry_idx on public.bookings (response_deadline_at, offer_id)
  where status = 'requested';

-- Reserve and release inventory only through the workflow, after offer creation.
revoke update on public.daily_offers from authenticated;
grant update (meal_id, service_date, pickup_starts_at, pickup_ends_at, booking_cutoff_at,
  pickup_location, price_paise, fee_paise, capacity, status) on public.daily_offers to authenticated;

-- A capacity edit must leave room for servings that are already held or used.
create function private.adjust_offer_capacity()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.servings_remaining := old.servings_remaining + (new.capacity - old.capacity);
  return new;
end;
$$;

create trigger adjust_offer_capacity before update of capacity on public.daily_offers
  for each row when (old.capacity is distinct from new.capacity)
  execute function private.adjust_offer_capacity();
revoke all on function private.adjust_offer_capacity() from public, anon, authenticated;

-- Callers lock the offer before changing any of its bookings.
create function private.expire_offer_requests(target_offer uuid, checked_at timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  released integer;
begin
  with expired as (
    update public.bookings set status = 'expired'
    where offer_id = target_offer and status = 'requested'
      and response_deadline_at <= checked_at
    returning id
  )
  insert into public.booking_history (booking_id, status, happened_at, reason)
  select id, 'expired', checked_at, 'The kitchen did not respond before the deadline.'
  from expired;

  get diagnostics released = row_count;
  if released > 0 then
    update public.daily_offers set servings_remaining = servings_remaining + released
    where id = target_offer;
  end if;
end;
$$;

create function private.expire_booking_requests()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  target_offer uuid;
begin
  for target_offer in
    select offer.id from public.daily_offers offer
    where exists (
      select from public.bookings booking where booking.offer_id = offer.id
      and booking.status = 'requested' and booking.response_deadline_at <= statement_timestamp()
    )
    order by offer.id for update of offer skip locked
  loop
    perform private.expire_offer_requests(target_offer, clock_timestamp());
  end loop;
end;
$$;

create function public.request_booking(
  target_offer uuid, retry_key uuid, pickup_name text, expected_price integer,
  expected_fee integer, expected_location text, expected_start timestamptz,
  expected_end timestamptz, expected_cutoff timestamptz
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
begin
  if student is null or (auth.jwt()->>'is_anonymous')::boolean is true
    or private.is_admin() or exists (
      select from public.kitchen_staff where user_id = student
    ) then
    return jsonb_build_object('error', 'Sign in with a student account.');
  end if;
  if retry_key is null or pickup_name is null or length(btrim(pickup_name)) not between 1 and 100 then
    return jsonb_build_object('error', 'Enter a pickup name of up to 100 characters.');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(student::text || retry_key::text, 0));
  select * into existing from public.bookings
    where student_id = student and request_key = retry_key;
  if found then
    if existing.offer_id is distinct from target_offer then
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
  elsif offer.servings_remaining = 0 then
    return jsonb_build_object('error', 'Sold out.');
  end if;

  update public.daily_offers set servings_remaining = servings_remaining - 1 where id = target_offer;
  insert into public.bookings (
    offer_id, kitchen_id, student_id, request_key, requested_at, response_deadline_at,
    cancellation_cutoff_at, handoff_name, pickup_location, pickup_starts_at,
    pickup_ends_at, price_paise, fee_paise
  ) values (
    offer.id, offer.kitchen_id, student, retry_key, checked_at,
    least(offer.pickup_starts_at, checked_at + make_interval(mins => settings.response_minutes)),
    offer.booking_cutoff_at, btrim(pickup_name), offer.pickup_location, offer.pickup_starts_at,
    offer.pickup_ends_at, offer.price_paise, offer.fee_paise
  ) returning id into booking_id;
  insert into public.booking_history (booking_id, status, actor_id, happened_at)
    values (booking_id, 'requested', student, checked_at);
  return jsonb_build_object('id', booking_id);
end;
$$;

create function public.transition_booking(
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
    if booking.status not in ('requested', 'confirmed', 'ready') then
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
    or (booking.status = 'confirmed' and next_status = 'ready')
    or (booking.status = 'ready' and next_status = 'collected')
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
    update public.daily_offers set servings_remaining = servings_remaining + 1 where id = offer.id;
  end if;
  return jsonb_build_object('id', target_booking);
end;
$$;

revoke all on function private.expire_offer_requests(uuid, timestamptz),
  private.expire_booking_requests(),
  public.request_booking(uuid, uuid, text, integer, integer, text, timestamptz, timestamptz, timestamptz),
  public.transition_booking(uuid, public.booking_status, text) from public, anon, authenticated;

grant execute on function public.request_booking(uuid, uuid, text, integer, integer, text, timestamptz, timestamptz, timestamptz),
  public.transition_booking(uuid, public.booking_status, text) to authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('expire-booking-requests', '* * * * *', 'select private.expire_booking_requests()');
