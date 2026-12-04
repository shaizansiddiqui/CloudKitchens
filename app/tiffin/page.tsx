import { pageMetadata, publicPages } from "../seo";
import { Breadcrumbs } from "../breadcrumbs";
import Link from "next/link";
import { money } from "../catalogue/data";
import { loadPlans } from "../market-data";

export const metadata = pageMetadata("/tiffin");

export default async function TiffinPage() {
  const plans = await loadPlans();
  return <main>
      <Breadcrumbs items={[{ label: publicPages["/tiffin"][0], path: "/tiffin" }]} />
    <header className="marketplace-heading"><h1>Tiffin plans</h1><p>Compare daily, weekly and monthly meal plans.</p><p>Online subscriptions are currently unavailable. Open a plan to view its kitchen.</p></header>
    {plans === null ? <p className="notice">Tiffin plans are temporarily unavailable.</p>
      : !plans.length ? <p className="market-empty">No tiffin plans are listed yet. <Link href="/explore">Browse individual meals</Link>.</p>
      : <div className="market-grid">{plans.map(plan => <article className="card" key={plan.id}>
        <h2>{plan.name}</h2><p>{plan.cadence} · {plan.meals} meals</p>
        <p><strong>{money.format(plan.price_paise / 100)}</strong> · {money.format(plan.price_paise / plan.meals / 100)} per meal</p>
        <p>{plan.window_description}</p><Link href={`/tiffin/${plan.id}`}>View plan</Link>
      </article>)}</div>}
  </main>;
}
