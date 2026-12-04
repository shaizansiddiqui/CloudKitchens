import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { catalogueAccess, money, pickupDate, pickupTime, supabase } from "../catalogue/data";
import { requestBooking } from "../bookings/actions";
import { BookingSignIn } from "../bookings/views";
import { liveBookingEnabled, loadPublicOffer, isOfferId } from "../meals/data";
import { preorderIssue } from "../cart/availability";
import { SubmitButton } from "../submit-button";

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ error?: string; key?: string }> }) {
  const jar = await cookies();
  const id = jar.get("ck_cart")?.value;
  const quantity = Math.max(1, Math.min(20, Number(jar.get("ck_cart_quantity")?.value) || 1));
  const cartKey = jar.get("ck_cart_key")?.value;
  if (!id || !isOfferId(id)) redirect("/cart");
  const [{ offer, now }, enabled, access, { error, key }] = await Promise.all([loadPublicOffer(id), liveBookingEnabled(), catalogueAccess(), searchParams]);
  if (access && cartKey && isOfferId(cartKey)) {
    const [submitted] = await supabase<{ id: string }[]>(
      `/rest/v1/bookings?select=id&student_id=eq.${access.id}&offer_id=eq.${id}&request_key=eq.${cartKey}`,
      access.token,
    );
    if (submitted) redirect(`/bookings/${submitted.id}`);
  }
  if (!offer || offer.price_paise === null || offer.total_paise === null) redirect("/cart");
  const issue = preorderIssue(offer, quantity, now, enabled);
  const available = !issue;
  return <main className="narrow-page"><nav><Link href="/cart">Back to cart</Link></nav><header className="marketplace-heading"><h1>Review your preorder</h1></header>
    <section className="card"><h2>{offer.meal.name}</h2><p>{offer.kitchen.name} · {quantity} {quantity === 1 ? "serving" : "servings"}</p>
      <dl className="checkout-lines">
        <div><dt>Meal</dt><dd>{money.format(offer.price_paise * quantity / 100)}</dd></div>
        <div><dt>Pickup fees</dt><dd>{money.format(offer.fee_paise * quantity / 100)}</dd></div>
        <div><dt>Total</dt><dd><strong>{money.format(offer.total_paise * quantity / 100)}</strong></dd></div>
      </dl>
      <div className="pickup-ticket">
        <p><strong>Pickup</strong> · {offer.pickup_location}</p>
        <p>{pickupDate.format(new Date(offer.pickup_starts_at))}–{pickupTime.format(new Date(offer.pickup_ends_at))} IST</p>
      </div>
      <p>Wait for the kitchen to confirm before travelling. Payment is arranged at pickup.</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {issue && <p className="notice" role="status">{issue} <Link href="/cart">Return to cart</Link>.</p>}
      {available && !access && <BookingSignIn path="/checkout" />}
      {available && access && (access.admin || access.kitchens.length > 0) && <p>Use a student account to request this preorder.</p>}
      {available && access && !access.admin && !access.kitchens.length && <form action={requestBooking.bind(null, offer.id, cartKey && isOfferId(cartKey) ? cartKey : key && isOfferId(key) ? key : randomUUID(), {
        price: offer.price_paise, fee: offer.fee_paise, location: offer.pickup_location,
        start: offer.pickup_starts_at, end: offer.pickup_ends_at, cutoff: offer.booking_cutoff_at, quantity,
      })}>
        <label>Pickup name<input name="handoff_name" required maxLength={100} autoComplete="name" /></label>
        <input type="hidden" name="source" value="checkout" />
        <SubmitButton>Request preorder</SubmitButton>
      </form>}
    </section>
  </main>;
}
