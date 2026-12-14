-- Reusable master meals plus one-click daily availability.
-- Existing daily_offers remain the per-date inventory and checkout snapshot.

do $$ begin
  create type public.meal_approval_status as enum ('draft', 'pending', 'approved', 'rejected', 'suspended', 'archived');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.meal_course as enum ('breakfast', 'lunch', 'dinner', 'snacks');
exception when duplicate_object then null; end $$;

alter table public.meals
  add column if not exists description text not null default '',
  add column if not exists vegetarian boolean not null default false,
  add column if not exists course public.meal_course not null default 'dinner',
  add column if not exists photo_url text,
  add column if not exists approval_status public.meal_approval_status not null default 'approved',
  add column if not exists rejection_reason text,
  add column if not exists submitted_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists default_price_paise integer,
  add column if not exists compare_at_paise integer,
  add column if not exists default_fee_paise integer not null default 0,
  add column if not exists default_capacity integer not null default 0,
  add column if not exists default_pickup_location text not null default '',
  add column if not exists default_pickup_start time not null default time '19:00',
  add column if not exists default_pickup_end time not null default time '22:00',
  add column if not exists default_booking_cutoff time not null default time '18:30',
  add column if not exists default_booking_opens time,
  add column if not exists default_fulfillment_kinds text[],
  add column if not exists pending_revision jsonb,
  add column if not exists approved_identity jsonb;
do $$ begin alter table public.meals add constraint meals_pickup_window_chk check (default_pickup_start < default_pickup_end); exception when duplicate_object then null; end $$;
do $$ begin alter table public.meals add constraint meals_cutoff_before_pickup_chk check (default_booking_cutoff <= default_pickup_start); exception when duplicate_object then null; end $$;
do $$ begin alter table public.meals add constraint meals_opens_before_cutoff_chk check (default_booking_opens is null or default_booking_opens <= default_booking_cutoff); exception when duplicate_object then null; end $$;

alter table public.meals alter column approval_status set default 'draft';

alter table public.daily_offers
  add column if not exists fulfillment_kinds text[],
  add column if not exists booking_opens_at timestamptz,
  add column if not exists sales_paused boolean not null default false;
do $$ begin alter table public.daily_offers add constraint daily_offers_opens_before_cutoff_chk check (booking_opens_at is null or booking_opens_at <= booking_cutoff_at); exception when duplicate_object then null; end $$;

-- Copy the latest saved offer onto each existing meal so owners are not asked to re-enter it.
update public.meals as meal set
  vegetarian = coalesce(meal.dietary_notes ilike '%vegetarian%', false),
  photo_url = coalesce(meal.photo_url, offer.photo_url),
  approval_status = 'approved',
  approved_at = coalesce(meal.approved_at, statement_timestamp()),
  default_price_paise = coalesce(meal.default_price_paise, offer.price_paise),
  default_fee_paise = coalesce(nullif(meal.default_fee_paise, 0), offer.fee_paise, 0),
  default_capacity = greatest(meal.default_capacity, offer.capacity),
  default_pickup_location = case
    when btrim(meal.default_pickup_location) <> '' then meal.default_pickup_location
    else coalesce(offer.pickup_location, '')
  end,
  default_pickup_start = coalesce(
    (offer.pickup_starts_at at time zone 'Asia/Kolkata')::time, meal.default_pickup_start
  ),
  default_pickup_end = coalesce(
    (offer.pickup_ends_at at time zone 'Asia/Kolkata')::time, meal.default_pickup_end
  ),
  default_booking_cutoff = coalesce(
    (offer.booking_cutoff_at at time zone 'Asia/Kolkata')::time, meal.default_booking_cutoff
  ),
  approved_identity = jsonb_build_object(
    'name', meal.name,
    'contents', meal.contents,
    'portion', meal.portion,
    'dietary_notes', meal.dietary_notes,
    'allergen_notes', meal.allergen_notes,
    'vegetarian', coalesce(meal.dietary_notes ilike '%vegetarian%', false),
    'course', meal.course
  )
from (
  select distinct on (meal_id) *
  from public.daily_offers
  order by meal_id, (status = 'published') desc, service_date desc, pickup_starts_at desc, id
) as offer
where offer.meal_id = meal.id;

-- Backfill fulfillment defaults when the fulfillment column exists (added by catalogue_fulfillment migration).
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'daily_offers' and column_name = 'fulfillment_kinds'
  ) then
    execute $sql$
      update public.meals as meal
      set default_fulfillment_kinds = coalesce(meal.default_fulfillment_kinds, offer.fulfillment_kinds)
      from (
        select distinct on (meal_id) meal_id, fulfillment_kinds
        from public.daily_offers
        order by meal_id, (status = 'published') desc, service_date desc, pickup_starts_at desc, id
      ) as offer
      where offer.meal_id = meal.id and offer.fulfillment_kinds is not null
    $sql$;
  end if;
end $$;

update public.meals
set approval_status = 'approved',
  approved_at = coalesce(approved_at, statement_timestamp()),
  approved_identity = coalesce(approved_identity, jsonb_build_object(
    'name', name, 'contents', contents, 'portion', portion,
    'dietary_notes', dietary_notes, 'allergen_notes', allergen_notes,
    'vegetarian', vegetarian, 'course', course
  ))
where approval_status = 'approved' or exists (
  select from public.daily_offers offer where offer.meal_id = meals.id
);

