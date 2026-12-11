alter table public.daily_offers add column fulfillment_kinds text[]
  check (fulfillment_kinds <@ array['counter','residential','delivery']::text[] and cardinality(fulfillment_kinds) > 0);
grant insert (fulfillment_kinds), update (fulfillment_kinds) on public.daily_offers to authenticated;

-- Delivery requires both an admin database opt-in and a Worker opt-in.
alter table public.marketplace_settings add column delivery_enabled boolean not null default false;

create function private.offer_fulfillment(offer public.daily_offers)
returns table (kind text, label text, fee integer, starts_at timestamptz, ends_at timestamptz,
  instructions text, areas text, address text, version uuid)
language sql stable set search_path = '' as $$
  select item->>'kind', item->>'label', (item->>'fee')::integer,
    (offer.service_date + (item->>'start')::time) at time zone 'Asia/Kolkata',
    (offer.service_date + (item->>'end')::time) at time zone 'Asia/Kolkata',
    case when item->>'kind' = 'residential' and item->>'publish' is distinct from 'true'
      then null else item->>'instructions' end,
    item->>'areas',
    case when item->>'kind' = 'residential' and item->>'publish' = 'true' then item->>'address' end,
    config.version
  from public.kitchen_fulfillment config cross join lateral jsonb_array_elements(config.options) item
  where config.kitchen_id = offer.kitchen_id
    and (offer.fulfillment_kinds is null or item->>'kind' = any(offer.fulfillment_kinds))
    and (item->>'kind' <> 'delivery' or exists (
      select from public.marketplace_settings where singleton and delivery_enabled))
    and (offer.service_date + (item->>'start')::time) at time zone 'Asia/Kolkata' >= offer.booking_cutoff_at
  union all
  select 'legacy', offer.pickup_location, offer.fee_paise, offer.pickup_starts_at, offer.pickup_ends_at,
    null, null, null, null
  where not exists (select from public.kitchen_fulfillment where kitchen_id = offer.kitchen_id);
$$;

create function public.meal_fulfillment(target_offer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'configured', exists (select from public.kitchen_fulfillment where kitchen_id = offer.kitchen_id),
    'options', coalesce((select jsonb_agg(to_jsonb(option) order by option.kind)
      from private.offer_fulfillment(offer) option where option.ends_at > now()), '[]'::jsonb))
  from public.daily_offers offer join public.kitchens kitchen on kitchen.id = offer.kitchen_id
  where offer.id = target_offer and offer.status = 'published' and not kitchen.suspended
    and offer.pickup_ends_at > now();
$$;
revoke all on function public.meal_fulfillment(uuid) from public;
grant execute on function public.meal_fulfillment(uuid) to anon, authenticated;
