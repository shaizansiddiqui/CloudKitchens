import type { Offer } from "../catalogue/data";

export function preorderIssue(offer: Offer, quantity: number, now: number, bookingOpen: boolean) {
  if (!bookingOpen) return "Preorders are currently paused.";
  if (offer.sales_paused) return "Orders for this meal are paused.";
  if (offer.booking_opens_at && Date.parse(offer.booking_opens_at) > now) return "Ordering for this meal opens later.";
  if (offer.price_paise === null || offer.total_paise === null) return "The total price for this meal is unavailable.";
  if (Date.parse(offer.booking_cutoff_at) <= now) return "The preorder window for this meal has closed.";
  if (offer.servings_remaining <= 0) return "This meal is sold out.";
  if (offer.servings_remaining < quantity) return "Fewer servings are available. Update the quantity to continue.";
  return null;
}
