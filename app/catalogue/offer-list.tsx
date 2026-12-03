import Link from "next/link";
import { pickupTime, type Offer } from "./data";
import { totalPrice } from "./offer-details";
import { StatusChip } from "./workspace";

export function OfferList({ offers, admin = false }: { offers: Offer[]; admin?: boolean }) {
  if (!offers.length) return <p className="card">No offers match this view.</p>;
  return (
    <ul className="workspace-offers">
      {offers.map(offer => (
        <li key={offer.id} className="card offer-row">
          <div><h2>{offer.meal.name}</h2><p>{offer.kitchen.name} · {offer.kitchen.locality}</p></div>
          <div><time dateTime={offer.service_date}>{new Intl.DateTimeFormat("en-IN", {
            dateStyle: "medium", timeZone: "Asia/Kolkata",
          }).format(new Date(offer.service_date))}</time>
          <p>{pickupTime.formatRange(new Date(offer.pickup_starts_at), new Date(offer.pickup_ends_at))} IST</p></div>
          <div><strong>{totalPrice(offer)}</strong><p>{offer.capacity} servings</p></div>
          <StatusChip status={offer.status} />
          {admin ? <Link href={`/admin/offers/${offer.id}`}>Review offer</Link>
            : offer.status === "draft" ? <Link href={`/kitchen/offers/${offer.id}/edit`}>Edit draft</Link>
            : <Link href={`/kitchen/offers/${offer.id}/edit`}>View submission</Link>}
        </li>
      ))}
    </ul>
  );
}
