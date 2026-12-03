import { OfferList } from "../../catalogue/offer-list";
import { AccessDenied, Workspace, workspaceAccess, workspaceOffers } from "../../catalogue/workspace";

export const dynamic = "force-dynamic";

export default async function AdminOffers() {
  const access = await workspaceAccess(true);
  if (!access) return <AccessDenied admin />;
  const offers = await workspaceOffers(access);
  return (
    <Workspace admin title="Offer approvals">
      <section><h2>Pending approval</h2><OfferList offers={offers.filter(offer => offer.status === "pending")} admin /></section>
      <section><h2>Other offers</h2><OfferList offers={offers.filter(offer => offer.status !== "pending")} admin /></section>
    </Workspace>
  );
}
