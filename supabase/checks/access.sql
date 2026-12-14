-- Run as the local database owner after seeding. Every test mutation is rolled back.
begin;
set local time zone 'America/Los_Angeles';

do $$
begin
  if (select count(*) from public.daily_offers) <> 5
    or (select count(*) from public.bookings) <> 5
    or (select live_booking_enabled from public.marketplace_settings)
    or exists (
      select 1 from public.daily_offers
      where (pickup_starts_at at time zone 'Asia/Kolkata')::time <> time '19:00'
        or (booking_cutoff_at at time zone 'Asia/Kolkata')::time <> time '17:30'
    )
    or (select total_paise from public.daily_offers where id =
      '00000000-0000-4000-8000-000000000401') is distinct from 8000
    or (select total_paise from public.daily_offers where id =
      '00000000-0000-4000-8000-000000000403') is not null then
    raise exception 'Seed, paise, or Kolkata schedule check failed';
  end if;
end;
$$;

set local role anon;
do $$
begin
  if (select count(*) from public.kitchens) <> 2
    or (select count(*) from public.daily_offers) <> 2
    or (select count(*) from public.meals) <> 2
    or (select count(*) from public.visible_reviews) <> 1
    or (select coalesce(sum(review_count), 0) from public.visible_meal_review_counts) <> 1
    or has_table_privilege(current_user, 'public.bookings', 'select')
    or has_table_privilege(current_user, 'public.booking_history', 'select')
    or has_table_privilege(current_user, 'public.kitchen_staff', 'select')
    or has_table_privilege(current_user, 'public.support_cases', 'select')
    or has_table_privilege(current_user, 'public.reviews', 'select') then
    raise exception 'Anonymous catalogue or private table check failed';
  end if;
end;
$$;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000101';
do $$
begin
  if (select count(*) from public.bookings) <> 2
    or exists (select 1 from public.bookings where student_id <> auth.uid())
    or (select count(*) from public.booking_history) <> 8
    or (select count(*) from public.reviews) <> 1
    or (select count(*) from public.daily_offers) <> 2
    or exists (select 1 from public.kitchen_staff)
    or exists (select 1 from public.support_cases) then
    raise exception 'Student A accessed the wrong records';
  end if;

  begin
    update public.bookings set status = 'cancelled'
    where id = '00000000-0000-4000-8000-000000000502';
    raise exception 'Student A could change another student booking';
  exception when insufficient_privilege then null;
  end;

  insert into public.reviews (booking_id, taste, portion, value)
  values ('00000000-0000-4000-8000-000000000503', 5, 4, 4);
  begin
    insert into public.reviews (booking_id, taste, portion, value)
    values ('00000000-0000-4000-8000-000000000503', 5, 4, 4);
    raise exception 'Student A could review the same booking twice';
  exception when unique_violation then null;
  end;
end;
$$;

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000102';
do $$
begin
  if (select count(*) from public.bookings) <> 3
    or exists (select 1 from public.bookings where student_id <> auth.uid())
    or (select count(*) from public.booking_history) <> 5
    or exists (select 1 from public.reviews)
    or exists (select 1 from public.support_cases) then
    raise exception 'Student B accessed the wrong records';
  end if;

  begin
    insert into public.reviews (booking_id, taste, portion, value)
    values ('00000000-0000-4000-8000-000000000503', 5, 5, 5);
    raise exception 'Student B could review Student A booking';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.reviews (booking_id, taste, portion, value)
    values ('00000000-0000-4000-8000-000000000502', 5, 5, 5);
    raise exception 'Student B could review a requested booking';
  exception when insufficient_privilege then null;
  end;

  update public.marketplace_settings set live_booking_enabled = true;
  if found then
    raise exception 'Student B could enable live booking';
  end if;
