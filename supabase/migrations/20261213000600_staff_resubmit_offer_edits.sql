-- Staff edits to live or pending offers must return to admin review.
create or replace function private.prevent_staff_offer_status_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is not distinct from old.status or private.is_admin() then
    return new;
  end if;
  if old.status in ('draft', 'pending', 'published', 'hidden') and new.status = 'pending'
    and old.kitchen_id = new.kitchen_id and private.is_kitchen_staff(old.kitchen_id)
    and exists (select from public.kitchens where id = old.kitchen_id and not suspended) then
    return new;
  end if;
  raise exception 'Kitchen staff cannot change offer publication status'
    using errcode = '42501';
end;
$$;
