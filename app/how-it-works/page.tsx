import { pageMetadata, publicPages } from "../seo";
import { Breadcrumbs } from "../breadcrumbs";
import Link from "next/link";

export const metadata = pageMetadata("/how-it-works");

export default function HowItWorksPage() {
  return (
    <main className="guide-page">
      <Breadcrumbs items={[{ label: publicPages["/how-it-works"][0], path: "/how-it-works" }]} />
      <h1>How dinner pickup works</h1>
      <p>Find a dinner near campus, request a serving, then pick it up during the kitchen’s listed window.</p>
      <ol className="guide-steps">
        <li><h2>Choose a dinner</h2><p>Browse by neighbourhood and service date. Compare prices, pickup points, and dietary details before choosing an offer.</p></li>
        <li><h2>Request a serving</h2><p>Sign in, check the total and pickup details, and enter the name you’ll use at the counter.</p></li>
        <li><h2>Wait for confirmation</h2><p>A request holds a serving while the kitchen responds. Check the response deadline and status in My bookings before heading out.</p></li>
        <li><h2>Collect your dinner</h2><p>Go to the pickup point during your confirmed window and give the kitchen your pickup name.</p></li>
      </ol>
      <div className="booking-actions"><Link className="primary-link" href="/explore">Browse dinners</Link><Link href="/help">Get help with a booking</Link></div>
      <p>Written by the <Link href="/about#author-heading">Homefin team</Link>.</p>
    </main>
  );
}
