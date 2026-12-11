create function private.valid_fulfillment(options jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(options) <> 'array' then false else
    jsonb_array_length(options) between 1 and 3
    and (select count(distinct item->>'kind') from jsonb_array_elements(options) item) = jsonb_array_length(options)
    and not exists (
      select from jsonb_array_elements(options) item where not coalesce(
        item->>'kind' in ('counter', 'residential', 'delivery')
        and length(btrim(item->>'label')) between 1 and 150
        and coalesce(length(item->>'instructions'), 0) <= 500
        and (item->>'fee') ~ '^[0-9]{1,7}$'
        and (item->>'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and (item->>'end') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and item->>'start' < item->>'end'
        and (item->>'kind' <> 'residential' or length(btrim(item->>'address')) between 1 and 300)
        and (item->>'kind' <> 'delivery' or (item->>'areas') ~ '^[1-9][0-9]{5}(, [1-9][0-9]{5})*$'
          and length(item->>'areas') <= 320), false)
    ) end;
$$;
grant execute on function private.valid_fulfillment(jsonb) to authenticated;

alter table public.partner_applications add column fulfillment jsonb check (fulfillment is null or private.valid_fulfillment(fulfillment));
grant insert (fulfillment) on public.partner_applications to authenticated;
create table public.kitchen_fulfillment (
  kitchen_id uuid primary key references public.kitchens on delete cascade,
  options jsonb not null check (private.valid_fulfillment(options)),
  version uuid not null default gen_random_uuid()
);
alter table public.kitchen_fulfillment enable row level security;
revoke all on public.kitchen_fulfillment from public, anon, authenticated;
grant select on public.kitchen_fulfillment to authenticated;
create policy fulfillment_read on public.kitchen_fulfillment for select to authenticated
  using (private.is_admin() or private.is_kitchen_staff(kitchen_id));
create function public.save_fulfillment(target_kitchen uuid, options jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_kitchen_staff(target_kitchen) then
    raise insufficient_privilege;
  end if;
  insert into public.kitchen_fulfillment as config (kitchen_id, options)
    values (target_kitchen, options)
    on conflict (kitchen_id) do update set options = excluded.options, version = gen_random_uuid();
end;
$$;
revoke all on function public.save_fulfillment(uuid,jsonb) from public, anon;
grant execute on function public.save_fulfillment(uuid,jsonb) to authenticated;

create function private.apply_partner_fulfillment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and old.status = 'pending' and new.fulfillment is not null then
    insert into public.kitchen_fulfillment(kitchen_id, options) values (new.kitchen_id, new.fulfillment);
  end if;
  return new;
end;
$$;
create trigger apply_partner_fulfillment after update of status on public.partner_applications
for each row execute function private.apply_partner_fulfillment();
