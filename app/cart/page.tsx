import { cartQuantity } from "./quantity";
import Link from "next/link";
import { cookies } from "next/headers";
import { configured, money, pickupDate } from "../catalogue/data";
import { mealFulfillment } from "../fulfillment/options";
import { isOfferId, liveBookingEnabled, loadPublicOffer } from "../meals/data";
import { SubmitButton } from "../submit-button";
import { clearCart, selectMeal } from "./actions";
import { preorderIssue } from "./availability";

export default async function CartPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const jar = await cookies();
  const id = jar.get("ck_cart")?.value;
  const storedQuantity = cartQuantity(jar.get("ck_cart_quantity")?.value);
  const quantity = storedQuantity ?? 1;
  const key = jar.get("ck_cart_key")?.value;
  const { error } = await searchParams;
  const result = id && configured() ? await Promise.all([loadPublicOffer(id), liveBookingEnabled()]).catch(() => null) : undefined;
  const offer = result?.[0].offer;
  const fulfillment = offer ? await mealFulfillment(offer.id) : null;
  const issue = offer && result ? preorderIssue(offer, quantity, result[0].now, result[1])
    ?? (!fulfillment?.options.length ? "No service windows are available for this meal."
      : !storedQuantity || !key || !isOfferId(key) ? "Confirm your serving count with Update quantity before checking out." : null) : null;
  const canUpdate = offer && result && Boolean(fulfillment?.options.length) && !preorderIssue(offer, 1, result[0].now, result[1]);
  return <main className="narrow-page"><header className="marketplace-heading"><h1>Your cart</h1></header>{error === "quantity" && <p className="notice notice-error" role="alert">Choose between 1 and 20 servings.</p>}
    {error === "changed" && <p className="notice" role="alert">Your cart or account changed. Review your cart before placing a new order. <Link href="/bookings">Check existing bookings</Link>.</p>}
    {result === null ? <p className="notice">Could not load your cart. <Link href="/cart">Try again</Link>.</p>
      : !offer ? <p className="market-empty">{id ? "The selected offer is no longer available." : "Your cart is empty."} <Link href="/explore">Explore meals</Link>.</p>
      : <section className="card">
        <h2>{offer.meal.name}</h2><p>{offer.kitchen.name} · {quantity} {quantity === 1 ? "serving" : "servings"}</p>
        {fulfillment?.configured ? <>
          <p><strong>{offer.price_paise === null ? "Price unavailable" : money.format(offer.price_paise * quantity / 100) + " meal subtotal"}</strong></p>
          <p>Choose your service and review its charge at checkout.</p>
        </> : <>
          <p className="pickup-ticket">{pickupDate.format(new Date(offer.pickup_starts_at))} IST · {offer.pickup_location}</p>
          <p><strong>{offer.total_paise === null ? "Price unavailable" : money.format(offer.total_paise * quantity / 100)}</strong></p>
        </>}
        {issue && <p className="notice" role="status">{issue}</p>}
        {canUpdate && <form action={selectMeal.bind(null, offer.id)}>
          <label>Servings<input name="quantity" type="number" min={1} max={Math.min(20, offer.servings_remaining)} defaultValue={quantity} required /></label>
          <SubmitButton className="secondary-button">Update quantity</SubmitButton>
        </form>}
        <div className="hero-actions">
          {issue ? <Link className="primary-link" href="/explore">Explore meals</Link>
            : <Link className="primary-link" href="/checkout">Review preorder</Link>}
          <Link href={`/meals/${offer.id}`}>View meal</Link>
        </div>
      </section>}
    {id && <form action={clearCart}><SubmitButton className="secondary-button">Remove meal</SubmitButton></form>}
  </main>;
}
