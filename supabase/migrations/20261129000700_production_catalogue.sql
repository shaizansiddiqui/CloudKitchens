alter table public.daily_offers add column photo_url text
  check (photo_url is null or (length(photo_url) <= 2048 and photo_url ~ '^https://[^[:space:]]+$'));
grant update (photo_url) on public.daily_offers to authenticated;

alter table public.marketplace_settings
  add column require_publishable_offer_details boolean not null default false;

create function private.check_published_offer_details()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'published'
    and exists (select from public.marketplace_settings where singleton and require_publishable_offer_details)
    and (new.photo_url is null or new.price_paise is null or btrim(new.pickup_location) = '') then
    raise check_violation using message = 'Published offers require an approved photo, a meal price, and pickup details';
  end if;
  return new;
end;
$$;

create trigger check_published_offer_details
before insert or update of status, photo_url, price_paise, pickup_location on public.daily_offers
for each row execute function private.check_published_offer_details();

revoke all on function private.check_published_offer_details() from public, anon, authenticated;
notify pgrst, 'reload schema';
