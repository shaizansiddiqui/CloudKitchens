create type public.offer_status as enum ('draft', 'pending', 'published', 'hidden');
create type public.booking_status as enum (
  'requested', 'confirmed', 'ready', 'collected', 'rejected', 'expired', 'cancelled'
);

create table public.kitchens (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  locality text not null check (locality in ('Dodhpur', 'Sir Syed Nagar')),
  suspended boolean not null default false
);

create table public.kitchen_staff (
  kitchen_id uuid not null references public.kitchens,
  user_id uuid not null references auth.users on delete cascade,
  primary key (kitchen_id, user_id)
);

create index kitchen_staff_user_idx on public.kitchen_staff (user_id);

create table public.marketplace_admins (
  user_id uuid primary key references auth.users on delete cascade
);

create table public.marketplace_settings (
  singleton boolean primary key default true check (singleton),
  live_booking_enabled boolean not null default false
);

insert into public.marketplace_settings default values;

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  kitchen_id uuid not null references public.kitchens,
  name text not null check (btrim(name) <> ''),
  contents text not null,
  portion text not null,
  dietary_notes text,
  allergen_notes text,
  unique (id, kitchen_id)
);

create index meals_kitchen_idx on public.meals (kitchen_id);

create table public.daily_offers (
  id uuid primary key default gen_random_uuid(),
  kitchen_id uuid not null,
  meal_id uuid not null,
  service_date date not null,
  pickup_starts_at timestamptz not null,
  pickup_ends_at timestamptz not null,
  booking_cutoff_at timestamptz not null,
  pickup_location text not null,
  price_paise integer check (price_paise >= 0),
  fee_paise integer not null default 0 check (fee_paise >= 0),
  total_paise bigint generated always as (price_paise::bigint + fee_paise) stored,
  capacity integer not null check (capacity >= 0),
  servings_remaining integer not null check (servings_remaining between 0 and capacity),
  status public.offer_status not null default 'draft',
  foreign key (meal_id, kitchen_id) references public.meals (id, kitchen_id),
  unique (id, kitchen_id),
  check (booking_cutoff_at <= pickup_starts_at and pickup_starts_at < pickup_ends_at),
  check ((pickup_starts_at at time zone 'Asia/Kolkata')::date = service_date),
  check ((pickup_ends_at at time zone 'Asia/Kolkata')::date = service_date)
);

create index daily_offers_meal_idx on public.daily_offers (meal_id, kitchen_id);
create index daily_offers_kitchen_idx on public.daily_offers (kitchen_id);
create index daily_offers_public_idx on public.daily_offers (pickup_ends_at) where status = 'published';

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null,
  kitchen_id uuid not null,
  student_id uuid not null references auth.users,
  status public.booking_status not null default 'requested',
  requested_at timestamptz not null default now(),
  response_deadline_at timestamptz not null,
  cancellation_cutoff_at timestamptz not null,
  handoff_name text not null,
  pickup_location text not null,
  pickup_starts_at timestamptz not null,
  pickup_ends_at timestamptz not null,
  price_paise integer not null check (price_paise >= 0),
  fee_paise integer not null check (fee_paise >= 0),
  total_paise bigint generated always as (price_paise::bigint + fee_paise) stored,
  foreign key (offer_id, kitchen_id) references public.daily_offers (id, kitchen_id),
  check (requested_at < response_deadline_at and response_deadline_at <= pickup_starts_at),
  check (cancellation_cutoff_at <= pickup_starts_at and pickup_starts_at < pickup_ends_at)
);

create index bookings_student_idx on public.bookings (student_id);
create index bookings_kitchen_idx on public.bookings (kitchen_id);
create index bookings_offer_idx on public.bookings (offer_id);

create table public.booking_history (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings,
  status public.booking_status not null,
  actor_id uuid references auth.users on delete set null,
  happened_at timestamptz not null default now(),
  reason text
);

create index booking_history_booking_idx on public.booking_history (booking_id, happened_at);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings,
  taste smallint not null check (taste between 1 and 5),
  portion smallint not null check (portion between 1 and 5),
  value smallint not null check (value between 1 and 5),
  comment text,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.support_cases (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings,
  category text not null check (category in ('delay', 'cancellation', 'complaint', 'refund_due')),
  details text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (resolved_at >= created_at)
);

create index support_cases_booking_idx on public.support_cases (booking_id);
