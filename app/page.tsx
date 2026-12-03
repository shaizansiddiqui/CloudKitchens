import Image from "next/image";
import Link from "next/link";
import { configured } from "./catalogue/data";
import { NearbyKitchens } from "./kitchens/nearby-kitchens";
import { InterfaceIcon } from "./interface-icon";
import { MealCard } from "./meals/meal-card";
import { liveBookingEnabled, loadPublicOffers } from "./meals/data";

export const dynamic = "force-dynamic";

const hubs = ["Shamshad Market", "Medical Road", "Purani Chungi", "Sir Syed Nagar"];
const filters = [
  ["Open Dinner Slots", "/explore?available=yes"],
  ["Biryani", "/explore?q=biryani"],
  ["Up to ₹60", "/explore?budget=60&sort=price"],
  ["Up to ₹100", "/explore?budget=100&sort=price"],
  ["Tiffin Dabbas", "/tiffin"],
];
const steps = [
  ["Browse Aaj Ka Menu", "Explore home-style meals from local kitchens and check the portion, ingredients, and full price."],
  ["Pick Your Pickup Point", "Select a listed pickup window and check the location before you place your request."],
  ["Collect Your Meal", "Once the kitchen confirms, head to the listed pickup point during your selected window."],
];

export default async function HomePage() {
  const catalogue = configured() ? await Promise.all([loadPublicOffers(), liveBookingEnabled()]).catch(() => null) : null;
  const offers = catalogue?.[0].offers ?? [];
  const localities = [...new Set(offers.map(offer => offer.kitchen.locality))].sort();
  const kitchens = [...new Map(offers.map(offer => [offer.kitchen.id, offer.kitchen])).values()];

  return (
    <main className="campus-home">
      <section className="campus-hero" aria-labelledby="hero-heading">
        <Image src="/campus/bab-e-syed.png" alt="" fill preload unoptimized sizes="100vw" className="campus-gate" />
        <div className="campus-container campus-hero-layout">
          <div className="campus-hero-copy">
            <p className="campus-hero-label"><span aria-hidden="true" /> Made for Aligarians <b aria-hidden="true">·</b> <span lang="ur">بَابُ السَّيِّدْ</span></p>
            <h1 id="hero-heading">Ghar ka swaad, campus ke paas.</h1>
            <p className="campus-urdu" lang="ur">گھر کا کھانا · علی گڑھ کی تہذیب و روایت</p>
            <p>Discover freshly prepared, homestyle dinners from family kitchens and mess services around AMU. Find an evening pickup slot that fits your campus routine.</p>
            <form action="/explore" className="campus-search" aria-label="Find campus meals">
              <label className="campus-location">
                <InterfaceIcon name="pin" />
                <span className="visually-hidden">Pickup area</span>
                <select name="locality">
                  <option value="">All pickup areas</option>
                  {localities.map(value => <option key={value}>{value}</option>)}
                </select>
              </label>
              <label><span className="visually-hidden">Meal or kitchen</span><input type="search" name="q" placeholder="Search biryani, dal, paneer…" /></label>
              <button className="campus-button" type="submit">Find Meals <InterfaceIcon name="arrow" /></button>
            </form>
            <ul className="campus-hero-notes">
              <li><InterfaceIcon name="clock" /> Evening pickup slots</li>
              <li><InterfaceIcon name="kitchen" /> Local home cooks</li>
              <li><InterfaceIcon name="wallet" /> Full price upfront</li>
            </ul>
          </div>
          <div className="campus-hero-feature">
            <figure className="campus-arch">
              <Image src="/food/home-thali.webp" alt="Home-style thali with dal, rice, chapati and vegetables" fill sizes="(max-width: 760px) 80vw, 380px" />
              <figcaption><strong>Tonight&apos;s Dastarkhwan</strong><span>Home-style meals around Bab-e-Syed</span></figcaption>
            </figure>
            <span className="campus-feature-tag">AMU Tradition</span>
          </div>
        </div>
      </section>

      <nav className="campus-filter-bar" aria-label="Quick meal filters">
        <div className="campus-container campus-filter-layout">
          <div className="campus-filters"><strong>Filters</strong>{filters.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}</div>
          <div className="campus-hubs"><strong>Hubs</strong>{hubs.map(hub => <Link key={hub} href={`/explore?q=${encodeURIComponent(hub)}`}>{hub}</Link>)}</div>
        </div>
      </nav>

      <section className="campus-section campus-menu" aria-labelledby="featured">
        <div className="campus-container">
          <div className="campus-section-heading">
            <div><div className="campus-label">Bab-e-Syed &amp; Campus Perimeter <span lang="ur">تازہ دسترخوان</span></div><h2 id="featured">Aaj Ka Menu <span lang="hi">· आज का खाना</span></h2><p>Fresh dinner batches from local Aligarh kitchens for campus pickup.</p></div>
            <Link href="/explore">View all meals <InterfaceIcon name="arrow" /></Link>
          </div>
          {catalogue && !catalogue[1] && <p className="notice booking-paused">Preorders are paused. You can still browse current offers.</p>}
          {!catalogue ? <p className="campus-empty">The meal catalogue is unavailable right now. <Link href="/explore">Try the catalogue</Link>.</p>
            : !offers.length ? <p className="campus-empty">No meals are currently listed. Check back for upcoming pickup times.</p>
            : <div className="campus-grid">{offers.slice(0, 3).map(offer => <MealCard key={offer.id} offer={offer} now={catalogue[0].now} bookingOpen={catalogue[1]} />)}</div>}
        </div>
      </section>

      <div className="campus-section campus-warm">
        <div className="campus-container campus-promos">
          <section className="campus-panel">
            <span className="campus-tile"><InterfaceIcon name="wallet" /></span>
            <h2>Student Pocket-Friendly</h2>
            <p className="campus-urdu" lang="ur">طالب علموں کے بجٹ کے مطابق معیاری کھانا</p>
            <p>Find hearty meals for a student budget. Filter by the full listed price, including pickup fees.</p>
            <div className="campus-filters"><Link href="/explore?budget=60">Up to ₹60</Link><Link href="/explore?budget=100">Up to ₹100</Link></div>
          </section>
          <section className="campus-panel campus-panel-dark">
            <span className="campus-tile"><InterfaceIcon name="tiffin" /></span>
            <h2>Monthly Hostel Tiffin (Dabba)</h2>
            <p className="campus-urdu" lang="ur">ماہانہ ٹفن سروس · ہاسٹل کے لیے موزوں</p>
            <p>Compare recurring meal plans from local kitchens and find a dabba that fits your routine.</p>
            <Link className="campus-button campus-button-gold" href="/tiffin">Browse Dabba Subscriptions <InterfaceIcon name="arrow" /></Link>
          </section>
        </div>
      </div>

      <section className="campus-section" aria-labelledby="kitchens">
        <div className="campus-container">
          <div className="campus-section-heading">
            <div><div className="campus-label">Campus Cooks <span lang="ur">مقامی باورچی خانے</span></div><h2 id="kitchens">Kitchens Around AMU</h2><p>Explore menus from family kitchens and mess services around campus.</p></div>
            <Link href="/kitchens">Explore kitchens <InterfaceIcon name="arrow" /></Link>
          </div>
          {kitchens.length ? <NearbyKitchens className="campus-grid" limit={3} cards={kitchens.map(kitchen => ({
            id: kitchen.id,
            locality: kitchen.locality,
            content: <article className="campus-panel campus-kitchen">
              <span className="campus-tile"><InterfaceIcon name="kitchen" /></span>
              <h3>{kitchen.name}</h3><p>{kitchen.locality}</p>
              <Link href={`/kitchens/${kitchen.id}`}>View menu <InterfaceIcon name="arrow" /></Link>
            </article>,
          }))} /> : <p className="campus-empty">Kitchens with upcoming meals appear here.</p>}
        </div>
      </section>

      <section className="campus-section campus-pickup" aria-labelledby="pickup">
        <div className="campus-container">
          <div className="campus-pickup-heading"><h2 id="pickup">How Campus Pickup Works</h2><p className="campus-urdu" lang="ur">آسان اور تیز رفتار سروس · ہاسٹل کے اوقات کے مطابق</p></div>
          <ol className="campus-grid">{steps.map(([title, description], index) => <li key={title}><span aria-hidden="true">{index + 1}</span><h3>{title}</h3><p>{description}</p></li>)}</ol>
        </div>
      </section>

      <section className="campus-section campus-warm" aria-labelledby="partner">
        <div className="campus-container"><div className="campus-partner">
          <div><h2 id="partner">Cook for AMU Students</h2><p>Run a home kitchen, mess or tiffin service in Aligarh? Apply to serve ghar ka khana to students around campus.</p></div>
          <Link className="campus-button campus-button-gold" href="/partner">Register Your Kitchen <InterfaceIcon name="kitchen" /></Link>
        </div></div>
      </section>
    </main>
  );
}
