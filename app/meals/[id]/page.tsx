import { BookingFields } from "../../checkout/options-form";
import { cashCollectionEnabled } from "../../payments/data";
import { paymentFlags } from "../../payments/flags";
import { cache } from "react";
import { Breadcrumbs } from "../../breadcrumbs";
import { publicMetadata } from "../../seo";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { selectMeal } from "../../cart/actions";
import { toggleFavourite } from "../../market-actions";
import { notFound, redirect } from "next/navigation";
import { mealFulfillment } from "../../fulfillment/options";
import { fulfillmentLabels } from "../../fulfillment/data";
import { requestBooking } from "../../bookings/actions";
import { BookingSignIn } from "../../bookings/views";
import { catalogueAccess, configured, money, pickupDate, pickupTime, supabase } from "../../catalogue/data";
import { approvedPhotoUrl } from "../../catalogue/photo-url";
import { OfferPhoto, totalPrice } from "../../catalogue/offer-details";
import { reviewSelect, type Review } from "../../reviews/data";
import { SubmitButton } from "../../submit-button";
import { ReviewFeedback } from "../../reviews/views";
import { isOfferId, liveBookingEnabled, loadPublicOffer, loadReviewCounts } from "../data";

import { InterfaceIcon } from "../../interface-icon";
import "./meal-detail.css";

export const dynamic = "force-dynamic";

const loadMeal = cache(async (id: string) => configured() ? loadPublicOffer(id).catch(() => null) : null);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = isOfferId(id) ? await loadMeal(id) : null;
  const offer = result?.offer;
  if (!offer) return { title: "Meal unavailable", robots: { index: false } };
  return publicMetadata(`/meals/${offer.id}`, offer.meal.name,
    `See the price, ingredients and pickup window for ${offer.meal.name} from ${offer.kitchen.name} in ${offer.kitchen.locality}.`);
}

