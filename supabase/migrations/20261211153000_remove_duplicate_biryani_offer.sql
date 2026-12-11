delete from public.daily_offers
where id = 'd1d91c1a-e15e-4b6c-8af1-888b0a9f004b'
  and kitchen_id = '916728c5-51d3-40e4-9a9f-593ab288d8e9'
  and meal_id = '93dbe989-9c63-4b2a-be3a-a2aa5a30796d'
  and not exists (
    select 1 from public.bookings where offer_id = 'd1d91c1a-e15e-4b6c-8af1-888b0a9f004b'
  );
