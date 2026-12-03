-- PostgREST needs a direct relationship to embed a kitchen in offer responses.
alter table public.daily_offers add constraint daily_offers_kitchen_fkey
  foreign key (kitchen_id) references public.kitchens (id);

notify pgrst, 'reload schema';
