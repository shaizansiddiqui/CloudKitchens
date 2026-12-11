import { kitchenOptions } from "../../../../fulfillment/options";
import Link from "next/link";
import { OfferDetails, OfferPhoto } from "../../../../catalogue/offer-details";
import { AccessDenied, StatusChip, Workspace, workspaceAccess, WorkspaceNotice, workspaceOffer } from "../../../../catalogue/workspace";
import { isOfferId } from "../../../../meals/data";
import { OfferEditorForm } from "../../editor-form";

export default async function EditOffer({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }>;
}) {
  const access = await workspaceAccess(false);
  const { id } = await params;
  if (!access || !isOfferId(id)) return <AccessDenied />;
  const { offer, now } = await workspaceOffer(access, id);
  if (!offer) return <AccessDenied />;
  const fulfillment = await kitchenOptions(offer.kitchen.id, access.token);
  const { error } = await searchParams;
  const editable = !offer.kitchen.suspended;
  return (
    <Workspace title={editable ? offer.status === "draft" ? "Edit draft" : "Edit offer" : offer.meal.name}>
      <WorkspaceNotice error={error} />
      <StatusChip status={offer.status} />
      {editable ? <OfferEditorForm kitchen={offer.kitchen} fulfillment={fulfillment} meals={[offer.meal]} offer={offer} path={`/kitchen/offers/${id}/edit`} />
        : <article className="card"><OfferPhoto offer={offer} /><OfferDetails offer={offer} now={now} />
          {offer.status === "published" && <Link href={`/offers/${id}`}>View public offer</Link>}</article>}
    </Workspace>
  );
}
