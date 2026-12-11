import { OfferList } from "../../catalogue/offer-list";
import { AccessDenied, Workspace, WorkspaceNotice, workspaceAccess, workspaceOffers } from "../../catalogue/workspace";

export const dynamic = "force-dynamic";

async function loadApprovalQueue(access: NonNullable<Awaited<ReturnType<typeof workspaceAccess>>>) {
  const offers = await workspaceOffers(access).catch(() => null);
  return { offers, now: Date.now() };
}

export default async function AdminOffers({ searchParams }: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const access = await workspaceAccess(true);
  if (!access) return <AccessDenied admin />;
  const [{ offers, now }, feedback] = await Promise.all([loadApprovalQueue(access), searchParams]);
  const pending = offers?.filter(offer => offer.status === "pending") ?? [];
  return (
    <Workspace admin title="Offer approvals">
      <WorkspaceNotice {...feedback} />
      {offers === null ? <WorkspaceNotice error="Offer approvals couldn’t load. Refresh this page to try again." /> : <>
        <section><h2>Pending approval ({pending.length})</h2>
          {pending.length ? <OfferList offers={pending} admin approvalTime={now} /> : <p>No offers need approval.</p>}
        </section>
        <section><h2>Other offers</h2><OfferList offers={offers.filter(offer => offer.status !== "pending")} admin /></section>
      </>}
    </Workspace>
  );
}
