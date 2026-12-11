create policy offers_staff_edit on public.daily_offers for update to authenticated
  using (private.is_kitchen_staff(kitchen_id))
  with check (private.is_kitchen_staff(kitchen_id));

create function private.prevent_staff_offer_status_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() and new.status is distinct from old.status then
    raise exception 'Kitchen staff cannot change offer publication status'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.prevent_staff_offer_status_change() from public, anon, authenticated;
create trigger prevent_staff_offer_status_change
before update of status on public.daily_offers
for each row execute function private.prevent_staff_offer_status_change();
