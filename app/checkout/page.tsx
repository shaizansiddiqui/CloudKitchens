import { cartQuantity } from "../cart/quantity";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { catalogueAccess, supabase } from "../catalogue/data";
import { requestBooking } from "../bookings/actions";
import { BookingSignIn } from "../bookings/views";
import { liveBookingEnabled, loadPublicOffer, isOfferId } from "../meals/data";
import { preorderIssue } from "../cart/availability";
import { mealFulfillment } from "../fulfillment/options";
import type { SavedAddress } from "../fulfillment/data";
import { cashCollectionEnabled } from "../payments/data";
import { paymentFlags } from "../payments/flags";
import { CheckoutOptions } from "./options-form";

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const jar = await cookies();
  const id = jar.get("ck_cart")?.value;
  const quantity = cartQuantity(jar.get("ck_cart_quantity")?.value);
  const cartKey = jar.get("ck_cart_key")?.value;
  if (!id || !isOfferId(id)) redirect("/cart");
  if (!quantity || !cartKey || !isOfferId(cartKey)) redirect("/cart?error=changed");
  const [{ offer, now }, enabled, access, { error }] = await Promise.all([loadPublicOffer(id), liveBookingEnabled(), catalogueAccess(), searchParams]);
  if (access) {
    const [submitted] = await supabase<{ id: string }[]>(
      `/rest/v1/bookings?select=id&student_id=eq.${access.id}&offer_id=eq.${id}&request_key=eq.${cartKey}`,
      access.token,
    );
    if (submitted) redirect(`/bookings/${submitted.id}`);
  }
  if (!offer || offer.price_paise === null || offer.total_paise === null) redirect("/cart");
  const issue = preorderIssue(offer, quantity, now, enabled);
  const { options } = await mealFulfillment(id);
  const available = !issue && options.length > 0;
  const [addresses, cash] = await Promise.all([
    available && access && options.some(option => option.kind === "delivery")
      ? supabase<SavedAddress[]>("/rest/v1/customer_addresses?select=id,label,postal_code&order=label", access.token).catch(() => [])
      : [],
    available ? cashCollectionEnabled() : false,
  ]);
  const payment = paymentFlags();
  const student = access && !access.admin && !access.kitchens.length ? access : null;
  const action = available && student ? requestBooking.bind(
    null, offer.id, cartKey,
    { buyer: student.id, price: offer.price_paise, fee: offer.fee_paise, location: offer.pickup_location,
      start: offer.pickup_starts_at, end: offer.pickup_ends_at, cutoff: offer.booking_cutoff_at, quantity },
    options,
  ) : undefined;
  return <main className="narrow-page"><nav><Link href="/cart">Back to cart</Link></nav><header className="marketplace-heading"><h1>Review your preorder</h1></header>
    <section className="card"><h2>{offer.meal.name}</h2><p>{offer.kitchen.name} · {quantity} {quantity === 1 ? "serving" : "servings"}</p>
      <p>Wait for the kitchen to confirm your booking before travelling.</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <CheckoutOptions preferred={jar.get("ck_cart_fulfillment")?.value} options={options} addresses={addresses} quantity={quantity} price={offer.price_paise}
        online={payment.online} qr={payment.qr || payment.testQr} cash={cash} action={action} />
      {issue && <p className="notice" role="status">{issue} <Link href="/cart">Return to cart</Link>.</p>}
      {available && !access && <BookingSignIn path="/checkout" />}
      {available && access && !student && <p>Use a student account to request this preorder.</p>}
    </section>
  </main>;
}
