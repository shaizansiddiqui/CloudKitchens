import { kitchenOptions } from "../../../fulfillment/options";
import Link from "next/link";
import { AccessDenied, Workspace, workspaceAccess, workspaceKitchens, workspaceMeals, WorkspaceNotice } from "../../../catalogue/workspace";
import { OfferEditorForm } from "../editor-form";

export const dynamic = "force-dynamic";

export default async function NewOffer({ searchParams }: {
  searchParams: Promise<{ kitchen?: string; error?: string }>;
}) {
  const access = await workspaceAccess(false);
  if (!access) return <AccessDenied />;
  const { kitchen, error } = await searchParams;
  const kitchens = (await workspaceKitchens(access)).filter(entry => !entry.suspended);
  const selected = kitchens.find(entry => entry.id === kitchen) ?? kitchens[0];
  const [meals, fulfillment] = selected ? await Promise.all([
    workspaceMeals(access, selected.id), kitchenOptions(selected.id, access.token),
  ]) : [[], []];
  return (
    <Workspace title="Create offer">
      <WorkspaceNotice error={error} />
      {kitchens.length > 1 && <form className="kitchen-selector" action="/kitchen/offers/new">
        <label>Kitchen<select name="kitchen" defaultValue={selected?.id}>
          {kitchens.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></label><button>Switch kitchen</button>
      </form>}
      {selected && <p>{selected.name} · {selected.locality}</p>}
      {selected && meals.length > 0
        ? <OfferEditorForm key={selected.id} kitchen={selected} fulfillment={fulfillment} meals={meals} path="/kitchen/offers/new" />
        : selected ? <p>Add a meal for this kitchen first. <Link href="/catalogue">Open meal catalogue</Link></p>
          : <p>No active kitchens are assigned to this account.</p>}
    </Workspace>
  );
}
