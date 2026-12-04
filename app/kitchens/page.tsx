import { pageMetadata, publicPages } from "../seo";
import { Breadcrumbs } from "../breadcrumbs";
import Link from "next/link";
import { configured, money } from "../catalogue/data";
import { loadPublicOffers } from "../meals/data";
import { NearbyKitchens } from "./nearby-kitchens";

export const metadata = pageMetadata("/kitchens");

export default async function KitchensPage() {
  const catalogue = configured() ? await loadPublicOffers().catch(() => null) : null;
  const grouped = new Map<string, NonNullable<typeof catalogue>["offers"]>();
  for (const offer of catalogue?.offers ?? []) {
    const group = grouped.get(offer.kitchen.id) ?? [];
    group.push(offer);
    grouped.set(offer.kitchen.id, group);
  }
  return <main>
      <Breadcrumbs items={[{ label: publicPages["/kitchens"][0], path: "/kitchens" }]} />
    <header className="marketplace-heading"><h1>Explore kitchens</h1><p>Browse kitchens with upcoming meals near AMU.</p></header>
    {!catalogue ? <p className="notice">The kitchen catalogue is temporarily unavailable.</p>
      : !grouped.size ? <p className="market-empty">No kitchens have upcoming meals. <Link href="/tiffin">Browse tiffin plans</Link> or <Link href="/how-it-works">learn how pickup works</Link>.</p>
      : <NearbyKitchens className="market-grid" cards={Array.from(grouped.values(), offers => {
        const { kitchen } = offers[0];
        const starting = offers.reduce((lowest, offer) => Math.min(lowest, offer.total_paise ?? Infinity), Infinity);
        return {
          id: kitchen.id,
          locality: kitchen.locality,
          content: <article className="card"><h2>{kitchen.name}</h2><p>{kitchen.locality} · Pickup</p>
            {Number.isFinite(starting) && <p>Meals from {money.format(starting / 100)}</p>}
            <Link className="primary-link" href={`/kitchens/${kitchen.id}`}>View menu</Link>
          </article>,
        };
      })} />}
  </main>;
}
