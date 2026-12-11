-- Run against the synthetic seed. All changes are rolled back.
begin;

update public.marketplace_settings
set require_publishable_offer_details = true, live_booking_enabled = false;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000105', true);

do $$
declare
  target constant uuid := '00000000-0000-4000-8000-000000000403';
begin
  update public.daily_offers set status = 'pending' where id = target;
  begin
    update public.daily_offers set status = 'published' where id = target;
    raise exception 'An incomplete offer was published';
  exception when check_violation then
    null;
  end;

  update public.daily_offers set price_paise = 7500, photo_url = 'https://example.invalid/approved-meal.jpg'
    where id = target;
  update public.daily_offers set status = 'published' where id = target;
  assert (select status from public.daily_offers where id = target) = 'published';

  begin
    update public.daily_offers set photo_url = null where id = target;
    raise exception 'The published offer lost its required uploaded photo';
  exception when check_violation then
    null;
  end;

  update public.daily_offers set price_paise = 8000 where id = target;
end;
$$;

set local role anon;
do $$
begin
  assert exists (select from public.daily_offers
    where id = '00000000-0000-4000-8000-000000000403' and price_paise = 8000 and photo_url is not null);
  assert not (select live_booking_enabled from public.marketplace_settings);
end;
$$;

set local role authenticated;
update public.daily_offers set status = 'hidden' where id = '00000000-0000-4000-8000-000000000403';

set local role anon;
do $$
begin
  assert not exists (select from public.daily_offers where id = '00000000-0000-4000-8000-000000000403');
end;
$$;

rollback;
select 'Production catalogue checks passed' as result;
