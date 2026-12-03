import Link from "next/link";
import { manageCatalogue, signIn } from "./actions";
import { catalogueAccess, configured, type Kitchen, type Meal, type Offer, offerSelect, supabase } from "./data";
import { MealFields, OfferFields } from "./fields";
import { OfferDetails, OfferPhoto } from "./offer-details";

type KitchenMeal = Meal & { kitchen_id: string };

async function loadCatalogue() {
  const access = await catalogueAccess();
  if (!access?.admin && !access?.kitchens.length) return { access };

  const filter = access.admin ? "" : `&kitchen_id=in.(${access.kitchens.join(",")})`;
  const kitchenFilter = access.admin ? "" : `&id=in.(${access.kitchens.join(",")})`;
  const [kitchens, meals, offers, [settings]] = await Promise.all([
    supabase<Kitchen[]>(`/rest/v1/kitchens?select=id,name,locality,suspended&order=name${kitchenFilter}`, access.token),
    supabase<KitchenMeal[]>(`/rest/v1/meals?select=id,kitchen_id,name,contents,portion,dietary_notes,allergen_notes&order=name${filter}`, access.token),
    supabase<Offer[]>(`/rest/v1/daily_offers?select=${offerSelect}&order=pickup_starts_at.desc,id${filter}`, access.token),
    supabase<{ live_booking_enabled: boolean }[]>("/rest/v1/marketplace_settings?select=live_booking_enabled", access.token),
  ]);
  return { access, kitchens, meals, offers, settings, now: Date.now() };
}

function EntryForms({ kitchen, meals, lockedMeals }: { kitchen: Kitchen; meals: KitchenMeal[]; lockedMeals: Set<string> }) {
  return (
    <div className="cards">
      <details className="card">
        <summary>Add meal</summary>
        <form action={manageCatalogue}>
          <input type="hidden" name="operation" value="meal" />
          <input type="hidden" name="kitchen_id" value={kitchen.id} />
          <MealFields />
          <button type="submit">Save meal</button>
        </form>
      </details>
      {meals.map(meal => <details key={meal.id} className="card">
        <summary>Edit {meal.name}</summary>
        {lockedMeals.has(meal.id) ? <p>Ask an admin to edit this meal while a published offer is active.</p>
          : <form action={manageCatalogue}>
            <input type="hidden" name="operation" value="edit_meal" />
            <input type="hidden" name="kitchen_id" value={kitchen.id} />
            <input type="hidden" name="meal_id" value={meal.id} />
            <MealFields meal={meal} />
            <button>Save meal changes</button>
          </form>}
      </details>)}
      {meals.length > 0 && <details className="card">
        <summary>Add daily offer</summary>
        <form action={manageCatalogue}>
          <input type="hidden" name="operation" value="offer" />
          <input type="hidden" name="kitchen_id" value={kitchen.id} />
          <label>Meal<select name="meal_id" required defaultValue="">
            <option value="" disabled>Select a meal</option>
            {meals.map(meal => <option key={meal.id} value={meal.id}>{meal.name}</option>)}
          </select></label>
          <OfferFields />
          <button type="submit">Save draft</button>
        </form>
      </details>}
    </div>
  );
}

function ManagedOffer({ offer, admin, now }: { offer: Offer; admin: boolean; now: number }) {
  const expired = Date.parse(offer.pickup_ends_at) <= now;
  const operation = offer.status === "published" && admin ? "hide"
    : !expired && offer.status === "draft" ? "submit"
    : !expired && offer.status === "pending" && admin ? "publish" : null;
  const labels = { hide: "Hide offer", submit: "Submit for approval", publish: "Approve and publish" };
  const status = { draft: "Draft", pending: "Awaiting approval", published: "Published", hidden: "Hidden" };

  return (
    <article className="card">
      <h3>{offer.meal.name}</h3>
      <OfferPhoto offer={offer} />
      <p>{status[offer.status]}{expired && " · Pickup ended"}</p>
      <OfferDetails offer={offer} now={now} />
      {admin && !expired && (
        <details>
          <summary>Edit offer</summary>
          <form action={manageCatalogue}>
            <input type="hidden" name="operation" value="edit_offer" />
            <input type="hidden" name="offer_id" value={offer.id} />
            <OfferFields offer={offer} />
            <button>Save offer changes</button>
          </form>
          <form action={manageCatalogue}>
            <input type="hidden" name="operation" value="edit_meal" />
            <input type="hidden" name="kitchen_id" value={offer.kitchen.id} />
            <input type="hidden" name="meal_id" value={offer.meal.id} />
            <h4>Meal details</h4>
            <MealFields meal={offer.meal} />
            <button>Save meal changes</button>
          </form>
        </details>
      )}
      {operation && <form action={manageCatalogue}>
        <input type="hidden" name="operation" value={operation} />
        <input type="hidden" name="offer_id" value={offer.id} />
        <button type="submit">{labels[operation]}</button>
      </form>}
    </article>
  );
}

