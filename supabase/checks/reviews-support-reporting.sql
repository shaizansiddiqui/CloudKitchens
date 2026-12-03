-- Run against the synthetic seed. Changes are rolled back.
begin;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000101', true);

do $$
begin
  begin
    perform public.booking_report();
    raise exception 'A student received a booking report';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.booking_report_for_period(current_date - 7, current_date);
    raise exception 'A student received a period booking report';
  exception when insufficient_privilege then
    null;
  end;
  assert public.request_support('00000000-0000-4000-8000-000000000502', 'complaint', 'Wrong owner')
    ? 'error', 'Only the booking owner may request support';
  assert public.request_support('00000000-0000-4000-8000-000000000501', 'complaint', 'Duplicate case')
    ? 'error', 'One open case per booking and category';
  assert public.request_support('00000000-0000-4000-8000-000000000501', 'delay', 'Student pickup question')
    = '{"received":true}'::jsonb, 'A student may open a case for their own booking';
  assert not exists (select from public.support_cases), 'Students cannot read case records';
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000105', true);

do $$
declare
  collected_booking constant uuid := '00000000-0000-4000-8000-000000000501';
  case_id uuid;
  totals constant jsonb := '{"requested":5,"collected":2,"repeat_orders":1,"cancelled":1}';
begin
  assert public.booking_report() = totals, 'Report must match the seeded order history';

  assert exists (select from public.support_cases where booking_id = collected_booking
    and category = 'delay' and details = 'Student pickup question'),
    'Admins can read the case submitted by the student';

  insert into public.support_cases (booking_id, category, details)
    values (collected_booking, 'refund_due', 'Synthetic refund due')
    returning id into case_id;
  update public.support_cases
    set details = 'Synthetic refund recorded', resolved_at = clock_timestamp()
    where id = case_id and resolved_at is null;
  assert exists (
    select from public.support_cases as support
    join public.booking_history as history on history.booking_id = support.booking_id
    where support.id = case_id and support.resolved_at is not null
      and support.details = 'Synthetic refund recorded' and history.status = 'collected'
  ), 'The resolved case must trace back to the collected booking';

  begin
    insert into public.reviews (booking_id, taste, portion, value)
      values ('00000000-0000-4000-8000-000000000503', 5, 5, 5);
    raise exception 'An admin submitted a review for another account';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

reset role;
insert into public.booking_history (booking_id, status, actor_id, happened_at)
select booking_id, status, actor_id, happened_at + interval '1 second'
from public.booking_history
where status in ('requested', 'collected', 'cancelled');

set local role authenticated;
do $$
begin
  assert public.booking_report() = '{"requested":5,"collected":2,"repeat_orders":1,"cancelled":1}'::jsonb,
    'Duplicate status events must count once per booking';
  assert public.booking_report_for_period(current_date - 7, current_date + 1) = public.booking_report(),
    'A period covering the fixture history must agree with the all-time report';
  assert public.booking_report_for_period(current_date + 7, current_date + 8)
    = '{"requested":0,"collected":0,"repeat_orders":0,"cancelled":0}'::jsonb,
    'An empty reporting period must return zeros';
end;
$$;

rollback;
select 'Reviews, support, and reporting checks passed' as result;
