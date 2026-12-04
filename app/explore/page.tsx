import { pageMetadata, publicPages } from "../seo";
import { Breadcrumbs } from "../breadcrumbs";
import Link from "next/link";
import { configured } from "../catalogue/data";
import { offerFields, OfferPhoto } from "../catalogue/offer-details";
import { isOfferId, liveBookingEnabled, loadPublicOffers, loadReviewCounts } from "../meals/data";

import { MealCard } from "../meals/meal-card";
import { budgetBands } from "../marketplace";

export const metadata = pageMetadata("/explore");

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ExplorePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const read = (name: string) => typeof params[name] === "string" ? params[name].trim() : "";
  const query = read("q");
  const locality = read("locality");
  const date = read("date");
  const diet = read("diet");
  const budget = read("budget");
  const budgetValid = /^\d+(\.\d{1,2})?$/.test(budget) && Number.isSafeInteger(Math.round(Number(budget) * 100));
  const budgetPaise = budgetValid ? Math.round(Number(budget) * 100) : null;
  const sort = read("sort");
  const available = read("available") === "yes";
  const minimum = read("min");
  const minimumPaise = /^\d+(\.\d{1,2})?$/.test(minimum) ? Math.round(Number(minimum) * 100) : null;
  const priceRangeInvalid = minimumPaise !== null && budgetPaise !== null && minimumPaise > budgetPaise;
  const requested = [...new Set(read("compare").toLowerCase().split(",").filter(isOfferId))].slice(0, 3);
  const loaded = configured() ? await Promise.all([loadPublicOffers(), liveBookingEnabled()]).catch(() => null) : null;
  const { offers, now } = loaded?.[0] ?? { offers: [], now: 0 };
  const bookingOpen = loaded?.[1] ?? false;
  const offersById = new Map(offers.map(offer => [offer.id, offer]));
  const selected = requested.flatMap(id => {
    const offer = offersById.get(id);
    return offer ? [offer] : [];
  });
  const selection = selected.map(offer => offer.id);
  const localities = [...new Set([...offers.map(offer => offer.kitchen.locality), "Dodhpur", "Sir Syed Nagar", locality].filter(Boolean))].sort();
  const dates = [...new Set([...offers.map(offer => offer.service_date), date].filter(Boolean))].sort();
  const diets = [...new Set([...offers.map(offer => offer.meal.dietary_notes?.trim()), diet].filter((value): value is string => Boolean(value)))].sort();
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results = offers.filter(offer => {
    const searchable = `${offer.meal.name} ${offer.kitchen.name} ${offer.meal.contents} ${offer.kitchen.locality} ${offer.pickup_location} ${offer.meal.portion} ${offer.meal.dietary_notes ?? ""}`.toLowerCase();
    return (!date || offer.service_date === date) && (!diet || offer.meal.dietary_notes?.trim() === diet)
      && terms.every(term => searchable.includes(term))
      && (!available || (bookingOpen && offer.price_paise !== null && offer.servings_remaining > 0 && Date.parse(offer.booking_cutoff_at) > now))
      && (!minimum || (minimumPaise !== null && offer.total_paise !== null && offer.total_paise >= minimumPaise))
      && (!locality || offer.kitchen.locality.trim().toLowerCase() === locality.toLowerCase())
      && (!budget || (budgetPaise !== null && offer.total_paise !== null && offer.total_paise <= budgetPaise));
  });

  if (sort === "price") results.sort((a, b) => (a.total_paise ?? Infinity) - (b.total_paise ?? Infinity));
  const filtered = Boolean(query || locality || date || diet || budget || minimum || available || sort);
  const reviewCount = await loadReviewCounts([...results, ...selected]);
  const comparison = selected.map(offer => offerFields(offer, now, reviewCount(offer), bookingOpen));

  function browseUrl(ids: string[], anchor = "", keepFilters = true, changes: Record<string, string> = {}) {
    const search = new URLSearchParams();
    const filters = { q: query, locality, date, diet, budget, sort, min: minimum, available: available ? "yes" : "", ...changes };
    if (keepFilters) for (const [name, value] of Object.entries(filters)) if (value) search.set(name, value);
    if (ids.length) search.set("compare", ids.join(","));
    return `/explore${search.size ? `?${search}` : ""}${anchor}`;
  }

  function detailUrl(id: string) {
    const query = browseUrl(selection).split("?")[1];
    return "/meals/" + id + (query ? "?" + query : "");
  }

  return (
    <main className="discovery">
      <Breadcrumbs items={[{ label: publicPages["/explore"][0], path: "/explore" }]} />
      <header className="marketplace-heading">
        <h1>Explore meals</h1>
        <p>Compare available meals, pickup windows and total prices.</p>
      </header>
      {loaded && !bookingOpen && <p className="notice booking-paused" role="status">Booking is paused. You can still browse and compare meals.</p>}

      <form className="discovery-search" action="/explore" method="get" aria-label="Search meals and kitchens">
        <label><span className="visually-hidden">Meal or kitchen</span><input key={query} type="search" name="q" placeholder="Search meals, kitchens or pickup points" defaultValue={query} /></label>
        {Object.entries({ locality, date, diet, budget, min: minimum, sort, available: available ? "yes" : "", compare: requested.join(",") })
          .map(([name, value]) => value && <input key={name} type="hidden" name={name} value={value} />)}
        <button type="submit">Find meals</button>
      </form>
      <nav className="category-links discovery-shortcuts" aria-label="Quick meal filters">
        <Link aria-current={available || undefined} href={browseUrl(requested, "", true, { available: available ? "" : "yes" })}>Open dinner slots</Link>
        {budgetBands.map(limit => <Link key={limit} aria-current={budget === String(limit) || undefined}
          href={browseUrl(requested, "", true, { budget: budget === String(limit) ? "" : String(limit) })}>Up to ₹{limit}</Link>)}
      </nav>

      <details className="discovery-filters" open={priceRangeInvalid || undefined}>
        <summary>More filters</summary>
        <form key={JSON.stringify([query, locality, date, diet, budget])} className="filters card" action="/explore" method="get" aria-label="Filter meals">
          {query && <input type="hidden" name="q" value={query} />}
          <label>Locality<select name="locality" defaultValue={locality}>
            <option value="">All localities</option>
            {localities.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label>Service date (IST)<select name="date" defaultValue={date}>
            <option value="">All dates</option>
            {dates.map(value => <option key={value} value={value}>{value}</option>)}
          </select></label>
          {diets.length > 0 && <label>Dietary information<select name="diet" defaultValue={diet}>
            <option value="">Any</option>
            {diets.map(value => <option key={value}>{value}</option>)}
          </select></label>}
          <label>Max total price (₹)<input type="number" name="budget" min="0" step="0.01" defaultValue={budget} /></label>
          <label>Min total price (₹)<input type="number" name="min" min="0" step="0.01" defaultValue={minimum} aria-invalid={priceRangeInvalid || undefined} aria-describedby={priceRangeInvalid ? "price-range-error" : undefined} /></label>
          {priceRangeInvalid && <p id="price-range-error" className="notice notice-error" role="alert">Minimum price must be less than or equal to maximum price.</p>}
          <label>Availability<select name="available" defaultValue={available ? "yes" : ""}><option value="">All listed meals</option><option value="yes">Open for requests</option></select></label>
          <label>Sort by<select name="sort" defaultValue={sort}><option value="">Earliest pickup</option><option value="price">Lowest total price</option></select></label>
          {requested.length > 0 && <input type="hidden" name="compare" value={requested.join(",")} />}
          <button type="submit">Apply filters</button>
        </form>
      </details>
      {filtered && <p><Link href={browseUrl(selection, "", false)}>Clear filters</Link></p>}

      {!loaded ? <section aria-labelledby="load-error">
        <h2 id="load-error">Meals could not be loaded</h2>
        <p><a href={browseUrl(requested)}>Try again</a></p>
      </section> : <>
        {!!requested.length && <section id="compare" aria-labelledby="comparison-heading">
          <h2 id="comparison-heading">Compare meals</h2>
          {requested.length > selected.length && <p role="status">One or more meals in this link are no longer current.</p>}
          {selected.length < 2 ? <p>Select two or three meals to compare. {selected.length} selected.</p>
            : <p>{selected.length} selected. Share the page address to send this comparison.</p>}
          {selected.length === 1 && <p>
            {selected[0].meal.name} · <Link href={browseUrl([], "#compare")}>Remove selection</Link>
          </p>}
          {selected.length >= 2 && <table className="comparison">
            <caption className="visually-hidden">Selected meal comparison</caption>
            <thead><tr>{selected.map(offer => <th scope="col" key={offer.id}>
              <Link href={detailUrl(offer.id)}>{offer.meal.name}</Link>
              <OfferPhoto offer={offer} />
              <span>{offer.kitchen.name} · {offer.kitchen.locality}</span>
              <Link className="compare-control" aria-label={`Remove ${offer.meal.name} from comparison`}
                href={browseUrl(selection.filter(id => id !== offer.id), "#compare")}>Remove</Link>
            </th>)}</tr></thead>
            {comparison[0].map(({ label }, index) => <tbody key={label}>
              <tr><th scope="rowgroup" colSpan={selected.length}>{label}</th></tr>
              <tr>{comparison.map((fields, mealIndex) => <td key={selected[mealIndex].id}>
                {fields[index].lines.map((line, lineIndex) => <span key={lineIndex}>{line}</span>)}
              </td>)}</tr>
            </tbody>)}
          </table>}
          {!priceRangeInvalid && <p><Link href="#current-offers">Browse current meals</Link></p>}
        </section>}

        {!priceRangeInvalid && <section aria-labelledby="current-offers">
          <h2 id="current-offers">{results.length} {results.length === 1 ? "meal" : "meals"} {filtered ? "found" : "listed"}</h2>
          {!selection.length && results.length > 0 && <p>Select two or three meals to compare price and pickup.</p>}
          {selection.length >= 2 && <p><Link href="#compare">View comparison ({selection.length})</Link></p>}
          {selection.length === 3 && <p>Remove a selected meal to add another.</p>}
          {budget && <p>{budgetValid ? "Budget results include only meals with a confirmed total price." : "Enter a valid budget in rupees with up to two decimal places."}</p>}
          {results.length === 0 ? <p>{offers.length ? "No meals match your filters." : "No current offers. Check back for upcoming pickup dates."} {!offers.length && <><Link href="/tiffin">Browse tiffin plans</Link> or <Link href="/how-it-works">learn how pickup works</Link>.</>}</p>
            : <div className="cards">{results.map(offer => {
              const included = selection.includes(offer.id);
              const count = reviewCount(offer);
              const comparisonAction = included ? "Remove from comparison" : "Select to compare";
              return <MealCard key={offer.id} offer={offer} now={now} bookingOpen={bookingOpen} href={detailUrl(offer.id)}>
                {count !== null && count > 0 && <p>{count} {count === 1 ? "review" : "reviews"}</p>}
                {(included || selection.length < 3) && <Link className="compare-control"
                  aria-label={`${comparisonAction}: ${offer.meal.name}`}
                  href={browseUrl(included ? selection.filter(id => id !== offer.id) : [...selection, offer.id], "#compare")}>
                  {included ? "Remove from comparison" : "Select to compare"}
                </Link>}
              </MealCard>;
            })}</div>}
        </section>}
      </>}
    </main>
  );
}
