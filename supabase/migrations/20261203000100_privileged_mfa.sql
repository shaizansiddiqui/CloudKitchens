-- Enable enforcement after staff have enrolled and verified their authenticators.
create table private.security_settings (
  singleton boolean primary key default true check (singleton),
  require_privileged_mfa boolean not null default false
);
insert into private.security_settings default values;
revoke all on private.security_settings from public, anon, authenticated;

create function private.has_privileged_assurance()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt())->>'aal' = 'aal2', false)
    or exists (select from private.security_settings where singleton and not require_privileged_mfa);
$$;
revoke all on function private.has_privileged_assurance() from public, anon, authenticated;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_privileged_assurance() and exists (
    select 1 from public.marketplace_admins where user_id = (select auth.uid())
  );
$$;

create or replace function private.is_kitchen_staff(target_kitchen uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_privileged_assurance() and exists (
    select 1 from public.kitchen_staff
    where kitchen_id = target_kitchen and user_id = (select auth.uid())
  );
$$;

-- Membership, rather than privileged assurance, determines student eligibility.
create or replace function public.request_booking_quantity(
  target_offer uuid, retry_key uuid, pickup_name text, expected_price integer,
  expected_fee integer, expected_location text, expected_start timestamptz,
  expected_end timestamptz, expected_cutoff timestamptz, requested_quantity integer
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

  update public.daily_offers set servings_remaining = servings_remaining - requested_quantity where id = target_offer;
  insert into public.bookings (
    offer_id, kitchen_id, student_id, request_key, requested_at, response_deadline_at,
    cancellation_cutoff_at, handoff_name, pickup_location, pickup_starts_at,
    pickup_ends_at, price_paise, fee_paise, quantity
  ) values (
    offer.id, offer.kitchen_id, student, retry_key, checked_at,
    least(offer.pickup_starts_at, checked_at + make_interval(mins => settings.response_minutes)),
    offer.booking_cutoff_at, btrim(pickup_name), offer.pickup_location, offer.pickup_starts_at,
    offer.pickup_ends_at, offer.price_paise, offer.fee_paise, requested_quantity
  ) returning id into booking_id;
  insert into public.booking_history (booking_id, status, actor_id, happened_at)
    values (booking_id, 'requested', student, checked_at);
  return jsonb_build_object('id', booking_id);
end;
$$;
