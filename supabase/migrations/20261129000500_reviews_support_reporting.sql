drop policy reviews_admin_manage on public.reviews;
create policy reviews_admin_read on public.reviews for select to authenticated
  using ((select private.is_admin()));
create policy reviews_admin_moderate on public.reviews for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create function public.booking_report()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  report jsonb;
begin
  if not private.is_admin() then
    raise insufficient_privilege using message = 'Admin access required';
  end if;

  with events as (
    select booking_id,
      bool_or(status = 'requested') as requested,
      bool_or(status = 'cancelled') as cancelled,
      min(happened_at) filter (where status = 'collected') as collected_at
    from public.booking_history
    group by booking_id
  ), collections as (
    select row_number() over (
      partition by booking.student_id order by events.collected_at, events.booking_id
    ) as order_number
    from events join public.bookings booking on booking.id = events.booking_id
    where events.collected_at is not null
  )
  select jsonb_build_object(
    'requested', count(*) filter (where requested),
    'collected', (select count(*) from collections),
    'repeat_orders', (select count(*) from collections where order_number > 1),
    'cancelled', count(*) filter (where cancelled)
  ) into report from events;
  return report;
end;
$$;

revoke all on function public.booking_report() from public, anon, authenticated;
grant execute on function public.booking_report() to authenticated;
