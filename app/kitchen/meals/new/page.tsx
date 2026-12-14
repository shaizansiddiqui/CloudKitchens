import { AccessDenied, Workspace, WorkspaceNotice, workspaceAccess, workspaceKitchens } from "../../../catalogue/workspace";
import { MealForm } from "../meal-form";
import { loadKitchenFulfillment } from "../../../fulfillment/options";

export const dynamic = "force-dynamic";

export default async function NewMealPage({ searchParams }: { searchParams: Promise<{ kitchen?: string; error?: string; notice?: string }> }) {
  const access = await workspaceAccess(false);
  if (!access) return <AccessDenied />;
  const { kitchen, error, notice } = await searchParams;
  const kitchens = (await workspaceKitchens(access)).filter(entry => !entry.suspended);
  const selected = kitchens.find(entry => entry.id === kitchen) ?? kitchens[0];
  if (!selected) return <Workspace title="Add meal"><p>You need an approved kitchen before creating meals.</p></Workspace>;
  const fulfillment = await loadKitchenFulfillment(selected.id, access.token).catch(() => []);
  return (
    <Workspace title="Add meal">
      <WorkspaceNotice error={error} notice={notice} />
      <p className="catalogue-helper">Create this meal once. After admin approval, you can publish it any day with one click from My Meals.</p>
      <MealForm kitchen={selected} kitchens={kitchens} fulfillment={fulfillment} />
    </Workspace>
  );
}