export default async function MealPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!isOfferId(id)) notFound();
  const search = await searchParams;
  const { key } = search;
  const error = typeof search.error === "string" ? search.error : null;
  const filters = new URLSearchParams();
  for (const name of ["q", "locality", "date", "diet", "budget", "min", "available", "sort", "compare"]) {
    if (typeof search[name] === "string") filters.set(name, search[name]);
  }
  const browse = "/explore" + (filters.size ? "?" + filters : "") + "#current-offers";
  const compared = [...new Set((filters.get("compare") ?? "").split(",").filter(isOfferId))].slice(0, 3);
  const alreadySelected = compared.includes(id);
  const comparisonFull = compared.length >= 3;
  if (!alreadySelected && !comparisonFull) filters.set("compare", [...compared, id].join(","));
  const compareUrl = "/explore?" + filters + (alreadySelected || comparisonFull ? "#compare" : "#current-offers");
  const retryKey = typeof key === "string" && isOfferId(key) ? key : null;
  const meal = loadMeal(id);
  const access = configured() ? await catalogueAccess() : null;
  if (access && retryKey && isOfferId(id)) {
    const [existing] = await supabase<{ id: string }[]>(
      `/rest/v1/bookings?select=id&student_id=eq.${access.id}&offer_id=eq.${id}&request_key=eq.${retryKey}`,
      access.token,
    );
    if (existing) redirect(`/bookings/${existing.id}`);
  }
  const result = await meal;

  if (!result) return (
    <main>
      <nav><Link href={browse}>Browse meals</Link></nav>
      <h1>Meal details unavailable</h1>
      <p><a href={`/meals/${encodeURIComponent(id)}`}>Try again</a></p>
    </main>
  );

  const { offer, now } = result;
  if (!offer) notFound();
  const [reviewCount, bookingOpen, reviews] = await Promise.all([
    loadReviewCounts([offer]),
    liveBookingEnabled(),
    supabase<Review[]>(`/rest/v1/visible_reviews?select=${reviewSelect}&meal_id=eq.${offer.meal.id}&order=created_at.desc,id&limit=20`)
      .catch(() => null),
  ]);
  const [savedMeal] = access ? await supabase<{ offer_id: string }[]>(
    `/rest/v1/favourites?select=offer_id&offer_id=eq.${id}`, access.token,
  ) : [];
  const cartOffer = (await cookies()).get("ck_cart")?.value;
  const fulfillment = await mealFulfillment(id);
  const replacing = Boolean(cartOffer && cartOffer !== offer.id);
  const opensAt = offer.booking_opens_at ? Date.parse(offer.booking_opens_at) : null;
  const canBook = fulfillment.options.length > 0 && bookingOpen && !offer.sales_paused && offer.servings_remaining > 0
    && (opensAt === null || opensAt <= now)
    && Date.parse(offer.booking_cutoff_at) > now && offer.price_paise !== null;

  const directBooking = !fulfillment.configured && canBook && access && !access.admin && !access.kitchens.length;
  const cash = directBooking && offer.total_paise ? await cashCollectionEnabled() : false;
  const flags = paymentFlags();
  const hasApprovedPhoto = offer.photo_url !== null && Boolean(approvedPhotoUrl(offer.photo_url));
  const cutoff = pickupDate.format(new Date(offer.booking_cutoff_at)) + " IST";
  const pickupWindow = pickupDate.formatRange(new Date(offer.pickup_starts_at), new Date(offer.pickup_ends_at)) + " IST";
  const count = reviewCount(offer);
  const contents = offer.meal.contents.trim();
  const looksLikePhone = /^\+?[\d ()-]+$/.test(contents) && /^\d{10,15}$/.test(contents.replace(/\D/g, ""));
  const description = looksLikePhone ? "" : contents;
  const bookingStatus = Date.parse(offer.booking_cutoff_at) <= now ? "Booking closed"
    : offer.sales_paused ? "Sales paused"
      : offer.servings_remaining === 0 ? "Sold out"
        : opensAt !== null && opensAt > now ? `Opens ${pickupTime.format(new Date(offer.booking_opens_at!))} IST`
          : !bookingOpen ? "Booking paused"
            : offer.price_paise === null ? "Price unavailable"
              : `${offer.servings_remaining} ${offer.servings_remaining === 1 ? "serving" : "servings"} left`;

  return (
    <main className="meal-page">
      <Breadcrumbs items={[{ label: "Meals", path: "/explore", href: browse }, { label: offer.meal.name, path: `/meals/${offer.id}` }]} />
      <header className={hasApprovedPhoto ? "meal-intro meal-intro-with-photo" : "meal-intro"}>
        {hasApprovedPhoto && <div className="meal-intro-photo"><OfferPhoto offer={offer} /></div>}
        <div className="meal-intro-copy">
          <h1>{offer.meal.name}</h1>
          <p className="meal-kitchen"><Link href={`/kitchens/${offer.kitchen.id}`}>{offer.kitchen.name}</Link></p>
          <p className="meal-locality"><InterfaceIcon name="pin" />{offer.kitchen.locality}</p>
          <a className="meal-review-link" href="#meal-reviews">{count === null ? "See reviews" : count === 0 ? "No reviews yet" : `${count} ${count === 1 ? "review" : "reviews"}`}</a>
        </div>
      </header>

      <div className="meal-page-grid">
        <section className="meal-order" aria-labelledby="meal-order-heading">
          <div className="meal-order-heading">
            <h2 id="meal-order-heading">{fulfillment.configured ? "Preorder this meal" : "Preorder for pickup"}</h2>
            <span className={canBook ? "meal-status meal-status-open" : "meal-status"}>{bookingStatus}</span>
          </div>
          <p className="meal-price">{fulfillment.configured && offer.price_paise !== null ? money.format(offer.price_paise / 100) : totalPrice(offer)}{offer.total_paise !== null && <small> per serving</small>}</p>
          {!fulfillment.configured && offer.price_paise !== null && <dl className="meal-price-breakdown">
            <div><dt>Meal</dt><dd>{money.format(offer.price_paise / 100)}</dd></div>
            <div><dt>Service fee</dt><dd>{money.format(offer.fee_paise / 100)}</dd></div>
          </dl>}
          {error && <p className="notice notice-error" role="alert">{error}</p>}
          {canBook && <form action={selectMeal.bind(null, offer.id)}>
            <label>Servings<input name="quantity" type="number" min={1} max={Math.min(20, offer.servings_remaining)} defaultValue={1} required /></label>
            {fulfillment.configured && <label>Fulfillment option<select name="preferred_fulfillment">
              {fulfillment.options.map(option => <option key={option.kind} value={option.kind}>
                {fulfillmentLabels[option.kind]}{option.kind !== "delivery" ? ` · ${option.label}` : ""} · {money.format(option.fee / 100)} per order
              </option>)}
            </select></label>}
            {replacing && <>
              <input type="hidden" name="previous_offer" value={cartOffer} />
              <label className="inline-check"><input type="checkbox" name="replace" value="yes" required /> Replace the meal in my cart</label>
              <Link href="/cart">Review current cart</Link>
            </>}
            <SubmitButton>{replacing ? "Replace cart meal" : "Add to cart"}</SubmitButton>
          </form>}
          {canBook && !access && (
            <><p>Sign in with your student account to request this meal.</p><BookingSignIn path={`/meals/${offer.id}`} /></>
          )}
          {canBook && access && (access.admin || access.kitchens.length > 0) && (
            <p>Use a student account to request a meal. <Link href="/bookings">Switch accounts</Link></p>
          )}
          {directBooking && offer.price_paise !== null && offer.total_paise !== null && (
            <form action={requestBooking.bind(null, offer.id, retryKey ?? randomUUID(), {
              buyer: access.id, price: offer.price_paise, fee: offer.fee_paise, location: offer.pickup_location,
              start: offer.pickup_starts_at, end: offer.pickup_ends_at, cutoff: offer.booking_cutoff_at,
            }, fulfillment.options)}>
              <BookingFields total={offer.total_paise} cash={cash} online={flags.online}
                qr={flags.qr || flags.testQr} submitLabel="Request booking" />
            </form>
          )}
          {!canBook && <Link className="secondary-button meal-browse" href={browse}>Browse available meals</Link>}
          {canBook && <p className="meal-order-note">Wait for the kitchen to confirm before making handoff plans.</p>}
        </section>

        <div className="meal-information">
          <section className="meal-pickup" aria-labelledby="meal-pickup-heading">
            <h2 id="meal-pickup-heading"><InterfaceIcon name="bag" />Fulfillment options</h2>
            <dl>
              {fulfillment.configured ? fulfillment.options.map(option => <div key={option.kind}>
                <dt>{fulfillmentLabels[option.kind]}</dt><dd>{option.label} · {money.format(option.fee / 100)} per order</dd>
                <dd>{pickupDate.formatRange(new Date(option.starts_at), new Date(option.ends_at))} IST</dd>
                {option.address && <dd>{option.address}</dd>}
                {option.instructions && <dd>{option.instructions}</dd>}
              </div>) : <><div><dt><InterfaceIcon name="pin" />Pickup point</dt><dd>{offer.pickup_location}</dd></div>
              <div><dt><InterfaceIcon name="clock" />Pickup window</dt><dd>{pickupWindow}</dd></div></>}
              <div><dt><InterfaceIcon name="orders" />Order by</dt><dd>{cutoff}</dd></div>
            </dl>
          </section>

          <section className="meal-information-section" aria-labelledby="meal-contents-heading">
            <h2 id="meal-contents-heading">About this meal</h2>
            <p className="meal-description">{description || "The kitchen hasn’t added a description yet."}</p>
            <dl className="meal-facts">
              <div><dt>Portion</dt><dd>{offer.meal.portion}</dd></div>
              <div><dt>Dietary information</dt><dd>{offer.meal.dietary_notes?.trim() || "Not provided"}</dd></div>
              <div><dt>Allergens</dt><dd>{offer.meal.allergen_notes?.trim() || "Not provided"}</dd></div>
            </dl>
          </section>

          <section id="meal-reviews" className="meal-information-section" aria-labelledby="meal-reviews-heading">
            <h2 id="meal-reviews-heading">Meal reviews</h2>
            {reviews === null ? <p>Reviews are temporarily unavailable.</p> : reviews.length === 0 ? <p>No reviews for this meal yet.</p>
              : <div className="meal-review-list">
                {reviews.map(review => <article key={review.id}><ReviewFeedback review={review} /></article>)}
              </div>}
          </section>

          <details className="meal-cancellation">
            <summary>Cancellation policy</summary>
            <p>You can cancel a pending request while it’s active. For a confirmed booking, cancel online before {cutoff}. After that, use booking support.</p>
          </details>
          <div className="meal-links">
            <Link href={compareUrl}>{alreadySelected || comparisonFull ? "View comparison" : "Add to comparison"}</Link>
            {access && !savedMeal && <form action={toggleFavourite.bind(null, offer.id, false)}><SubmitButton className="secondary-button">Save favourite</SubmitButton></form>}
            {savedMeal && <Link href="/favourites">View saved favourites</Link>}
          </div>
        </div>
      </div>
    </main>
  );
}
