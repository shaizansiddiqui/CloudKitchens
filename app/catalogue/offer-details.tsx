import { approvedPhotoUrl } from "./photo-url";
import Image from "next/image";
import { money, type Offer, pickupDate, pickupTime } from "./data";

const displayMoney = (paise: number) => money.format(paise / 100);

export function totalPrice(offer: Offer) {
  return offer.total_paise === null ? "Price unavailable" : displayMoney(offer.total_paise);
}

export function availability(offer: Offer, now: number, bookingOpen = true) {
  if (Date.parse(offer.pickup_ends_at) <= now) return "Pickup ended";
  if (offer.sales_paused) return "Sales paused";
  if (offer.servings_remaining === 0) return "Sold out";
  if (offer.booking_opens_at && Date.parse(offer.booking_opens_at) > now) return `Opens ${pickupTime.format(new Date(offer.booking_opens_at))} IST`;
  if (Date.parse(offer.booking_cutoff_at) <= now) return "Booking closed";
  if (offer.price_paise === null) return "Booking requires a listed price";
  return bookingOpen ? `${offer.servings_remaining} available` : "Booking paused";
}

export function offerFields(offer: Offer, now: number, reviewCount?: number | null, bookingOpen = true) {
  const { meal } = offer;
  return [
    { label: "Total price", lines: [
      totalPrice(offer),
      `Meal ${offer.price_paise === null ? "price unknown" : displayMoney(offer.price_paise)} · Fee ${displayMoney(offer.fee_paise)}`,
    ] },
    { label: "Contents", lines: [meal.contents] },
    { label: "Portion", lines: [meal.portion] },
    { label: "Dietary information", lines: [meal.dietary_notes ?? "Unknown"] },
    { label: "Allergens", lines: [meal.allergen_notes ?? "Unknown"] },
    { label: "Pickup", lines: [
      offer.pickup_location,
      `${pickupDate.format(new Date(offer.pickup_starts_at))}–${pickupTime.format(new Date(offer.pickup_ends_at))} IST`,
    ] },
    { label: "Availability", lines: [`${availability(offer, now, bookingOpen)} · Capacity ${offer.capacity}`] },
    { label: "Booking cutoff", lines: [`${pickupDate.format(new Date(offer.booking_cutoff_at))} IST`] },
    ...(reviewCount === undefined ? [] : [{ label: "Review count", lines: [reviewCount?.toString() ?? "Unavailable"] }]),
  ];
}

export function OfferDetails({ offer, now, reviewCount, bookingOpen }: { offer: Offer; now: number; reviewCount?: number | null; bookingOpen?: boolean }) {
  return (
    <dl className="offer-details">
      {offerFields(offer, now, reviewCount, bookingOpen).map(({ label, lines }) => (
        <div key={label} className={label === "Pickup" ? "pickup-ticket" : undefined}>
          <dt>{label}</dt>
          {lines.map((line, index) => <dd key={index}>{line}</dd>)}
        </div>
      ))}
    </dl>
  );
}


export function OfferPhoto({ offer }: { offer: Offer }) {
  const photo = offer.photo_url && approvedPhotoUrl(offer.photo_url);
  if (!photo) return null;
  return (
    <Image
      className="offer-photo" src={photo} alt={offer.meal.name}
      width={800} height={480} unoptimized referrerPolicy="no-referrer"
    />
  );
}
