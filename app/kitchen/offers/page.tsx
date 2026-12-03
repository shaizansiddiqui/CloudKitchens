import Link from "next/link";
import { OfferList } from "../../catalogue/offer-list";
import { AccessDenied, offerStatus, Workspace, workspaceAccess, workspaceKitchens, WorkspaceNotice, workspaceOffers } from "../../catalogue/workspace";

export const dynamic = "force-dynamic";

export default async function KitchenOffers({ searchParams }: {
  searchParams: Promise<{ kitchen?: string; date?: string; status?: string; notice?: string; error?: string }>;
}) {
  const access = await workspaceAccess(false);
  if (!access) return <AccessDenied />;
  const { kitchen, date, status, notice, error } = await searchParams;
  const [kitchens, offers] = await Promise.all([workspaceKitchens(access), workspaceOffers(access)]);
  const selected = kitchens.find(entry => entry.id === kitchen);
  const createFor = selected && !selected.suspended ? selected : kitchens.find(entry => !entry.suspended);
  const visible = offers.filter(offer => (!selected || offer.kitchen.id === selected.id)
    && (!date || date === offer.service_date) && (!status || status === offer.status));
  return (
    <Workspace title="Meals & offers" action={createFor && <Link className="primary-link" href={`/kitchen/offers/new?kitchen=${createFor.id}`}>Create offer</Link>}>
      <WorkspaceNotice notice={notice} error={error} />
      <form className="filters card" action="/kitchen/offers">
        <label>Kitchen<select name="kitchen" defaultValue={selected?.id ?? ""}>
          <option value="">All kitchens</option>
          {kitchens.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></label>
        <label>Service date (IST)<input type="date" name="date" defaultValue={date} /></label>
        <label>Status<select name="status" defaultValue={status ?? ""}>
          <option value="">All statuses</option>
          {Object.entries(offerStatus).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button>Apply filters</button>
      </form>
      <OfferList offers={visible} />
      <Link href="/catalogue">Manage meal catalogue</Link>
    </Workspace>
  );
}
