create table public.kitchen_contacts (
  kitchen_id uuid primary key references public.kitchens on delete cascade,
  phone text not null check (phone ~ '^91[6-9][0-9]{9}$'),
  whatsapp boolean not null default false
);

create table public.kitchen_contact_events (
  kitchen_id uuid not null references public.kitchens on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  channel text not null check (channel in ('phone', 'whatsapp')),
  contact_date date not null,
  primary key (kitchen_id, user_id, channel, contact_date)
);

alter table public.kitchen_contacts enable row level security;
alter table public.kitchen_contact_events enable row level security;
revoke all on public.kitchen_contacts, public.kitchen_contact_events from public, anon, authenticated;
grant select on public.kitchen_contacts to anon, authenticated;
grant insert, update, delete on public.kitchen_contacts to authenticated;
grant select on public.kitchen_contact_events to authenticated;

create policy public_kitchen_contacts on public.kitchen_contacts for select to anon, authenticated
  using (exists (select from public.kitchens where id = kitchen_id and not suspended));
create policy admin_kitchen_contacts on public.kitchen_contacts for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_contact_events on public.kitchen_contact_events for select to authenticated
  using ((select private.is_admin()));

create function public.record_kitchen_contact(target_kitchen uuid, contact_channel text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or (auth.jwt()->>'is_anonymous')::boolean is true then return; end if;
  insert into public.kitchen_contact_events (kitchen_id, user_id, channel, contact_date)
    select kitchen_id, auth.uid(), contact_channel, (now() at time zone 'Asia/Kolkata')::date
    from public.kitchen_contacts join public.kitchens on id = kitchen_id
    where kitchen_id = target_kitchen and not suspended
      and (contact_channel = 'phone' or (contact_channel = 'whatsapp' and whatsapp))
    on conflict do nothing;
end;
$$;
revoke all on function public.record_kitchen_contact(uuid, text) from public, anon;
grant execute on function public.record_kitchen_contact(uuid, text) to authenticated;
