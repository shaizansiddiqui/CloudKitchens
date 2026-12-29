-- Mirror enforce_pilot_configuration for checkout. The insert trigger still serializes competing orders.
create or replace function public.meal_fulfillment(target_offer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'configured', exists (select from public.kitchen_fulfillment where kitchen_id = offer.kitchen_id),
    'options', coalesce((select jsonb_agg(to_jsonb(option) order by option.kind)
      from private.offer_fulfillment(offer) option
      where option.ends_at > now()
        and (not pilot.enabled or (
          offer.id = any(pilot.offer_ids)
          and (option.starts_at at time zone 'Asia/Kolkata')::time = pilot.pickup_starts
          and (option.ends_at at time zone 'Asia/Kolkata')::time = pilot.pickup_ends
          and (select count(*) from public.bookings b
            where b.pickup_starts_at >= (offer.service_date::timestamp at time zone 'Asia/Kolkata')
              and b.pickup_starts_at < ((offer.service_date + 1)::timestamp at time zone 'Asia/Kolkata')
              and (b.status in ('confirmed','ready','collected','preparing','out_for_delivery','arrived','delivered')
                or (b.status = 'requested' and b.response_deadline_at > now()))
          ) < pilot.daily_order_limit
        ))), '[]'::jsonb))
  from public.daily_offers offer join public.kitchens kitchen on kitchen.id = offer.kitchen_id
  join public.meals meal on meal.id = offer.meal_id and meal.kitchen_id = offer.kitchen_id
  join public.pilot_configuration pilot on pilot.singleton
  where not offer.sales_paused and meal.approval_status = 'approved'
    and offer.id = target_offer and offer.status = 'published' and not kitchen.suspended
    and offer.pickup_ends_at > now();
$$;

create or replace function public.configure_pilot(active boolean, daily_limit integer, selected_offers uuid[])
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
      where o.id is null or k.suspended or private.daily_order_issue(o, now()) is not null
        or o.price_paise is null or o.servings_remaining <= 0
        or not exists (
          select from private.offer_fulfillment(o) service
          where service.starts_at = o.pickup_starts_at and service.ends_at = o.pickup_ends_at
        )
    )
  ) then
    raise exception 'Choose open offers with stock and a service matching the pickup window.' using errcode = '22023';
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
