create function public.pilot_summary(start_day date, end_day date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  summary jsonb;
begin
  if not private.is_admin() then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if start_day is null or end_day is null or end_day < start_day or end_day - start_day > 366 then
    raise exception 'Choose a date range of up to 367 days' using errcode = '22023';
  end if;

  with cohort as (
    select id, student_id, status, total_paise, pickup_starts_at, pickup_ends_at
    from public.bookings
    where requested_at >= (start_day::timestamp at time zone 'Asia/Kolkata')
      and requested_at < ((end_day + 1)::timestamp at time zone 'Asia/Kolkata')
  ), history as (
    select event.booking_id, bool_or(event.status = 'confirmed') as accepted,
      bool_or(event.status = 'collected' and event.happened_at >= cohort.pickup_starts_at
        and event.happened_at <= cohort.pickup_ends_at) as on_time
    from public.booking_history as event join cohort on cohort.id = event.booking_id
    group by event.booking_id
  ), collected_by_student as (
    select student_id, count(*) as bookings from cohort where status = 'collected' group by student_id
  )
  select jsonb_build_object(
    'requested', count(*),
    'accepted', count(*) filter (where history.accepted),
    'decision_count', count(*) filter (where history.accepted or cohort.status in ('rejected', 'expired')),
    'collected', count(*) filter (where cohort.status = 'collected'),
    'cancelled', count(*) filter (where cohort.status = 'cancelled'),
    'on_time', count(*) filter (where cohort.status = 'collected' and history.on_time),
    'collecting_customers', (select count(*) from collected_by_student),
    'repeat_customers', (select count(*) from collected_by_student where bookings > 1),
    'average_collected_total_paise', round(avg(total_paise) filter (where cohort.status = 'collected'))
  ) into summary from cohort left join history on history.booking_id = cohort.id;
  return summary;
end;
$$;
revoke all on function public.pilot_summary(date, date) from public, anon;
grant execute on function public.pilot_summary(date, date) to authenticated;
