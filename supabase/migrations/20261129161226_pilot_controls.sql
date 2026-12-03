create table public.pilot_configuration (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  daily_order_limit integer not null default 30 check (daily_order_limit between 1 and 10000),
  pickup_starts time,
  pickup_ends time,
  offer_ids uuid[] not null default '{}'
    check (cardinality(offer_ids) <= 100 and array_position(offer_ids, null) is null),
  check (not enabled or (cardinality(offer_ids) > 0
    and pickup_starts is not null and pickup_ends is not null and pickup_starts < pickup_ends))
);

insert into public.pilot_configuration default values;

alter table public.pilot_configuration enable row level security;
revoke all on public.pilot_configuration from public, anon, authenticated;
grant select on public.pilot_configuration to authenticated;
create policy pilot_admin_read on public.pilot_configuration for select to authenticated
  using ((select private.is_admin()));

create function public.configure_pilot(active boolean, daily_limit integer, selected_offers uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  window_start time;
  window_end time;
  window_count integer;
begin
  if auth.uid() is null or not private.is_admin() then
    raise insufficient_privilege;
  end if;

  if active and (
    cardinality(selected_offers) = 0 or exists (
      select from unnest(selected_offers) as selected(id)
      left join public.daily_offers o on o.id = selected.id
      left join public.kitchens k on k.id = o.kitchen_id
      where o.id is null or o.status <> 'published' or o.booking_cutoff_at <= now() or k.suspended
    )
  ) then
    raise exception 'Choose published offers with an open booking window.' using errcode = '22023';
  end if;

  if active then
    select min(start_time), min(end_time), count(distinct (start_time, end_time))
      into window_start, window_end, window_count
    from (
      select (pickup_starts_at at time zone 'Asia/Kolkata')::time as start_time,
        (pickup_ends_at at time zone 'Asia/Kolkata')::time as end_time
      from public.daily_offers where id = any(selected_offers)
    ) as windows;
    if window_count <> 1 then
      raise exception 'Pilot offers must share one local pickup window.' using errcode = 'CK003';
    end if;
  end if;

  update public.pilot_configuration
    set enabled = active, daily_order_limit = daily_limit, offer_ids = selected_offers,
      pickup_starts = window_start, pickup_ends = window_end
    where singleton;
  insert into public.marketplace_audit (actor_id, action)
    values (auth.uid(), 'configure_pilot');
end;
$$;

revoke all on function public.configure_pilot(boolean, integer, uuid[]) from public, anon, authenticated;
grant execute on function public.configure_pilot(boolean, integer, uuid[]) to authenticated;

create index bookings_pickup_start_idx on public.bookings (pickup_starts_at);

create function private.enforce_pilot_configuration()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  pilot public.pilot_configuration%rowtype;
  pickup_day date := (new.pickup_starts_at at time zone 'Asia/Kolkata')::date;
  day_start timestamptz := pickup_day::timestamp at time zone 'Asia/Kolkata';
  next_day_start timestamptz := (pickup_day + 1)::timestamp at time zone 'Asia/Kolkata';
begin
  select * into strict pilot from public.pilot_configuration where singleton for share;
  if not pilot.enabled then
    return new;
  end if;
  if not (new.offer_id = any(pilot.offer_ids))
    or (new.pickup_starts_at at time zone 'Asia/Kolkata')::time <> pilot.pickup_starts
    or (new.pickup_ends_at at time zone 'Asia/Kolkata')::time <> pilot.pickup_ends then
    raise exception 'This offer is outside the current pilot.' using errcode = 'CK001';
  end if;

  -- Serialize bookings for the same pickup day even when they use different offers.
  perform pg_advisory_xact_lock(192814, pickup_day - date '2000-01-01');
  if (
    select count(*) from public.bookings
    where pickup_starts_at >= day_start and pickup_starts_at < next_day_start
  ) >= pilot.daily_order_limit then
    raise exception 'The pickup day has reached its pilot order limit.' using errcode = 'CK002';
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_pilot_configuration() from public, anon, authenticated;
create trigger enforce_pilot_configuration before insert on public.bookings
for each row execute function private.enforce_pilot_configuration();
