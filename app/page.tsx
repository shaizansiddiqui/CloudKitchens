import { Suspense } from "react";
import { pageMetadata } from "./seo";
import Image from "next/image";
import Link from "next/link";
import { configured } from "./catalogue/data";
import { HeroLocation } from "./hero-location";
import { HeroLens } from "./hero-lens";
import { NearbyKitchens } from "./kitchens/nearby-kitchens";
import { InterfaceIcon } from "./interface-icon";
import { MealCard } from "./meals/meal-card";
import { liveBookingEnabled, loadPublicOffers } from "./meals/data";

export const metadata = pageMetadata("/");

export const dynamic = "force-dynamic";

const hubs = ["Shamshad Market", "Medical Road", "Purani Chungi", "Sir Syed Nagar"];
const filters = [
  ["Open dinner slots", "/explore?available=yes"],
  ["Biryani", "/explore?q=biryani"],
  ["Up to ₹60", "/explore?budget=60&sort=price"],
  ["Up to ₹100", "/explore?budget=100&sort=price"],
  ["Tiffin dabbas", "/tiffin"],
];
const steps = [
  ["Browse Aaj Ka Menu", "Explore home-style meals from local kitchens and check the portion, ingredients, and full price."],
  ["Pick Your Pickup Point", "Select a listed pickup window and check the location before you place your request."],
  ["Collect Your Meal", "Once the kitchen confirms, head to the listed pickup point during your selected window."],
];

async function loadHomeCatalogue() {
  return configured() ? Promise.all([loadPublicOffers(), liveBookingEnabled().catch(() => false)]).catch(() => null) : null;
}

async function PickupOptions({ catalogue }: { catalogue: ReturnType<typeof loadHomeCatalogue> }) {
  const data = await catalogue;
  const localities = [...new Set(data?.[0].offers.map(offer => offer.kitchen.locality))].sort();
  return localities.map(value => <option key={value}>{value}</option>);
}

