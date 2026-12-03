import Link from "next/link";
import type { ReactNode } from "react";
import { pickupDate, pickupTime, type Offer } from "../catalogue/data";
import { availability, OfferPhoto, totalPrice } from "../catalogue/offer-details";

export function MealCard({ offer, now, bookingOpen, href, children }: {
  offer: Offer;
  now: number;
  bookingOpen: boolean;
  href?: string;
  children?: ReactNode;
}) {
  const detail = href ?? `/meals/${offer.id}`;
  return (
    <article className="card meal-card meal-listing">
      <OfferPhoto offer={offer} />
      <div className="meal-listing-heading">
        <div>
          <h3><Link href={detail}>{offer.meal.name}</Link></h3>
          <p>{offer.kitchen.name} · {offer.kitchen.locality}</p>
        </div>
        <div className="meal-listing-price">
          <strong>{totalPrice(offer)}</strong>
          {offer.total_paise !== null && <span>Total per serving</span>}
        </div>
      </div>
      <p>{offer.meal.portion}{offer.meal.dietary_notes ? " · " + offer.meal.dietary_notes : ""}</p>
      <div className="pickup-ticket">
        <p>{offer.pickup_location}</p>
        <p>{pickupDate.format(new Date(offer.pickup_starts_at))}–{pickupTime.format(new Date(offer.pickup_ends_at))} IST</p>
      </div>
      <div className="meal-listing-actions">
        <span>{availability(offer, now, bookingOpen)}</span>
        <Link href={detail} aria-label={`View ${offer.meal.name}`}>View meal</Link>
      </div>
      {children}
    </article>
  );
}
