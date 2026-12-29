-- Temporary automatic publishing for approved meals using saved defaults.
-- Keep a record of managed offers so closing the window never changes unrelated offers.
create table private.automatic_daily_offers (
  offer_id uuid primary key references public.daily_offers(id) on delete cascade
);
revoke all on private.automatic_daily_offers from public, anon, authenticated;

create function private.publish_daily_automatically()
returns void language plpgsql security definer set search_path = '' as $$
declare
  checked_at timestamptz := clock_timestamp();
  today date := (checked_at at time zone 'Asia/Kolkata')::date;
  opens timestamptz := (today + time '08:00') at time zone 'Asia/Kolkata';
  closes timestamptz := (today + time '20:00') at time zone 'Asia/Kolkata';
  meal public.meals%rowtype;
  offer public.daily_offers%rowtype;
  pickup_start timestamptz;
  pickup_end timestamptz;
  cutoff timestamptz;
  issue text;
begin
  perform pg_advisory_xact_lock(483720, 1);
  -- Expire the browsing window even if a prior run missed the closing minute.
  update public.daily_offers o set sales_paused = true
    where exists (select from private.automatic_daily_offers a where a.offer_id = o.id)
      and not o.sales_paused
      and (checked_at >= ((o.service_date + time '20:00') at time zone 'Asia/Kolkata')
        or o.service_date < today);
  if checked_at < opens or checked_at >= closes then return; end if;

  for meal in
    select m.* from public.meals m join public.kitchens k on k.id = m.kitchen_id
    where m.approval_status = 'approved' and not k.suspended
      and m.default_price_paise is not null and m.default_capacity > 0
      and btrim(m.default_pickup_location) <> ''
      and btrim(m.contents) <> '' and btrim(m.portion) <> ''
    order by m.id for update of m
  loop
    begin
      pickup_start := private.ist_at(today, meal.default_pickup_start);
      pickup_end := private.ist_at(today, meal.default_pickup_end);
      cutoff := least(private.ist_at(today, meal.default_booking_cutoff), closes);
      if cutoff <= checked_at or cutoff > pickup_start or pickup_end <= pickup_start then
        continue;
      end if;
      perform pg_advisory_xact_lock(hashtextextended(meal.id::text || today::text, 0));
      select * into offer from public.daily_offers
        where meal_id = meal.id and service_date = today for update;
      if found then
        -- Adopt an open offer without changing its stock or agreed terms.
        -- Explicitly paused or unpublished offers remain under manual control.
        if offer.sales_paused or offer.status <> 'published' then continue; end if;
        if not exists (select from private.automatic_daily_offers where offer_id = offer.id) then
          update public.daily_offers set
            booking_opens_at = greatest(coalesce(offer.booking_opens_at, opens), opens),
            booking_cutoff_at = least(offer.booking_cutoff_at, closes)
          where id = offer.id and offer.booking_cutoff_at > greatest(coalesce(offer.booking_opens_at, opens), opens);
          if found then
            insert into private.automatic_daily_offers(offer_id) values (offer.id);
          end if;
        end if;
        continue;
      end if;
      insert into public.daily_offers (
        kitchen_id, meal_id, service_date, pickup_starts_at, pickup_ends_at,
        booking_cutoff_at, booking_opens_at, pickup_location, price_paise,
        fee_paise, capacity, servings_remaining, photo_url, fulfillment_kinds, status, sales_paused
      ) values (
        meal.kitchen_id, meal.id, today, pickup_start, pickup_end, cutoff, opens,
        meal.default_pickup_location, meal.default_price_paise, meal.default_fee_paise,
        meal.default_capacity, meal.default_capacity, meal.photo_url,
        meal.default_fulfillment_kinds, 'published', false
      ) returning * into offer;
      issue := private.publication_issue(offer, false);
      if issue is not null then raise check_violation using message = issue; end if;
      insert into private.automatic_daily_offers(offer_id) values (offer.id);
    exception when others then
      -- One incomplete meal must not prevent other meals from publishing.
      raise warning 'Automatic publication skipped meal %: %', meal.id, sqlerrm;
    end;
  end loop;
end;
$$;
revoke all on function private.publish_daily_automatically() from public, anon, authenticated;

select cron.schedule('publish-approved-meals-daily', '* * * * *',
  'select private.publish_daily_automatically()');
select private.publish_daily_automatically();