export default function HomePage() {
  const catalogue = loadHomeCatalogue();

  return (
    <main className="campus-home">
      <section className="campus-hero" aria-labelledby="hero-heading">
        <Image src="/campus/bab-e-syed-hd.webp" alt="" fill preload sizes="100vw" className="campus-gate" />
        <div className="campus-container campus-hero-layout">
          <div className="campus-hero-copy">
            <HeroLocation />
            <h1 className="campus-hero-title" id="hero-heading">Ghar ka swaad,<br /> campus ke paas</h1>
            <p>Home-style dinners from local kitchens, ready for pickup near AMU</p>
            <p className="campus-urdu" lang="ur" dir="rtl">گھر کا کھانا · علی گڑھ کی تہذیب و روایت</p>
          </div>
          <form action="/explore" className="campus-search" aria-label="Find campus meals">
            <label className="campus-search-field">
              <InterfaceIcon name="pin" />
              <span className="visually-hidden">Pickup area</span>
              <select name="locality">
                <option value="">All pickup areas</option>
                <Suspense fallback={null}><PickupOptions catalogue={catalogue} /></Suspense>
              </select>
            </label>
            <label className="campus-search-field">
              <InterfaceIcon name="search" />
              <span className="visually-hidden">Meal or kitchen</span>
              <input type="search" name="q" placeholder="Meals or kitchens" />
            </label>
            <button className="campus-button" type="submit">Find meals</button>
          </form>
          <div className="campus-choices">
            <Link className="campus-choice" href="/explore">
              <div>
                <h2>Dinner pickup</h2>
                <p>Choose a meal and an evening pickup slot</p>
                <span className="campus-choice-action">Browse meals <InterfaceIcon name="arrow" /></span>
              </div>
              <div className="campus-choice-photo"><Image src="/food/home-thali.webp" alt="A thali with dal, rice, chapati and vegetables" fill sizes="(max-width: 760px) 40vw, 210px" /></div>
            </Link>
            <Link className="campus-choice" href="/tiffin">
              <div>
                <h2>Monthly tiffin</h2>
                <p>Compare dabba plans from nearby kitchens</p>
                <span className="campus-choice-action">Browse plans <InterfaceIcon name="arrow" /></span>
              </div>
              <div className="campus-choice-photo"><Image src="/food/tiffin-dabba.webp" alt="A stacked stainless-steel tiffin carrier" fill sizes="(max-width: 760px) 40vw, 210px" /></div>
            </Link>
          </div>
        </div>
        <HeroLens />
      </section>

      <nav className="campus-filter-bar" aria-label="Quick meal filters">
        <div className="campus-container campus-filter-layout">
          <div className="campus-filters">{filters.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}</div>
        </div>
      </nav>

      <Suspense fallback={<div className="campus-live-placeholder" role="status"><span className="visually-hidden">Loading meals and kitchens</span></div>}>
        <HomeCatalogue catalogue={catalogue} />
      </Suspense>

      <section className="campus-section" aria-labelledby="pickup-areas">
        <div className="campus-container">
          <div className="campus-section-heading">
            <div><h2 id="pickup-areas">Find meals by pickup area</h2><p>Look for a pickup point on your route around campus.</p></div>
          </div>
          <div className="campus-hubs">
            {hubs.map(hub => <Link key={hub} href={`/explore?q=${encodeURIComponent(hub)}`}><InterfaceIcon name="pin" />{hub}</Link>)}
          </div>
        </div>
      </section>

      <section className="campus-section campus-pickup" aria-labelledby="pickup">
        <div className="campus-container">
          <div className="campus-pickup-heading"><h2 id="pickup">How Campus Pickup Works</h2><p className="campus-urdu" lang="ur" dir="rtl">آسان اور تیز رفتار سروس · ہاسٹل کے اوقات کے مطابق</p></div>
          <ol className="campus-grid">{steps.map(([title, description], index) => <li key={title}><span aria-hidden="true">{index + 1}</span><h3>{title}</h3><p>{description}</p></li>)}</ol>
          <p><Link href="/how-it-works">Read the full pickup guide</Link></p>
        </div>
      </section>

      <section className="campus-section" aria-labelledby="partner">
        <div className="campus-container"><div className="campus-partner">
          <div><h2 id="partner">Cook for AMU Students</h2><p>Run a home kitchen, mess or tiffin service in Aligarh? Apply to serve ghar ka khana to students around campus.</p></div>
          <Link className="campus-button" href="/partner">Register your kitchen <InterfaceIcon name="kitchen" /></Link>
        </div></div>
      </section>
    </main>
  );
}


async function HomeCatalogue({ catalogue: pending }: { catalogue: ReturnType<typeof loadHomeCatalogue> }) {
  const catalogue = await pending;
  const offers = catalogue?.[0].offers ?? [];
  const kitchens = [...new Map(offers.map(offer => [offer.kitchen.id, offer.kitchen])).values()];

  return (
    <>
      <section className="campus-section campus-menu" aria-labelledby="featured">
        <div className="campus-container">
          <div className="campus-section-heading">
            <div><h2 id="featured">Aaj Ka Menu <span lang="hi">· आज का खाना</span></h2><p>Fresh dinner batches from local Aligarh kitchens for campus pickup.</p></div>
            <Link href="/explore">View all meals <InterfaceIcon name="arrow" /></Link>
          </div>
          {catalogue && !catalogue[1] && <p className="notice booking-paused">Preorders are paused. You can still browse current offers.</p>}
          {!catalogue ? <p className="campus-empty">The meal catalogue is unavailable right now. <Link href="/explore">Try the catalogue</Link>.</p>
            : !offers.length ? <p className="campus-empty">No meals are currently listed. Check back for upcoming pickup times.</p>
            : <div className="campus-grid">{offers.slice(0, 3).map(offer => <MealCard key={offer.id} offer={offer} now={catalogue[0].now} bookingOpen={catalogue[1]} />)}</div>}
        </div>
      </section>

      <section className="campus-section" aria-labelledby="kitchens">
        <div className="campus-container">
          <div className="campus-section-heading">
            <div><h2 id="kitchens">Kitchens Around AMU</h2><p>Explore menus from family kitchens and mess services around campus.</p></div>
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
    </>
  );
}
