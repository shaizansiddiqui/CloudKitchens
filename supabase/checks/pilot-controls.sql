begin;

update public.marketplace_settings set live_booking_enabled = true;
update public.marketplace_features set mode = 'preorder';

do $$
declare
  student uuid := '00000000-0000-4000-8000-000000000101';
  administrator uuid := '00000000-0000-4000-8000-000000000105';
  first_offer public.daily_offers%rowtype;
  second_offer public.daily_offers%rowtype;
  retry_key uuid := gen_random_uuid();
  result jsonb;
  pickup_day date;
  daily_limit integer;
begin
  select * into strict first_offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000401';
  select * into strict second_offer from public.daily_offers where id = '00000000-0000-4000-8000-000000000402';
  pickup_day := first_offer.service_date;
  select count(*) + 1 into daily_limit from public.bookings
    where (pickup_starts_at at time zone 'Asia/Kolkata')::date = pickup_day
      and (status in ('confirmed', 'ready', 'collected')
        or (status = 'requested' and response_deadline_at > clock_timestamp()));

  perform set_config('request.jwt.claim.sub', student::text, true);
  set local role authenticated;
  assert not exists (select from public.pilot_configuration), 'Student cannot see pilot configuration';
  begin
    perform public.configure_pilot(true, daily_limit, array[first_offer.id]);
    raise exception 'Students must not configure the pilot';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', administrator::text, true);
  begin
    reset role;
    update public.daily_offers set pickup_ends_at = pickup_ends_at + interval '15 minutes'
      where id = second_offer.id;
    set local role authenticated;
    perform public.configure_pilot(true, daily_limit, array[first_offer.id, second_offer.id]);
    raise exception 'The pilot must reject different local pickup windows';
  exception when sqlstate 'CK003' then null;
  end;
  begin
    assert public.set_daily_sales(first_offer.id, true) ? 'id';
    perform public.configure_pilot(true, daily_limit, array[first_offer.id]);
    raise exception 'Paused sales cannot be selected for the pilot';
  exception when invalid_parameter_value then null;
  end;
  begin
    reset role;
    update public.daily_offers set fulfillment_kinds = array['delivery'] where id = first_offer.id;
    set local role authenticated;
    perform public.configure_pilot(true, daily_limit, array[first_offer.id]);
    raise exception 'A pilot needs a service matching its window';
  exception when invalid_parameter_value then null;
  end;
  perform public.configure_pilot(true, daily_limit, array[first_offer.id]);
  assert (select enabled from public.pilot_configuration);
  set local role anon;
  assert jsonb_array_length(public.meal_fulfillment(first_offer.id)->'options') = 1;
  assert public.meal_fulfillment(second_offer.id)->'options' = '[]'::jsonb,
    'Excluded offer still advertises checkout';
  set local role authenticated;
  assert exists (select from public.marketplace_audit where action = 'configure_pilot');

  perform set_config('request.jwt.claim.sub', student::text, true);
  begin
    perform public.request_booking_quantity(second_offer.id, gen_random_uuid(), 'Pilot test', second_offer.price_paise,
      second_offer.fee_paise, second_offer.pickup_location, second_offer.pickup_starts_at, second_offer.pickup_ends_at,
      second_offer.booking_cutoff_at, 1);
    raise exception 'Excluded offers must reject new requests';
  exception when sqlstate 'CK001' then null;
  end;

  result := public.request_booking_quantity(first_offer.id, retry_key, 'Pilot test', first_offer.price_paise,
    first_offer.fee_paise, first_offer.pickup_location, first_offer.pickup_starts_at, first_offer.pickup_ends_at,
    first_offer.booking_cutoff_at, 1);
  assert result ? 'id', 'Selected offer should accept the last order';

  perform set_config('request.jwt.claim.sub', administrator::text, true);
  perform public.configure_pilot(true, daily_limit, array[first_offer.id, second_offer.id]);
  perform set_config('request.jwt.claim.sub', student::text, true);
  begin
    perform public.request_booking_quantity(second_offer.id, gen_random_uuid(), 'Pilot test', second_offer.price_paise,
      second_offer.fee_paise, second_offer.pickup_location, second_offer.pickup_starts_at, second_offer.pickup_ends_at,
      second_offer.booking_cutoff_at, 1);
    raise exception 'The cap must apply across offers';
  exception when sqlstate 'CK002' then null;
  end;
  assert public.meal_fulfillment(second_offer.id)->'options' = '[]'::jsonb,
    'Full pilot day still advertises checkout';
  assert (select servings_remaining from public.daily_offers where id = second_offer.id) = second_offer.servings_remaining,
    'A rejected request must preserve capacity';
  assert public.request_booking_quantity(first_offer.id, retry_key, 'Pilot test', first_offer.price_paise,
    first_offer.fee_paise, first_offer.pickup_location, first_offer.pickup_starts_at, first_offer.pickup_ends_at,
    first_offer.booking_cutoff_at, 1) = result, 'A retry should return the existing booking when the cap is full';
  assert public.transition_booking((result->>'id')::uuid, 'cancelled') ? 'id';
  assert jsonb_array_length(public.meal_fulfillment(second_offer.id)->'options') = 1,
    'Cancellation should reopen the pilot day';
  reset role;
end;
$$;

rollback;
select 'Pilot controls checks passed' as result;
