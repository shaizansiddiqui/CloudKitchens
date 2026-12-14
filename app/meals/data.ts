import { type Offer, offerSelect, supabase } from "../catalogue/data";

export const isOfferId = (value: string) =>
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

const publicOffers = `/rest/v1/daily_offers?select=${offerSelect}&status=eq.published&pickup_ends_at=gt.now&sales_paused=eq.false&kitchen.suspended=eq.false`;

export async function liveBookingEnabled() {
  const [[settings], [features]] = await Promise.all([
    supabase<{ live_booking_enabled: boolean }[]>("/rest/v1/marketplace_settings?select=live_booking_enabled"),
    supabase<{ mode: string }[]>("/rest/v1/marketplace_features?select=mode"),
  ]);
  return settings?.live_booking_enabled === true && features?.mode === "preorder";
}

export async function loadPublicOffers() {
  const offers: Offer[] = [];
  const pageSize = 100;
  while (true) {
    const page = await supabase<Offer[]>(
      `${publicOffers}&order=pickup_starts_at,id&limit=${pageSize}&offset=${offers.length}`,
    );
    offers.push(...page);
    if (page.length < pageSize) {
      const now = Date.now();
      return { now, offers: offers.filter(offer => Date.parse(offer.pickup_ends_at) > now) };
    }
  }
}

export async function loadPublicOffer(id: string) {
  if (!isOfferId(id)) return { offer: undefined, now: Date.now() };
  const [offer] = await supabase<Offer[]>(`${publicOffers}&id=eq.${id}`);
  const now = Date.now();
  return { offer: offer && Date.parse(offer.pickup_ends_at) > now ? offer : undefined, now };
}

export async function loadReviewCounts(offers: Offer[]) {
  const ids = [...new Set(offers.map(offer => offer.meal.id))];
  const counts = new Map<string, number>();
  try {
    for (let start = 0; start < ids.length; start += 100) {
      const batch = ids.slice(start, start + 100);
      const rows = await supabase<{ meal_id: string; review_count: number }[]>(
        `/rest/v1/visible_meal_review_counts?select=meal_id,review_count&meal_id=in.(${batch.join(",")})`,
      );
      for (const row of rows) counts.set(row.meal_id, row.review_count);
    }
    return (offer: Offer) => counts.get(offer.meal.id) ?? 0;
  } catch {
    return (offer: Offer) => counts.get(offer.meal.id) ?? null;
  }
}
