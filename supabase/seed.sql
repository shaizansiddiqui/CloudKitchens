-- Synthetic fixtures for local development and staging only.
-- The access checks use these Auth UUIDs as JWT subjects.
insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-000000000101', 'authenticated', 'authenticated', 'student-a@example.invalid', '{}', '{}'),
  ('00000000-0000-4000-8000-000000000102', 'authenticated', 'authenticated', 'student-b@example.invalid', '{}', '{}'),
  ('00000000-0000-4000-8000-000000000103', 'authenticated', 'authenticated', 'staff-dodhpur@example.invalid', '{}', '{}'),
  ('00000000-0000-4000-8000-000000000104', 'authenticated', 'authenticated', 'staff-sir-syed@example.invalid', '{}', '{}'),
  ('00000000-0000-4000-8000-000000000105', 'authenticated', 'authenticated', 'admin@example.invalid', '{}', '{}');

-- Precomputed bcrypt hash for the shared demo password documented in README.md.
update auth.users
set encrypted_password = '$2y$10$E.RYaKNCVbZbAB1miFkT.OcxsowyO4VaO0p9eAaVcgBBeCZ5Le3Q6',
  instance_id = '00000000-0000-0000-0000-000000000000',
  created_at = now(), updated_at = now(), email_confirmed_at = now(),
  confirmation_token = '', recovery_token = '',
  email_change = '', email_change_token_new = '',
  raw_app_meta_data = '{"provider":"email","providers":["email"]}'
where id in (
  '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000102',
  '00000000-0000-4000-8000-000000000103',
  '00000000-0000-4000-8000-000000000104',
  '00000000-0000-4000-8000-000000000105'
);

insert into public.kitchens (id, name, locality) values
  ('00000000-0000-4000-8000-000000000201', 'Sample Dodhpur Kitchen', 'Dodhpur'),
  ('00000000-0000-4000-8000-000000000202', 'Sample Sir Syed Kitchen', 'Sir Syed Nagar');

insert into public.kitchen_staff (kitchen_id, user_id) values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000103'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000104');

insert into public.marketplace_admins values ('00000000-0000-4000-8000-000000000105');

insert into public.meals (id, kitchen_id, name, contents, portion, dietary_notes, allergen_notes) values
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000201',
    'Sample dal and rice', 'Dal, rice and cucumber', 'One dinner box', 'Vegetarian', null),
  ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000202',
    'Sample chicken curry', 'Chicken curry, two rotis and salad', 'One dinner box', null, 'Wheat'),
  ('00000000-0000-4000-8000-000000000303', '00000000-0000-4000-8000-000000000201',
    'Sample rajma draft', 'Rajma and rice', 'One dinner box', 'Vegetarian', null),
  ('00000000-0000-4000-8000-000000000304', '00000000-0000-4000-8000-000000000202',
    'Sample khichdi draft', 'Rice and lentils', 'One dinner box', 'Vegetarian', null);

-- Approve the four synthetic master meals. Their dated offers still have independent statuses.
do $$
declare
  previous_subject text := current_setting('request.jwt.claim.sub', true);
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000105', true);
  update public.meals as meal set
    approval_status = 'approved', approved_at = now(),
    approved_identity = private.material_meal_identity(meal),
    default_price_paise = fixture.price, default_fee_paise = fixture.fee,
    default_capacity = fixture.capacity, default_pickup_location = fixture.location
  from (values
    ('00000000-0000-4000-8000-000000000301'::uuid, 7500, 500, 12, 'Sample Dodhpur pickup counter'),
    ('00000000-0000-4000-8000-000000000302'::uuid, 9500, 0, 10, 'Sample Sir Syed pickup counter'),
    ('00000000-0000-4000-8000-000000000303'::uuid, 8000, 0, 6, 'Sample Dodhpur pickup counter'),
    ('00000000-0000-4000-8000-000000000304'::uuid, 6500, 0, 6, 'Sample Sir Syed pickup counter')
  ) as fixture(id, price, fee, capacity, location)
  where meal.id = fixture.id;
  perform set_config('request.jwt.claim.sub', coalesce(previous_subject, ''), true);
end;
$$;

