-- Staff can maintain their menus. Changes to meals on a published offer require an admin.
create policy meals_staff_update on public.meals for update to authenticated
  using (
    private.is_kitchen_staff(kitchen_id)
    and not exists (
      select from public.daily_offers offer
      where offer.meal_id = meals.id and offer.status = 'published'
        and offer.pickup_ends_at > now()
    )
  )
  with check (private.is_kitchen_staff(kitchen_id));

create function public.request_support(target_booking uuid, case_category text, case_details text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    return jsonb_build_object('error', 'Sign in to request help.');
  end if;

  perform from public.bookings
    where id = target_booking and student_id = caller
    for update;
  if not found then
    return jsonb_build_object('error', 'Booking unavailable.');
  end if;

  if case_category is null or case_category not in ('delay', 'cancellation', 'complaint')
    or case_details is null or char_length(btrim(case_details)) not between 1 and 2000 then
    return jsonb_build_object('error', 'Choose a category and enter up to 2,000 characters.');
  end if;

  if exists (select from public.support_cases where booking_id = target_booking
    and category = case_category and resolved_at is null) then
    return jsonb_build_object('error', 'There is already an open request for this category.');
  end if;

  insert into public.support_cases (booking_id, category, details)
    values (target_booking, case_category, btrim(case_details));

  return jsonb_build_object('received', true);
end;
$$;

revoke all on function public.request_support(uuid, text, text) from public, anon, authenticated;
grant execute on function public.request_support(uuid, text, text) to authenticated;

revoke update on public.meals from authenticated;
grant update (name, contents, portion, dietary_notes, allergen_notes) on public.meals to authenticated;
