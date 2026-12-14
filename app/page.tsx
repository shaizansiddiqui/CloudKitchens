import { Suspense } from "react";
import { pageMetadata } from "./seo";
import Image from "next/image";
import Link from "next/link";
import { configured } from "./catalogue/data";
import { HeroLens } from "./hero-lens";
import { HeroLocation } from "./hero-location";
import { NearbyKitchens } from "./kitchens/nearby-kitchens";
import { InterfaceIcon } from "./interface-icon";
import { MealCard } from "./meals/meal-card";
import { liveBookingEnabled, loadPublicOffers } from "./meals/data";

export const metadata = pageMetadata("/");

export const dynamic = "force-dynamic";

const filters = [
  ["Open dinner slots", "/explore?available=yes"],
  ["Biryani", "/explore?q=biryani"],
  ["Up to ₹60", "/explore?budget=60&sort=price"],
  ["Up to ₹100", "/explore?budget=100&sort=price"],
  ["Tiffin dabbas", "/tiffin"],
];
const features = [
  { icon: "kitchen", title: "Local kitchen menus", benefit: "Find home-style dishes from kitchens around AMU.", href: "/kitchens" },
  { icon: "wallet", title: "Budget filters", benefit: "Set a maximum total so dinner fits what you planned to spend.", href: "/explore?sort=price" },
  { icon: "pin", title: "Pickup areas", benefit: "Filter by neighbourhood to find a stop along your usual route.", href: "#meal-search" },
  { icon: "orders", title: "Meal details", benefit: "Check serving sizes and any ingredient or allergen notes before you choose.", href: "/explore" },
  { icon: "clock", title: "Pickup windows and status", benefit: "Plan when to collect and check that the kitchen has confirmed before heading out.", href: "/how-it-works" },
  { icon: "tiffin", title: "Monthly tiffin listings", benefit: "Compare plans and contact a kitchen directly if you want a regular dinner option.", href: "/tiffin" },
] as const;

const steps = [
  ["Choose a dinner", "Check the price, pickup point and time on the listing."],
  ["Request a serving", "Sign in and enter the name you’ll give at pickup."],
  ["Check for confirmation", "Open My bookings and wait for the kitchen to confirm before you leave."],
  ["Pick up your meal", "Go during your confirmed window and give the kitchen your pickup name."],
];

const faqs = [
  ["Do I need an account to see the menu?", "Anyone can browse. Sign in when you’re ready to request a serving."],
  ["Does sending a request confirm my dinner?", "The kitchen needs to accept it first. My bookings shows your status and the response deadline."],
  ["Does Homefin deliver to hostels?", "Homefin uses scheduled pickup. Check the pickup address and time on the meal listing before you request it."],
  ["What if I have a food allergy?", "Read the ingredients and allergen notes on the meal page. If details are missing, confirm them with the kitchen before ordering."],
  ["What if I can’t pick up my dinner?", "Open My bookings to see whether you can still cancel online. After the cutoff, use Get help with this booking."],
  ["Why can’t I request a meal?", "The meal may have sold out or passed its booking cutoff. If bookings are paused, you can still browse and manage any existing bookings."],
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
        <Image src="/campus/bab-e-syed-hd.webp" alt="" fill sizes="100vw" className="campus-gate" />
        <div className="campus-container campus-hero-layout">
          <div className="campus-hero-copy">
            <h1 className="campus-hero-title" id="hero-heading">A dinner that tastes like home, without the last-minute scramble.</h1>
            <p>Find home-style meals near AMU and see the price, pickup point and time before you request a serving.</p>
            <Link className="campus-button" href="/explore">Browse dinners <InterfaceIcon name="arrow" /></Link>
            <HeroLocation />
          </div>
          <figure className="campus-dinner-photo">
            <Image src="/food/home-thali-cutout.webp" alt="A thali with dal, rice, chapati and vegetables" fill preload sizes="(max-width: 760px) 288px, (max-width: 1050px) 42vw, 464px" />
          </figure>
        </div>
        <HeroLens />
      </section>

      <section className="campus-section campus-menu" aria-labelledby="featured">
        <div className="campus-container">
          <div className="campus-section-heading">
            <div><h2 id="featured">Upcoming Meals</h2><p>See what local kitchens are listing next, with prices and pickup times on each meal.</p></div>
            <Link href="/explore">View all meals <InterfaceIcon name="arrow" /></Link>
          </div>
          <form id="meal-search" action="/explore" className="campus-search" aria-label="Find campus meals">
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
          <nav className="campus-filters" aria-label="Quick meal filters">
            {filters.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
          </nav>
          <Suspense fallback={<p className="campus-empty" role="status">Loading listed meals…</p>}>
            <HomeCatalogue catalogue={catalogue} />
          </Suspense>
        </div>
      </section>

      <section className="campus-section campus-problem" aria-labelledby="dinner-problem">
        <div className="campus-container campus-story-split">
          <h2 id="dinner-problem">Dinner is one more thing to figure out after class.</h2>
          <p>When a lecture runs late, even finding out what’s still available takes time. Calling around for a menu, stretching your budget when the price changes, or walking over to find dinner has sold out all cut into the evening you had planned.</p>
        </div>
      </section>

      <section className="campus-section" aria-labelledby="why-homefin">
        <div className="campus-container campus-story-split">
          <div>
            <h2 id="why-homefin">Plan dinner around your day with Homefin.</h2>
            <p>Compare what’s cooking near campus before you decide where to go.</p>
          </div>
          <ul className="campus-feature-list">
            {features.map(({ icon, title, benefit, href }) => (
              <li key={title}>
                <span className="campus-tile"><InterfaceIcon name={icon} /></span>
                <div><h3><Link href={href}>{title}</Link></h3><p>{benefit}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="campus-section campus-pickup" aria-labelledby="pickup">
        <div className="campus-container">
          <h2 id="pickup">How dinner pickup works</h2>
          <ol className="campus-steps">{steps.map(([title, description], index) => (
            <li key={title}><span aria-hidden="true">{index + 1}</span><h3>{title}</h3><p>{description}</p></li>
          ))}</ol>
          <p><Link href="/how-it-works">Read the pickup guide</Link></p>
        </div>
      </section>

      <section className="campus-section" aria-labelledby="home-faq">
        <div className="campus-container campus-story-split">
          <div><h2 id="home-faq">Questions before you order?</h2><Link href="/help">Visit help and support</Link></div>
          <div className="campus-faq">
            {faqs.map(([question, answer]) => (
              <details key={question}><summary>{question}</summary><p>{answer}</p></details>
            ))}
          </div>
        </div>
      </section>

      <section className="campus-section campus-close" aria-labelledby="dinner-cta">
        <div className="campus-container">
          <h2 id="dinner-cta">Make a plan for dinner before you leave class.</h2>
          <Link className="campus-button" href="/explore">Browse dinners <InterfaceIcon name="arrow" /></Link>
        </div>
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
      {catalogue && !catalogue[1] && <p className="notice booking-paused">Preorders are paused. You can still browse current offers.</p>}
      {!catalogue ? <p className="campus-empty">The meal catalogue is unavailable right now. <Link href="/explore">Try the catalogue</Link>.</p>
        : !offers.length ? <p className="campus-empty">No meals are currently listed. Check back for upcoming pickup times.</p>
        : <div className="campus-grid">{offers.slice(0, 3).map(offer => <MealCard key={offer.id} offer={offer} now={catalogue[0].now} bookingOpen={catalogue[1]} />)}</div>}

      <section className="campus-listed-kitchens" aria-labelledby="kitchens">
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
      </section>
    </>
  );
}
