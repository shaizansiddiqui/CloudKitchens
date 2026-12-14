-- Keep the review screen and the write guard on the same fulfillment rules as checkout.
create function private.publication_issue(offer public.daily_offers, allow_delivery boolean)
returns text language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.kitchens where id = offer.kitchen_id and not suspended) then
    return 'This kitchen is suspended or unavailable.';
  end if;
  if offer.pickup_ends_at <= statement_timestamp() then
    return 'Choose an upcoming service window.';
  end if;
  if not exists (select from public.meals where id = offer.meal_id and kitchen_id = offer.kitchen_id
    and btrim(contents) <> '' and btrim(portion) <> '') then
    return 'Enter the meal contents and portion before publishing.';
  end if;
  if exists (select from public.marketplace_features where singleton and mode = 'preorder') then
    if offer.price_paise is null or btrim(offer.pickup_location) = '' then
      return 'Add a meal price and pickup point before publishing.';
    end if;
    if offer.servings_remaining <= 0 then
      return 'Add at least one available serving before publishing.';
    end if;
    if offer.booking_cutoff_at <= statement_timestamp() then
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
revoke all on function private.publication_issue(public.daily_offers, boolean) from public, anon, authenticated;

-- Trusted fixture imports may include historical, already completed offers.
create function private.validate_offer_publication()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  issue text;
begin
  if tg_op = 'UPDATE' and old.status = 'published' then return new; end if;
  if not private.is_admin() or tg_op = 'INSERT' or old.status <> 'pending' then
    raise insufficient_privilege using message = 'Only admins can publish pending offers.';
  end if;
  issue := private.publication_issue(new, true);
  if issue is not null then raise check_violation using message = issue; end if;
  return new;
end;
$$;
revoke all on function private.validate_offer_publication() from public, anon, authenticated;
create trigger validate_offer_publication before insert or update of status on public.daily_offers
  for each row when (new.status = 'published' and auth.uid() is not null)
  execute function private.validate_offer_publication();

create function public.review_offer_publication(target_offer uuid, allow_delivery boolean,
  publish boolean default false, expected_photo text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  offer public.daily_offers;
  issue text;
  strict_details boolean;
begin
  if not private.is_admin() then raise insufficient_privilege; end if;
  select * into offer from public.daily_offers where id = target_offer and status = 'pending' for update;
  if not found then return jsonb_build_object('error', 'This offer is no longer pending. Refresh the queue.'); end if;
  select require_publishable_offer_details into strict_details from public.marketplace_settings where singleton for share;
  perform from public.kitchens where id = offer.kitchen_id for share;
  perform from public.kitchen_fulfillment where kitchen_id = offer.kitchen_id for share;
  issue := private.publication_issue(offer, allow_delivery);
  if issue is not null then return jsonb_build_object('error', issue); end if;
  if strict_details and (offer.photo_url is null or offer.price_paise is null or btrim(offer.pickup_location) = '') then
    return jsonb_build_object('error', 'Add a meal photo, price and pickup point before publishing.');
  end if;
  if publish then
    if offer.photo_url is distinct from expected_photo then
      return jsonb_build_object('error', 'The photo changed. Review the offer again.');
    end if;
    update public.daily_offers set status = 'published' where id = target_offer;
  end if;
  return jsonb_build_object('id', offer.id);
end;
$$;
revoke all on function public.review_offer_publication(uuid,boolean,boolean,text) from public, anon;
grant execute on function public.review_offer_publication(uuid,boolean,boolean,text) to authenticated;
