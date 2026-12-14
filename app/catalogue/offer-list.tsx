import Link from "next/link";
import { manageCatalogue } from "./actions";
import { SubmitButton } from "../submit-button";
import { pickupTime, type Offer } from "./data";
import { totalPrice } from "./offer-details";
import { StatusChip } from "./workspace";

export function OfferList({ offers, admin = false, approvalTime }: {
  offers: Offer[]; admin?: boolean; approvalTime?: number;
}) {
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
          {admin ? <div>
            <Link href={`/admin/offers/${offer.id}`}>Review details</Link>
            {approvalTime !== undefined && offer.status === "pending" && !offer.kitchen.suspended && Date.parse(offer.pickup_ends_at) > approvalTime
              && <form action={manageCatalogue}>
                <input type="hidden" name="workspace" value="/admin/offers" />
                <input type="hidden" name="expected_photo" value={offer.photo_url ?? ""} />
                <input type="hidden" name="offer_id" value={offer.id} />
                <SubmitButton name="operation" value="publish">Approve and publish</SubmitButton>
              </form>}
          </div>
            : offer.status === "draft" ? <Link href={`/kitchen/offers/${offer.id}/edit`}>Edit draft</Link>
            : <Link href={`/kitchen/offers/${offer.id}/edit`}>Edit offer</Link>}
        </li>
      ))}
    </ul>
  );
}
