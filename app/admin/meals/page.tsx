import { reviewMeal } from "../../kitchen/meals/actions";
import { Workspace, WorkspaceNotice, workspaceAccess } from "../../catalogue/workspace";
import { AccessDenied } from "../../catalogue/workspace";
import { supabase, money } from "../../catalogue/data";
import { SubmitButton } from "../../submit-button";

export const dynamic = "force-dynamic";

type Meal = {
  id: string; name: string; portion: string; contents: string; description: string; vegetarian: boolean; course: string;
  photo_url: string | null; approval_status: string; rejection_reason: string | null; pending_revision: Record<string, unknown> | null;
  default_price_paise: number | null; default_fee_paise: number; default_capacity: number; default_pickup_location: string;
  kitchen: { name: string; locality: string } | { name: string; locality: string }[] | null;
};

function kitchenName(value: Meal["kitchen"]) {
  const k = Array.isArray(value) ? value[0] : value;
  return k ? `${k.name} (${k.locality})` : "Kitchen";
}

async function loadMeals(token: string) {
  const meals: Meal[] = [];
  const pageSize = 100;
  const query = "/rest/v1/meals?select=id,name,portion,contents,description,vegetarian,course,photo_url,approval_status,rejection_reason,pending_revision,default_price_paise,default_fee_paise,default_capacity,default_pickup_location,kitchen:kitchens(name,locality)&order=submitted_at.desc.nullslast,id";
  while (true) {
    const page = await supabase<Meal[]>(`${query}&limit=${pageSize}&offset=${meals.length}`, token);
    meals.push(...page);
    if (page.length < pageSize) return meals;
  }
}

export default async function AdminMealsPage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const access = await workspaceAccess(true);
  if (!access) return <AccessDenied admin />;
  const { notice, error } = await searchParams;
  const meals = await loadMeals(access.token).catch(() => null);
  const pending = meals?.filter(m => m.approval_status === "pending" || m.pending_revision) ?? [];
  return (
    <Workspace admin title="Meal approvals">
      <WorkspaceNotice notice={notice} error={error} />
      {meals === null ? <WorkspaceNotice error="Meals could not be loaded. Refresh to try again." /> : <>
        <section><h2>Pending approval ({pending.length})</h2>
          {pending.length === 0 ? <p>No meals need approval.</p> : <div className="catalogue-offer-list">{pending.map(meal => (
            <article key={meal.id} className="catalogue-offer"><div className="catalogue-offer-content">
              <div className="catalogue-offer-heading">
                <div><p className="catalogue-eyebrow">{kitchenName(meal.kitchen)}</p><h3>{meal.name}</h3><p>{meal.course}{meal.vegetarian ? " · vegetarian" : ""}</p></div>
                <span className="catalogue-status status-pending">{meal.pending_revision ? "Revision pending" : "New meal"}</span>
              </div>
              <dl className="offer-details">
                <div><dt>Contents</dt><dd>{meal.contents}</dd></div>
                <div><dt>Portion</dt><dd>{meal.portion}</dd></div>
                <div><dt>Saved total</dt><dd>{meal.default_price_paise == null ? "Not set" : money.format((meal.default_price_paise + (meal.default_fee_paise ?? 0)) / 100)}</dd></div>
                <div><dt>Default quantity</dt><dd>{meal.default_capacity || "Not set"}</dd></div>
                <div><dt>Pickup</dt><dd>{meal.default_pickup_location || "Not set"}</dd></div>
              </dl>
              {meal.pending_revision ? <details><summary>Review requested changes</summary><pre>{JSON.stringify(meal.pending_revision, null, 2)}</pre></details> : null}
              <div className="catalogue-offer-actions">
                <form action={reviewMeal.bind(null, meal.id, "approve")}><SubmitButton>Approve</SubmitButton></form>
              </div>
              <form action={reviewMeal.bind(null, meal.id, "reject")} className="form">
                <label>Reason (for rejection)<input name="reason" maxLength={300} placeholder="Explain what needs to change" /></label>
                <SubmitButton className="secondary-button">Reject</SubmitButton>
              </form>
            </div></article>
          ))}</div>}
        </section>
        <section><h2>Recent meals</h2>
          <div className="catalogue-offer-list">{meals.slice(0, 30).map(meal => (
            <article key={meal.id} className="catalogue-offer"><div className="catalogue-offer-content">
              <div className="catalogue-offer-heading"><div><p className="catalogue-eyebrow">{kitchenName(meal.kitchen)}</p><h3>{meal.name}</h3></div>
              <span className={`catalogue-status ${meal.approval_status === "approved" ? "status-published" : meal.approval_status === "pending" ? "status-pending" : "status-draft"}`}>{meal.approval_status}</span></div>
              {meal.approval_status === "approved" && <form action={reviewMeal.bind(null, meal.id, "suspend")}><SubmitButton className="secondary-button">Suspend meal</SubmitButton></form>}
              {meal.approval_status === "suspended" && <form action={reviewMeal.bind(null, meal.id, "approve")}><SubmitButton>Re-approve</SubmitButton></form>}
            </div></article>
          ))}</div>
        </section>
      </>}
    </Workspace>
  );
}
