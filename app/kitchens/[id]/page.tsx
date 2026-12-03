import Link from "next/link";
import { notFound } from "next/navigation";
import { configured, type Kitchen, supabase } from "../../catalogue/data";
import { isOfferId, liveBookingEnabled, loadPublicOffers } from "../../meals/data";
import { ContactLinks } from "./contact-links";
import { MealCard } from "../../meals/meal-card";

export default async function KitchenDetails({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isOfferId(id)) notFound();
  const data = configured() ? await Promise.all([
    supabase<Kitchen[]>(`/rest/v1/kitchens?select=id,name,locality&id=eq.${id}&suspended=eq.false`),
    loadPublicOffers(),
    liveBookingEnabled().catch(() => false),
    supabase<{ phone: string; whatsapp: boolean }[]>(`/rest/v1/kitchen_contacts?select=phone,whatsapp&kitchen_id=eq.${id}`),
  ]).catch(() => null) : null;
  if (!data) return <main><h1>Kitchen details unavailable</h1><Link href="/kitchens">Browse kitchens</Link></main>;
  const [[kitchen], { offers, now }, bookingOpen, [contact]] = data;
  if (!kitchen) notFound();
  const menu = offers.filter(offer => offer.kitchen.id === id);
  return <main><nav aria-label="Kitchen navigation"><Link href="/kitchens">All kitchens</Link><Link href="/explore">Explore meals</Link></nav>
    <header className="marketplace-heading"><h1>{kitchen.name}</h1><p>{kitchen.locality} · Pickup</p></header>
    {contact && <ContactLinks kitchenId={kitchen.id} {...contact} />}
    <section aria-labelledby="kitchen-menu"><h2 id="kitchen-menu">Upcoming menu</h2>
      {menu.length ? <div className="market-grid">{menu.map(offer => <MealCard key={offer.id} offer={offer} now={now} bookingOpen={bookingOpen} />)}</div>
        : <p className="market-empty">No upcoming meals are listed. <Link href="/explore">Browse all meals</Link>.</p>}
    </section>
  </main>;
}
