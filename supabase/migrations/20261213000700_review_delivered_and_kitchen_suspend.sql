-- Allow students to review completed handoffs (pickup collected or delivery delivered).
drop policy if exists reviews_owner_insert on public.reviews;
create policy reviews_owner_insert on public.reviews for insert to authenticated
  with check (not hidden and exists (
    select 1 from public.bookings where id = reviews.booking_id
      and student_id = (select auth.uid()) and status in ('collected', 'delivered')
  ));

-- Admin can suspend/unsuspend a kitchen (no staff self-service).
grant update (suspended) on public.kitchens to authenticated;
drop policy if exists kitchens_admin_suspend on public.kitchens;
create policy kitchens_admin_suspend on public.kitchens for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
