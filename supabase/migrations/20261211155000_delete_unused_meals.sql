grant delete on public.meals to authenticated;

drop policy if exists meals_staff_delete on public.meals;
create policy meals_staff_delete on public.meals for delete to authenticated
  using (
    private.is_kitchen_staff(kitchen_id)
    and not exists (
      select 1 from public.daily_offers offer
      where offer.meal_id = meals.id and offer.kitchen_id = meals.kitchen_id
    )
  );