delete from public.daily_offers where id in (
  select extra.id
  from (
    select id, row_number() over (
      partition by meal_id, service_date
      order by (status = 'published') desc, pickup_starts_at desc, id
    ) as row_number
    from public.daily_offers
  ) extra
  where extra.row_number > 1
    and not exists (select from public.bookings booking where booking.offer_id = extra.id)
);

create unique index if not exists daily_offers_meal_service_uidx
  on public.daily_offers (meal_id, service_date);

grant update (
  description, vegetarian, course, photo_url, approval_status, rejection_reason,
  submitted_at, approved_at, default_price_paise, compare_at_paise, default_fee_paise,
  default_capacity, default_pickup_location, default_pickup_start, default_pickup_end,
  default_booking_cutoff, default_booking_opens, default_fulfillment_kinds,
  pending_revision, approved_identity
) on public.meals to authenticated;
grant insert (
  kitchen_id, name, contents, portion, dietary_notes, allergen_notes, description,
  vegetarian, course, photo_url, approval_status, default_price_paise, compare_at_paise,
  default_fee_paise, default_capacity, default_pickup_location, default_pickup_start,
  default_pickup_end, default_booking_cutoff, default_booking_opens, default_fulfillment_kinds
) on public.meals to authenticated;
grant update (booking_opens_at, sales_paused) on public.daily_offers to authenticated;

drop policy if exists meals_staff_insert on public.meals;
create policy meals_staff_insert on public.meals for insert to authenticated
  with check (
    private.is_kitchen_staff(kitchen_id)
    and approval_status in ('draft', 'pending')
  );

create or replace function private.staff_publish_allowed()
returns boolean language sql stable set search_path = '' as $$
  select current_setting('homefin.staff_publish', true) = '1';
$$;
revoke all on function private.staff_publish_allowed() from public, anon, authenticated;

create or replace function private.ist_at(day date, clock time)
returns timestamptz language sql immutable set search_path = '' as $$
  select (day + clock) at time zone 'Asia/Kolkata';
$$;
revoke all on function private.ist_at(date, time) from public, anon, authenticated;

create or replace function private.material_meal_identity(meal public.meals)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'name', meal.name,
    'contents', meal.contents,
    'portion', meal.portion,
    'dietary_notes', meal.dietary_notes,
    'allergen_notes', meal.allergen_notes,
    'vegetarian', meal.vegetarian,
    'course', meal.course
  );
$$;
revoke all on function private.material_meal_identity(public.meals) from public, anon, authenticated;

create or replace function private.daily_order_issue(offer public.daily_offers, checked_at timestamptz)
returns text language plpgsql stable set search_path = '' as $$
declare
  meal_status public.meal_approval_status;
begin
  if offer.status <> 'published' or offer.sales_paused then
    return 'This offer is unavailable.';
  end if;
  if offer.booking_opens_at is not null and offer.booking_opens_at > checked_at then
    return 'Ordering opens later. Come back at the listed start time.';
  end if;
  if offer.booking_cutoff_at <= checked_at then
    return 'Booking has closed.';
  end if;
  select approval_status into meal_status from public.meals where id = offer.meal_id;
  if meal_status is distinct from 'approved' then
    return 'This offer is unavailable.';
  end if;
  return null;
end;
$$;
revoke all on function private.daily_order_issue(public.daily_offers, timestamptz) from public, anon, authenticated;

create or replace function private.publication_issue(offer public.daily_offers, allow_delivery boolean)
returns text language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.kitchens where id = offer.kitchen_id and not suspended) then
    return 'This kitchen is suspended or unavailable.';
  end if;
  if not exists (
    select from public.meals
    where id = offer.meal_id and kitchen_id = offer.kitchen_id
      and approval_status = 'approved'
      and btrim(contents) <> '' and btrim(portion) <> ''
  ) then
    return 'This meal is not approved, or still needs contents and portion details.';
  end if;
  if offer.pickup_ends_at <= statement_timestamp() then
    return 'Choose an upcoming service window.';
  end if;
  if exists (select from public.marketplace_features where singleton and mode = 'preorder') then
    if offer.price_paise is null or btrim(offer.pickup_location) = '' then
      return 'Add a meal price and pickup point before publishing.';
    end if;
    if offer.servings_remaining <= 0 then
      return 'Add at least one available serving before publishing.';
    end if;
    if offer.booking_cutoff_at <= statement_timestamp() then
      return 'The booking cutoff has passed. Update the service date or time.';
    end if;
    if not exists (select from private.offer_fulfillment(offer)
      where kind <> 'delivery' or allow_delivery) then
      return 'Select an enabled service starting at or after the booking cutoff.';
    end if;
  end if;
  return null;
end;
$$;

create or replace function private.validate_offer_publication()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  issue text;
begin
  if tg_op = 'UPDATE' and old.status = 'published' then return new; end if;
  if private.staff_publish_allowed() then
    issue := private.publication_issue(new, true);
    if issue is not null then raise check_violation using message = issue; end if;
    return new;
  end if;
  if not private.is_admin() or tg_op = 'INSERT' or old.status <> 'pending' then
    raise insufficient_privilege using message = 'Only admins can publish pending offers.';
  end if;
  issue := private.publication_issue(new, true);
  if issue is not null then raise check_violation using message = issue; end if;
  return new;
end;
$$;

create or replace function private.prevent_staff_offer_status_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.staff_publish_allowed() then return new; end if;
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

