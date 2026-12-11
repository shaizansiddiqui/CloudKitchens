create function private.enforce_single_privileged_role()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize admin grants and kitchen assignments for the same account.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 812734));
  if (tg_table_name = 'marketplace_admins' and exists (
    select from public.kitchen_staff where user_id = new.user_id
  )) or (tg_table_name = 'kitchen_staff' and exists (
    select from public.marketplace_admins where user_id = new.user_id
  )) then
    raise check_violation using message = 'An account can be a marketplace admin or kitchen staff, but cannot hold both roles.';
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_single_privileged_role() from public, anon, authenticated;

create trigger marketplace_admin_single_role
before insert or update of user_id on public.marketplace_admins
for each row execute function private.enforce_single_privileged_role();

create trigger kitchen_staff_single_role
before insert or update of user_id on public.kitchen_staff
for each row execute function private.enforce_single_privileged_role();
