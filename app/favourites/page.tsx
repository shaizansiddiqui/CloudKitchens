import Link from "next/link";
import { catalogueAccess, supabase } from "../catalogue/data";
import { loadPublicOffers } from "../meals/data";
import { toggleFavourite } from "../market-actions";
import { FormFeedback, type FeedbackParams } from "../market-views";
import { SubmitButton } from "../submit-button";

export default async function Favourites({ searchParams }: { searchParams: Promise<FeedbackParams> }) {
  const access = await catalogueAccess();
  const data = access && await Promise.all([
    supabase<{ offer_id: string }[]>("/rest/v1/favourites?select=offer_id", access.token),
    loadPublicOffers(),
  ]);
  const offers = new Map(data ? data[1].offers.map(offer => [offer.id, offer]) : []);
  return <main><header className="marketplace-heading"><h1>Favourites</h1></header><FormFeedback {...await searchParams} />
    {!data ? <Link href="/sign-in?next=/favourites">Sign in to view your favourites</Link>
      : !data[0].length ? <p className="market-empty">No saved meals yet. <Link href="/explore">Explore meals</Link>.</p>
      : <div className="market-grid">{data[0].map(({ offer_id }) => <article className="card" key={offer_id}>
        {offers.has(offer_id) ? <Link href={`/meals/${offer_id}`}>{offers.get(offer_id)?.meal.name}</Link> : <p>This saved offer has ended.</p>}
        <form action={toggleFavourite.bind(null, offer_id, true)}><SubmitButton className="secondary-button">Remove favourite</SubmitButton></form>
      </article>)}</div>}
  </main>;
}
