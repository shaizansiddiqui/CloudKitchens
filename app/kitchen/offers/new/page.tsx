import { kitchenOptions } from "../../../fulfillment/options";
import Link from "next/link";
import { AccessDenied, Workspace, workspaceAccess, workspaceKitchens, workspaceMeals, WorkspaceNotice } from "../../../catalogue/workspace";
import { OfferEditorForm } from "../editor-form";
import { manageCatalogue } from "../../../catalogue/actions";
import { MealFields } from "../../../catalogue/fields";
import { SubmitButton } from "../../../submit-button";

export const dynamic = "force-dynamic";

export default async function NewOffer({ searchParams }: {
  searchParams: Promise<{ kitchen?: string; meal?: string; error?: string; notice?: string }>;
}) {
  const access = await workspaceAccess(false);
  if (!access) return <AccessDenied />;
  const { kitchen, meal, error, notice } = await searchParams;
  const kitchens = (await workspaceKitchens(access)).filter(entry => !entry.suspended);
  const selected = kitchens.find(entry => entry.id === kitchen) ?? kitchens[0];
  const [meals, fulfillment] = selected ? await Promise.all([
    workspaceMeals(access, selected.id), kitchenOptions(selected.id, access.token),
  ]) : [[], []];
  return (
    <Workspace title="Create offer">
      <WorkspaceNotice error={error} notice={notice} />
      {kitchens.length > 1 && <form className="kitchen-selector" action="/kitchen/offers/new">
        <label>Kitchen<select name="kitchen" defaultValue={selected?.id}>
          {kitchens.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></label><button>Switch kitchen</button>
      </form>}
      {selected && <p>{selected.name} · {selected.locality}</p>}
      {selected ? <>
        <details className="card" open={meals.length === 0}>
          <summary>{meals.length ? "Add a new meal" : "Add your first meal"}</summary>
          <form action={manageCatalogue}>
            <input type="hidden" name="workspace" value="/kitchen/offers/new" />
            <input type="hidden" name="operation" value="meal" />
            <input type="hidden" name="kitchen_id" value={selected.id} />
            <MealFields />
            <SubmitButton>Save meal and continue</SubmitButton>
          </form>
        </details>
        {meals.length > 0 && <section aria-label="Offer details">
          <OfferEditorForm key={`${selected.id}:${meal ?? ""}`} kitchen={selected} fulfillment={fulfillment}
            initialMeal={meals.find(item => item.id === meal)?.id ?? (meals.length === 1 ? meals[0].id : "")}
            meals={meals} path="/kitchen/offers/new" />
        </section>}
      </> : <p>No active kitchens are assigned to this account. <Link href="/partner">Check your kitchen application</Link>.</p>}
    </Workspace>
  );
}