create or replace function private.guard_meal_approval()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_admin() or private.staff_publish_allowed() then return new; end if;
  if tg_op = 'INSERT' then
    if new.approval_status not in ('draft', 'pending') then
      raise insufficient_privilege using message = 'Kitchen staff cannot approve meals.';
    end if;
    return new;
  end if;
  if old.approval_status in ('suspended', 'archived') then
    raise insufficient_privilege using message = 'This meal cannot be edited in its current status.';
  end if;
  if new.approval_status in ('approved', 'suspended')
    or (old.approval_status = 'approved' and new.approval_status not in ('approved', 'pending', 'archived')) then
    raise insufficient_privilege using message = 'Kitchen staff cannot approve meals.';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_meal_approval() from public, anon, authenticated;
drop trigger if exists guard_meal_approval on public.meals;
create trigger guard_meal_approval before insert or update on public.meals
  for each row execute function private.guard_meal_approval();

create or replace function private.meal_has_live_offer(target_meal uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.daily_offers as offer
    join public.kitchens as kitchen on kitchen.id = offer.kitchen_id
    where offer.meal_id = target_meal and offer.status = 'published' and not offer.sales_paused
      and offer.pickup_ends_at > now() and not kitchen.suspended
  );
$$;
revoke all on function private.meal_has_live_offer(uuid) from public, anon, authenticated;
grant execute on function private.meal_has_live_offer(uuid) to anon, authenticated;

create or replace function private.meal_is_approved(target_meal uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meals where id = target_meal and approval_status = 'approved');
$$;
revoke all on function private.meal_is_approved(uuid) from public, anon, authenticated;
grant execute on function private.meal_is_approved(uuid) to anon, authenticated;

drop policy if exists offers_public_read on public.daily_offers;
create policy offers_public_read on public.daily_offers for select to anon, authenticated
  using (
    status = 'published' and not sales_paused and pickup_ends_at > now() and exists (
      select 1 from public.kitchens kitchen
      where kitchen.id = daily_offers.kitchen_id and not kitchen.suspended
    ) and private.meal_is_approved(meal_id)
  );

drop policy if exists meals_public_read on public.meals;
create policy meals_public_read on public.meals for select to anon, authenticated
  using (approval_status = 'approved' and private.meal_has_live_offer(id));

-- Staff/admin can create and update daily availability rows (publish/pause/resume/customize-today).
-- The RPCs and triggers enforce approval/state rules; direct updates are limited to assigned kitchens.
drop policy if exists daily_offers_manage on public.daily_offers;
drop policy if exists daily_offers_write on public.daily_offers;
create policy daily_offers_write on public.daily_offers for update to authenticated
  using (private.is_admin() or private.is_kitchen_staff(kitchen_id))
  with check (private.is_admin() or private.is_kitchen_staff(kitchen_id));
drop policy if exists daily_offers_insert on public.daily_offers;
create policy daily_offers_insert on public.daily_offers for insert to authenticated
  with check (private.is_admin() or private.is_kitchen_staff(kitchen_id));

