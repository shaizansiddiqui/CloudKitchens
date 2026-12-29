create or replace function private.guard_meal_approval()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.default_fulfillment_kinds := nullif(new.default_fulfillment_kinds, '{}');
  if private.is_admin() or private.staff_publish_allowed() then return new; end if;
  if tg_op = 'INSERT' then
    if new.approval_status not in ('draft', 'pending') then
      raise insufficient_privilege using message = 'Kitchen staff cannot approve meals.';
    end if;
    return new;
  end if;
  if old.approval_status in ('suspended', 'archived') then
    raise insufficient_privilege using message = 'This meal cannot be edited in its current status.';
  end if;
  -- Operational edits and pending revisions leave the reviewed identity intact.
  if old.approval_status = 'approved' and new.approval_status = 'approved'
    and old.kitchen_id = new.kitchen_id
    and old.approved_identity is not distinct from new.approved_identity
    and private.material_meal_identity(old) = private.material_meal_identity(new) then
    return new;
  end if;
  if new.approval_status in ('approved', 'suspended')
    or (old.approval_status = 'approved' and new.approval_status not in ('approved', 'pending', 'archived')) then
    raise insufficient_privilege using message = 'Kitchen staff cannot approve meals.';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_meal_approval() from public, anon, authenticated;

create or replace function private.publication_issue(offer public.daily_offers, allow_delivery boolean)
returns text language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.kitchens where id = offer.kitchen_id and not suspended) then
    return 'This kitchen is suspended or unavailable.';
  end if;
  if not exists (
    select from public.meals
    where id = offer.meal_id and kitchen_id = offer.kitchen_id
      and approval_status = 'approved'
      and btrim(contents) <> '' and btrim(portion) <> ''
  ) then
    return 'This meal is not approved, or still needs contents and portion details.';
  end if;
  if offer.booking_opens_at >= offer.booking_cutoff_at then
    return 'Ordering must open before the booking cutoff.';
  end if;
  if offer.pickup_ends_at <= clock_timestamp() then
    return 'Choose an upcoming service window.';
  end if;
  if exists (select from public.marketplace_features where singleton and mode = 'preorder') then
    if offer.price_paise is null or btrim(offer.pickup_location) = '' then
      return 'Add a meal price and pickup point before publishing.';
    end if;
    if offer.servings_remaining <= 0 then
      return 'Add at least one available serving before publishing.';
    end if;
    if offer.booking_cutoff_at <= clock_timestamp() then
      return 'The booking cutoff has passed. Update the service date or time.';
    end if;
    if not exists (select from private.offer_fulfillment(offer)
      where kind <> 'delivery' or allow_delivery) then
      return 'Select an enabled service starting at or after the booking cutoff.';
    end if;
  end if;
  return null;
end;
$$;

-- Scope the trigger permission to the existing writer, including on early return.
alter function public.publish_approved_meal(uuid, date, jsonb, boolean) set schema private;
revoke all on function private.publish_approved_meal(uuid, date, jsonb, boolean) from public, anon, authenticated;

create function public.publish_approved_meal(
  target_meal uuid, service_day date default null, overrides jsonb default null,
  save_as_defaults boolean default false, allow_delivery boolean default false
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  previous_permission text := current_setting('homefin.staff_publish', true);
  result jsonb;
  offer public.daily_offers;
  issue text;
begin
  result := private.publish_approved_meal(target_meal, service_day, overrides, save_as_defaults);
  -- Exceptions restore transaction-local settings automatically. Restore on success too.
  perform set_config('homefin.staff_publish', coalesce(previous_permission, '0'), true);
  if result ? 'error' then raise sqlstate 'HF001'; end if;
  select * into strict offer from public.daily_offers where id = (result->>'id')::uuid;
  issue := private.publication_issue(offer, allow_delivery);
  if issue is not null then
    result := jsonb_build_object('error', issue);
    raise sqlstate 'HF001';
  end if;
  return result;
exception
  -- Roll back both offer and default edits while preserving the RPC error.
  when sqlstate 'HF001' then return result;
  when check_violation then
    if sqlerrm like '%violates check constraint%' then
      return jsonb_build_object('error', 'Check the price, quantity, service and booking times.');
    end if;
    return jsonb_build_object('error', sqlerrm);
end;
$$;
revoke all on function public.publish_approved_meal(uuid, date, jsonb, boolean, boolean) from public, anon;
grant execute on function public.publish_approved_meal(uuid, date, jsonb, boolean, boolean) to authenticated;

drop function public.publish_approved_meals(uuid[], date);
drop function public.set_daily_sales(uuid, boolean);

create or replace function public.publish_approved_meals(target_meals uuid[], service_day date default null, allow_delivery boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  meal_id uuid;
  result jsonb;
  published jsonb := '[]'::jsonb;
  failed jsonb := '[]'::jsonb;
begin
  if target_meals is null or cardinality(target_meals) = 0 then
    return jsonb_build_object('error', 'Select at least one approved meal.');
  end if;
  foreach meal_id in array target_meals loop
    result := public.publish_approved_meal(meal_id, service_day, null, false, allow_delivery);
    if result ? 'error' then
      failed := failed || jsonb_build_object('id', meal_id, 'error', result->>'error');
    else
      published := published || result;
    end if;
  end loop;
  return jsonb_build_object('published', published, 'failed', failed);
end;
$$;
revoke all on function public.publish_approved_meals(uuid[], date, boolean) from public, anon;
grant execute on function public.publish_approved_meals(uuid[], date, boolean) to authenticated;

create or replace function public.set_daily_sales(target_offer uuid, paused boolean, allow_delivery boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  offer public.daily_offers%rowtype;
  issue text;
begin
  select * into offer from public.daily_offers where id = target_offer for update;
  if not found then return jsonb_build_object('error', 'This meal is not published for the selected date.'); end if;
  if not private.is_admin() and not private.is_kitchen_staff(offer.kitchen_id) then
    return jsonb_build_object('error', 'You can only manage your own meals.');
  end if;
  if offer.status <> 'published' then
    return jsonb_build_object('error', 'Publish the meal before pausing or resuming sales.');
  end if;
  if not paused and offer.booking_cutoff_at <= clock_timestamp() then
    return jsonb_build_object('error', 'The booking cutoff has passed, so sales cannot resume for this date.');
  end if;
  if not paused then
    issue := private.publication_issue(offer, allow_delivery);
    if issue is not null then return jsonb_build_object('error', issue); end if;
  end if;
  update public.daily_offers set sales_paused = paused where id = offer.id;
  return jsonb_build_object('id', offer.id, 'paused', paused);
end;
$$;
revoke all on function public.set_daily_sales(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_daily_sales(uuid, boolean, boolean) to authenticated;

-- Timing and pause changes must use the validated publication and sales RPCs.
revoke update (booking_opens_at, sales_paused) on public.daily_offers from authenticated;
