-- Synthetic seed. Cover both the review action and direct database guard.
begin;
set local role authenticated;
do $$
declare
  target uuid := '00000000-0000-4000-8000-000000000403';
  staff text := '00000000-0000-4000-8000-000000000103';
  admin_id text := '00000000-0000-4000-8000-000000000105';
  kitchen uuid := '00000000-0000-4000-8000-000000000201';
begin
  perform set_config('request.jwt.claim.sub', staff, true);
  update public.daily_offers set status = 'pending' where id = target;
  begin
    perform public.review_offer_publication(target, false, true);
    raise exception 'Staff published their own offer';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', admin_id, true);
  assert public.review_offer_publication(target, false, true)->>'error' like '%price%';
  begin
    update public.daily_offers set status = 'published' where id = target;
    raise exception 'Unpriced preorder published';
  exception when check_violation then null;
  end;
  update public.daily_offers set price_paise = 8000, capacity = 0 where id = target;
  assert public.review_offer_publication(target, false, true)->>'error' like '%serving%';
  update public.daily_offers set capacity = 20, booking_cutoff_at = now() - interval '1 minute' where id = target;
  assert public.review_offer_publication(target, false, true)->>'error' like '%cutoff%';
  update public.daily_offers set booking_cutoff_at = pickup_starts_at where id = target;
  update public.kitchens set suspended = true where id = kitchen;
  assert public.review_offer_publication(target, false, true)->>'error' like '%suspended%';
  update public.kitchens set suspended = false where id = kitchen;
  perform set_config('request.jwt.claim.sub', staff, true);
  perform public.save_fulfillment(kitchen, '[{"kind":"counter","label":"Gate","start":"18:00","end":"19:00","fee":0}]');
  perform set_config('request.jwt.claim.sub', admin_id, true);
  assert public.review_offer_publication(target, false, true)->>'error' like '%service%';
  update public.daily_offers set booking_cutoff_at = pickup_starts_at - interval '1 hour' where id = target;
  assert public.review_offer_publication(target, false) ? 'id';
  assert public.review_offer_publication(target, false, true, 'stale') ? 'error';
  assert (select status = 'pending' from public.daily_offers where id = target);
  assert public.review_offer_publication(target, false, true) ? 'id';
  assert public.review_offer_publication(target, false, true) ? 'error';
  assert (select status = 'published' from public.daily_offers where id = target);
end;
$$;
rollback;
\echo Publication passed