with fixture (offer_suffix, meal_suffix, day_offset, pickup_location, price_paise, fee_paise,
              capacity, servings_remaining, status) as (
  values
    (401, 301, 1, 'Sample Dodhpur pickup counter', 7500, 500, 12, 12, 'published'),
    (402, 302, 1, 'Sample Sir Syed pickup counter', 9500, 0, 10, 9, 'published'),
    (403, 303, 1, 'Sample Dodhpur pickup counter', null, 0, 6, 6, 'draft'),
    (404, 304, 1, 'Sample Sir Syed pickup counter', 6500, 0, 6, 6, 'draft'),
    (405, 301, -2, 'Sample Dodhpur pickup counter', 7000, 500, 12, 10, 'published')
)
insert into public.daily_offers (
  id, kitchen_id, meal_id, service_date, pickup_starts_at, pickup_ends_at,
  booking_cutoff_at, pickup_location, price_paise, fee_paise, capacity, servings_remaining, status
)
select ('00000000-0000-4000-8000-000000000' || fixture.offer_suffix)::uuid,
  meal.kitchen_id, meal.id, service.day,
  (service.day + time '19:00') at time zone 'Asia/Kolkata',
  (service.day + time '20:00') at time zone 'Asia/Kolkata',
  (service.day + time '17:30') at time zone 'Asia/Kolkata',
  fixture.pickup_location, fixture.price_paise, fixture.fee_paise,
  fixture.capacity, fixture.servings_remaining, fixture.status::public.offer_status
from fixture
join public.meals as meal on meal.id = ('00000000-0000-4000-8000-000000000' || fixture.meal_suffix)::uuid
cross join lateral (select (now() at time zone 'Asia/Kolkata')::date + fixture.day_offset as day) as service;

with fixture (booking_suffix, offer_suffix, student_suffix, status, handoff_name) as (
  values (501, 405, 101, 'collected', 'Sample Student A'),
         (502, 402, 102, 'requested', 'Sample Student B'),
         (503, 405, 101, 'collected', 'Sample Student A'),
         (504, 405, 102, 'rejected', 'Sample Student B'),
         (505, 405, 102, 'cancelled', 'Sample Student B')
)
insert into public.bookings (
  id, offer_id, kitchen_id, student_id, status, requested_at, response_deadline_at,
  cancellation_cutoff_at, handoff_name, pickup_location, pickup_starts_at, pickup_ends_at,
  price_paise, fee_paise
)
select ('00000000-0000-4000-8000-000000000' || fixture.booking_suffix)::uuid,
  offer.id, offer.kitchen_id,
  ('00000000-0000-4000-8000-000000000' || fixture.student_suffix)::uuid,
  fixture.status::public.booking_status, least(now(), offer.booking_cutoff_at - interval '30 minutes'),
  offer.booking_cutoff_at + interval '30 minutes', offer.booking_cutoff_at,
  fixture.handoff_name, offer.pickup_location, offer.pickup_starts_at, offer.pickup_ends_at,
  offer.price_paise, offer.fee_paise
from fixture
join public.daily_offers as offer
  on offer.id = ('00000000-0000-4000-8000-000000000' || fixture.offer_suffix)::uuid;

insert into public.booking_history (booking_id, status, actor_id, happened_at, reason)
select id, 'requested', student_id, requested_at, null from public.bookings
union all
select booking.id, event.status::public.booking_status, staff.user_id,
  booking.pickup_starts_at + event.offset_from_pickup, null
from public.bookings as booking
join public.kitchen_staff as staff on staff.kitchen_id = booking.kitchen_id
cross join (values ('confirmed', interval '-90 minutes'), ('ready', interval '-5 minutes'),
  ('collected', interval '5 minutes')) as event(status, offset_from_pickup)
where booking.status = 'collected'
union all
select booking.id, booking.status, staff.user_id, booking.requested_at + interval '10 minutes',
  'Sample kitchen rejected the request'
from public.bookings as booking
join public.kitchen_staff as staff on staff.kitchen_id = booking.kitchen_id
where booking.status = 'rejected'
union all
select id, status, student_id, requested_at + interval '10 minutes', 'Sample student cancellation'
from public.bookings where status = 'cancelled';

insert into public.reviews (booking_id, taste, portion, value, comment)
values ('00000000-0000-4000-8000-000000000501', 5, 4, 5, 'Synthetic review for the sample dal and rice.');

insert into public.support_cases (booking_id, category, details) values
  ('00000000-0000-4000-8000-000000000501', 'complaint', 'Synthetic case for a missing side.'),
  ('00000000-0000-4000-8000-000000000502', 'delay', 'Synthetic case for a pickup delay.');

-- Fictional plan for exercising public browsing without activating subscriptions.
insert into public.meal_plans (
  kitchen_id, name, cadence, meals, price_paise, window_description, sample_menu,
  fulfillment, policy, published
) values (
  '00000000-0000-4000-8000-000000000201', 'Sample weekday tiffin', 'weekly', 5, 45000,
  'Weekday evenings', 'Dal, seasonal sabzi and chapati', 'Sample pickup at the designated point',
  'Fictional demo listing. Online subscriptions are unavailable.', true
);
update public.marketplace_features set list_meal_plans = true;
