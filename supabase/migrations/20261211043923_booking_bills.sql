alter table public.marketplace_settings add column cash_collection_enabled boolean not null default false;

create table public.booking_bills (
  booking_id uuid primary key references public.bookings on delete restrict,
  number bigint generated always as identity unique,
  kitchen_name text not null,
  item_name text not null,
  amount bigint not null check (amount >= 0),
  created_at timestamptz not null
);
create table public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.booking_bills,
  method text not null check (method in ('online','qr','test_qr')),
  state text not null default 'creating' check (state in ('creating','open','closed','settled')),
  provider_id text unique,
  image_url text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create unique index payment_attempt_active on public.payment_attempts (booking_id)
  where state in ('creating','open');
create table public.booking_payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.booking_bills,
  attempt_id uuid references public.payment_attempts,
  method text not null check (method in ('online','qr','test_qr','cash')),
  reference text unique,
  amount bigint not null check (amount >= 0),
  staff_id uuid references auth.users,
  received_at timestamptz not null default now(),
  duplicate boolean not null default false,
  refund_status text check (refund_status in ('pending','processed','failed')),
  refund_reference text unique,
  check ((method = 'cash' and staff_id is not null) or
    (method <> 'cash' and attempt_id is not null and reference is not null))
);
create unique index first_booking_payment on public.booking_payments (booking_id) where not duplicate;
create table public.payment_provider_events (
  id text primary key,
  event_type text not null,
  received_at timestamptz not null default now()
);
create index payments_booking on public.booking_payments(booking_id);
create index attempts_booking on public.payment_attempts(booking_id);

alter table public.booking_bills enable row level security;
alter table public.payment_attempts enable row level security;
alter table public.booking_payments enable row level security;
alter table public.payment_provider_events enable row level security;
revoke all on public.booking_bills, public.payment_attempts, public.booking_payments,
  public.payment_provider_events from public, anon, authenticated;
grant select on public.booking_bills to authenticated;
grant select (id,booking_id,method,state,expires_at) on public.payment_attempts to authenticated;
grant select (id,booking_id,method,reference,amount,received_at,duplicate,refund_status,refund_reference)
  on public.booking_payments to authenticated;
grant all on public.booking_bills, public.payment_attempts, public.booking_payments, public.payment_provider_events to service_role;
create policy bills_read on public.booking_bills for select to authenticated
  using (exists (select from public.bookings where id = booking_id));
create policy attempts_read on public.payment_attempts for select to authenticated
  using (exists (select from public.bookings where id = booking_id));
create policy payments_read on public.booking_payments for select to authenticated
  using (exists (select from public.bookings where id = booking_id));

create function private.create_booking_bill()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.booking_bills(booking_id, kitchen_name, item_name, amount, created_at)
    select new.id, kitchen.name, meal.name, new.total_paise, new.requested_at
    from public.daily_offers offer join public.meals meal on meal.id = offer.meal_id
      join public.kitchens kitchen on kitchen.id = new.kitchen_id where offer.id = new.offer_id;
  return new;
end;
$$;
create trigger create_booking_bill after insert on public.bookings
  for each row execute function private.create_booking_bill();
insert into public.booking_bills(booking_id, kitchen_name, item_name, amount, created_at)
  select booking.id, kitchen.name, meal.name, booking.total_paise, booking.requested_at
  from public.bookings booking join public.kitchens kitchen on kitchen.id = booking.kitchen_id
    join public.daily_offers offer on offer.id = booking.offer_id join public.meals meal on meal.id = offer.meal_id
  order by booking.requested_at, booking.id;

create function private.flag_booking_refunds()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('cancelled','rejected','expired') and new.status <> old.status then
    perform 1 from public.booking_bills where booking_id = new.id for update;
    update public.booking_payments set refund_status = 'pending'
      where booking_id = new.id and refund_status is null;
  end if;
  return new;
end;
$$;
create trigger flag_booking_refunds after update of status on public.bookings
  for each row execute function private.flag_booking_refunds();

