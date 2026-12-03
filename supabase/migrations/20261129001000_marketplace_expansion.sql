create table public.customer_profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 100)
);

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  accommodation text not null check (accommodation in ('hostel', 'pg', 'rented', 'other')),
  label text not null check (length(btrim(label)) between 1 and 80),
  details text not null check (length(btrim(details)) between 1 and 300)
);

create index customer_addresses_owner on public.customer_addresses(user_id);

create table public.favourites (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  offer_id uuid not null references public.daily_offers on delete cascade,
  primary key (user_id, offer_id)
);

create table public.partner_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null unique default auth.uid() references auth.users on delete cascade,
  kitchen_name text not null check (length(btrim(kitchen_name)) between 1 and 100),
  locality text not null check (locality in ('Dodhpur', 'Sir Syed Nagar')),
  registration_number text check (registration_number ~ '^[0-9]{14}$'),
  registration_expiry date,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  kitchen_id uuid references public.kitchens,
  submitted_at timestamptz not null default now(),
  check (status <> 'approved' or kitchen_id is not null)
);

create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  kitchen_id uuid not null references public.kitchens,
  name text not null check (length(btrim(name)) between 1 and 100),
  cadence text not null check (cadence in ('daily', 'weekly', 'monthly')),
  meals integer not null check (meals between 1 and 124),
  price_paise integer not null check (price_paise > 0),
  window_description text not null check (length(btrim(window_description)) between 1 and 150),
  sample_menu text not null check (length(btrim(sample_menu)) between 1 and 800),
  fulfillment text not null check (length(btrim(fulfillment)) between 1 and 500),
  policy text not null check (length(btrim(policy)) between 1 and 800),
  published boolean not null default false
);

create index meal_plans_kitchen on public.meal_plans(kitchen_id);

create table public.marketplace_features (
  singleton boolean primary key default true check (singleton),
  mode text not null default 'preorder' check (mode in ('directory', 'preorder')),
  list_meal_plans boolean not null default false
);

insert into public.marketplace_features default values;

create table public.marketplace_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users on delete set null,
  action text not null,
  resource_id uuid,
  happened_at timestamptz not null default now()
);

alter table public.customer_profiles enable row level security;
alter table public.customer_addresses enable row level security;
alter table public.favourites enable row level security;
alter table public.partner_applications enable row level security;
alter table public.meal_plans enable row level security;
alter table public.marketplace_features enable row level security;
alter table public.marketplace_audit enable row level security;

revoke all on public.customer_profiles, public.customer_addresses, public.favourites,
  public.partner_applications, public.meal_plans, public.marketplace_features, public.marketplace_audit
  from public, anon, authenticated;

grant select, insert, update on public.customer_profiles to authenticated;
grant select, insert, delete on public.customer_addresses, public.favourites to authenticated;
grant select on public.partner_applications, public.marketplace_audit to authenticated;
grant insert (kitchen_name, locality, registration_number, registration_expiry) on public.partner_applications to authenticated;
grant select on public.meal_plans, public.marketplace_features to anon, authenticated;
grant insert on public.meal_plans to authenticated;
grant update (published) on public.meal_plans to authenticated;
grant update (mode, list_meal_plans) on public.marketplace_features to authenticated;

create policy profiles_owner on public.customer_profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy addresses_owner on public.customer_addresses for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy favourites_owner on public.favourites for all to authenticated
  using (user_id = (select auth.uid())) with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.daily_offers where id = offer_id and status = 'published' and pickup_ends_at > now()
    )
  );
create policy applications_read on public.partner_applications for select to authenticated
  using (applicant_id = (select auth.uid()) or (select private.is_admin()));
create policy applications_submit on public.partner_applications for insert to authenticated
  with check (applicant_id = (select auth.uid()) and status = 'pending' and kitchen_id is null);
create policy plans_public on public.meal_plans for select to anon, authenticated
  using (published and exists (select 1 from public.marketplace_features where list_meal_plans)
    and exists (select 1 from public.kitchens where id = kitchen_id and not suspended));
create policy plans_staff on public.meal_plans for select to authenticated
  using (private.is_kitchen_staff(kitchen_id) or (select private.is_admin()));
create policy plans_create on public.meal_plans for insert to authenticated
  with check (private.is_kitchen_staff(kitchen_id) and not published);
create policy plans_publish on public.meal_plans for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy feature_read on public.marketplace_features for select to anon, authenticated using (true);
create policy feature_admin on public.marketplace_features for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy audit_read on public.marketplace_audit for select to authenticated using ((select private.is_admin()));

create function public.review_partner_application(application_id uuid, approved boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  application public.partner_applications%rowtype;
  new_kitchen uuid;
begin
  if not private.is_admin() or approved is null then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  select * into application from public.partner_applications where id = application_id for update;
  if not found or application.status <> 'pending' then
    raise exception 'Application is unavailable for review';
  end if;
  if approved then
    insert into public.kitchens(name, locality) values (application.kitchen_name, application.locality)
      returning id into new_kitchen;
    insert into public.kitchen_staff(kitchen_id, user_id) values (new_kitchen, application.applicant_id);
  end if;
  update public.partner_applications
    set kitchen_id = new_kitchen, status = case when approved then 'approved' else 'rejected' end
    where id = application.id;
  insert into public.marketplace_audit(actor_id, action, resource_id)
    values (auth.uid(), case when approved then 'partner_approved' else 'partner_rejected' end, application.id);
end;
$$;

revoke all on function public.review_partner_application(uuid, boolean) from public, anon;
grant execute on function public.review_partner_application(uuid, boolean) to authenticated;

create function private.log_marketplace_features()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.marketplace_audit(actor_id, action) values (auth.uid(), 'marketplace_features_updated');
  return new;
end;
$$;
revoke all on function private.log_marketplace_features() from public;
create trigger marketplace_features_changed after update on public.marketplace_features
  for each row when (old is distinct from new) execute function private.log_marketplace_features();

-- Run the operating-mode gate while holding a lock until the booking transaction commits.
create function private.require_preorder_mode()
returns trigger language plpgsql security definer set search_path = '' as $$
declare current_mode text;
begin
  select mode into current_mode from public.marketplace_features where singleton for share;
  if current_mode is distinct from 'preorder' then
    raise exception 'Preorders are disabled' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.require_preorder_mode() from public;
create trigger bookings_require_preorder before insert on public.bookings
  for each row execute function private.require_preorder_mode();
