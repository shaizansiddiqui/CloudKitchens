create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- The helpers read membership tables without recursing into their policies.
create function private.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.marketplace_admins where user_id = (select auth.uid())
  );
$$;

create function private.is_kitchen_staff(target_kitchen uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.kitchen_staff
    where kitchen_id = target_kitchen and user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_admin(), private.is_kitchen_staff(uuid) from public;
grant execute on function private.is_admin(), private.is_kitchen_staff(uuid) to authenticated;

alter table public.kitchens enable row level security;
alter table public.kitchen_staff enable row level security;
alter table public.marketplace_admins enable row level security;
alter table public.marketplace_settings enable row level security;
alter table public.meals enable row level security;
alter table public.daily_offers enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_history enable row level security;
alter table public.reviews enable row level security;
alter table public.support_cases enable row level security;

revoke all on public.kitchens, public.kitchen_staff, public.marketplace_admins,
  public.marketplace_settings, public.meals, public.daily_offers, public.bookings,
  public.booking_history, public.reviews, public.support_cases from public, anon, authenticated;

grant all on public.kitchens, public.kitchen_staff, public.marketplace_admins,
  public.marketplace_settings, public.meals, public.daily_offers, public.bookings,
  public.booking_history, public.reviews, public.support_cases to service_role;

grant select on public.kitchens, public.marketplace_settings, public.meals,
  public.daily_offers to anon, authenticated;
grant select on public.kitchen_staff, public.marketplace_admins, public.bookings,
  public.booking_history, public.reviews, public.support_cases to authenticated;
grant insert, update on public.kitchens, public.meals, public.daily_offers,
  public.support_cases to authenticated;
grant insert, delete on public.kitchen_staff, public.marketplace_admins to authenticated;
grant update (live_booking_enabled) on public.marketplace_settings to authenticated;
grant insert (booking_id, taste, portion, value, comment) on public.reviews to authenticated;
grant update (hidden) on public.reviews to authenticated;

create policy kitchens_public_read on public.kitchens for select to anon, authenticated
  using (not suspended);
create policy kitchens_staff_read on public.kitchens for select to authenticated
  using (private.is_kitchen_staff(id));
create policy kitchens_admin_manage on public.kitchens for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy kitchen_staff_read on public.kitchen_staff for select to authenticated
  using (user_id = (select auth.uid()));
create policy kitchen_staff_admin_manage on public.kitchen_staff for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy admins_read on public.marketplace_admins for select to authenticated
  using (user_id = (select auth.uid()));
create policy admins_manage on public.marketplace_admins for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy settings_read on public.marketplace_settings for select to anon, authenticated
  using (true);
create policy settings_admin_update on public.marketplace_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy meals_public_read on public.meals for select to anon, authenticated
  using (exists (
    select 1 from public.daily_offers as offer
    join public.kitchens as kitchen on kitchen.id = offer.kitchen_id
    where offer.meal_id = meals.id and offer.status = 'published'
      and offer.pickup_ends_at > now() and not kitchen.suspended
  ));
create policy meals_staff_read on public.meals for select to authenticated
  using (private.is_kitchen_staff(kitchen_id));
create policy meals_staff_insert on public.meals for insert to authenticated
  with check (private.is_kitchen_staff(kitchen_id));
create policy meals_admin_manage on public.meals for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy offers_public_read on public.daily_offers for select to anon, authenticated
  using (
    status = 'published' and pickup_ends_at > now() and exists (
      select 1 from public.kitchens where id = daily_offers.kitchen_id and not suspended
    )
  );
create policy offers_staff_read on public.daily_offers for select to authenticated
  using (private.is_kitchen_staff(kitchen_id));
create policy offers_staff_insert on public.daily_offers for insert to authenticated
  with check (private.is_kitchen_staff(kitchen_id) and status in ('draft', 'pending'));
create policy offers_staff_submit on public.daily_offers for update to authenticated
  using (private.is_kitchen_staff(kitchen_id) and status = 'draft')
  with check (private.is_kitchen_staff(kitchen_id) and status in ('draft', 'pending'));
create policy offers_admin_manage on public.daily_offers for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Booking and history writes belong to transactional fulfilment functions in Step 07.
create policy bookings_participant_read on public.bookings for select to authenticated
  using (
    student_id = (select auth.uid()) or private.is_kitchen_staff(kitchen_id)
    or (select private.is_admin())
  );
create policy history_participant_read on public.booking_history for select to authenticated
  using (exists (select 1 from public.bookings where id = booking_history.booking_id));

create policy reviews_owner_read on public.reviews for select to authenticated
  using (exists (
    select 1 from public.bookings
    where id = reviews.booking_id and student_id = (select auth.uid())
  ));
create policy reviews_owner_insert on public.reviews for insert to authenticated
  with check (not hidden and exists (
    select 1 from public.bookings where id = reviews.booking_id
      and student_id = (select auth.uid()) and status = 'collected'
  ));
create policy reviews_admin_manage on public.reviews for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- This projection intentionally runs with its owner's privileges to expose public
-- feedback without granting access to the booking or its owner.
create view public.visible_reviews with (security_barrier = true) as
select review.id, offer.meal_id, review.taste, review.portion, review.value,
  review.comment, review.created_at
from public.reviews as review
join public.bookings as booking on booking.id = review.booking_id
join public.daily_offers as offer on offer.id = booking.offer_id
join public.kitchens as kitchen on kitchen.id = offer.kitchen_id
where not review.hidden and not kitchen.suspended and exists (
  select 1 from public.daily_offers as current_offer
  where current_offer.meal_id = offer.meal_id
    and current_offer.status = 'published' and current_offer.pickup_ends_at > now()
);

revoke all on public.visible_reviews from public, anon, authenticated;
grant select on public.visible_reviews to anon, authenticated, service_role;

create policy support_admin_manage on public.support_cases for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