create function public.payment_permissions(target_booking uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('student', student_id = auth.uid(), 'staff', private.is_kitchen_staff(kitchen_id),
    'admin', private.is_admin(), 'status', status)
  from public.bookings where id = target_booking
    and (student_id = auth.uid() or private.is_kitchen_staff(kitchen_id) or private.is_admin());
$$;
revoke all on function public.payment_permissions(uuid) from public, anon;
grant execute on function public.payment_permissions(uuid) to authenticated;

create function public.record_booking_cash(target_booking uuid, received bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  booking public.bookings;
  bill public.booking_bills;
begin
  select * into booking from public.bookings where id = target_booking for update;
  if not found or not private.is_kitchen_staff(booking.kitchen_id) or booking.status not in ('ready','arrived')
    or not exists (select from public.marketplace_settings where singleton and cash_collection_enabled) then
    return jsonb_build_object('error','Cash can be recorded by assigned staff at handoff.');
  end if;
  select * into bill from public.booking_bills where booking_id = booking.id for update;
  -- A creating attempt has never been sent to a client. Its provider response can only open it
  -- while this state still matches, so a timeout can release the slot without exposing two attempts.
  update public.payment_attempts set state = 'closed'
    where booking_id = target_booking and state = 'creating' and expires_at <= clock_timestamp();
  if received is distinct from bill.amount or received <= 0 or exists (
    select from public.booking_payments where booking_id = booking.id
  ) or exists (
    select from public.payment_attempts where booking_id = booking.id and state in ('creating','open')
  ) then
    return jsonb_build_object('error','The amount changed, the bill is paid, or a digital payment is still pending.');
  end if;
  insert into public.booking_payments(booking_id, method, amount, staff_id)
    values (booking.id, 'cash', received, auth.uid());
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.record_booking_cash(uuid,bigint) from public, anon;
grant execute on function public.record_booking_cash(uuid,bigint) to authenticated;

create function public.begin_booking_payment(target_booking uuid, channel text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  booking public.bookings;
  bill public.booking_bills;
  attempt public.payment_attempts;
begin
  select * into booking from public.bookings where id = target_booking for update;
  select * into bill from public.booking_bills where booking_id = target_booking for update;
  if booking.id is null or booking.status in ('rejected','cancelled','expired')
    or (booking.status = 'requested' and booking.response_deadline_at <= now())
    or (channel <> 'online' and booking.status not in ('ready','arrived'))
    or bill.amount <= 0 or exists (select from public.booking_payments where booking_id = target_booking) then
    return jsonb_build_object('error','This bill is unavailable for payment.');
  end if;
  -- A creating attempt has never been sent to a client. Its provider response can only open it
  -- while this state still matches, so a timeout can release the slot without exposing two attempts.
  update public.payment_attempts set state = 'closed'
    where booking_id = target_booking and state = 'creating' and expires_at <= clock_timestamp();
  select * into attempt from public.payment_attempts where booking_id = target_booking and state in ('creating','open');
  if found then
    if attempt.method <> channel or attempt.state = 'creating' then
      return jsonb_build_object('error','Another payment is pending verification.');
    end if;
    return to_jsonb(attempt) || jsonb_build_object('amount',bill.amount,'reused',true,
      'response_deadline', case when booking.status = 'requested' then booking.response_deadline_at end);
  end if;
  insert into public.payment_attempts (booking_id,method,expires_at)
    values (target_booking,channel,now() + interval '16 minutes') returning * into attempt;
  return to_jsonb(attempt) || jsonb_build_object('amount',bill.amount,'reused',false,
    'response_deadline', case when booking.status = 'requested' then booking.response_deadline_at end);
end;
$$;

create function public.settle_booking_payment(event_id text, event_name text, channel_id text,
  payment_id text, paid_amount bigint, paid_currency text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  attempt public.payment_attempts;
  booking public.bookings;
  bill public.booking_bills;
  is_duplicate boolean;
begin
  if exists (select from public.payment_provider_events where id = event_id) then return; end if;
  select * into attempt from public.payment_attempts where provider_id = channel_id;
  if not found then raise exception 'Unknown payment attempt'; end if;
  select * into booking from public.bookings where id = attempt.booking_id for update;
  select * into bill from public.booking_bills where booking_id = attempt.booking_id for update;
  if paid_currency is distinct from 'INR' or paid_amount is distinct from bill.amount
    or paid_amount <= 0 or payment_id is null then raise exception 'Payment mismatch'; end if;
  insert into public.payment_provider_events(id,event_type) values (event_id,event_name)
    on conflict do nothing;
  if not found then return; end if;
  is_duplicate := exists (select from public.booking_payments where booking_id = bill.booking_id);
  insert into public.booking_payments(booking_id,attempt_id,method,reference,amount,duplicate,refund_status)
    values (bill.booking_id,attempt.id,attempt.method,payment_id,paid_amount,is_duplicate,
      case when is_duplicate or booking.status in ('rejected','cancelled','expired')
        or (booking.status = 'requested' and booking.response_deadline_at <= now()) then 'pending' end)
    on conflict (reference) do nothing;
  update public.payment_attempts set state = 'settled' where id = attempt.id;
end;
$$;

create function public.apply_booking_refund(event_id text, event_name text, payment_id text,
  refund_id text, refund_amount bigint, provider_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  payment public.booking_payments;
begin
  select * into payment from public.booking_payments where reference = payment_id for update;
  if not found then raise exception 'Payment is awaiting reconciliation'; end if;
  if payment.amount <> refund_amount then return; end if;
  insert into public.payment_provider_events(id,event_type) values (event_id,event_name)
    on conflict do nothing;
  if not found then return; end if;
  update public.booking_payments set refund_reference = refund_id, refund_status = provider_status
    where id = payment.id and refund_status is distinct from 'processed'
      and (refund_status is null or provider_status <> 'pending' or refund_reference is null);
end;
$$;

revoke all on function public.begin_booking_payment(uuid,text),
  public.settle_booking_payment(text,text,text,text,bigint,text),
  public.apply_booking_refund(text,text,text,text,bigint,text) from public, anon, authenticated;
grant execute on function public.begin_booking_payment(uuid,text),
  public.settle_booking_payment(text,text,text,text,bigint,text),
  public.apply_booking_refund(text,text,text,text,bigint,text) to service_role;

create function public.close_test_qr(target_attempt uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  booking uuid;
begin
  select booking_id into booking from public.payment_attempts where id = target_attempt;
  perform 1 from public.bookings where id = booking for update;
  update public.payment_attempts set state = 'closed'
    where id = target_attempt and method = 'test_qr' and state = 'open';
end;
$$;

create function public.settle_test_qr(target_booking uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  attempt public.payment_attempts;
  total bigint;
begin
  perform 1 from public.bookings where id = target_booking for update;
  select * into attempt from public.payment_attempts where booking_id = target_booking and method = 'test_qr'
    and state = 'open' and expires_at > clock_timestamp();
  if not found then raise exception 'This test QR is unavailable'; end if;
  select amount into total from public.booking_bills where booking_id = target_booking;
  perform public.settle_booking_payment('test:' || attempt.id, 'test.qr.credited', attempt.provider_id,
    'test_payment_' || attempt.id, total, 'INR');
end;
$$;
revoke all on function public.close_test_qr(uuid), public.settle_test_qr(uuid) from public, anon, authenticated;
grant execute on function public.close_test_qr(uuid), public.settle_test_qr(uuid) to service_role;

create function public.record_cash_refund(target_booking uuid, target_payment uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise insufficient_privilege; end if;
  update public.booking_payments set refund_status = 'processed'
    where id = target_payment and booking_id = target_booking and method = 'cash' and refund_status = 'pending';
  if not found then raise exception 'Cash refund is unavailable'; end if;
  insert into public.marketplace_audit(actor_id, action, resource_id)
    values (auth.uid(), 'cash_refund_recorded', target_payment);
end;
$$;
revoke all on function public.record_cash_refund(uuid,uuid) from public, anon;
grant execute on function public.record_cash_refund(uuid,uuid) to authenticated;

create function public.record_refund_failure(target_payment uuid)
returns void language sql security definer set search_path = '' as $$
  update public.booking_payments set refund_status = 'failed'
    where id = target_payment and refund_status = 'pending' and refund_reference is null and method <> 'cash';
$$;
revoke all on function public.record_refund_failure(uuid) from public, anon, authenticated;
grant execute on function public.record_refund_failure(uuid) to service_role;
