import { reviewPublication } from "../../../catalogue/publication";
import Link from "next/link";
import { manageCatalogue } from "../../../catalogue/actions";
import { OfferDetails, OfferPhoto, totalPrice } from "../../../catalogue/offer-details";
import { AccessDenied, StatusChip, Workspace, workspaceAccess, WorkspaceNotice, workspaceOffer } from "../../../catalogue/workspace";
import { isOfferId } from "../../../meals/data";

export default async function ReviewOffer({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const access = await workspaceAccess(true);
  const { id } = await params;
  if (!access || !isOfferId(id)) return <AccessDenied admin />;
  const { offer, now } = await workspaceOffer(access, id);
  if (!offer) return <AccessDenied admin />;
  const notice = await searchParams;
  const issue = offer.status === "pending"
    ? await reviewPublication(access.token, offer.id, offer.photo_url).catch(() => "Could not check this offer. Refresh to try again.")
    : null;
  const publishable = offer.status === "pending" && !issue;
  return (
    <Workspace admin title={offer.meal.name}>
      <WorkspaceNotice {...notice} />
      <div className="editor-layout">
        <article className="card">
          <StatusChip status={offer.status} />
          <OfferDetails offer={offer} now={now} />
          {(publishable || offer.status === "published") && <form action={manageCatalogue}>
            <input type="hidden" name="workspace" value={`/admin/offers/${id}`} />
            <input type="hidden" name="expected_photo" value={offer.photo_url ?? ""} />
            <input type="hidden" name="offer_id" value={id} />
            <button name="operation" value={publishable ? "publish" : "hide"}>{publishable ? "Approve and publish" : "Hide offer"}</button>
          </form>}
          {issue && <p className="notice notice-error" role="alert">{issue}</p>}
          {offer.status === "published" && <Link href={`/offers/${id}`}>View public offer</Link>}
        </article>
        <aside className="card offer-preview">
          <p className="preview-label">Student preview</p>
          <OfferPhoto offer={offer} />
          <h2>{offer.meal.name}</h2>
          <p>{offer.kitchen.name} · {offer.kitchen.locality}</p>
          <p className="preview-price">{totalPrice(offer)}</p>
          <p>{offer.pickup_location}</p>
        </aside>
      </div>
    </Workspace>
  );
}
