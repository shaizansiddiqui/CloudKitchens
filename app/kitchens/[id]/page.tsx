import { cache } from "react";
import { Breadcrumbs } from "../../breadcrumbs";
import { publicMetadata } from "../../seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { configured, type Kitchen, supabase } from "../../catalogue/data";
import { isOfferId, liveBookingEnabled, loadPublicOffers } from "../../meals/data";
import { ContactLinks } from "./contact-links";
import { MealCard } from "../../meals/meal-card";

const loadKitchen = cache(async (id: string) => {
  const [kitchen] = await supabase<Kitchen[]>(`/rest/v1/kitchens?select=id,name,locality&id=eq.${id}&suspended=eq.false`);
  return kitchen;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const kitchen = configured() && isOfferId(id) ? await loadKitchen(id).catch(() => null) : null;
  if (!kitchen) return { title: "Kitchen unavailable", robots: { index: false } };
  return publicMetadata(`/kitchens/${kitchen.id}`, kitchen.name,
    `Browse upcoming home-style meals and pickup details from ${kitchen.name} in ${kitchen.locality}, Aligarh.`);
}

export default async function KitchenDetails({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isOfferId(id)) notFound();
  const data = configured() ? await Promise.all([
    loadKitchen(id),
    loadPublicOffers(),
    liveBookingEnabled().catch(() => false),
    supabase<{ phone: string; whatsapp: boolean }[]>(`/rest/v1/kitchen_contacts?select=phone,whatsapp&kitchen_id=eq.${id}`),
  ]).catch(() => null) : null;
  if (!data) return <main><h1>Kitchen details unavailable</h1><Link href="/kitchens">Browse kitchens</Link></main>;
  const [kitchen, { offers, now }, bookingOpen, [contact]] = data;
  if (!kitchen) notFound();
  const menu = offers.filter(offer => offer.kitchen.id === id);
  return <main><Breadcrumbs items={[{ label: "Kitchens", path: "/kitchens" }, { label: kitchen.name, path: `/kitchens/${kitchen.id}` }]} />
    <header className="marketplace-heading"><h1>{kitchen.name}</h1><p>{kitchen.locality} · Pickup</p></header>
    {contact && <ContactLinks kitchenId={kitchen.id} {...contact} />}
    <section aria-labelledby="kitchen-menu"><h2 id="kitchen-menu">Upcoming menu</h2>
      {menu.length ? <div className="market-grid">{menu.map(offer => <MealCard key={offer.id} offer={offer} now={now} bookingOpen={bookingOpen} />)}</div>
        : <p className="market-empty">No upcoming meals are listed. <Link href="/explore">Browse all meals</Link>.</p>}
    </section>
  </main>;
}
