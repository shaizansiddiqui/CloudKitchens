drop policy meals_staff_update on public.meals;

create policy meals_staff_update on public.meals for update to authenticated
  using (private.is_kitchen_staff(kitchen_id))
  with check (private.is_kitchen_staff(kitchen_id));
