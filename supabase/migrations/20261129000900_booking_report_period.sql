create function public.booking_report_for_period(period_start date, period_end date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  start_at timestamptz := period_start::timestamp at time zone 'Asia/Kolkata';
  end_at timestamptz := (period_end + 1)::timestamp at time zone 'Asia/Kolkata';
  report jsonb;
begin
  if not private.is_admin() then
    raise insufficient_privilege using message = 'Admin access required';
  end if;
  if start_at is null or end_at is null or start_at >= end_at then
    raise invalid_parameter_value using message = 'Choose a valid reporting period';
  end if;

  with collected_bookings as (
    select booking_id, min(happened_at) as happened_at
    from public.booking_history
    where status = 'collected' and happened_at < end_at
    group by booking_id
  ), collections as (
    select history.happened_at,
      row_number() over (
        partition by booking.student_id order by history.happened_at, history.booking_id
      ) as order_number
    from collected_bookings history
    join public.bookings booking on booking.id = history.booking_id
  )
  select jsonb_build_object(
    'requested', count(distinct booking_id) filter (where status = 'requested'),
    'cancelled', count(distinct booking_id) filter (where status = 'cancelled'),
    'collected', (select count(*) from collections where happened_at >= start_at),
    'repeat_orders', (select count(*) from collections where happened_at >= start_at and order_number > 1)
  ) into report
  from public.booking_history
  where happened_at >= start_at and happened_at < end_at;

  return report;
end;
$$;

revoke all on function public.booking_report_for_period(date, date) from public, anon, authenticated;
grant execute on function public.booking_report_for_period(date, date) to authenticated;