export default async function CataloguePage({ searchParams }: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { error, notice } = await searchParams;
  const ready = configured();
  const result = ready ? await loadCatalogue().catch(() => undefined) : undefined;
  const access = result?.access;

  return (
    <main>
      <nav className="booking-actions" aria-label="Catalogue navigation"><Link href="/">Public offers</Link><Link href="/kitchen/offers">Meals &amp; offers</Link><Link href="/kitchen">Kitchen order queue</Link>{access?.admin && <Link href="/admin">Marketplace admin</Link>}</nav>
      <h1>Kitchen catalogue</h1>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!ready ? <p>Connect Supabase to manage the kitchen catalogue.</p>
        : !result ? <p>The catalogue could not be loaded. <Link href="/catalogue">Try again</Link>.</p>
          : !access ? <form className="card sign-in" action={signIn}>
            <h2>Staff and admin sign-in</h2>
            <label>Email<input name="email" type="email" autoComplete="username" required /></label>
            <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
            <button type="submit">Sign in</button>
          </form>
            : <>
              {access.admin && result.settings && (
                <form action={manageCatalogue}>
                  <input type="hidden" name="operation" value="booking_switch" />
                  <input type="hidden" name="enabled" value={String(!result.settings.live_booking_enabled)} />
                  <p>Live booking is {result.settings.live_booking_enabled ? "open" : "paused"}.</p>
                  <button>{result.settings.live_booking_enabled ? "Pause booking" : "Open booking"}</button>
                </form>
              )}
              {access.admin && (
                <details className="card">
                  <summary>Add kitchen</summary>
                  <form action={manageCatalogue}>
                    <input type="hidden" name="operation" value="kitchen" />
                    <label>Kitchen name<input name="name" required /></label>
                    <label>Locality<select name="locality" required defaultValue="">
                      <option value="" disabled>Choose a locality</option>
                      <option>Dodhpur</option>
                      <option>Sir Syed Nagar</option>
                    </select></label>
                    <button>Add kitchen</button>
                  </form>
                </details>
              )}
              {!result.kitchens?.length && <p>No kitchens are assigned to this account.</p>}
              {result.kitchens?.map(kitchen => {
                const offers = result.offers?.filter(offer => offer.kitchen.id === kitchen.id) ?? [];
                const meals = result.meals?.filter(meal => meal.kitchen_id === kitchen.id) ?? [];
                return (
                  <section key={kitchen.id} id={`kitchen-${kitchen.id}`}>
                    <h2>{kitchen.name}</h2>
                    <p>{kitchen.locality}{kitchen.suspended && " · Suspended"}</p>
                    <EntryForms kitchen={kitchen} meals={meals} lockedMeals={new Set(access.admin ? [] : offers
                      .filter(offer => offer.status === "published" && Date.parse(offer.pickup_ends_at) > result.now)
                      .map(offer => offer.meal.id))} />
                    {offers.length === 0 ? <p>No offers yet.</p>
                      : <div className="cards">{offers.map(offer => (
                        <ManagedOffer key={offer.id} offer={offer} admin={access.admin} now={result.now} />
                      ))}</div>}
                  </section>
                );
              })}
            </>}
    </main>
  );
}
