import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Help and support" };

export default function HelpPage() {
  return (
    <main className="guide-page">
      <h1>Help &amp; support</h1>
      <p>For a pickup delay, cancellation, or another booking issue, open the booking and select <strong>Get help with this booking</strong>. Marketplace support receives the request with the booking attached.</p>
      <p className="guide-action"><Link className="primary-link" href="/bookings">Open My bookings</Link></p>
      <section className="card" id="contact" aria-labelledby="contact-heading">
        <h2 id="contact-heading">Contact us</h2>
        <dl className="offer-details">
          <div><dt>Mobile</dt><dd><a href="tel:+917895343834">+91 78953 43834</a></dd></div>
          <div><dt>Email</dt><dd><a href="mailto:mehmannawazi4u@gmail.com">mehmannawazi4u@gmail.com</a></dd></div>
          <div><dt>Address</dt><dd>Hamdard Nagar B Jamalpur, Aligarh</dd></div>
        </dl>
      </section>
      <section className="help-questions" aria-labelledby="help-questions">
        <h2 id="help-questions">Common questions</h2>
        <details><summary>Is my dinner confirmed?</summary><p>A requested booking is waiting for the kitchen. Check My bookings for confirmation and your response deadline.</p></details>
        <details><summary>Can I cancel my booking?</summary><p>Open the booking to see whether online cancellation is available. After the cutoff, use the booking’s support form.</p></details>
        <details><summary>Why can’t I request a meal?</summary><p>An offer may have sold out or passed its booking cutoff. When marketplace booking is paused, you can still browse offers and manage existing bookings.</p></details>
        <details><summary>How do I get back into my account?</summary><p><Link href="/auth?mode=recover">Request a password reset code</Link> using the email address on your account.</p></details>
      </section>
    </main>
  );
}
