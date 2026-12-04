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
      and (status in ('confirmed', 'ready', 'collected')
        or (status = 'requested' and response_deadline_at > checked_at));

  if student_orders >= 3 or student_servings + new.quantity > 20 then
    raise exception 'Daily student order limit reached.' using errcode = 'CK004';
  end if;

  if pilot.enabled and (
    select count(*) from public.bookings
    where pickup_starts_at >= day_start and pickup_starts_at < next_day_start
      and (status in ('confirmed', 'ready', 'collected')
        or (status = 'requested' and response_deadline_at > checked_at))
  ) >= pilot.daily_order_limit then
    raise exception 'The pickup day has reached its pilot order limit.' using errcode = 'CK002';
  end if;
  return new;
end;
$$;