create or replace function public.save_master_meal(target_kitchen uuid, target_meal uuid, details jsonb, submit boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  meal public.meals%rowtype;
  next_status public.meal_approval_status;
  material jsonb;
  operational boolean;
begin
  if target_kitchen is null or details is null then
    return jsonb_build_object('error', 'Fill in all required fields.');
  end if;
  if not private.is_kitchen_staff(target_kitchen) and not private.is_admin() then
    return jsonb_build_object('error', 'Select an assigned kitchen.');
  end if;
  if exists (select from public.kitchens where id = target_kitchen and suspended) then
    return jsonb_build_object('error', 'This kitchen is suspended.');
  end if;
  if coalesce(btrim(details->>'name'), '') = '' or coalesce(btrim(details->>'contents'), '') = ''
    or coalesce(btrim(details->>'portion'), '') = '' then
    return jsonb_build_object('error', 'Enter the meal name, contents and portion.');
  end if;
  if details ? 'default_pickup_start' and details ? 'default_pickup_end'
    and (details->>'default_pickup_start')::time >= (details->>'default_pickup_end')::time then
    return jsonb_build_object('error', 'Pickup must end after it starts.');
  end if;

  if target_meal is null then
    next_status := case when submit then 'pending'::public.meal_approval_status else 'draft'::public.meal_approval_status end;
    insert into public.meals (
      kitchen_id, name, contents, portion, dietary_notes, allergen_notes, description, vegetarian, course,
      photo_url, approval_status, submitted_at, default_price_paise, compare_at_paise, default_fee_paise,
      default_capacity, default_pickup_location, default_pickup_start, default_pickup_end,
      default_booking_cutoff, default_booking_opens, default_fulfillment_kinds
    ) values (
      target_kitchen,
      btrim(details->>'name'), btrim(details->>'contents'), btrim(details->>'portion'),
      nullif(btrim(details->>'dietary_notes'), ''), nullif(btrim(details->>'allergen_notes'), ''),
      coalesce(btrim(details->>'description'), ''),
      coalesce((details->>'vegetarian')::boolean, false),
      coalesce((details->>'course')::public.meal_course, 'dinner'),
      nullif(details->>'photo_url', ''),
      next_status,
      case when submit then statement_timestamp() end,
      nullif(details->>'default_price_paise', '')::integer,
      nullif(details->>'compare_at_paise', '')::integer,
      coalesce(nullif(details->>'default_fee_paise', '')::integer, 0),
      coalesce(nullif(details->>'default_capacity', '')::integer, 0),
      coalesce(btrim(details->>'default_pickup_location'), ''),
      coalesce(nullif(details->>'default_pickup_start', '')::time, time '19:00'),
      coalesce(nullif(details->>'default_pickup_end', '')::time, time '22:00'),
      coalesce(nullif(details->>'default_booking_cutoff', '')::time, time '18:30'),
      nullif(details->>'default_booking_opens', '')::time,
      case when details ? 'default_fulfillment_kinds' then
        array(select jsonb_array_elements_text(coalesce(details->'default_fulfillment_kinds', '[]'::jsonb)))
      end
    ) returning * into meal;
    return jsonb_build_object('id', meal.id, 'status', meal.approval_status);
  end if;

  select * into meal from public.meals where id = target_meal and kitchen_id = target_kitchen for update;
  if not found then return jsonb_build_object('error', 'This meal is unavailable.'); end if;
  if meal.approval_status in ('suspended', 'archived') then
    return jsonb_build_object('error', 'Archived or suspended meals cannot be edited.');
  end if;

  material := jsonb_build_object(
    'name', btrim(details->>'name'),
    'contents', btrim(details->>'contents'),
    'portion', btrim(details->>'portion'),
    'dietary_notes', nullif(btrim(details->>'dietary_notes'), ''),
    'allergen_notes', nullif(btrim(details->>'allergen_notes'), ''),
    'vegetarian', coalesce((details->>'vegetarian')::boolean, meal.vegetarian),
    'course', coalesce((details->>'course')::public.meal_course, meal.course)
  );
  operational := meal.approval_status = 'approved'
    and material is distinct from private.material_meal_identity(meal)
    and material is distinct from coalesce(meal.approved_identity, private.material_meal_identity(meal));

  update public.meals set
    description = coalesce(btrim(details->>'description'), description),
    photo_url = case when details ? 'photo_url' then nullif(details->>'photo_url', '') else photo_url end,
    default_price_paise = case when details ? 'default_price_paise' then nullif(details->>'default_price_paise', '')::integer else default_price_paise end,
    compare_at_paise = case when details ? 'compare_at_paise' then nullif(details->>'compare_at_paise', '')::integer else compare_at_paise end,
    default_fee_paise = coalesce(nullif(details->>'default_fee_paise', '')::integer, default_fee_paise),
    default_capacity = coalesce(nullif(details->>'default_capacity', '')::integer, default_capacity),
    default_pickup_location = coalesce(btrim(details->>'default_pickup_location'), default_pickup_location),
    default_pickup_start = coalesce(nullif(details->>'default_pickup_start', '')::time, default_pickup_start),
    default_pickup_end = coalesce(nullif(details->>'default_pickup_end', '')::time, default_pickup_end),
    default_booking_cutoff = coalesce(nullif(details->>'default_booking_cutoff', '')::time, default_booking_cutoff),
    default_booking_opens = case when details ? 'default_booking_opens' then nullif(details->>'default_booking_opens', '')::time else default_booking_opens end,
    default_fulfillment_kinds = case when details ? 'default_fulfillment_kinds' then
      array(select jsonb_array_elements_text(coalesce(details->'default_fulfillment_kinds', '[]'::jsonb)))
    else default_fulfillment_kinds end,
    name = case when meal.approval_status = 'approved' then name else (material->>'name') end,
    contents = case when meal.approval_status = 'approved' then contents else (material->>'contents') end,
    portion = case when meal.approval_status = 'approved' then portion else (material->>'portion') end,
    dietary_notes = case when meal.approval_status = 'approved' then dietary_notes else (material->>'dietary_notes') end,
    allergen_notes = case when meal.approval_status = 'approved' then allergen_notes else (material->>'allergen_notes') end,
    vegetarian = case when meal.approval_status = 'approved' then vegetarian else (material->>'vegetarian')::boolean end,
    course = case when meal.approval_status = 'approved' then course else (material->>'course')::public.meal_course end,
    pending_revision = case
      when meal.approval_status = 'approved' and operational then material
      when meal.approval_status <> 'approved' then null
      else pending_revision
    end,
    approval_status = case
      when submit and meal.approval_status in ('draft', 'rejected') then 'pending'::public.meal_approval_status
      else meal.approval_status
    end,
    submitted_at = case
      when submit and meal.approval_status in ('draft', 'rejected') then statement_timestamp()
      else submitted_at
    end,
    rejection_reason = case
      when submit and meal.approval_status in ('draft', 'rejected') then null
      else rejection_reason
    end
  where id = meal.id
  returning * into meal;

  return jsonb_build_object(
    'id', meal.id,
    'status', meal.approval_status,
    'revision_pending', meal.pending_revision is not null
  );
end;
$$;
revoke all on function public.save_master_meal(uuid, uuid, jsonb, boolean) from public, anon;
grant execute on function public.save_master_meal(uuid, uuid, jsonb, boolean) to authenticated;

create or replace function public.review_master_meal(target_meal uuid, decision text, reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  meal public.meals%rowtype;
  revision jsonb;
begin
  if not private.is_admin() then raise insufficient_privilege; end if;
  if decision not in ('approve', 'reject', 'request_changes', 'suspend', 'restore') then
    return jsonb_build_object('error', 'Choose a valid review decision.');
  end if;
  select * into meal from public.meals where id = target_meal for update;
  if not found then return jsonb_build_object('error', 'This meal is no longer available.'); end if;

  if decision = 'approve' then
    revision := coalesce(meal.pending_revision, private.material_meal_identity(meal));
    update public.meals set
      name = revision->>'name',
      contents = revision->>'contents',
      portion = revision->>'portion',
      dietary_notes = nullif(revision->>'dietary_notes', ''),
      allergen_notes = nullif(revision->>'allergen_notes', ''),
      vegetarian = coalesce((revision->>'vegetarian')::boolean, vegetarian),
      course = coalesce((revision->>'course')::public.meal_course, course),
      approval_status = 'approved',
      approved_at = statement_timestamp(),
      rejection_reason = null,
      pending_revision = null,
      approved_identity = revision
    where id = meal.id;
  elsif decision = 'reject' then
    if coalesce(btrim(reason), '') = '' then
      return jsonb_build_object('error', 'Enter a reason for rejection.');
    end if;
    update public.meals set
      approval_status = case when meal.approval_status = 'approved' then 'approved' else 'rejected' end,
      rejection_reason = btrim(reason),
      pending_revision = case when meal.approval_status = 'approved' then null else pending_revision end
    where id = meal.id;
  elsif decision = 'request_changes' then
    if coalesce(btrim(reason), '') = '' then
      return jsonb_build_object('error', 'Explain the corrections needed.');
    end if;
    update public.meals set
      approval_status = case when meal.approval_status = 'approved' then 'approved' else 'pending' end,
      rejection_reason = btrim(reason)
    where id = meal.id;
  elsif decision = 'suspend' then
    update public.meals set approval_status = 'suspended', rejection_reason = nullif(btrim(reason), '')
    where id = meal.id;
    update public.daily_offers set sales_paused = true
    where meal_id = meal.id and status = 'published' and pickup_ends_at > statement_timestamp();
  else
    if meal.approval_status <> 'suspended' then
      return jsonb_build_object('error', 'Only suspended meals can be restored.');
    end if;
    update public.meals set approval_status = 'approved', rejection_reason = null where id = meal.id;
  end if;
  return jsonb_build_object('id', meal.id);
end;
$$;
revoke all on function public.review_master_meal(uuid, text, text) from public, anon;
grant execute on function public.review_master_meal(uuid, text, text) to authenticated;

create or replace function public.archive_master_meal(target_meal uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  meal public.meals%rowtype;
begin
  select * into meal from public.meals where id = target_meal for update;
  if not found then return jsonb_build_object('error', 'This meal is unavailable.'); end if;
  if not private.is_admin() and not private.is_kitchen_staff(meal.kitchen_id) then
    return jsonb_build_object('error', 'You can only archive your own meals.');
  end if;
  update public.meals set approval_status = 'archived' where id = meal.id;
  update public.daily_offers set sales_paused = true
    where meal_id = meal.id and status = 'published' and pickup_ends_at > statement_timestamp();
  return jsonb_build_object('id', meal.id);
end;
$$;
revoke all on function public.archive_master_meal(uuid) from public, anon;
grant execute on function public.archive_master_meal(uuid) to authenticated;

create or replace function public.duplicate_master_meal(target_meal uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  meal public.meals%rowtype;
  copy_id uuid;
begin
  select * into meal from public.meals where id = target_meal;
  if not found then return jsonb_build_object('error', 'This meal is unavailable.'); end if;
  if not private.is_admin() and not private.is_kitchen_staff(meal.kitchen_id) then
    return jsonb_build_object('error', 'You can only duplicate your own meals.');
  end if;
  insert into public.meals (
    kitchen_id, name, contents, portion, dietary_notes, allergen_notes, description, vegetarian, course,
    photo_url, approval_status, default_price_paise, compare_at_paise, default_fee_paise, default_capacity,
    default_pickup_location, default_pickup_start, default_pickup_end, default_booking_cutoff,
    default_booking_opens, default_fulfillment_kinds
  ) values (
    meal.kitchen_id, left(meal.name || ' copy', 200), meal.contents, meal.portion, meal.dietary_notes,
    meal.allergen_notes, meal.description, meal.vegetarian, meal.course, meal.photo_url, 'draft',
    meal.default_price_paise, meal.compare_at_paise, meal.default_fee_paise, meal.default_capacity,
    meal.default_pickup_location, meal.default_pickup_start, meal.default_pickup_end,
    meal.default_booking_cutoff, meal.default_booking_opens, meal.default_fulfillment_kinds
  ) returning id into copy_id;
  return jsonb_build_object('id', copy_id);
end;
$$;
revoke all on function public.duplicate_master_meal(uuid) from public, anon;
grant execute on function public.duplicate_master_meal(uuid) to authenticated;

create or replace function public.publish_approved_meal(
  target_meal uuid, service_day date default null, overrides jsonb default null, save_as_defaults boolean default false
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  meal public.meals%rowtype;
  offer public.daily_offers%rowtype;
  day date;
  opens timestamptz;
  cutoff timestamptz;
  pickup_start timestamptz;
  pickup_end timestamptz;
  price integer;
  fee integer;
  portions integer;
  location text;
  kinds text[];
  issue text;
  checked_at timestamptz := clock_timestamp();
  committed integer;
  next_capacity integer;
begin
  select * into meal from public.meals where id = target_meal for update;
  if not found then return jsonb_build_object('error', 'This meal is unavailable.'); end if;
  if not private.is_admin() and not private.is_kitchen_staff(meal.kitchen_id) then
    return jsonb_build_object('error', 'You can only publish your own meals.');
  end if;
  if meal.approval_status is distinct from 'approved' then
    return jsonb_build_object('error', 'Only approved meals can be published.');
  end if;
  if exists (select from public.kitchens where id = meal.kitchen_id and suspended) then
    return jsonb_build_object('error', 'This kitchen is suspended or unavailable.');
  end if;

  day := coalesce(service_day, (checked_at at time zone 'Asia/Kolkata')::date);
  perform pg_advisory_xact_lock(hashtextextended(meal.id::text || day::text, 0));

  pickup_start := private.ist_at(day, coalesce(nullif(overrides->>'pickup_start', '')::time, meal.default_pickup_start));
  pickup_end := private.ist_at(day, coalesce(nullif(overrides->>'pickup_end', '')::time, meal.default_pickup_end));
  cutoff := private.ist_at(day, coalesce(nullif(overrides->>'booking_cutoff', '')::time, meal.default_booking_cutoff));
  opens := case
    when coalesce(nullif(overrides->>'booking_opens', ''), meal.default_booking_opens::text) is null then null
    else private.ist_at(day, coalesce(nullif(overrides->>'booking_opens', '')::time, meal.default_booking_opens))
  end;
  price := coalesce(nullif(overrides->>'price_paise', '')::integer, meal.default_price_paise);
  fee := coalesce(nullif(overrides->>'fee_paise', '')::integer, meal.default_fee_paise, 0);
  portions := coalesce(nullif(overrides->>'capacity', '')::integer, meal.default_capacity);
  location := coalesce(nullif(btrim(overrides->>'pickup_location'), ''), meal.default_pickup_location);
  kinds := case when overrides ? 'fulfillment_kinds' then
    array(select jsonb_array_elements_text(coalesce(overrides->'fulfillment_kinds', '[]'::jsonb)))
  else meal.default_fulfillment_kinds end;

  if pickup_start >= pickup_end then
    return jsonb_build_object('error', 'Pickup must end after it starts.');
  end if;
  if cutoff > pickup_start then
    return jsonb_build_object('error', 'The booking cutoff must be at or before pickup starts.');
  end if;
  if cutoff <= checked_at then
    return jsonb_build_object(
      'error', 'The saved order cutoff has already passed for this date. Edit the timings or schedule this meal for tomorrow.',
      'code', 'cutoff_passed'
    );
  end if;
  if portions is null or portions <= 0 then
    return jsonb_build_object('error', 'Add at least one available serving before publishing.');
  end if;
  if price is null then
    return jsonb_build_object('error', 'Add a meal price before publishing.');
  end if;
  if btrim(location) = '' then
    return jsonb_build_object('error', 'Add a pickup point before publishing.');
  end if;

  if save_as_defaults then
    update public.meals set
      default_price_paise = price,
      default_fee_paise = fee,
      default_capacity = portions,
      default_pickup_location = location,
      default_pickup_start = (pickup_start at time zone 'Asia/Kolkata')::time,
      default_pickup_end = (pickup_end at time zone 'Asia/Kolkata')::time,
      default_booking_cutoff = (cutoff at time zone 'Asia/Kolkata')::time,
      default_booking_opens = case when opens is null then null else (opens at time zone 'Asia/Kolkata')::time end,
      default_fulfillment_kinds = kinds
    where id = meal.id;
  end if;

  perform set_config('homefin.staff_publish', '1', true);
  select * into offer from public.daily_offers
    where meal_id = meal.id and service_date = day for update;
  if found then
    committed := offer.capacity - offer.servings_remaining;
    next_capacity := case when overrides is null then offer.capacity else portions end;
    if next_capacity < committed then
      return jsonb_build_object('error', 'Today’s quantity cannot drop below portions already ordered.');
    end if;
    if offer.status = 'published' then
      update public.daily_offers set
        sales_paused = false,
        photo_url = coalesce(offer.photo_url, meal.photo_url),
        pickup_location = case when overrides is null then offer.pickup_location else location end,
        price_paise = case when overrides is null then offer.price_paise else price end,
        fee_paise = case when overrides is null then offer.fee_paise else fee end,
        booking_opens_at = case when overrides is null then offer.booking_opens_at else opens end,
        booking_cutoff_at = case when overrides is null then offer.booking_cutoff_at else cutoff end,
        pickup_starts_at = case when overrides is null then offer.pickup_starts_at else pickup_start end,
        pickup_ends_at = case when overrides is null then offer.pickup_ends_at else pickup_end end,
        fulfillment_kinds = case when overrides is null then offer.fulfillment_kinds else kinds end,
        capacity = next_capacity,
        servings_remaining = next_capacity - committed
      where id = offer.id
      returning * into offer;
      return jsonb_build_object(
        'id', offer.id,
        'state', case
          when offer.booking_opens_at is not null and offer.booking_opens_at > checked_at then 'scheduled'
          else 'live'
        end,
        'existing', true
      );
    end if;
    next_capacity := greatest(portions, committed);
    update public.daily_offers set
      pickup_starts_at = pickup_start,
      pickup_ends_at = pickup_end,
      booking_cutoff_at = cutoff,
      booking_opens_at = opens,
      pickup_location = location,
      price_paise = price,
      fee_paise = fee,
      capacity = next_capacity,
      servings_remaining = next_capacity - committed,
      photo_url = coalesce(photo_url, meal.photo_url),
      fulfillment_kinds = kinds,
      sales_paused = false,
      status = 'published'
    where id = offer.id
    returning * into offer;
  else
    insert into public.daily_offers (
      kitchen_id, meal_id, service_date, pickup_starts_at, pickup_ends_at, booking_cutoff_at,
      booking_opens_at, pickup_location, price_paise, fee_paise, capacity, servings_remaining,
      photo_url, fulfillment_kinds, status, sales_paused
    ) values (
      meal.kitchen_id, meal.id, day, pickup_start, pickup_end, cutoff, opens, location, price, fee,
      portions, portions, meal.photo_url, kinds, 'published', false
    ) returning * into offer;
  end if;

  issue := private.publication_issue(offer, true);
  if issue is not null then
    return jsonb_build_object('error', issue);
  end if;
  return jsonb_build_object(
    'id', offer.id,
    'state', case
      when offer.booking_opens_at is not null and offer.booking_opens_at > checked_at then 'scheduled'
      else 'live'
    end,
    'existing', false
  );
end;
$$;
revoke all on function public.publish_approved_meal(uuid, date, jsonb, boolean) from public, anon;
grant execute on function public.publish_approved_meal(uuid, date, jsonb, boolean) to authenticated;

create or replace function public.publish_approved_meals(target_meals uuid[], service_day date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  meal_id uuid;
  result jsonb;
  published jsonb := '[]'::jsonb;
  failed jsonb := '[]'::jsonb;
begin
  if target_meals is null or cardinality(target_meals) = 0 then
    return jsonb_build_object('error', 'Select at least one approved meal.');
  end if;
  foreach meal_id in array target_meals loop
    result := public.publish_approved_meal(meal_id, service_day, null, false);
    if result ? 'error' then
      failed := failed || jsonb_build_object('id', meal_id, 'error', result->>'error');
    else
      published := published || result;
    end if;
  end loop;
  return jsonb_build_object('published', published, 'failed', failed);
end;
$$;
revoke all on function public.publish_approved_meals(uuid[], date) from public, anon;
grant execute on function public.publish_approved_meals(uuid[], date) to authenticated;

create or replace function public.set_daily_sales(target_offer uuid, paused boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  offer public.daily_offers%rowtype;
begin
  select * into offer from public.daily_offers where id = target_offer for update;
  if not found then return jsonb_build_object('error', 'This meal is not published for the selected date.'); end if;
  if not private.is_admin() and not private.is_kitchen_staff(offer.kitchen_id) then
    return jsonb_build_object('error', 'You can only manage your own meals.');
  end if;
  if offer.status <> 'published' then
    return jsonb_build_object('error', 'Publish the meal before pausing or resuming sales.');
  end if;
  if not paused and offer.booking_cutoff_at <= clock_timestamp() then
    return jsonb_build_object('error', 'The booking cutoff has passed, so sales cannot resume for this date.');
  end if;
  update public.daily_offers set sales_paused = paused where id = offer.id;
  return jsonb_build_object('id', offer.id, 'paused', paused);
end;
$$;
revoke all on function public.set_daily_sales(uuid, boolean) from public, anon;
grant execute on function public.set_daily_sales(uuid, boolean) to authenticated;

create or replace function public.request_fulfilled_booking(
  target_offer uuid, retry_key uuid, pickup_name text, expected_price integer,
  expected_fee integer, expected_location text, expected_start timestamptz,
  expected_end timestamptz, expected_cutoff timestamptz, requested_quantity integer,
  selected_kind text, selected_version uuid, selected_fee integer,
  saved_address uuid, new_address text, postal_code text, selected_payment text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  student uuid := auth.uid();
  fingerprint bytea;
  offer public.daily_offers%rowtype;
  existing public.bookings%rowtype;
  settings public.marketplace_settings%rowtype;
  booking_id uuid;
  checked_at timestamptz;
  kitchen_suspended boolean;
  option record;
  address_text text;
  address_postal text;
  handoff_instructions text;
  order_issue text;
begin
  if student is null or (auth.jwt()->>'is_anonymous')::boolean is true
    or exists (select from public.marketplace_admins where user_id = student) or exists (
      select from public.kitchen_staff where user_id = student
    ) then
    return jsonb_build_object('error', 'Sign in with a student account.');
  end if;
  if retry_key is null or pickup_name is null or length(btrim(pickup_name)) not between 1 and 100 then
    return jsonb_build_object('error', 'Enter a pickup name of up to 100 characters.');
  end if;

  if requested_quantity is null or requested_quantity not between 1 and 20 then
    return jsonb_build_object('error', 'Choose between 1 and 20 servings.');
  end if;

  fingerprint := sha256(convert_to(jsonb_build_array(
    student, retry_key, target_offer, requested_quantity, btrim(pickup_name),
    expected_price, expected_fee, expected_location, extract(epoch from expected_start),
    extract(epoch from expected_end), extract(epoch from expected_cutoff),
    selected_kind, selected_version, selected_fee, selected_payment,
    case when selected_kind = 'delivery' then saved_address end,
    case when selected_kind = 'delivery' and saved_address is null then btrim(new_address) end,
    case when selected_kind = 'delivery' and saved_address is null then btrim(postal_code) end
  )::text, 'UTF8'));

  perform pg_advisory_xact_lock(hashtextextended(student::text || retry_key::text, 0));
  select * into existing from public.bookings
    where student_id = student and request_key = retry_key;
  if found then
    if existing.offer_id is distinct from target_offer or existing.quantity <> requested_quantity then
      return jsonb_build_object('error', 'Open the offer again to start a new request.');
    end if;
    if exists (select from private.booking_request_digests d
      where d.booking_id = existing.id and d.digest <> fingerprint) then
      return jsonb_build_object('error', 'This request already has a booking with different details. Check My bookings.');
    end if;
    return jsonb_build_object('id', existing.id);
  end if;

  select * into offer from public.daily_offers where id = target_offer for update;
  if not found then
    return jsonb_build_object('error', 'This offer is unavailable.');
  end if;
  select * into settings from public.marketplace_settings where singleton for share;
  select suspended into kitchen_suspended from public.kitchens where id = offer.kitchen_id for share;
  checked_at := clock_timestamp();
  perform private.expire_offer_requests(offer.id, checked_at);
  select servings_remaining into offer.servings_remaining from public.daily_offers where id = target_offer;

  order_issue := private.daily_order_issue(offer, checked_at);
  if settings.live_booking_enabled is not true then
    return jsonb_build_object('error', 'Booking is paused.');
  elsif kitchen_suspended then
    return jsonb_build_object('error', 'This offer is unavailable.');
  elsif order_issue is not null then
    return jsonb_build_object('error', order_issue);
  elsif offer.price_paise is null then
    return jsonb_build_object('error', 'The meal price is unavailable.');
  elsif row(offer.price_paise, offer.fee_paise, offer.pickup_location,
      offer.pickup_starts_at, offer.pickup_ends_at, offer.booking_cutoff_at) is distinct from
      row(expected_price, expected_fee, expected_location, expected_start, expected_end, expected_cutoff) then
    return jsonb_build_object('error', 'The price or pickup details changed. Review the current terms and confirm again.');
  elsif offer.servings_remaining < requested_quantity then
    return jsonb_build_object('error', case when offer.servings_remaining = 0 then 'Sold out.' else 'There are fewer servings available than requested.' end);
  end if;

  perform 1 from public.kitchen_fulfillment where kitchen_id = offer.kitchen_id for share;
  select * into option from private.offer_fulfillment(offer) where kind = selected_kind;
  if not found or option.version is distinct from selected_version or option.fee is distinct from selected_fee
    or option.starts_at <= checked_at then
    return jsonb_build_object('error', 'Fulfillment details changed or are unavailable. Review the current options.');
  end if;
  if selected_payment is null or selected_payment not in ('handoff','online_now','online_later','upi','cash') then
    return jsonb_build_object('error', 'Select a payment method.');
  end if;
  if option.kind = 'delivery' then
    if saved_address is not null then
      select a.details, a.postal_code into address_text, address_postal
        from public.customer_addresses a where a.id = saved_address and a.user_id = student;
    else
      address_text := btrim(new_address);
      address_postal := btrim(postal_code);
    end if;
    if not coalesce(length(address_text) between 1 and 300 and
      address_postal = any(string_to_array(option.areas, ', ')), false) then
      return jsonb_build_object('error', 'Enter a complete address in a supported delivery PIN code.');
    end if;
    address_text := address_text || ', ' || address_postal;
  elsif option.kind = 'residential' then
    select item->>'address', item->>'instructions' into address_text, handoff_instructions
      from public.kitchen_fulfillment config cross join lateral jsonb_array_elements(config.options) item
      where config.kitchen_id = offer.kitchen_id and item->>'kind' = 'residential';
  end if;

  perform pg_advisory_xact_lock(192814, offer.service_date - date '2000-01-01');
  checked_at := clock_timestamp();
  order_issue := private.daily_order_issue(offer, checked_at);
  if order_issue is not null or option.starts_at <= checked_at then
    return jsonb_build_object('error', coalesce(order_issue, 'Booking has closed.'));
  end if;
  update public.daily_offers set servings_remaining = servings_remaining - requested_quantity
    where id = target_offer and servings_remaining >= requested_quantity;
  if not found then return jsonb_build_object('error', 'Insufficient servings.'); end if;
  insert into public.bookings (
    offer_id, kitchen_id, student_id, request_key, requested_at, response_deadline_at,
    cancellation_cutoff_at, handoff_name, pickup_location, pickup_starts_at,
    pickup_ends_at, price_paise, fee_paise, quantity, fulfillment_kind, payment_choice
  ) values (
    offer.id, offer.kitchen_id, student, retry_key, checked_at,
    least(option.starts_at, checked_at + make_interval(mins => settings.response_minutes)),
    offer.booking_cutoff_at, btrim(pickup_name), option.label, option.starts_at,
    option.ends_at, offer.price_paise, option.fee, requested_quantity, option.kind, selected_payment
  ) returning id into booking_id;
  insert into private.booking_request_digests(booking_id, digest) values (booking_id, fingerprint);
  if address_text is not null or coalesce(handoff_instructions, option.instructions) is not null then
    insert into public.booking_handoff_details(booking_id,address,instructions)
      values (booking_id,address_text,coalesce(handoff_instructions, option.instructions));
  end if;
  insert into public.booking_history (booking_id, status, actor_id, happened_at)
    values (booking_id, 'requested', student, checked_at);
  return jsonb_build_object('id', booking_id);
end;
$$;

notify pgrst, 'reload schema';
