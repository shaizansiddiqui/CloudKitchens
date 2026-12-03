import Link from "next/link";
import { catalogueAccess, supabase, type Kitchen } from "../../catalogue/data";
import { createPlan } from "../../market-actions";
import { type Plan } from "../../market-data";
import { FormFeedback, type FeedbackParams } from "../../market-views";
import { SubmitButton } from "../../submit-button";

export default async function KitchenPlans({ searchParams }: { searchParams: Promise<FeedbackParams> }) {
  const access = await catalogueAccess();
  const kitchens = access?.kitchens.length ? await supabase<Kitchen[]>(`/rest/v1/kitchens?select=id,name&id=in.(${access.kitchens.join(",")})`, access.token) : [];
  const plans = access && kitchens.length ? await supabase<Plan[]>(`/rest/v1/meal_plans?select=*&kitchen_id=in.(${kitchens.map(kitchen => kitchen.id).join(",")})&order=name`, access.token) : [];
  return <main><nav><Link href="/kitchen">Kitchen dashboard</Link></nav><h1>Manage tiffin plans</h1><FormFeedback {...await searchParams} />
    {!access ? <Link href="/sign-in?next=/kitchen/plans">Sign in</Link> : !kitchens.length ? <p>Kitchen staff access is required.</p> : <>
      {plans.length > 0 && <ul>{plans.map(plan => <li key={plan.id}>{plan.name} · {plan.published ? "Published" : "Draft"}</li>)}</ul>}
      <form className="card" action={createPlan}>
        <label>Kitchen<select name="kitchen_id" required>{kitchens.map(kitchen => <option key={kitchen.id} value={kitchen.id}>{kitchen.name}</option>)}</select></label>
        <label>Plan name<input name="name" required maxLength={100} /></label>
        <label>Cadence<select name="cadence" required><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
        <label>Number of meals<input name="meals" type="number" required min={1} max={124} /></label>
        <label>Price (₹)<input name="price" type="number" required min="0.01" max="9999999.99" step="0.01" /></label>
        <label>Meal window<input name="window_description" required maxLength={150} /></label>
        <label>Sample menu<textarea name="sample_menu" required maxLength={800} /></label>
        <label>Pickup or delivery arrangements<textarea name="fulfillment" required maxLength={500} /></label>
        <label>Pause and cancellation policy<textarea name="policy" required maxLength={800} /></label>
        <SubmitButton>Save draft plan</SubmitButton>
      </form>
    </>}
  </main>;
}