end;
$$;

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000103';
do $$
begin
  if (select count(*) from public.bookings) <> 4
    or exists (select 1 from public.bookings where kitchen_id <>
      '00000000-0000-4000-8000-000000000201')
    or (select count(*) from public.booking_history) <> 12
    or (select count(*) from public.kitchen_staff) <> 1
    or exists (select 1 from public.support_cases)
    or exists (select 1 from public.reviews)
    or exists (select 1 from public.meals where id = '00000000-0000-4000-8000-000000000304')
    or exists (select 1 from public.daily_offers where id = '00000000-0000-4000-8000-000000000404')
  then
    raise exception 'Dodhpur staff accessed the wrong records';
  end if;

  update public.meals set portion = 'Updated test portion'
  where id = '00000000-0000-4000-8000-000000000303';
  assert found, 'Assigned staff can edit a draft meal';

  update public.meals set portion = 'Unapproved test portion'
  where id in (
    '00000000-0000-4000-8000-000000000301',
    '00000000-0000-4000-8000-000000000304'
  );
  assert found, 'Staff can edit active published meals in their assigned kitchen';

  delete from public.meals
  where id = '00000000-0000-4000-8000-000000000303';
  assert not found, 'Staff cannot delete a meal with offers';

  update public.daily_offers set capacity = 9
  where id = '00000000-0000-4000-8000-000000000404';
  if found then
    raise exception 'Dodhpur staff could edit a Sir Syed Nagar draft';
  end if;

  update public.daily_offers set pickup_location = 'Updated published pickup point'
  where id = '00000000-0000-4000-8000-000000000401';
  assert found, 'Assigned staff can edit a published offer';

  begin
    update public.daily_offers set status = 'published'
    where id = '00000000-0000-4000-8000-000000000403';
    raise exception 'Dodhpur staff could publish their draft';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.marketplace_admins (user_id) values (auth.uid());
    raise exception 'Dodhpur staff could grant themselves admin access';
  exception
    when insufficient_privilege then null;
    when check_violation then
      assert sqlerrm = 'An account can be a marketplace admin or kitchen staff, but cannot hold both roles.';
  end;

  update public.daily_offers set status = 'pending', price_paise = 8000
  where id = '00000000-0000-4000-8000-000000000403';
  if not found then
    raise exception 'Dodhpur staff could not submit an assigned draft';
  end if;
end;
$$;

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000104';
do $$
begin
  if (select count(*) from public.bookings) <> 1
    or exists (select 1 from public.bookings where kitchen_id <>
      '00000000-0000-4000-8000-000000000202')
    or (select count(*) from public.booking_history) <> 1
    or exists (select 1 from public.daily_offers where id = '00000000-0000-4000-8000-000000000403')
  then
    raise exception 'Sir Syed Nagar staff accessed the wrong records';
  end if;

  update public.daily_offers set status = 'pending'
  where id = '00000000-0000-4000-8000-000000000404' and status = 'draft';
  if not found then
    raise exception 'Sir Syed Nagar staff could not submit an assigned draft';
  end if;
end;
$$;

set local role anon;
do $$
begin
  if (select count(*) from public.daily_offers) <> 2 then
    raise exception 'Offers awaiting approval must stay private';
  end if;
end;
$$;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000105';
do $$
begin
  if (select count(*) from public.bookings) <> 5
    or (select count(*) from public.booking_history) <> 13
    or (select count(*) from public.support_cases) <> 2
    or (select count(*) from public.daily_offers) <> 5
    or (select count(*) from public.kitchen_staff) <> 2 then
    raise exception 'Admin could not see all synthetic records';
  end if;

  update public.daily_offers set status = 'published'
  where id in ('00000000-0000-4000-8000-000000000403',
    '00000000-0000-4000-8000-000000000404') and status = 'pending';
  if (select count(*) from public.daily_offers where status = 'published') <> 5 then
    raise exception 'Admin could not publish both submitted drafts';
  end if;

  update public.reviews set hidden = true;
  if not found or exists (select 1 from public.visible_reviews)
    or exists (select 1 from public.visible_meal_review_counts) then
    raise exception 'Admin moderation did not remove public feedback';
  end if;

  update public.support_cases set resolved_at = now() where category = 'delay';
  if not found then
    raise exception 'Admin could not resolve a support case';
  end if;

  update public.marketplace_settings set live_booking_enabled = true;
  if not found then
    raise exception 'Admin could not enable live booking';
  end if;
end;
$$;

set local role anon;
do $$
begin
  if (select count(*) from public.daily_offers) <> 4 then
    raise exception 'Both newly approved offers should be public';
  end if;
end;
$$;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000105';
do $$
begin
  update public.daily_offers set status = 'hidden'
  where id = '00000000-0000-4000-8000-000000000401' and status = 'published';
  if not found then
    raise exception 'Admin could not hide a published offer';
  end if;

  update public.kitchens set suspended = true
  where id = '00000000-0000-4000-8000-000000000202';
  if not found then
    raise exception 'Admin could not suspend a kitchen';
  end if;
end;
$$;

set local role anon;
do $$
begin
  if (select count(*) from public.daily_offers) <> 1
    or not exists (select 1 from public.daily_offers where id = '00000000-0000-4000-8000-000000000403')
    or exists (select 1 from public.visible_reviews)
    or not (select live_booking_enabled from public.marketplace_settings) then
    raise exception 'Public catalogue did not reflect admin changes';
  end if;
end;
$$;

rollback;
select 'Marketplace access checks passed' as result;
