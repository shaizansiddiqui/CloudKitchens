import Link from "next/link";
import { deleteMeal, manageCatalogue, signIn } from "./actions";
import { catalogueAccess, configured, type Kitchen, type Meal, type Offer, offerSelect, supabase } from "./data";
import { MealFields, OfferFields } from "./fields";
import { OfferDetails, OfferPhoto } from "./offer-details";
import { DeleteMealButton } from "./delete-meal-button";
import { Workspace, WorkspaceNotice } from "./workspace";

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

function EntryForms({ kitchen, meals, offerMealIds }: {
  kitchen: Kitchen;
  meals: KitchenMeal[];
  offerMealIds: Set<string>;
}) {
  return (
    <section className="catalogue-panel catalogue-meals" aria-labelledby={`meals-${kitchen.id}`}>
      <div className="catalogue-panel-heading">
        <div>
          <p className="catalogue-eyebrow">Menu library</p>
          <h2 id={`meals-${kitchen.id}`}>Meals</h2>
          <p>{meals.length} {meals.length === 1 ? "meal" : "meals"} ready to use in offers.</p>
        </div>
        <details className="catalogue-add">
          <summary>Add meal</summary>
          <form action={manageCatalogue}>
            <input type="hidden" name="operation" value="meal" />
            <input type="hidden" name="kitchen_id" value={kitchen.id} />
            <MealFields />
            <button type="submit">Save meal</button>
          </form>
        </details>
      </div>
      <div className="meal-manager-list">
        {meals.map(meal => <details key={meal.id} className="meal-manager-row">
          <summary>
            <span><strong>{meal.name}</strong><small>{meal.portion}</small></span>
            <span className="meal-manager-state">{offerMealIds.has(meal.id) ? "In use" : "Not in an offer"}</span>
            <span aria-hidden="true">Edit</span>
          </summary>
          <div className="meal-manager-edit">
            <form action={manageCatalogue}>
              <input type="hidden" name="operation" value="edit_meal" />
              <input type="hidden" name="kitchen_id" value={kitchen.id} />
              <input type="hidden" name="meal_id" value={meal.id} />
              <MealFields meal={meal} />
              <button>Save meal changes</button>
            </form>
            {offerMealIds.has(meal.id) ? <p className="catalogue-helper">This meal has offers and cannot be deleted.</p>
              : <DeleteMealButton action={deleteMeal.bind(null, kitchen.id, meal.id)} mealName={meal.name} />}
          </div>
        </details>)}
        {meals.length === 0 && <p className="catalogue-empty">Add your first meal before creating an offer.</p>}
      </div>
    </section>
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
    <article className="catalogue-offer">
      <div className="catalogue-offer-media">
        <OfferPhoto offer={offer} />
        {!offer.photo_url && <span>No photo</span>}
      </div>
      <div className="catalogue-offer-content">
        <div className="catalogue-offer-heading">
          <div>
            <p className="catalogue-eyebrow">{offer.service_date}</p>
            <h3>{offer.meal.name}</h3>
          </div>
          <span className={`catalogue-status status-${offer.status}`}>{status[offer.status]}{expired && " · Ended"}</span>
        </div>
        <OfferDetails offer={offer} now={now} />
        <div className="catalogue-offer-actions">
          {!offer.kitchen.suspended && (
            <details>
              <summary>Edit offer</summary>
              <form action={manageCatalogue}>
                <input type="hidden" name="operation" value="edit_offer" />
                <input type="hidden" name="offer_id" value={offer.id} />
                <OfferFields offer={offer} />
                <button>Save offer changes</button>
              </form>
            </details>
          )}
          {operation && <form action={manageCatalogue}>
            <input type="hidden" name="operation" value={operation} />
            <input type="hidden" name="expected_photo" value={offer.photo_url ?? ""} />
            <input type="hidden" name="offer_id" value={offer.id} />
            <button type="submit">{labels[operation]}</button>
          </form>}
        </div>
      </div>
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

  if (!ready) return <main className="catalogue-page"><p>Connect Supabase to manage the kitchen catalogue.</p></main>;
  if (!result) return <main className="catalogue-page"><p>The catalogue could not be loaded. <Link href="/catalogue">Try again</Link>.</p></main>;
  if (!access) return <main className="catalogue-page"><form className="card sign-in" action={signIn}>
    <h2>Staff and admin sign-in</h2>
    <label>Email<input name="email" type="email" autoComplete="username" required /></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
    <button type="submit">Sign in</button>
  </form></main>;

  return (
    <Workspace title="Meal catalogue" action={<Link className="primary-link" href="/kitchen/offers/new">Create offer</Link>}>
      <WorkspaceNotice error={error} notice={notice} />
      {access.admin && result.settings && (
        <form className="catalogue-control" action={manageCatalogue}>
          <input type="hidden" name="operation" value="booking_switch" />
          <input type="hidden" name="enabled" value={String(!result.settings.live_booking_enabled)} />
          <div><span>Live booking</span><strong>{result.settings.live_booking_enabled ? "Open" : "Paused"}</strong></div>
          <button className="secondary-button">{result.settings.live_booking_enabled ? "Pause booking" : "Open booking"}</button>
        </form>
      )}
      {access.admin && (
        <details className="catalogue-panel catalogue-add-kitchen">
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
      {!result.kitchens?.length && <p className="catalogue-empty">No kitchens are assigned to this account.</p>}
      {result.kitchens?.map(kitchen => {
        const offers = result.offers?.filter(offer => offer.kitchen.id === kitchen.id) ?? [];
        const meals = result.meals?.filter(meal => meal.kitchen_id === kitchen.id) ?? [];
        return (
          <section className="catalogue-kitchen" key={kitchen.id} id={`kitchen-${kitchen.id}`}>
            <header className="catalogue-kitchen-heading">
              <div><p className="catalogue-eyebrow">Kitchen</p><h2>{kitchen.name}</h2><p>{kitchen.locality}{kitchen.suspended && " · Suspended"}</p></div>
              <div className="catalogue-summary"><span><strong>{meals.length}</strong> meals</span><span><strong>{offers.length}</strong> offers</span></div>
            </header>
            <EntryForms kitchen={kitchen} meals={meals} offerMealIds={new Set(offers.map(offer => offer.meal.id))} />
            <section className="catalogue-panel catalogue-offers" aria-labelledby={`offers-${kitchen.id}`}>
              <div className="catalogue-panel-heading">
                <div><p className="catalogue-eyebrow">Publishing</p><h2 id={`offers-${kitchen.id}`}>Offers</h2><p>Review the details and update each published offer.</p></div>
                <Link href={`/kitchen/offers/new?kitchen=${kitchen.id}`}>Create offer</Link>
              </div>
              {offers.length === 0 ? <p className="catalogue-empty">No offers yet.</p>
                : <div className="catalogue-offer-list">{offers.map(offer => <ManagedOffer key={offer.id} offer={offer} admin={access.admin} now={result.now} />)}</div>}
            </section>
          </section>
        );
      })}
    </Workspace>
  );
}
